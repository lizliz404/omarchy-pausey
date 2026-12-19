import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, startHeadlessWayland, fs, os, path, spawnSync } from "./lib/harness.mjs"

const stageSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BreakStage.qml"), "utf8")
const overlaySrc = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
const en = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
const zh = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/zh-CN.json"), "utf8"))

test("break stage: one continuous clock drives progress, countdown and breath", () => {
  assert.ok(stageSrc.includes("smoothElapsedSeconds"), "BreakStage must keep a continuous elapsed clock")
  assert.ok(/progress:[^}]*smoothElapsedSeconds/.test(stageSrc), "ring progress must derive from the continuous clock, not the 1s counted integer")
  assert.ok(stageSrc.includes("0.5 - 0.5 * Math.cos(2 * Math.PI * stage.smoothElapsedSeconds / 8)"), "breath phase must derive from the same clock")
  assert.ok(!stageSrc.includes("SequentialAnimation on breathPhase"), "breath must not run on its own animation clock")
  assert.ok(!stageSrc.includes("breakCountedSeconds / breakDurationSeconds"), "progress must not step with the counted integer")
  assert.ok(stageSrc.includes("interval: 16"), "smooth clock must tick at frame cadence")
  assert.ok(stageSrc.includes("stage.breathRising ? strings.t(\"breath.inhale\")"), "breath words must follow the shared clock")
})

test("break stage: explicit interruptible fade lifecycle, reduced-motion collapse", () => {
  assert.ok(stageSrc.includes("stageFadeAnim") && stageSrc.includes("driveStageFade"), "fade must be explicitly driven")
  assert.ok(stageSrc.includes("entering ? 240 : 160"), "entrance 240ms / exit 160ms tokens")
  assert.ok(stageSrc.includes("Style.reduceMotion ? 90"), "reduced motion must collapse the fade to 90ms")
  assert.ok(stageSrc.includes("stageFadeAnim.stop()"), "a new fade intent must interrupt the old one from current opacity")
})

test("break stage: minimalist frame keeps clock top-right and Liquid Glass bottom, drops top-left chatter", () => {
  assert.ok(!stageSrc.includes("function eyebrowText"), "top-left eyebrow text must be gone")
  assert.ok(stageSrc.includes("text: stage.currentTimeText") && stageSrc.includes("anchors.right: parent.right"), "clock stays top-right")
  assert.ok(stageSrc.includes("ShooHoldPill") && stageSrc.includes("action.postpone"), "bottom Liquid Glass controls stay")
})

test("break stage: overlay defers shell.hide until the exit fade has played", () => {
  assert.ok(overlaySrc.includes("exitHideTimer"), "Overlay must schedule the hide after exit fade")
  const closeBody = overlaySrc.slice(overlaySrc.indexOf("function close()"), overlaySrc.indexOf("function beginHoldShoo"))
  assert.ok(closeBody.includes("exitHideTimer.restart()"), "close() must defer hide via the exit timer")
  assert.ok(!closeBody.includes("root.shell.hide(root.pluginId)"), "close() must not hide synchronously and cut the fade")
  assert.ok(overlaySrc.includes("exitHideTimer.stop()"), "reopening must cancel a pending hide")
})

test("prompts: wide original EN/ZH pools, distinct, short, no medical claims or preaching", () => {
  const microEn = Object.keys(en).filter(k => k.startsWith("prompt.micro.")).sort()
  const longEn = Object.keys(en).filter(k => k.startsWith("prompt.long.")).sort()
  const microZh = Object.keys(zh).filter(k => k.startsWith("prompt.micro.")).sort()
  const longZh = Object.keys(zh).filter(k => k.startsWith("prompt.long.")).sort()
  assert.equal(microEn.length, 12)
  assert.equal(longEn.length, 8)
  assert.deepEqual(microEn, microZh, "EN/ZH micro pools must have identical keys")
  assert.deepEqual(longEn, longZh, "EN/ZH long pools must have identical keys")
  assert.ok(stageSrc.includes("microPromptPool: 12") && stageSrc.includes("longPromptPool: 8"), "BreakStage pools must match the catalogs")
  assert.ok(!stageSrc.includes("Model.MICRO_PROMPT_COUNT"), "rotation must not be capped by the Model 5-prompt counter")
  const banned = /\b(cure|heal|prevent|reduce your risk|doctor|diagnos|should\b|must\b|never\b|always\b|just\b)/i
  for (const key of [...microEn, ...longEn]) {
    assert.ok(en[key].length > 0 && en[key].length <= 60, `${key} must be one short line: ${en[key]}`)
    assert.ok(!banned.test(en[key]), `${key} must not preach or promise: ${en[key]}`)
    assert.ok(zh[key].length > 0 && zh[key].length <= 30, `${key} ZH must be one short line`)
  }
  assert.equal(new Set(microEn.map(k => en[k])).size, 12, "micro prompts must all differ")
  assert.equal(new Set(longEn.map(k => en[k])).size, 8, "long prompts must all differ")
})

