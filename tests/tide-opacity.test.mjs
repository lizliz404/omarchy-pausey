import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, startHeadlessWayland, fs, os, path, spawnSync } from "./lib/harness.mjs"

const read = (f) => fs.readFileSync(path.join(PLUGIN_DIR, f), "utf8")
const panelSrc = read("Panel.qml")
const chipSrc = read("TideChip.qml")
const stageSrc = read("BreakStage.qml")
const tideSrc = read("BreakTide.qml")
const fragSrc = read("BreakTide.frag")
const overlaySrc = read("Overlay.qml")
const en = JSON.parse(read("i18n/en.json"))
const zh = JSON.parse(read("i18n/zh-CN.json"))

test("tide setting UI: single progress-bar chip in Settings, existing write path, i18n", () => {
  assert.ok(panelSrc.includes('TideChip {'), "Settings hosts the single tide chip")
  assert.ok(panelSrc.includes('value: root.tideOpacity') && panelSrc.includes('lastNonZero: root.tideLastNonZero'), "chip binds live value and last non-zero")
  assert.ok(panelSrc.includes('onCommitted: function(v) { root.setTideOpacity(v) }'), "chip commits through setTideOpacity")
  assert.ok(panelSrc.includes("liveService.applyConfigPatch({ tideOpacity: n }, true)"), "UI writes through the existing settings patch function")
  assert.ok(panelSrc.includes("readonly property int tideOpacity:") && panelSrc.includes("liveService.tideOpacity"), "Panel reads Service.tideOpacity")
  assert.ok(panelSrc.includes("property int previewTideOpacity: 25"), "standalone preview defaults to quiet 25")
  assert.ok(panelSrc.includes("root.focusedRow === 6") && panelSrc.includes("root.stepTide(dx)") && panelSrc.includes("root.toggleTide()"), "keyboard focuses, steps and toggles the chip")
  assert.ok(panelSrc.includes("0, 1, 2, 3, 4, 5, 6, 12, 13, 14, 15, 16, 17, 18"), "settings keyboard stops include the tide chip")

  assert.ok(chipSrc.includes("signal committed(int value)"), "chip reports committed values")
  assert.ok(chipSrc.includes("function activateClick()") && chipSrc.includes("root.committed(root.value > 0 ? 0 : root.restoreValue())"), "tap toggles off or restores last non-zero")
  assert.ok(chipSrc.includes("function dragTo(x)") && chipSrc.includes("function finishDrag()"), "horizontal drag adjusts 0..100")
  assert.ok(chipSrc.includes("Math.round(parent.width * root.progress)"), "inline progress bar reflects value")
  assert.ok(chipSrc.includes("onWheel:") && chipSrc.includes("root.stepBy("), "wheel steps the value")
  assert.ok(chipSrc.includes("Text.ElideRight") || chipSrc.includes("elide: Text.ElideRight"), "chip text is elided, never expanded markup")

  for (const key of ["tide.label", "tide.off"]) {
    assert.ok(typeof en[key] === "string" && en[key].length > 0, `en ${key}`)
    assert.ok(typeof zh[key] === "string" && zh[key].length > 0, `zh-CN ${key}`)
  }
})

test("tide rendering contract: quiet default 25, 0 hides shader, 100 caps for readable text", () => {
  assert.ok(stageSrc.includes("property int tideOpacity: 25"), "BreakStage defaults tideOpacity to quiet 25")
  assert.ok(stageSrc.includes("Math.max(0, Math.min(100, Number(stage.tideOpacity) || 0)) / 50"), "0..100 maps to 0..2x strength with 50 = authored look")
  assert.ok(stageSrc.includes("visible: stage.tideStrength > 0"), "BreakTide layer is hidden at 0 (no GPU shader work)")
  assert.ok(stageSrc.includes("strength: stage.tideStrength"), "BreakTide receives the strength")
  assert.ok(stageSrc.includes("tideClock: Style.reduceMotion ? 0.0 : (stage.tideStrength <= 0 ? 0.0 : stage.tideTime)"), "shader clock freezes at 0 while the breathing circle clock keeps running")
  assert.ok(stageSrc.includes("id: breathHalo") && stageSrc.includes("stage.tideBreath"), "timing breathing circle stays")
  assert.ok(overlaySrc.includes("service.tideOpacity") && overlaySrc.includes("tideOpacity: root.tideOpacity"), "Overlay passes Service.tideOpacity to BreakStage")
  assert.ok(tideSrc.includes("property real strength: 1.0") && tideSrc.includes("visible: root.strength > 0"), "BreakTide hides its shader at strength 0")
  assert.ok(tideSrc.includes("layer.enabled: true"), "capped layer contract stays")
  const uniformOrder = tideSrc.slice(tideSrc.indexOf("property real aspect:"))
  assert.ok(uniformOrder.indexOf("property real reveal") < uniformOrder.indexOf("property real strength") && uniformOrder.indexOf("property real strength") < uniformOrder.indexOf("property real px"), "strength uniform mirrors the shader buffer order")
  const buf = fragSrc.slice(fragSrc.indexOf("uniform buf"), fragSrc.indexOf("};"))
  assert.ok(buf.indexOf("float reveal;") < buf.indexOf("float strength;") && buf.indexOf("float strength;") < buf.indexOf("float px;"), "frag buffer layout matches QML")
  assert.ok(fragSrc.includes("mix(0.175, 0.14, lightMode) * clamp(strength, 0.0, 2.0)"), "strength scales wave energy 0..2x")
  assert.ok(fragSrc.includes("countdown and prompt keep strong contrast") && 0.175 * 2 < 0.4, "max alpha stays bounded for text readability")
})

