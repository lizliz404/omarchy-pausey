import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, startHeadlessWayland, fs, os, path, spawnSync } from "./lib/harness.mjs"

// Isolated multi-frame visual acceptance for the breathing break tide.
// Renders the real BreakStage under a throwaway headless Wayland compositor,
// saves frames + a labeled contact sheet for independent review, and proves the
// tide clock, progress-in-breath mapping, pause freeze and reduced-motion still.
// Output: PAUSEY_TIDE_OUT (default: <tmp>/pausey-tide-frames).

function buildHarness(outDir) {
  const pluginUrl = `file:${PLUGIN_DIR}`
  const frames = [
    { name: "01-break-start-0s", setup: "stage.phase = 'break_active'; stage.breakCountedSeconds = 0" },
    { name: "02-inhale-2s", setup: "stage.breakCountedSeconds = 2" },
    { name: "03-gathered-4s", setup: "stage.breakCountedSeconds = 4" },
    { name: "04-exhale-6s", setup: "stage.breakCountedSeconds = 6" },
    { name: "05-mid-10s", setup: "stage.breakCountedSeconds = 10" },
    { name: "06-full-reach-18s", setup: "stage.breakCountedSeconds = 18" },
    { name: "07-paused-8s", setup: "stage.breakCountedSeconds = 8; stage.phase = 'break_paused'" },
    { name: "08-reduced-still", setup: "Style.reduceMotion = true; stage.phase = 'break_active'; stage.breakCountedSeconds = 8" }
  ]
  const lightFrames = [
    { name: "09-light-mid", time: 5.2 },
    { name: "10-light-late", time: 12.0 }
  ]
  const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import qs.Commons
import "${pluginUrl}" as Pausey

ShellRoot {
  id: shell
  property string outDir: ${JSON.stringify(outDir)}
  property var frames: ${JSON.stringify(frames)}
  property var lightFrames: ${JSON.stringify(lightFrames)}
  property var results: []
  property int idx: -1
  property bool lightPhase: false
  property bool grabbing: false

  Window {
    id: stageWin
    width: 1280; height: 800; visible: true; color: "#101315"
    Pausey.BreakStage {
      id: stage
      anchors.fill: parent
      opened: true
      breakKind: "micro"
      breakDurationSeconds: 20
      breakCountedSeconds: 0
      language: "en"
      enableWallpaperBlur: false
      skipPetEntrance: true
      petPreset: "minimal"
    }

    // Light-theme component check reuses the same single Window (a second Window
    // would be tiled by the headless compositor and distort the captures).
    Rectangle { id: lightBg; anchors.fill: parent; color: "#F3EEE4"; visible: false; z: 10 }
    Pausey.BreakTide {
      id: lightTide
      anchors.fill: parent
      visible: false
      z: 11
      accentColor: "#C9853A"
      tintColor: "#2A1C16"
      lightTheme: true
    }
    Text {
      id: lightText
      anchors.horizontalCenter: parent.horizontalCenter
      y: parent.height * 0.44 - height / 2
      text: "01:12"
      color: "#2A1C16"
      font.pixelSize: 34
      font.bold: true
      visible: false
      z: 12
    }
  }

  function capture(name, item, w, h) {
    shell.grabbing = true
    item.grabToImage(function(res) {
      res.saveToFile("file://" + shell.outDir + "/" + name + ".png")
      shell.grabbing = false
      shell.next()
    })
  }

  function next() {
    shell.idx += 1
    if (!shell.lightPhase) {
      if (shell.idx < shell.frames.length) {
        var f = shell.frames[shell.idx]
        eval(f.setup)
        stepTimer.restart()
        return
      }
      shell.lightPhase = true
      shell.idx = -1
      shell.next()
      return
    }
    if (shell.idx < shell.lightFrames.length) {
      var lf = shell.lightFrames[shell.idx]
      if (typeof stage !== "undefined") stage.visible = false
      lightBg.visible = true
      lightTide.visible = true
      lightText.visible = true
      lightTide.tideTime = lf.time
      lightTide.reveal = 1.0
      stepTimer.restart()
      return
    }
    console.log("PAUSEY_TIDE_VISUAL_RESULT=" + JSON.stringify({
      frames: shell.frames.map(function(f) { return f.name }),
      lightFrames: shell.lightFrames.map(function(f) { return f.name }),
      results: shell.results
    }))
    Qt.quit()
  }

  Timer {
    id: stepTimer
    interval: 240
    repeat: false
    onTriggered: {
      if (shell.lightPhase) {
        shell.capture(shell.lightFrames[shell.idx].name, stageWin.contentItem, 640, 400)
        return
      }
      var f = shell.frames[shell.idx]
      shell.results.push({
        name: f.name,
        tideRunning: stage.tideRunning,
        tideTime: stage.tideTime,
        tideClock: stage.tideClock,
        tideBreath: stage.tideBreath,
        frozenBreath: stage.frozenBreathPhase,
        tideProgress: stage.tideProgress,
        smooth: stage.smoothElapsedSeconds,
        stageOpacity: stage.stageOpacity,
        phase: stage.phase
      })
      shell.capture(f.name, stageWin.contentItem, 1280, 800)
    }
  }

  Timer {
    interval: 60
    repeat: true
    running: true
    onTriggered: {
      if (shell.idx === -1 && !shell.grabbing) {
        shell.idx = -1
        shell.next()
        running = false
      }
    }
  }
}
`
  return qml
}

function runVisual(outDir, extraEnv = {}) {
  const wl = startHeadlessWayland()
  if (!wl) return null
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-tide-vis-"))
  try {
    const omarchyShellDir = "/usr/share/omarchy/shell"
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "tide-harness.qml")
    fs.writeFileSync(harnessPath, buildHarness(outDir), "utf8")
    const res = spawnSync("timeout", ["30", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: { ...wl.env({ HOME: tmpDir }), ...extraEnv }
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_TIDE_VISUAL_RESULT=(\{.*\})/)
    return { combined, data: match ? JSON.parse(match[1]) : null, status: res.status }
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

test("real BreakStage tide: isolated multi-frame render, clock/pause/reduced-motion contract", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  if (!hasQs || !fs.existsSync("/usr/share/omarchy/shell")) return
  const outDir = process.env.PAUSEY_TIDE_OUT || path.join(os.tmpdir(), "pausey-tide-frames")
  fs.mkdirSync(outDir, { recursive: true })
  const run = runVisual(outDir)
  if (!run) return
  assert.ok(run.data, `tide visual harness failed:\n${run.combined}`)
  assert.ok(!/TypeError|ReferenceError|ERROR:/i.test(run.combined), `Unexpected QML errors:\n${run.combined}`)

  for (const name of [...run.data.frames, ...run.data.lightFrames]) {
    const p = path.join(outDir, `${name}.png`)
    assert.ok(fs.existsSync(p), `missing rendered frame ${p}`)
    assert.ok(fs.statSync(p).size > 4000, `frame ${name} looks blank (${fs.statSync(p).size} bytes)`)
  }

  const byName = Object.fromEntries(run.data.results.map((r) => [r.name, r]))
  const active = run.data.results.filter((r) => r.phase === "break_active" && r.tideRunning)
  assert.ok(active.length >= 5, "tide clock must run on the active primary break")
  for (let i = 1; i < active.length; i++) {
    assert.ok(active[i].tideProgress >= active[i - 1].tideProgress, "tide progress must open monotonically")
  }
  assert.ok(byName["03-gathered-4s"].tideBreath > byName["02-inhale-2s"].tideBreath, "inhale must gather (breath rises)")
  assert.ok(byName["04-exhale-6s"].tideBreath < byName["03-gathered-4s"].tideBreath, "exhale must release (breath falls)")
  assert.ok(byName["06-full-reach-18s"].tideProgress > 0.8, "late break must reach across the canvas")

  const paused = byName["07-paused-8s"]
  assert.equal(paused.tideRunning, false, "tide clock must stop while paused")
  assert.ok(Math.abs(paused.tideBreath - paused.frozenBreath) < 0.02, `paused breath must match the frozen breath phase (${paused.frozenBreath}), got ${paused.tideBreath}`)

  const still = byName["08-reduced-still"]
  assert.equal(still.tideRunning, false, "reduced motion must not run the tide loop")
  assert.equal(still.tideClock, 0, "reduced motion shader time must be frozen at 0")
  assert.equal(still.tideBreath, 0.5, "reduced motion breath must rest mid-cycle")
  assert.equal(still.tideProgress, 0.5, "reduced motion holds a composed still frame")

  const first = fs.readFileSync(path.join(outDir, "01-break-start-0s.png"))
  const last = fs.readFileSync(path.join(outDir, "06-full-reach-18s.png"))
  assert.notDeepEqual(first, last, "early pooled tide and late full-canvas tide must differ visibly")

  if (spawnSync("which", ["magick"], { encoding: "utf8" }).status === 0) {
    const framePaths = run.data.frames.map((n) => path.join(outDir, `${n}.png`))
    const sheet = path.join(outDir, "tide-contact-sheet.png")
    const montage = spawnSync("magick", [
      "montage", "-label", "%t", ...framePaths,
      "-tile", "4x2", "-geometry", "480x300+8+8",
      "-background", "#0b0d0f", "-fill", "#e7e1d6", "-pointsize", "18",
      sheet
    ], { encoding: "utf8" })
    if (montage.status === 0) {
      assert.ok(fs.existsSync(sheet) && fs.statSync(sheet).size > 10000, "contact sheet must render")
    }
    const lightPaths = run.data.lightFrames.map((n) => path.join(outDir, `${n}.png`))
    const lightSheet = path.join(outDir, "tide-light-contact-sheet.png")
    const montage2 = spawnSync("magick", [
      "montage", "-label", "%t", ...lightPaths,
      "-tile", "2x1", "-geometry", "640x400+8+8",
      "-background", "#0b0d0f", "-fill", "#e7e1d6", "-pointsize", "18",
      lightSheet
    ], { encoding: "utf8" })
    if (montage2.status === 0) {
      assert.ok(fs.existsSync(lightSheet) && fs.statSync(lightSheet).size > 8000, "light contact sheet must render")
    }
  }
})

test("no-GPU / software Qt Quick degradation: plugin still loads and renders the break stage", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  if (!hasQs || !fs.existsSync("/usr/share/omarchy/shell")) return
  const keepDir = process.env.PAUSEY_TIDE_SOFT_OUT
  const outDir = keepDir || fs.mkdtempSync(path.join(os.tmpdir(), "pausey-tide-soft-"))
  fs.mkdirSync(outDir, { recursive: true })
  try {
    // QT_QUICK_BACKEND=software forces Qt Quick's software scene graph (no GPU
    // shaders). BreakTide must not crash or block the stage; the countdown, pet
    // and controls still need to render.
    const run = runVisual(outDir, { QT_QUICK_BACKEND: "software", QSG_INFO: "1" })
    if (!run) return
    assert.ok(run.data, `software-renderer tide harness failed:\n${run.combined}`)
    assert.ok(/backend software/i.test(run.combined), `expected Qt Quick software backend, log:\n${run.combined}`)
    assert.ok(!/TypeError|ReferenceError|ERROR:|Segmentation fault/i.test(run.combined), `Unexpected software-backend errors:\n${run.combined}`)
    const frame = path.join(outDir, "02-inhale-2s.png")
    assert.ok(fs.existsSync(frame) && fs.statSync(frame).size > 4000, "stage must render under the software Qt Quick backend")
  } finally {
    if (!keepDir) fs.rmSync(outDir, { recursive: true, force: true })
  }
})