test("real Overlay lifecycle: shell.hide waits for exit fade, rapid reopen cancels it", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return
  const wl = startHeadlessWayland()
  if (!wl) return
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-overlay-hide-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "overlay-harness.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  id: harness
  property int hideCount: 0
  QtObject {
    id: fakeShell
    property var bar: ({ position: "top", barHidden: false, fontFamily: "monospace" })
    function serviceFor(id) { return svc }
    function hide(id) { harness.hideCount += 1; return true }
    function summon(id, p) { return true }
  }
  Pausey.Service { id: svc; shell: fakeShell }
  Pausey.Overlay { id: ov; service: svc; shell: fakeShell }
  Timer {
    id: seq
    interval: 60
    repeat: true
    running: true
    property int ticks: 0
    property int hideAfterRapidReopen: -1
    property bool openedAfterRapidReopen: false
    property int hideAfterSettle: -1
    onTriggered: {
      ticks += 1
      if (ticks === 3) { svc.triggerBreakNow("micro"); ov.open(JSON.stringify({ mode: "peek" })) }
      if (ticks === 4) ov.close()
      if (ticks === 5) ov.open(JSON.stringify({ mode: "peek" })) // rapid reopen inside the 120ms exit window
      if (ticks === 10) { hideAfterRapidReopen = harness.hideCount; openedAfterRapidReopen = ov.opened }
      if (ticks === 11) ov.close()
      if (ticks === 17) {
        hideAfterSettle = harness.hideCount
        console.log("PAUSEY_OVERLAY_HIDE_RESULT=" + JSON.stringify({
          hideAfterRapidReopen: hideAfterRapidReopen,
          openedAfterRapidReopen: openedAfterRapidReopen,
          hideAfterSettle: hideAfterSettle, openedFinal: ov.opened
        }))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const res = spawnSync("timeout", ["10", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: wl.env({ HOME: tmpDir })
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_OVERLAY_HIDE_RESULT=(\{.*\})/)
    assert.ok(match, `Overlay hide harness failed:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.hideAfterRapidReopen, 0, "rapid reopen must cancel the pending hide")
    assert.equal(data.openedAfterRapidReopen, true, "overlay must be open again after rapid reopen")
    assert.ok(data.hideAfterSettle >= 1, "hide must fire once the exit fade settles")
    assert.equal(data.openedFinal, false)
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("real BreakStage under headless Wayland: smooth monotonic progress, breath in sync, prompt resolved, exit fades", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return
  const wl = startHeadlessWayland()
  if (!wl) return
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-break-stage-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "stage-harness.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  id: harness
  Window {
    width: 640; height: 640; visible: true
    Pausey.BreakStage {
      id: stage
      width: 640; height: 640
      opened: true
      breakDurationSeconds: 20
      breakCountedSeconds: 0
      language: "en"
      enableWallpaperBlur: false
      skipPetEntrance: false
    }
  }
  Timer {
    id: sampler
    interval: 100
    repeat: true
    running: true
    property int ticks: 0
    property var samples: []
    property var promptSeen: ""
    property var clockSeen: ""
    property real opacityAfterEnter: -1
    property real opacityAfterExit: -1
    property real smoothAtEnd: -1
    onTriggered: {
      ticks += 1
      var st = stage
      if (ticks === 5) {
        promptSeen = st.restPromptText()
        clockSeen = st.currentTimeText
      }
      if (ticks >= 6 && ticks <= 26)
        samples.push({ p: st.progress, rem: st.displayRemainingSeconds, s: st.smoothElapsedSeconds, b: st.breathPhase })
      if (ticks === 27) opacityAfterEnter = st.stageOpacity
      if (ticks === 28) st.opened = false
      if (ticks === 34) {
        opacityAfterExit = st.stageOpacity
        smoothAtEnd = st.smoothElapsedSeconds
        console.log("PAUSEY_BREAK_STAGE_RESULT=" + JSON.stringify({
          samples: samples, promptSeen: promptSeen, clockSeen: clockSeen,
          opacityAfterEnter: opacityAfterEnter, opacityAfterExit: opacityAfterExit, smoothAtEnd: smoothAtEnd
        }))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const res = spawnSync("timeout", ["15", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: wl.env({ HOME: tmpDir })
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_BREAK_STAGE_RESULT=(\{.*\})/)
    assert.ok(match, `BreakStage harness failed:\n${combined}`)
    assert.ok(!/TypeError|ReferenceError|ERROR:/i.test(combined), `Unexpected QML errors:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.ok(data.samples.length >= 15, `expected many samples, got ${data.samples.length}`)
    for (let i = 1; i < data.samples.length; i++) {
      const d = data.samples[i].p - data.samples[i - 1].p
      assert.ok(d >= -0.0001, `progress must be monotonic (sample ${i}: ${d})`)
      assert.ok(d < 0.03, `progress must be smooth, not stepped (sample ${i} jump ${d})`)
    }
    assert.ok(data.samples[data.samples.length - 1].p > 0.08, "progress must have advanced well past one integer tick")
    for (const s of data.samples) {
      const expectedBreath = 0.5 - 0.5 * Math.cos(2 * Math.PI * s.s / 8)
      assert.ok(Math.abs(s.b - expectedBreath) < 0.02, `breath ${s.b} must track the shared clock (expected ${expectedBreath} at ${s.s}s)`)
    }
    assert.ok(data.samples[0].rem >= 19 && data.samples[0].rem <= 20, `countdown starts at 20, got ${data.samples[0].rem}`)
    assert.ok(!data.promptSeen.startsWith("prompt."), `prompt must resolve to copy, got: ${data.promptSeen}`)
    assert.ok(data.clockSeen.length >= 4, `clock must render, got: ${data.clockSeen}`)
    assert.ok(data.opacityAfterEnter > 0.95, `entrance fade must complete, got ${data.opacityAfterEnter}`)
    assert.ok(data.opacityAfterExit >= 0 && data.opacityAfterExit < 0.05, `exit fade must complete after close, got ${data.opacityAfterExit}`)
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