test("real TideChip + BreakStage: click toggle/restore, drag, wheel, 0 stops shader clock but breath circle keeps breathing", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  if (!hasQs || !fs.existsSync("/usr/share/omarchy/shell")) return
  const wl = startHeadlessWayland()
  if (!wl) return
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-tide-opacity-"))
  try {
    fs.symlinkSync("/usr/share/omarchy/shell/Commons", path.join(tmpDir, "Commons"))
    fs.symlinkSync("/usr/share/omarchy/shell/Ui", path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "tide-opacity-harness.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import qs.Commons
import "${pluginUrl}" as Pausey

ShellRoot {
  id: shell
  property var commits: []
  property var chipResults: ({})
  property var stageResults: ({})
  property var stageSamples: []

  Window {
    width: 460; height: 140; visible: true; color: "#101315"
    Pausey.TideChip {
      id: chip
      width: 420
      height: 42
      y: 40
      value: 50
      lastNonZero: 40
      label: "Tide"
      offLabel: "Off"
      onCommitted: function(v) { shell.commits.push(v) }
    }
  }

  Window {
    width: 640; height: 480; visible: true; color: "#101315"
    Pausey.BreakStage {
      id: stage
      anchors.fill: parent
      opened: true
      breakDurationSeconds: 20
      breakCountedSeconds: 0
      language: "en"
      enableWallpaperBlur: false
      skipPetEntrance: true
      tideOpacity: 0
    }
  }

  Timer {
    id: testTimer
    interval: 120
    repeat: true
    running: true
    property int step: 0
    onTriggered: {
      step += 1
      if (step === 1) {
        // 1) tap at 50 -> 0; 2) tap at 0 -> restores lastNonZero 40
        chip.activateClick()
        chip.value = 0
        chip.activateClick()
        // 3) drag right to 75% of the track
        chip.value = 50
        chip.beginDrag(100)
        var margin = Style.space(12)
        chip.dragTo(margin + 0.75 * (chip.width - margin * 2))
        var live75 = chip.liveValue
        chip.finishDrag()
        // 4) press without crossing threshold = tap toggle -> 0
        chip.value = 50
        chip.beginDrag(100)
        chip.dragTo(101)
        chip.finishDrag()
        // 5) wheel/step clamp
        chip.value = 97
        chip.stepBy(5)
        chip.value = 3
        chip.stepBy(-5)
        shell.chipResults = {
          commits: shell.commits,
          live75: live75,
          progress75: 0.75,
          progressNow: chip.progress,
          label: chip.label,
          offLabel: chip.offLabel,
          dragging: chip.dragging
        }
      }
      if (step === 2) {
        // stage at tideOpacity 0: shader clock frozen, breathing clock still moving
        shell.stageSamples.push({ t: stage.tideTime, clock: stage.tideClock, breath: stage.tideBreath, strength: stage.tideStrength, running: stage.tideRunning })
      }
      if (step === 6) {
        shell.stageSamples.push({ t: stage.tideTime, clock: stage.tideClock, breath: stage.tideBreath, strength: stage.tideStrength, running: stage.tideRunning })
        stage.tideOpacity = 50
      }
      if (step === 9) {
        shell.stageSamples.push({ t: stage.tideTime, clock: stage.tideClock, breath: stage.tideBreath, strength: stage.tideStrength, running: stage.tideRunning })
        stage.tideOpacity = 100
      }
      if (step === 10) {
        shell.stageSamples.push({ t: stage.tideTime, clock: stage.tideClock, breath: stage.tideBreath, strength: stage.tideStrength, running: stage.tideRunning })
        stage.tideOpacity = 0
      }
      if (step === 12) {
        shell.stageSamples.push({ t: stage.tideTime, clock: stage.tideClock, breath: stage.tideBreath, strength: stage.tideStrength, running: stage.tideRunning })
        shell.stageResults = { samples: shell.stageSamples, finalOpacity: stage.tideOpacity, finalStrength: stage.tideStrength }
        console.log("PAUSEY_TIDE_OPACITY_RESULT=" + JSON.stringify({ chips: shell.chipResults, stage: shell.stageResults }))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const res = spawnSync("timeout", ["12", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: wl.env({ HOME: tmpDir })
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const m = combined.match(/PAUSEY_TIDE_OPACITY_RESULT=(\{.*\})/)
    assert.ok(m, `tide opacity harness failed:\n${combined}`)
    assert.ok(!/TypeError|ReferenceError|ERROR:/i.test(combined), `QML errors:\n${combined}`)
    const data = JSON.parse(m[1])
    assert.deepEqual(data.chips.commits, [0, 40, 75, 0, 100, 0], "tap toggles/restores, drag commits 75, tap again 0, wheel steps clamp")
    assert.equal(data.chips.live75, 75, "dragging previews live percent")
    assert.equal(data.chips.label, "Tide")
    assert.equal(data.chips.offLabel, "Off")
    assert.equal(data.chips.dragging, false)

    const [zeroA, zeroB, mid, high, backZero] = data.stage.samples
    assert.equal(zeroA.strength, 0)
    assert.equal(zeroA.running, true, "break clock keeps running at opacity 0")
    assert.equal(zeroA.clock, 0, "shader clock is frozen at opacity 0")
    assert.equal(zeroB.clock, 0)
    assert.ok(zeroB.t > zeroA.t, "tide time still advances for the breathing circle")
    assert.notEqual(zeroB.breath.toFixed(3), zeroA.breath.toFixed(3), "breathing circle keeps breathing with tide off")
    assert.equal(mid.strength, 1)
    assert.ok(mid.clock > 0, "shader clock runs again at 50")
    assert.equal(high.strength, 2, "100 maps to 2x authored strength")
    assert.equal(backZero.strength, 0)
    assert.equal(backZero.clock, 0, "returning to 0 freezes shader clock again")
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
