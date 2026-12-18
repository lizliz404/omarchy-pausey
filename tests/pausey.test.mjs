import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import vm from "node:vm"
import { spawn, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = path.resolve(__dirname, "..")

function loadQmlJs(entryFile, cache = new Map()) {
  const filename = path.resolve(entryFile)
  if (cache.has(filename)) return cache.get(filename)
  let src = fs.readFileSync(filename, "utf8")
  src = src
    .replace(/^\s*\.pragma\s+library\s*$/gm, "")
    .replace(/^\s*\.import\s+"([^"]+)"\s+as\s+([A-Za-z_$][\w$]*)\s*$/gm, (_, spec, alias) => {
      return `var ${alias} = __require(${JSON.stringify(spec)})`
    })
  const sandbox = {
    module: { exports: {} },
    exports: {},
    __require: (spec) => loadQmlJs(path.join(path.dirname(filename), spec), cache),
    Date, Math, Number, String, Array, Object, JSON, isFinite, parseInt
  }
  vm.runInNewContext(src, sandbox, { filename })
  cache.set(filename, sandbox.module.exports)
  return sandbox.module.exports
}

const Model = loadQmlJs(path.join(PLUGIN_DIR, "PauseyModel.js"))
const Audio = loadQmlJs(path.join(PLUGIN_DIR, "PauseyAudio.js"))

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// Start an isolated headless Wayland compositor so tests can instantiate the real
// Omarchy Ui/KeyboardPanel.qml (a PanelWindow needs a Wayland backend) without touching
// the user's live session.
function startHeadlessWayland() {
  if (spawnSync("which", ["sway"], { encoding: "utf8" }).status !== 0) return null
  if (spawnSync("which", ["quickshell"], { encoding: "utf8" }).status !== 0) return null
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-wl-"))
  const config = path.join(runtimeDir, "sway.conf")
  fs.writeFileSync(config, "output HEADLESS-1 mode 1280x800\n")
  const proc = spawn("sway", ["--config", config], {
    env: {
      ...process.env,
      XDG_RUNTIME_DIR: runtimeDir,
      WLR_BACKENDS: "headless",
      WLR_RENDERER: "pixman",
      WLR_LIBINPUT_NO_DEVICES: "1"
    },
    stdio: "ignore"
  })
  let display = ""
  for (let i = 0; i < 120; i++) {
    sleepMs(50)
    const sock = fs.readdirSync(runtimeDir).find((f) => f.startsWith("wayland-") && !f.endsWith(".lock"))
    if (sock) { display = sock; break }
    if (proc.exitCode !== null) break
  }
  if (!display) {
    try { proc.kill("SIGKILL") } catch {}
    fs.rmSync(runtimeDir, { recursive: true, force: true })
    return null
  }
  // Reuse the live user's PipeWire socket inside the isolated runtime dir so
  // Quickshell's PipeWire service initializes cleanly without its own daemon.
  const realRuntime = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`
  const realPipewire = path.join(realRuntime, "pipewire-0")
  if (fs.existsSync(realPipewire)) {
    try { fs.symlinkSync(realPipewire, path.join(runtimeDir, "pipewire-0")) } catch {}
  }
  return {
    runtimeDir,
    env(extra = {}) {
      const env = {
        ...process.env,
        ...extra,
        XDG_RUNTIME_DIR: runtimeDir,
        WAYLAND_DISPLAY: display,
        QT_QPA_PLATFORM: "wayland"
      }
      return env
    },
    stop() {
      try { proc.kill("SIGTERM") } catch {}
      for (let i = 0; i < 40; i++) {
        if (proc.exitCode !== null) break
        sleepMs(25)
      }
      try { proc.kill("SIGKILL") } catch {}
      fs.rmSync(runtimeDir, { recursive: true, force: true })
    }
  }
}

test("Responsibility modules stay under the 1500-line cap and PauseyModel keeps its facade", () => {
  const sourceFiles = fs.readdirSync(PLUGIN_DIR).filter((f) => /\.(qml|js)$/.test(f))
  for (const file of sourceFiles) {
    const lines = fs.readFileSync(path.join(PLUGIN_DIR, file), "utf8").split("\n").length
    assert.ok(lines <= 1500, `${file} has ${lines} lines, over the 1500-line source cap`)
  }
  const modelSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyModel.js"), "utf8")
  for (const dep of ["PauseyCore.js", "PauseyGuardian.js", "PauseyUsage.js"]) {
    assert.ok(modelSrc.includes(`.import "${dep}"`), `PauseyModel.js must import ${dep}`)
    assert.ok(fs.existsSync(path.join(PLUGIN_DIR, dep)), `${dep} must exist`)
  }
  // Facade still exports the public API used by QML/tests while implementations live in modules.
  assert.equal(typeof Model.tick, "function")
  assert.equal(typeof Model.aggregateRange, "function")
  assert.equal(typeof Model.parseGuardianManifest, "function")
  assert.equal(typeof Model.formatDurationHuman, "function")
})

test("Sleep-gap invariant: sleepGapMs exceeds max tickTimer.interval * 2 and 5000ms ticks advance full 20m cycle", () => {
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const timerMatch = serviceSrc.match(/id:\s*tickTimer[\s\S]*?interval:\s*([^\n]+)/)
  assert.ok(timerMatch, "Service.qml must define tickTimer.interval")
  const intervalNumbers = [...timerMatch[1].matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]))
  assert.ok(intervalNumbers.length >= 2, "tickTimer.interval must specify fine and coarse intervals")
  const maxTickInterval = Math.max(...intervalNumbers)
  assert.ok(
    Model.DEFAULT_SETTINGS.sleepGapMs > maxTickInterval * 2,
    `sleepGapMs (${Model.DEFAULT_SETTINGS.sleepGapMs}) must exceed maxTickInterval * 2 (${maxTickInterval * 2})`
  )

  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  let breakOutcome = null
  // Simulate 240+ ticks at 5000ms each (20 minutes = 1200s)
  for (let i = 1; i <= 250; i++) {
    const res = Model.tick(st, 5, now + i * 5000, 5000, 5000)
    if (res.event === "working") {
      assert.equal(res.persisted, false, "steady 5s work ticks must not trigger disk persistence")
    }
    if (res.event === "break_required") {
      breakOutcome = res
      break
    }
  }
  assert.ok(breakOutcome, "20-minute cycle at 5000ms ticks must reach break_required")
  assert.equal(st.phase, Model.PHASES.BREAK_REQUIRED)
  assert.equal(breakOutcome.persisted, true)

  // Unchanged wake tick (already at 0 workedSeconds) must not force persistence
  const idleSt = Model.createState({ preset: "20-20-20" }, now)
  const wakeRes = Model.tick(idleSt, 5, now + 400000, 400000, 5000)
  assert.equal(wakeRes.event, "woke_from_sleep")
  assert.equal(wakeRes.persisted, false)
})

test("Awake-rest recovery: continuous userIdle >= idlePauseSeconds resets workedSeconds and microBreaksSinceLong on return", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20", idlePauseSeconds: 300 }, now)
  st.workedSeconds = 900
  st.microBreaksSinceLong = 2
  st.breakKind = Model.upcomingBreakKind(st)
  assert.equal(st.breakKind, Model.BREAK_KINDS.LONG)

  // User goes idle for 300s (5s ticks) -> workedSeconds pauses, then resets when user returns
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 60 })
  for (let i = 0; i < 48; i++) {
    const res = Model.tick(st, 5, now + i * 5000, 5000, 5000)
    assert.equal(res.event, "user_idle")
    assert.equal(res.persisted, false)
    assert.equal(st.workedSeconds, 900)
  }
  assert.ok(st.environment.idleSeconds >= 300)

  Model.setEnvironmentSignals(st, { userIdle: false })
  const back = Model.tick(st, 5, now + 250000, 5000, 5000)
  assert.equal(back.event, "idle_reset")
  assert.equal(back.persisted, true)
  assert.equal(st.workedSeconds, 0)
  assert.equal(st.microBreaksSinceLong, 0)
  assert.equal(st.breakKind, Model.BREAK_KINDS.MICRO)
})

test("Stretchly dual-tier rhythm alternates microbreaks and long breaks across presets", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  assert.equal(st.settings.workSeconds, 1200)
  assert.equal(st.settings.microBreakSeconds, 20)
  assert.equal(st.settings.longBreakSeconds, 180)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.MICRO)

  for (let cycle = 0; cycle < 2; cycle++) {
    Model.requireBreak(st, now + cycle * 1000)
    assert.equal(st.breakKind, Model.BREAK_KINDS.MICRO)
    Model.setOverlayState(st, true, 1, 1, now + cycle * 1000)
    for (let s = 0; s < 20; s++) {
      Model.tick(st, 1, now + s * 1000, 1000, 1000)
    }
    assert.equal(st.phase, Model.PHASES.WORKING)
  }
  assert.equal(st.microCompletedToday, 2)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.LONG)

  Model.requireBreak(st, now + 50000)
  assert.equal(st.breakKind, Model.BREAK_KINDS.LONG)
  Model.setOverlayState(st, true, 1, 1, now + 50000)
  for (let s = 0; s < 180; s++) {
    Model.tick(st, 1, now + 50000 + s * 1000, 1000, 1000)
  }
  assert.equal(st.longCompletedToday, 1)
  assert.equal(st.completedToday, 3)
  assert.equal(st.microBreaksSinceLong, 0)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.MICRO)

  Model.applyPreset(st, "deep50", now + 300000)
  assert.equal(st.settings.workSeconds, 3000)
  assert.equal(st.settings.microBreakSeconds, 30)
  assert.equal(st.settings.longBreakSeconds, 300)
})

test("Earned-Rest rule: display off, session lock, sleep jump, and hidden overlay pause counting", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  Model.requireBreak(st, now)
  Model.setOverlayState(st, true, 2, 2, now)

  for (let i = 0; i < 5; i++) Model.tick(st, 1, now + i * 1000, 1000, 1000)
  assert.equal(st.breakCountedSeconds, 5)
  assert.equal(st.phase, Model.PHASES.BREAK_ACTIVE)

  Model.setEnvironmentSignals(st, { displayOn: false })
  let res = Model.tick(st, 1, now + 6000, 1000, 1000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.DISPLAY_OFF)
  assert.equal(st.breakCountedSeconds, 5)

  Model.setEnvironmentSignals(st, { displayOn: true, sessionUnlocked: false })
  res = Model.tick(st, 1, now + 7000, 1000, 1000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.SESSION_LOCKED)
  assert.equal(st.breakCountedSeconds, 5)

  Model.setEnvironmentSignals(st, { sessionUnlocked: true })
  Model.setOverlayState(st, true, 1, 2, now + 8000)
  res = Model.tick(st, 1, now + 8000, 1000, 1000)
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.OVERLAY_HIDDEN)
  assert.equal(st.breakCountedSeconds, 5)

  Model.setOverlayState(st, true, 2, 2, now + 9000)
  res = Model.tick(st, 1, now + 80000, 70000, 1000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.SYSTEM_SLEEPING)
  assert.equal(st.breakCountedSeconds, 5)

  res = Model.tick(st, 1, now + 81000, 1000, 1000)
  assert.equal(st.phase, Model.PHASES.BREAK_ACTIVE)
  assert.equal(st.breakCountedSeconds, 6)
})

test("Fail-safe release protects user from lock-in and never counts as completed break", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  Model.requireBreak(st, now)
  Model.setOverlayState(st, false, 0, 1, now)
  const limit = Model.failSafeTimeoutSeconds(st)
  let outcome = null
  for (let i = 0; i < limit; i++) {
    outcome = Model.tick(st, 1, now + i * 1000, 1000, 1000)
  }
  assert.equal(outcome.event, "safety_released")
  assert.equal(st.phase, Model.PHASES.WORKING)
  assert.equal(st.completedToday, 0)
  assert.equal(st.safetyReleasesToday, 1)
})

test("Restart recovery restores unfinished break and resists malformed state.json payloads", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  Model.requireBreak(st, now)
  Model.setOverlayState(st, true, 1, 1, now)
  for (let i = 0; i < 8; i++) Model.tick(st, 1, now + i * 1000, 1000, 1000)
  const raw = Model.serializeState(st)

  const restored = Model.restoreAfterRestart(raw, {}, now + 30000)
  assert.equal(restored.phase, Model.PHASES.BREAK_REQUIRED)
  assert.equal(restored.breakCountedSeconds, 8)
  assert.equal(restored.completedToday, 0)

  // Malformed payloads must never throw
  for (const bad of ['{"audit":[null]}', "{corrupt json", "null", "[]", '{"settings":null,"workedSeconds":"bad"}']) {
    const recovered = Model.restoreAfterRestart(bad, {}, now)
    assert.equal(recovered.phase, Model.PHASES.WORKING)
    assert.equal(typeof recovered.workedSeconds, "number")
  }
})

test("Gentle vs Strict postpone and Hold-to-Shoo emergency bypass budget", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20", strictMode: false, maxBypassesPerDay: 2 }, now)
  st.workedSeconds = st.settings.workSeconds - 8
  st.phase = Model.PHASES.WARNING
  assert.equal(Model.canPostpone(st), true)

  const p1 = Model.postponeBreak(st, 120, now)
  assert.equal(p1.ok, true)
  assert.equal(st.workedSeconds, st.settings.workSeconds - 120)
  st.phase = Model.PHASES.WARNING
  assert.equal(Model.canPostpone(st), false)

  st.postponeUsedThisCycle = false
  st.settings.strictMode = true
  assert.equal(Model.canPostpone(st), false)
  assert.equal(Model.holdDurationMs(st), 3000)

  Model.requireBreak(st, now)
  assert.equal(Model.emergencyBypass(st, "prod incident", now).ok, true)
  assert.equal(st.completedToday, 0)
  assert.equal(st.bypassesToday, 1)

  Model.requireBreak(st, now + 5000)
  assert.equal(Model.emergencyBypass(st, "prod incident 2", now + 5000).ok, true)
  assert.equal(st.bypassesToday, 2)

  Model.requireBreak(st, now + 10000)
  const third = Model.emergencyBypass(st, "third", now + 10000)
  assert.equal(third.ok, false)
  assert.equal(third.error, "limit_reached")
})

test("Smart Pause defers break during call, post-call grace, DND, fullscreen, and typing", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20", smartPauseEnabled: true }, now)
  st.workedSeconds = st.settings.workSeconds - 1

  Model.setSmartPauseSignals(st, { inCall: true }, now)
  let res = Model.tick(st, 1, now + 1000, 1000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.IN_CALL)

  Model.setSmartPauseSignals(st, { inCall: false }, now + 2000)
  res = Model.tick(st, 1, now + 5000, 1000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.POST_CALL_GRACE)

  Model.setSmartPauseSignals(st, { dndActive: true }, now + 20000)
  res = Model.tick(st, 1, now + 21000, 1000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.DND)

  Model.setSmartPauseSignals(st, { dndActive: false, fullscreenActive: true }, now + 22000)
  res = Model.tick(st, 1, now + 23000, 1000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.FULLSCREEN)

  Model.setSmartPauseSignals(st, { fullscreenActive: false, typingActive: false }, now + 24000)
  res = Model.tick(st, 1, now + 25000, 1000, 1000)
  assert.equal(res.event, "break_required")
})

test("PipeWire capture activity: suspended/video nodes never freeze breaks; dictation ignores tab titles", () => {
  // Quickshell 0.3.2 exports composite PwNodeType masks and PwLinkState values (Active = 4).
  const ACTIVE_STATE = 4
  const SUSPENDED_STATE = 3
  const AUDIO_IN_STREAM = 13 // Audio | Stream | Source
  const AUDIO_OUT_STREAM = 21 // Audio | Stream | Sink
  const VIDEO_SOURCE = 10 // Video | Source

  const activeAudioNode = {
    id: 201,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "RecordStream",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome", "media.name": "Meet call" }
  }
  const suspendedNode = {
    id: 202,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "RecordStream",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome" }
  }
  const activeVideoNode = {
    id: 203,
    isStream: true,
    type: VIDEO_SOURCE,
    name: "OBS Video Capture",
    properties: { "application.name": "OBS Studio", "application.process.binary": "obs" }
  }
  const outputStreamNode = {
    id: 204,
    isStream: true,
    type: AUDIO_OUT_STREAM,
    name: "Google Chrome",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome" }
  }

  // Node presence alone (suspended link or no link) must not count as capture.
  assert.equal(Audio.activeCaptureNodes([], ACTIVE_STATE, AUDIO_IN_STREAM).length, 0)
  assert.equal(
    Audio.activeCaptureNodes([{ state: SUSPENDED_STATE, target: suspendedNode }], ACTIVE_STATE, AUDIO_IN_STREAM).length,
    0,
    "A suspended capture node must not be counted without an Active link"
  )
  // Active audio capture counts; active video capture must not look like a microphone call
  // (its Video|Source type partially overlaps AudioInStream's Source bit but fails the full mask).
  const activeAudio = Audio.activeCaptureNodes([{ state: ACTIVE_STATE, target: activeAudioNode }], ACTIVE_STATE, AUDIO_IN_STREAM)
  assert.equal(activeAudio.length, 1)
  assert.equal(activeAudio[0], activeAudioNode)
  const activeMix = Audio.activeCaptureNodes(
    [
      { state: ACTIVE_STATE, target: activeAudioNode },
      { state: ACTIVE_STATE, target: activeVideoNode },
      { state: ACTIVE_STATE, target: outputStreamNode }
    ],
    ACTIVE_STATE,
    AUDIO_IN_STREAM
  )
  assert.equal(activeMix.length, 1, "Video/output streams must not count as an audio capture stream")
  // Duplicate links to the same capture node collapse into one active node.
  assert.equal(
    Audio.activeCaptureNodes(
      [
        { state: ACTIVE_STATE, target: activeAudioNode },
        { state: ACTIVE_STATE, target: activeAudioNode }
      ],
      ACTIVE_STATE,
      AUDIO_IN_STREAM
    ).length,
    1
  )

  // Browser tab titles (media.name / node.description) must never classify a stream as dictation.
  const browserOnSpeechTab = {
    name: "RecordStream",
    description: "Whisper transcription tutorial - Firefox",
    properties: {
      "application.name": "Firefox",
      "application.process.binary": "firefox",
      "media.name": "Whisper transcription tutorial",
      "node.description": "Dictation web page"
    }
  }
  assert.equal(Audio.isDictationNode(browserOnSpeechTab), false, "Browser media.name/description must not mark dictation")
  assert.equal(Audio.isDictationNode({
    name: "voxtype",
    properties: { "application.name": "voxtype", "application.process.binary": "voxtype", "media.name": "x" }
  }), true)
  assert.equal(Audio.isDictationNode({
    name: "parec",
    properties: { "application.name": "pw-record" }
  }), true)
})

test("Workspace-scoped Hyprland fullscreen, monitor filtering, quiet.json, logind, and sanitization", () => {
  // Disabled and FALLBACK monitors are filtered out
  const disabledOnly = Model.evaluateHyprMonitors([
    { name: "FALLBACK", width: 800, height: 600 },
    { name: "HDMI-1", width: 0, height: 0, lastIpcObject: { disabled: true, dpmsStatus: true } }
  ])
  assert.equal(disabledOnly.expectedScreens, 0)
  assert.equal(disabledOnly.displayOn, false)

  const monOn = Model.evaluateHyprMonitors([
    { name: "eDP-1", width: 1920, height: 1080, lastIpcObject: { dpmsStatus: false } },
    { name: "DP-1", width: 2560, height: 1440, lastIpcObject: { dpmsStatus: true } }
  ])
  assert.equal(monOn.displayOn, true)
  assert.equal(monOn.expectedScreens, 2)

  // Workspace-scoped fullscreen: fullscreen on inactive workspace 3 must NOT trigger
  const monitors = [{ name: "eDP-1", activeWorkspace: { id: 1, name: "1" }, lastIpcObject: { disabled: false } }]
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 3, name: "3" }, lastIpcObject: { fullscreen: 2 } }], monitors),
    false
  )
  // Fullscreen on active workspace 1 DOES trigger
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 2 } }], monitors),
    true
  )
  // Maximized (fullscreen=1) on active workspace does NOT trigger
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 1 } }], monitors),
    false
  )
  // Special workspace overrides regular workspace visibility
  const specialMonitors = [{
    name: "eDP-1",
    activeWorkspace: { id: 1, name: "1" },
    lastIpcObject: { disabled: false, specialWorkspace: { id: -99, name: "special:term" } }
  }]
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 2 } }], specialMonitors),
    false
  )
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: -99, name: "special:term" }, lastIpcObject: { fullscreen: 2 } }], specialMonitors),
    true
  )

  assert.equal(Model.parseQuietJson('{"dnd": true}'), true)
  assert.equal(Model.parseQuietJson('{"dnd": false}'), false)
  assert.equal(Model.parseQuietJson("not json"), false)

  assert.deepEqual(
    { ...Model.parseLogindMonitorLine("member=PrepareForSleep (true,)") },
    { type: "sleep", sleeping: true }
  )
  assert.deepEqual(
    { ...Model.parseLogindMonitorLine("{'LockedHint': <true>}") },
    { type: "lock", locked: true }
  )

  const cleaned = Model.sanitizeText('<img src="https://evil.invalid/x"> <b>Break & Rest</b>\n\tnow', 80)
  assert.ok(!cleaned.includes("<"))
  assert.ok(!cleaned.includes(">"))
  assert.ok(!cleaned.includes("\n"))
})

test("Static safety, Overlay non-break/Window.active invariants, Omarchy UI kit usage, and i18n parity", () => {
  const qmlFiles = ["Service.qml", "Overlay.qml", "BreakStage.qml", "BarWidget.qml", "Panel.qml", "SegmentedBar.qml", "ScreenTimeChart.qml", "GuardianPet.qml", "ProceduralGuardian.qml", "PauseyMark.qml", "PauseyI18n.qml", "PlainText.qml"]
  for (const file of qmlFiles) {
    const content = fs.readFileSync(path.join(PLUGIN_DIR, file), "utf8")
    assert.ok(!/\b(?:bash|sh)\s+-l?c\b/.test(content), `${file} must not invoke bash/sh -c`)
    assert.ok(!/"hyprctl"/.test(content), `${file} must not fork hyprctl`)
    assert.ok(!/"loginctl"/.test(content), `${file} must not fork loginctl`)
    assert.ok(!/"wpctl"/.test(content), `${file} must not fork wpctl`)
    if (file !== "PlainText.qml") {
      assert.ok(!/^\s*Text\s*\{/m.test(content), `${file} must use PlainText instead of raw Text (no AutoText)`)
    }
    for (const forbidden of ["failSafeRemaining", "ignoredBreakSeconds", "displayVerified", "lockVerified", "Unverified"]) {
      if (file !== "Service.qml") {
        assert.ok(!content.includes(forbidden), `${file} must not expose internal debug identifier ${forbidden}`)
      }
    }
  }

  // Overlay multi-monitor, exit-fade, and Window.active invariants
  const overlaySrc = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  assert.ok(overlaySrc.includes("WlrKeyboardFocus.Exclusive"), "Overlay must use WlrKeyboardFocus.Exclusive for active breaks")
  assert.ok(overlaySrc.includes("root.opened && panel.visible"), "Overlay must drop Exclusive keyboardFocus immediately when !root.opened")
  assert.ok(overlaySrc.includes("enabled: root.opened && root.mode === \"break\""), "Overlay break MouseArea must disable during exit fade so clicks are never swallowed")
  assert.ok(overlaySrc.includes("Hyprland.focusedMonitor"), "Overlay must prefer focusedMonitor instead of Quickshell.screens[0]")
  assert.ok(!overlaySrc.includes("Quickshell.screens[0]"), "Overlay must never hardcode Quickshell.screens[0]")
  assert.ok(overlaySrc.includes('root.barPos !== "bottom"') && overlaySrc.includes("Style.gapsOut"), "Overlay must anchor Peek top-right under the bar")
  assert.ok(overlaySrc.includes("peekAlive || breakAlive"), "Overlay must keep PanelWindow.visible alive during exit opacity fade")
  assert.ok(overlaySrc.includes("breakStageLoader") && overlaySrc.includes("active: panel.breakStageMounted"), "Overlay must mount BreakStage lazily via Loader so 0 wallpaper/Canvas FBOs sit in idle RAM")
  assert.ok(!overlaySrc.includes("Util.alpha(Commons.Color.popups.background"), "Overlay must honor host popups.background alpha without hardcoding opacity")
  assert.ok(!overlaySrc.includes("Commons.Color.muted"), "Overlay Peek must derive subtitle from popups.text instead of low-contrast Commons.Color.muted")
  assert.ok(overlaySrc.includes("id: fillHoldAnim") && overlaySrc.includes("id: retractHoldAnim"), "Overlay must drive Hold-to-Shoo smoothly via NumberAnimation (not 25fps Timer)")
  // Window.active must only live inside Item (keyCatcher), never directly under PanelWindow
  const panelHeaderSection = overlaySrc.slice(overlaySrc.indexOf("PanelWindow {"), overlaySrc.indexOf("id: keyCatcher"))
  assert.ok(!panelHeaderSection.includes("Window.active"), "Window.active must not be attached directly to PanelWindow")

  // Service.qml accuracy, non-clamped IdleMonitor, PipeWire mediaPlaying, logindMonitor declarative binding, & app icons
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(serviceSrc.includes("pipewireStreams") && serviceSrc.includes("PwObjectTracker"), "Service must track PipeWire stream nodes and links via PwObjectTracker")
  assert.ok(serviceSrc.includes("mediaPlaying"), "Service must detect active PipeWire playback streams")
  assert.ok(!/IdleMonitor\s*\{[\s\S]*?id:\s*idleMonitor[\s\S]*?Math\.min\(60/.test(serviceSrc), "Service must NOT clamp IdleMonitor timeout to 60s")
  assert.ok(serviceSrc.includes("retimeIdleMonitor()") && serviceSrc.includes("idleMonitorRearmTimer"), "Service must use safe enabled-pulse retimeIdleMonitor")
  assert.ok(serviceSrc.includes("running: root.stateReady && root.inBreak && !root.logindDisabled && !logindRearmTimer.running"), "logindMonitor must preserve declarative running binding with failure circuit-breaker")
  assert.ok(!/logindMonitor\.running\s*=\s*true/.test(serviceSrc), "Service must never overwrite logindMonitor.running imperatively")
  assert.ok(serviceSrc.includes("flushActiveAppSegment()"), "Service must flush active app usage on window focus switch")
  assert.ok(serviceSrc.includes("Quickshell.iconPath"), "Service must resolve native desktop icons in-process via Quickshell.iconPath")
  assert.ok(!serviceSrc.includes("shell.sessionLocked") && !serviceSrc.includes("shellSessionLock"), "Service must not read shell.sessionLocked (third-party service facades never bind it); use logind/lockVerify paths")
  assert.ok(!/IdleMonitor\s*\{[\s\S]*?id:\s*idleMonitor[\s\S]*?respectInhibitors:\s*true/.test(serviceSrc), "idleMonitor must ignore third-party idle inhibitors so idle/sleep rest still engages")
  assert.ok(!serviceSrc.includes('serviceFor("omarchy.idle")'), "Service doctor must not probe first-party omarchy.idle via third-party serviceFor")
  assert.ok(!serviceSrc.includes('"application-x-executable"'), "resolveAppIcon should let Panel fall back cleanly to monochrome glyph instead of generic executable icon")
  assert.ok(serviceSrc.includes("try {"), "Service must guard stateFile.onLoaded parsing")

  // Panel.qml uses Omarchy-native kit, equal-width SegmentedBar, ScreenTimeChart (1D/7D/30D), zero double-alpha Buttons, and closed-panel animation gating
  const panelSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  for (const nativeComp of ["KeyboardPanel", "PanelKeyCatcher", "PanelSeparator", "SegmentedBar", "ScreenTimeChart", "ToggleSwitch", "PanelActionButton", "PauseyMark"]) {
    assert.ok(panelSrc.includes(nativeComp), `Panel.qml must use component ${nativeComp}`)
  }
  assert.ok(panelSrc.includes("ScrollBar.vertical.policy: ScrollBar.AlwaysOff"), "Panel.qml must hide inner vertical scrollbar")
  assert.ok(panelSrc.includes("modelData.iconSource"), "Panel.qml Top Apps must render iconSource")
  assert.ok(panelSrc.includes("active: root.isVisualActive"), "Panel.qml must pause GuardianPet and PauseyMark animations when closed")
  assert.ok(!panelSrc.includes("guardianGlyph"), "Panel.qml header must use PauseyMark instead of pet glyph")
  assert.ok(!panelSrc.includes("background: Commons.Color.popups.background"), "Panel.qml buttons must stay transparent to avoid double-alpha on translucent themes")
  assert.ok(!panelSrc.includes("clearUsage"), "Panel.qml Settings must not carry Clear today clutter")
  assert.ok(!/^\s*(?:readonly\s+)?property\s+\w+\s+opened\b/m.test(panelSrc), "Panel.qml must inherit `opened` from qs.Ui.Panel instead of declaring its own")
  assert.ok(panelSrc.includes("manageIpc: false"), "Panel.qml must set manageIpc: false since Service.qml owns ShellIpc")
  const audioSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyAudio.js"), "utf8")
  const audioCode = audioSrc.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")
  assert.ok(serviceSrc.includes("PauseyAudio.activeCaptureNodes") && serviceSrc.includes("activeCaptureStreams"), "Service.qml must gate capture on Active PipeWire links via PauseyAudio")
  assert.ok(serviceSrc.includes("Pipewire.links") && /PwObjectTracker\s*\{[\s\S]*?root\.pipewireLinks/.test(serviceSrc), "Service must track Pipewire.links so PwLink.state becomes Active")
  assert.ok(!serviceSrc.includes("linkGroups"), "Service must not trust PwLinkGroup.state (always unlinked in Quickshell 0.3.2)")
  assert.ok(serviceSrc.includes("PauseyAudio.isDictationNode"), "Service.qml must separate dictation capture streams from calls")
  assert.ok(!/media\.name/.test(audioCode) && !/node\.description/.test(audioCode), "Dictation classifier must ignore browser tab titles in media.name/node.description")

  // BarWidget.qml & PauseyMark.qml: living state-reactive Canvas mark (no MultiEffect shader blanking)
  const barWidgetSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  const barWidgetCode = barWidgetSrc.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")
  assert.ok(barWidgetSrc.includes("PauseyMark") && barWidgetSrc.includes("mood: root.markMood"), "BarWidget.qml must render state-reactive PauseyMark")
  assert.ok(!barWidgetSrc.includes("guardianGlyph"), "BarWidget.qml must decouple brand mark from guardianGlyph")
  assert.ok(!barWidgetSrc.includes("syncFromService"), "BarWidget.qml must bind directly to Service published properties instead of manually mirroring modelState")
  assert.ok(barWidgetSrc.includes("active: !root.isPreview && root.panelRequested"), "BarWidget must lazy-load Panel.qml on first open")
  assert.ok(barWidgetSrc.includes("acceptsUnderFullscreen"), "BarWidget.qml must opt in to host underFullscreen injection (plugin bar apis never carry it)")
  assert.ok(!/bar\.underFullscreen/.test(barWidgetSrc), "BarWidget.qml must read root.underFullscreen, never bar.underFullscreen")
  assert.ok(barWidgetCode.includes("QsWindow") && !barWidgetCode.includes("bar.screen") && !barWidgetCode.includes("isPrimaryScreen") && !barWidgetCode.includes("focusedScreenName"), "isTargetBarForIpc must resolve the widget's own window screen (PluginBarApi has no screen/isPrimaryScreen)")
  const markSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyMark.qml"), "utf8")
  assert.ok(markSrc.includes("Canvas") && markSrc.includes("property string mood") && markSrc.includes("property bool active") && !markSrc.includes("MultiEffect"), "PauseyMark.qml must use pure Canvas with state-reactive mood, active gate, and no MultiEffect")

  // BreakStage.qml GPU halo scaling, armed entrance fade, GPU hold-to-shoo scale, & reduceMotion support
  const stageSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BreakStage.qml"), "utf8")
  assert.ok(stageSrc.includes("stageOpacity") && stageSrc.includes("entranceArmed"), "BreakStage.qml must arm entrance fade on mount so lazy Loader triggers 0->1 fade")
  assert.ok(!stageSrc.includes("width: ringContainer.width * (0.86"), "BreakStage breathing halo must animate scale, never width/height")
  assert.ok(stageSrc.includes("xScale:") && !stageSrc.includes("Math.round((parent.width - 2) * stage.holdProgress)"), "BreakStage ShooHoldPill must animate GPU Scale, never layout width")
  assert.ok(stageSrc.includes("stage.isPrimary && stage.opened && !stage.isPaused"), "BreakStage breathing animation must run on primary monitor only")
  assert.ok(stageSrc.includes("scale: Style.reduceMotion ?"), "BreakStage must honor Style.reduceMotion")

  // ScreenTimeChart.qml tooltip surface + continuous hover scrub
  const chartSrc = fs.readFileSync(path.join(PLUGIN_DIR, "ScreenTimeChart.qml"), "utf8")
  assert.ok(chartSrc.includes("Commons.Color.tooltip.background"), "ScreenTimeChart hoverTip must use tooltip.background to avoid double-alpha on translucent popups")
  assert.ok(chartSrc.includes("onEffectiveSpacingScaleChanged"), "ScreenTimeChart gridCanvas must repaint on live spacing scale changes")

  // Verify ToplevelManager / DesktopEntries usage tracking in Service.qml uses try/catch and never accesses window title
  assert.ok(serviceSrc.includes("ToplevelManager.activeToplevel"), "Service must read ToplevelManager.activeToplevel")
  assert.ok(serviceSrc.includes("DesktopEntries.heuristicLookup"), "Service must resolve app names via DesktopEntries.heuristicLookup")
  assert.ok(!/activeToplevel\.title/.test(serviceSrc), "Service must never read/store window titles for usage tracking")

  // Host shell.qml (`panelLoader.onLoaded`) injects `item.service = shell.serviceFor(...)`; never declare `service` readonly!
  const overlaySrcCheck = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  const barSrcCheck = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  assert.ok(!/readonly\s+property\s+var\s+service\b/.test(overlaySrcCheck), "Overlay.qml must keep `service` writable for shell.qml panelLoader injection")
  assert.ok(!/readonly\s+property\s+var\s+service\b/.test(barSrcCheck), "BarWidget.qml must keep `service` writable for host injection")

  // i18n key parity, placeholder parity, and zero dead/missing keys across all catalogs
  const i18nFiles = fs.readdirSync(path.join(PLUGIN_DIR, "i18n")).filter((f) => f.endsWith(".json")).sort()
  assert.deepEqual(i18nFiles, ["en.json", "zh-CN.json"])
  const enObj = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
  const enKeys = Object.keys(enObj).sort()
  const extractPlaceholders = (val) => {
    const str = typeof val === "string" ? val : Object.values(val).join(" ")
    return [...new Set([...str.matchAll(/%\d+/g)].map((m) => m[0]))].sort()
  }
  for (const locFile of i18nFiles) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, "i18n", locFile), "utf8")
    const obj = JSON.parse(raw)
    assert.deepEqual(Object.keys(obj).sort(), enKeys, `${locFile} keys must match en.json`)
    for (const k of enKeys) {
      assert.deepEqual(extractPlaceholders(obj[k]), extractPlaceholders(enObj[k]), `${locFile} placeholder mismatch on key ${k}`)
    }
    if (locFile !== "en.json") {
      assert.ok(!raw.includes("Stretchly"), `${locFile} must not expose raw Stretchly string`)
    }
    for (const jargon of ["Unverified", "ignoredBreak", "failSafe", "未验证", "fail-safe"]) {
      assert.ok(!raw.includes(jargon), `${locFile} must not contain debug jargon: ${jargon}`)
    }
  }
  const allCode = qmlFiles.concat(["PauseyModel.js"]).map((f) => fs.readFileSync(path.join(PLUGIN_DIR, f), "utf8")).join("\n")
  const usedKeys = new Set([...allCode.matchAll(/strings\.tn?\(\s*"([^"]+)"/g)].map((m) => m[1]))
  for (const used of usedKeys) {
    assert.ok(Object.prototype.hasOwnProperty.call(enObj, used), `Missing i18n key in en.json: ${used}`)
  }
  for (const k of enKeys) {
    if (k.startsWith("prompt.micro.") || k.startsWith("prompt.long.")) continue
    assert.ok(usedKeys.has(k), `Unused dead i18n key in en.json: ${k}`)
  }

  // Verify animated resting & walking pet WebP assets
  for (const petAsset of ["assets/pet-cat.webp", "assets/pet-corgi.webp"]) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, petAsset))
    assert.ok(raw.subarray(0, 4).toString("ascii") === "RIFF", `${petAsset} must be RIFF/WebP`)
    assert.ok(raw.includes(Buffer.from("ANIM")), `${petAsset} must contain WebP ANIM chunk`)
    assert.ok(raw.toString("latin1").split("ANMF").length - 1 >= 2, `${petAsset} must contain multiple WebP ANMF frames`)
  }
  // Built-in walk poses are intentionally static single-frame WebP (the stride animation is transform-based).
  for (const [walkAsset, expectedW, expectedH] of [["assets/pet-cat-walk.webp", 820, 640], ["assets/pet-corgi-walk.webp", 680, 616]]) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, walkAsset))
    assert.ok(raw.subarray(0, 4).toString("ascii") === "RIFF" && raw.subarray(8, 16).toString("ascii") === "WEBPVP8X", `${walkAsset} must be a valid extended WebP`)
    const w = 1 + (raw[24] | (raw[25] << 8) | (raw[26] << 16))
    const h = 1 + (raw[27] | (raw[28] << 8) | (raw[29] << 16))
    assert.equal(w, expectedW, `${walkAsset} width mismatch`)
    assert.equal(h, expectedH, `${walkAsset} height mismatch`)
    assert.ok(!raw.includes(Buffer.from("ANMF")), `${walkAsset} is documented as a static walk pose`)
  }
  const petQml = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianPet.qml"), "utf8")
  assert.ok(petQml.includes("AnimatedImage"), "GuardianPet must use AnimatedImage")
  assert.ok(petQml.includes("walkImageUrl"), "GuardianPet must wire walking entrance sprite")
  assert.ok(petQml.includes("Style.reduceMotion"), "GuardianPet must respect Style.reduceMotion")
  assert.ok(petQml.includes("playing:"), "GuardianPet must bind playing state for pause/reduceMotion")
  assert.ok((petQml.match(/sourceSize:/g) || []).length >= 3, "GuardianPet must decode animated/custom sprites downscaled via sourceSize")
  assert.ok(petQml.includes("Util.fileUrl"), "GuardianPet must URL-encode custom pet paths via Util.fileUrl")
})

test("Digital Wellbeing usage tracking: 5000ms ticks, hourly/app caps, zero idle/break leak, rollover, and clearUsage", () => {
  // Use local 10:00 AM timestamp
  const baseDate = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ preset: "20-20-20", usageTrackingEnabled: true }, baseDate)
  const hour10 = new Date(baseDate).getHours()

  // 12 ticks of 5000ms = 60s active in ghostty + 60s in firefox (with unsafe title-like chars sanitized!)
  for (let i = 1; i <= 12; i++) {
    Model.tick(st, 5, baseDate + i * 5000, 5000, 5000, "com.mitchellh.ghostty")
  }
  for (let i = 13; i <= 24; i++) {
    Model.tick(st, 5, baseDate + i * 5000, 5000, 5000, "firefox<script>")
  }
  assert.equal(st.usage.totalActiveSeconds, 120)
  assert.equal(st.usage.currentStreakSeconds, 120)
  assert.equal(st.usage.longestStreakSeconds, 120)
  assert.equal(st.usage.trackingSinceMs, baseDate + 5000)
  assert.equal(st.usage.hourlyActiveSeconds[hour10], 120)
  assert.equal(st.usage.appSeconds["com.mitchellh.ghostty"], 60)
  assert.equal(st.usage.appSeconds["firefoxscript"], 60)

  // Idle and disabled tracking MUST NOT accumulate usage, while standby DOES track active screen time
  Model.setEnvironmentSignals(st, { userIdle: true })
  Model.tick(st, 5, baseDate + 130000, 5000, 5000, "com.mitchellh.ghostty")
  Model.setEnvironmentSignals(st, { userIdle: false })
  st.environment.idleSeconds = 0
  Model.setStandby(st, true, baseDate + 135000)
  Model.tick(st, 5, baseDate + 140000, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 125, "standby must still track screen time when user is active and tracking is enabled")
  assert.equal(st.workedSeconds, 120, "standby must NOT advance break countdown")
  Model.setStandby(st, false, baseDate + 145000)
  assert.equal(st.usage.totalActiveSeconds, 125)

  // Disable tracking -> no new accumulation
  st.settings.usageTrackingEnabled = false
  Model.tick(st, 5, baseDate + 150000, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 125)
  st.settings.usageTrackingEnabled = true

  // Complete a break -> increments hourlyBreaks[hour] and resets currentStreakSeconds (while keeping longestStreakSeconds!)
  const brkTime = baseDate + 160000
  Model.requireBreak(st, brkTime)
  Model.setOverlayState(st, true, 1, 1, brkTime)
  for (let s = 1; s <= 20; s++) {
    Model.tick(st, 1, brkTime + s * 1000, 1000, 1000, "com.mitchellh.ghostty")
  }
  assert.equal(st.usage.hourlyBreaks[hour10], 1)
  assert.equal(st.usage.currentStreakSeconds, 0)
  assert.equal(st.usage.longestStreakSeconds, 125)

  // App cap at 32 distinct apps (33rd+ folds into "other")
  for (let a = 1; a <= 35; a++) {
    Model.recordActiveUsage(st, 10, baseDate + 200000 + a * 1000, `app-${a}`)
  }
  const nonOtherKeys = Object.keys(st.usage.appSeconds).filter((k) => k !== "other")
  assert.equal(nonOtherKeys.length, 32)
  assert.ok(st.usage.appSeconds.other > 0)

  const top = Model.computeTopApps(st.usage.appSeconds, 4)
  assert.equal(top.length, 5) // top 4 + other
  assert.equal(top[4].appId, "other")
  const pctSum = top.reduce((acc, item) => acc + item.pct, 0)
  assert.ok(Math.abs(pctSum - 1) < 1e-9, `Top Apps pct must sum to 1.0, got ${pctSum}`)
  assert.ok(top[0].pct < 1 && top[0].pct > 0, "Top App pct must be total-relative, not 100% when other apps exist")
  assert.equal(top[0].share, top[0].pct, "Top Apps bar fill must match honest total percentage (no 100% bar next to 43%)")

  // Normal 2-app distribution: honest share === pct (75% / 25%)
  const twoApps = Model.computeTopApps({ "google-chrome": 300, "paseo": 100 }, 4)
  assert.ok(Math.abs(twoApps[0].pct - 0.75) < 1e-9)
  assert.equal(twoApps[0].share, twoApps[0].pct)
  assert.ok(Math.abs(twoApps[1].pct - 0.25) < 1e-9)
  assert.equal(twoApps[1].share, twoApps[1].pct)

  // Malformed usage payload in state.json never throws
  const malformed = JSON.stringify({
    dayKey: Model.localDayKey(baseDate),
    usage: {
      totalActiveSeconds: "bad",
      hourlyActiveSeconds: [99999, -5],
      hourlyBreaks: "not-array",
      appSeconds: ["bad"]
    }
  })
  const restored = Model.restoreAfterRestart(malformed, {}, baseDate + 300000)
  assert.equal(restored.usage.hourlyActiveSeconds.length, 24)
  assert.equal(restored.usage.hourlyActiveSeconds[0], 3600)
  assert.equal(restored.usage.hourlyActiveSeconds[1], 0)
  assert.equal(restored.usage.hourlyBreaks.length, 24)

  // Midnight rollover resets usage & trackingSinceMs automatically
  const nextDay = new Date(2026, 5, 16, 8, 0, 0, 0).getTime()
  Model.tick(st, 5, nextDay, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 5)
  assert.equal(st.usage.hourlyBreaks[hour10], 0)
  assert.equal(st.usage.trackingSinceMs, nextDay)

  // clearUsage resets everything cleanly including trackingSinceMs
  Model.clearUsage(st, nextDay + 5000)
  assert.equal(st.usage.totalActiveSeconds, 0)
  assert.equal(st.usage.trackingSinceMs, 0)
  assert.deepEqual(Object.keys(st.usage.appSeconds), [])
})

test("Qt6 QML reactivity regression: Service never uses same-ref modelState no-op and publishes workedSeconds, usage, topApps, and inBreak reactively", () => {
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(
    !/root\.modelState\s*=\s*root\.modelState/.test(serviceSrc),
    "Service.qml must NEVER rely on `root.modelState = root.modelState` (Qt 6 QML no-op that freezes all downstream bindings)"
  )
  assert.ok(serviceSrc.includes("syncPublishedProperties()"), "Service.qml must explicitly publish scalar/array properties")

  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-react-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const bgDir = path.join(tmpDir, ".local/state/omarchy/current")
    fs.mkdirSync(bgDir, { recursive: true })
    fs.writeFileSync(path.join(bgDir, "background"), fs.readFileSync(path.join(PLUGIN_DIR, "preview.png")))
    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import Quickshell
import "${pluginUrl}" as Pausey
import "${pluginUrl}/PauseyModel.js" as Model

ShellRoot {
  id: harness
  property int boundWorked: svc.workedSeconds
  property int boundActive: svc.totalActiveSeconds
  property bool boundInBreak: svc.inBreak
  property int boundTopAppsLen: svc.topApps ? svc.topApps.length : 0
  property var summonedModes: []
  property int dismissCount: 0

  QtObject {
    id: fakeShell
    property bool sessionLocked: false
    property var bar: ({ position: "top", barHidden: false, fontFamily: "monospace" })
    function serviceFor(id) { return svc }
    function summon(id, payloadJson) {
      var p = JSON.parse(payloadJson || "{}")
      var list = harness.summonedModes.slice()
      list.push({ mode: p.mode, inBreakAtSummon: svc.inBreak, phaseAtSummon: svc.phase })
      harness.summonedModes = list
      return true
    }
    function hide(id) { return true }
  }

  Pausey.Service {
    id: svc
    shell: fakeShell
    onDismissBarPanels: harness.dismissCount += 1
  }

  Timer {
    interval: 150
    running: true
    repeat: false
    onTriggered: {
      var t0 = Date.now()
      svc.modelState = Model.createState({ preset: "20-20-20", usageTrackingEnabled: true }, t0)
      svc.publishState(false)
      Model.tick(svc.modelState, 5, t0 + 5000, 5000, 5000, "com.mitchellh.ghostty")
      svc.publishState(false)
      var beforeTickClock = svc.lastTickWallMs
      var beforeUsageClock = svc.lastUsageWallMs
      var beforeRemainder = svc.usageRemainderMs
      var patchRes = svc.applyConfigPatch({ language: "zh-CN" })
      var clocksPreserved = svc.lastTickWallMs === beforeTickClock
        && svc.lastUsageWallMs === beforeUsageClock
        && svc.usageRemainderMs === beforeRemainder
      var doc = svc.buildDoctorPayload()
      var deadLockCap = Object.prototype.hasOwnProperty.call(doc.capabilities, "shellSessionLockAvailable")
      var afterTick = {
        worked: harness.boundWorked,
        active: harness.boundActive,
        inBreak: harness.boundInBreak,
        topAppsLen: harness.boundTopAppsLen,
        trackingSinceMs: svc.trackingSinceMs,
        hasIconField: svc.topApps && svc.topApps.length > 0 && ("iconSource" in svc.topApps[0]),
        hourlySum: svc.hourlyActiveSeconds.reduce(function(a, b) { return a + b }, 0),
        clocksPreserved: clocksPreserved,
        patchChanged: patchRes.changed === true,
        deadLockCap: deadLockCap
      }
      svc.triggerBreakNow("micro")
      var afterBreak = {
        inBreak: harness.boundInBreak,
        phase: svc.phase,
        summoned: harness.summonedModes,
        dismissCount: harness.dismissCount
      }
      console.log("PAUSEY_QS_RESULT=" + JSON.stringify({ afterTick: afterTick, afterBreak: afterBreak }))
      Qt.quit()
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const env = { ...process.env, HOME: tmpDir, QT_QPA_PLATFORM: "offscreen" }
    delete env.WAYLAND_DISPLAY
    const res = spawnSync(
      "timeout",
      ["5", "quickshell", "-p", harnessPath],
      { encoding: "utf8", env }
    )
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_QS_RESULT=(\{.*\})/)
    assert.ok(match, `Quickshell reactivity harness failed to produce result:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.afterTick.worked, 5, "bound svc.workedSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.active, 5, "bound svc.totalActiveSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.hourlySum, 5, "svc.hourlyActiveSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.topAppsLen, 1, "bound svc.topApps must update reactively in Qt 6")
    assert.ok(data.afterTick.trackingSinceMs > 0, "svc.trackingSinceMs must update reactively in Qt 6")
    assert.equal(data.afterTick.hasIconField, true, "svc.topApps items must expose iconSource")
    assert.equal(data.afterTick.patchChanged, true, "applyConfigPatch({language}) must report changed")
    assert.equal(data.afterTick.clocksPreserved, true, "applyConfigPatch must never reset tick/usage clocks (frequent patches would freeze the work clock)")
    assert.equal(data.afterTick.deadLockCap, false, "doctor must not advertise unbound shell.sessionLocked capability")
    assert.equal(data.afterTick.inBreak, false)
    assert.equal(data.afterBreak.inBreak, true, "bound svc.inBreak must flip to true reactively in Qt 6")
    assert.equal(data.afterBreak.phase, "break_required")
    assert.equal(data.afterBreak.summoned.length, 1, "triggerBreakNow must summon overlay")
    assert.equal(data.afterBreak.summoned[0].inBreakAtSummon, true, "svc.inBreak MUST already be true when Overlay.open() runs")
    assert.equal(data.afterBreak.dismissCount, 1)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("Open-source repo hygiene, asset reachability, README IPC parity, storefront bounds, and offscreen QML component smoke", () => {
  // 1. No internal harness files or symlinks inside the plugin tree
  assert.ok(!fs.existsSync(path.join(PLUGIN_DIR, "paseo.json")), "Internal paseo.json must not be shipped in the public plugin repo")
  const walkNoSymlinks = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === ".git") continue
      const full = path.join(dir, ent.name)
      assert.ok(!fs.lstatSync(full).isSymbolicLink(), `Marketplace forbids symlinks: ${full}`)
      if (ent.isDirectory()) walkNoSymlinks(full)
    }
  }
  walkNoSymlinks(PLUGIN_DIR)

  // 2. Every file in assets/ must be referenced by runtime QML/JS
  const runtimeSrc = fs.readdirSync(PLUGIN_DIR)
    .filter((f) => f.endsWith(".qml") || f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(PLUGIN_DIR, f), "utf8"))
    .join("\n")
  for (const asset of fs.readdirSync(path.join(PLUGIN_DIR, "assets"))) {
    assert.ok(runtimeSrc.includes(asset), `Unreferenced asset in assets/: ${asset}`)
  }

  // 3. Minimal Agent-First IPC budget (<= 7 commands, near Omarchy median of 6) + exact arity & README parity
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const ipcBlock = serviceSrc.slice(serviceSrc.indexOf("ShellIpc {"))
  const ipcMethods = [...ipcBlock.matchAll(/function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/g)].map((m) => ({
    name: m[1],
    arity: m[2].trim() === "" ? 0 : m[2].split(",").length
  }))
  const ipcNames = ipcMethods.map((m) => m.name)
  const readmeSrc = fs.readFileSync(path.join(PLUGIN_DIR, "README.md"), "utf8")
  const contract = Model.buildDescribeContract("1.5.0")
  assert.ok(ipcNames.length >= 6 && ipcNames.length <= 7, `Keep ShellIpc razor-lean (6..7 commands), got ${ipcNames.length}: ${ipcNames.join(", ")}`)
  assert.deepEqual(Object.keys(contract.commands).sort(), [...ipcNames].sort(), "describe() commands must match ShellIpc 1:1")
  assert.ok(contract.arityNote && contract.booleanWireFormat && Array.isArray(contract.errorCodes) && Array.isArray(contract.doctorWarningCodes))
  assert.ok(Object.prototype.hasOwnProperty.call(contract.settableKeys, "usageTrackingEnabled"), "describe().settableKeys must honestly expose usageTrackingEnabled")
  for (const m of ipcMethods) {
    const spec = contract.commands[m.name]
    assert.equal(spec.arity, m.arity, `describe().commands.${m.name}.arity (${spec.arity}) must match ShellIpc signature (${m.arity})`)
    assert.ok(Array.isArray(spec.examples) && spec.examples.length >= 1, `describe().commands.${m.name} must include runnable examples`)
    assert.ok(readmeSrc.includes(`io.github.lizliz404.pausey ${m.name}`), `README.md is missing ShellIpc command: ${m.name}`)
  }

  // 4. Storefront preview.png & preview.gif header, dimension, and size caps
  const pngBuf = fs.readFileSync(path.join(PLUGIN_DIR, "preview.png"))
  assert.equal(pngBuf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "preview.png must be a valid PNG")
  const pngW = pngBuf.readUInt32BE(16)
  const pngH = pngBuf.readUInt32BE(20)
  assert.ok(pngW > 0 && pngW <= 1600 && pngH > 0 && pngH <= 900, `preview.png dimensions out of bounds: ${pngW}x${pngH}`)
  assert.ok(pngBuf.length <= 1024 * 1024, `preview.png exceeds 1 MiB cap (${pngBuf.length} B)`)

  const gifBuf = fs.readFileSync(path.join(PLUGIN_DIR, "preview.gif"))
  assert.equal(gifBuf.subarray(0, 6).toString("ascii"), "GIF89a", "preview.gif must be a valid GIF89a")
  const gifW = gifBuf.readUInt16LE(6)
  const gifH = gifBuf.readUInt16LE(8)
  assert.ok(gifW > 0 && gifW <= 960 && gifH > 0 && gifH <= 540, `preview.gif dimensions out of bounds: ${gifW}x${gifH}`)
  assert.ok(gifBuf.length <= 4 * 1024 * 1024, `preview.gif exceeds 4 MiB cap (${gifBuf.length} B)`)

  // 5. Run `omarchy plugin validate` when omarchy CLI is available
  if (spawnSync("which", ["omarchy"], { encoding: "utf8" }).status === 0) {
    const val = spawnSync("omarchy", ["plugin", "validate", PLUGIN_DIR], { encoding: "utf8" })
    assert.equal(val.status, 0, `omarchy plugin validate failed:\n${val.stdout}\n${val.stderr}`)
  }

  // 6. Real Qt 6 QML host contract under an isolated headless Wayland compositor:
  // real Omarchy Ui/KeyboardPanel (no fake), real BarWidget -> Panel injection,
  // real Overlay coverage, and BreakStage/GuardianPet/PauseyMark rendering.
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return
  const wl = startHeadlessWayland()
  if (!wl) return
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-ui-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  id: harness
  property int summonCount: 0
  property int hideCount: 0
  property var summonedModes: []

  QtObject {
    id: fakeShell
    property bool sessionLocked: false
    property var bar: ({ position: "top", barHidden: false, fontFamily: "monospace" })
    function serviceFor(id) { return svc }
    function summon(id, payloadJson) {
      var p = JSON.parse(payloadJson || "{}")
      var list = harness.summonedModes.slice()
      list.push(p.mode || "")
      harness.summonedModes = list
      harness.summonCount += 1
      return true
    }
    function hide(id) { harness.hideCount += 1; return true }
  }

  QtObject {
    id: fakeBar
    property color barForeground: "#ffffff"
    property color foreground: "#ffffff"
    property color background: "#000000"
    property color urgent: "#ff0000"
    property string fontFamily: "monospace"
    property string position: "top"
    property bool vertical: false
    property int barSize: 28
    property var activePopout: null
    property var clickTargets: []
    property var shell: fakeShell
    property bool foregroundAnimationEnabled: true
    property bool traySectionDragActive: false
    property bool traySectionPopoutOpen: false
    property bool barHidden: false
    function showTooltip(target, text) {}
    function hideTooltip(target) {}
    function registerClickTarget(target) {}
    function unregisterClickTarget(target) {}
    function requestPopout(owner) {}
    function releasePopout(owner) {}
    function notePopoutCard(card) {}
    function popoutCardFor(owner) { return null }
    function switchPanelFrom(owner, dir) { return false }
    function targetBelongsToWindow(t, w) { return false }
    function moduleWidgets(id) { return [bw] }
    function barSizeFor(name) { return 28 }
  }

  Pausey.Service { id: svc; shell: fakeShell }
  Pausey.Overlay { id: ov; service: svc; shell: fakeShell }

  Window {
    width: 640; height: 640; visible: true
    Pausey.BarWidget { id: bw; bar: fakeBar; moduleName: "io.github.lizliz404.pausey" }
    Pausey.PauseyMark { id: mark; iconSize: 16; mood: "working" }
    Pausey.GuardianPet { id: pet; width: 120; height: 80; compact: true; active: false }
    Pausey.BreakStage { id: stage; width: 640; height: 400; opened: true; enableWallpaperBlur: false; skipPetEntrance: true }
  }

  Timer {
    id: poll
    interval: 60
    repeat: true
    running: true
    property int phase: 0
    property int ticks: 0
    property var result: ({})
    onTriggered: {
      ticks += 1
      if (phase === 0) {
        if (!svc.stateReady && ticks < 80) return
        var moods = ["working", "warning", "break", "deferred", "standby"]
        for (var i = 0; i < moods.length; i++) mark.mood = moods[i]
        bw.open()
        phase = 1
      } else if (phase === 1) {
        var p = bw.panelItem
        var kp = p ? p.keyboardPanel : null
        result.barPanelLoaded = p !== null
        result.barPanelOpened = bw.opened === true && p !== null && p.opened === true
        result.panelContentLoaded = kp !== null && kp.loadedContent !== null
        result.panelVisible = kp !== null && kp.visible === true
        result.panelFocusTarget = kp !== null && kp.focusTarget === kp.loadedContent
        result.panelClampOk = kp !== null && kp.fittedContentHeight(99999, 100) <= 100 && kp.fittedContentHeight(10) <= 100
        result.panelServiceInjected = p !== null && p.service === svc
        result.anchorInjected = p !== null && p.anchorItem !== null
        bw.close()
        bw.underFullscreen = true
        result.markStopsUnderFullscreen = bw.markActive === false
        bw.underFullscreen = false
        result.markResumesAfterFullscreen = bw.markActive === true
        phase = 2
      } else if (phase === 2) {
        result.barPanelClosed = bw.opened === false
        svc.triggerBreakNow("micro")
        ov.open(JSON.stringify({ mode: "break" }))
        phase = 3
      } else if (phase === 3) {
        result.overlayOpened = ov.opened === true
        result.overlayVisible = svc.modelState.environment.overlayVisible === true
        result.overlayPhase = svc.phase
        result.overlayScreens = svc.modelState.environment.overlayScreens
        result.overlayExpected = svc.modelState.environment.expectedScreens
        ov.beginHoldShoo()
        ov.cancelHoldShoo()
        result.holdReleased = ov.holdingShoo === false
        ov.close()
        phase = 4
      } else if (phase === 4) {
        result.overlayClosed = ov.opened === false
        result.overlayPausedAfterClose = svc.phase === "break_paused"
        console.log("PAUSEY_REAL_UI_RESULT=" + JSON.stringify(result))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const res = spawnSync("timeout", ["8", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: wl.env({ HOME: tmpDir })
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_REAL_UI_RESULT=(\{.*\})/)
    assert.ok(match, `Real Qt/Wayland UI smoke failed:\n${combined}`)
    assert.ok(!/WARN scene:|TypeError|ReferenceError|ERROR:/i.test(combined), `Unexpected QML warnings/errors:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.barPanelLoaded, true, "BarWidget must load the real Panel after open()")
    assert.equal(data.barPanelOpened, true, "BarWidget.open() must open the real Ui.Panel lifecycle")
    assert.equal(data.panelContentLoaded, true, "Real KeyboardPanel must build loadedContent when opened")
    assert.equal(data.panelVisible, true, "Real KeyboardPanel must map visible when open")
    assert.equal(data.panelFocusTarget, true, "Real KeyboardPanel focusTarget must point at loadedContent")
    assert.equal(data.panelClampOk, true, "Real KeyboardPanel fittedContentHeight must clamp to cap")
    assert.equal(data.panelServiceInjected, true, "Host loader injection must pass the live Service into Panel")
    assert.equal(data.anchorInjected, true, "Host loader injection must pass the real anchor item into Panel")
    assert.equal(data.barPanelClosed, true, "BarWidget.close() must close the panel lifecycle")
    assert.equal(data.markStopsUnderFullscreen, true, "BarWidget mark animation must pause when host injects underFullscreen")
    assert.equal(data.markResumesAfterFullscreen, true, "BarWidget mark animation must resume when fullscreen ends")
    assert.equal(data.overlayOpened, true, "Overlay break mode must open")
    assert.equal(data.overlayVisible, true, "Overlay must report full real-screen coverage into Service")
    assert.equal(data.overlayPhase, "break_active")
    assert.ok(data.overlayScreens >= 1 && data.overlayScreens === data.overlayExpected)
    assert.equal(data.holdReleased, true, "Cancel hold-to-shoo must release the hold state")
    assert.equal(data.overlayClosed, true)
    assert.equal(data.overlayPausedAfterClose, true)
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
test("Agent-First idempotent configure/set, 30-day rolling history & 1D/7D/30D aggregation, and 96-char webapp appId", () => {
  const day1 = new Date(2026, 5, 1, 10, 0, 0, 0).getTime()
  const st = Model.createState({ preset: "20-20-20" }, day1)

  // Long Chromium web app id (> 64 chars) is preserved intact for Omarchy webapp icon/name matching
  const longWebApp = "chrome-mail.google.com__mail_u_0_very_long_omarchy_webapp_identifier-Default"
  assert.equal(Model.normalizeAppId(longWebApp), longWebApp.toLowerCase())

  // >= 100m formats compactly as hours so bar slot width never jitters
  assert.equal(Model.formatCompactDuration(120 * 60), "2h")

  // Idempotent configure patch applies preset + explicit override + language cleanly
  const r1 = Model.applyConfigPatch(st, { preset: "stretchly", workSeconds: 900, language: "zh-CN", strictMode: "true", pet: "corgi" }, day1 + 1000)
  assert.equal(r1.ok, true)
  assert.equal(r1.changed, true)
  assert.equal(st.settings.preset, "stretchly")
  assert.equal(st.settings.workSeconds, 900)
  assert.equal(st.settings.language, "zh-CN")
  assert.equal(st.settings.strictMode, true)
  assert.equal(st.settings.petPreset, "corgi")

  // Calling the identical patch again is strictly idempotent (changed === false)
  const r2 = Model.applyConfigPatch(st, { preset: "stretchly", workSeconds: 900, language: "zh-CN", strictMode: true, pet: "corgi" }, day1 + 2000)
  assert.equal(r2.ok, true)
  assert.equal(r2.changed, false)

  // Invalid inputs fail cleanly without mutating state
  assert.equal(Model.applyConfigPatch(st, { language: "klingon" }, day1 + 3000).ok, false)
  assert.equal(Model.applyConfigPatch(st, { unknownKey: 123 }, day1 + 3000).ok, false)
  assert.equal(st.settings.language, "zh-CN")

  // 30-day rolling history archives outgoing days with per-day appSeconds and caps at 30 days
  for (let d = 0; d < 35; d++) {
    const t = new Date(2026, 5, 1 + d, 11, 0, 0, 0).getTime()
    Model.rolloverDayIfNeeded(st, t)
    Model.recordActiveUsage(st, 3600 + (d % 5) * 600, t, "com.mitchellh.ghostty")
    Model.recordActiveUsage(st, 1200, t, "google-chrome")
    st.completedToday = 3
  }
  const day36 = new Date(2026, 5, 36, 9, 0, 0, 0).getTime()
  Model.rolloverDayIfNeeded(st, day36)
  Model.recordActiveUsage(st, 1800, day36, "paseo")
  assert.equal(st.history.length, 30)
  assert.equal(st.history[29].topAppId, "com.mitchellh.ghostty")
  assert.ok(st.history[29].appSeconds["google-chrome"] === 1200)

  // 1D / 7D / 30D aggregation produces exact bucket counts and aggregated multi-day Top Apps
  const agg1d = Model.aggregateRange(st, "1d", day36)
  const agg7d = Model.aggregateRange(st, "7d", day36)
  const agg30d = Model.aggregateRange(st, "30d", day36)
  assert.equal(agg1d.buckets.length, 24)
  assert.equal(agg7d.buckets.length, 7)
  assert.equal(agg30d.buckets.length, 30)
  assert.ok(agg7d.totalSeconds > agg1d.totalSeconds)
  assert.ok(agg30d.totalSeconds > agg7d.totalSeconds)
  assert.ok(agg7d.appSeconds["com.mitchellh.ghostty"] > 0 && agg7d.appSeconds["paseo"] === 1800)

  // Round-trip persistence preserves language and 30-day history with appSeconds
  const restored = Model.restoreAfterRestart(Model.serializeState(st), {}, day36 + 1000)
  assert.equal(restored.settings.language, "zh-CN")
  assert.equal(restored.history.length, 30)
  assert.equal(restored.history[29].appSeconds["google-chrome"], 1200)

  // forget (`clearUsage(st, ts, true)`) wipes BOTH today and 30-day archived history
  const wipedDays = Model.clearUsage(restored, day36 + 2000, true)
  assert.equal(wipedDays, 30)
  assert.equal(restored.history.length, 0)
  assert.equal(restored.usage.totalActiveSeconds, 0)
  assert.deepEqual({ ...restored.usage.appSeconds }, {})
})

test("Guardian v1.5: built-in style presets, custom:<id>, guardian.json parsing, path-traversal security, and pixel matrices", () => {
  // 1. Built-in presets & custom:<id> validation + persistence
  for (const style of ["cat", "corgi", "cel", "pixel2d", "voxel3d", "minimal", "custom"]) {
    assert.ok(Model.PET_PRESETS.includes(style), `PET_PRESETS must include ${style}`)
  }
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  for (const validPet of ["cel", "pixel2d", "voxel3d", "custom:pixel-cat"]) {
    const r = Model.applyConfigPatch(st, { pet: validPet }, now + 1000)
    assert.equal(r.ok, true, `applyConfigPatch must accept pet=${validPet}`)
    assert.equal(st.settings.petPreset, validPet)
    const roundTrip = Model.restoreAfterRestart(Model.serializeState(st), {}, now + 2000)
    assert.equal(roundTrip.settings.petPreset, validPet)
  }
  for (const badPet of ["", "custom:", "custom:../etc", "custom:bad/id", "dragon"]) {
    const r = Model.applyConfigPatch(st, { pet: badPet }, now + 3000)
    assert.equal(r.ok, false, `applyConfigPatch must reject invalid pet=${badPet}`)
    assert.equal(r.error, "invalid_pet")
  }

  // 2. Path-traversal & URI scheme rejection
  for (const unsafe of ["../secret.png", "sub/../../etc/passwd", "/etc/passwd", "file:///tmp/x.png", "https://evil/x.png", "a\0b.png", "dir\\a.png", "", "   "]) {
    const check = Model.validatePackRelativePath(unsafe)
    assert.equal(check.ok, false, `validatePackRelativePath must reject: ${JSON.stringify(unsafe)}`)
  }
  assert.deepEqual({ ...Model.validatePackRelativePath("./frames/walk-in.webp") }, { ok: true, code: "ok", path: "frames/walk-in.webp" })

  // 3. Valid guardian.json pack + missing optional fallback + security fallback + invalid pack rejection
  const packDir = "/home/user/.config/omarchy/pausey-pet/pixel-cat"
  const fullJson = JSON.stringify({
    schemaVersion: 1,
    id: "pixel-cat",
    name: "Pixel Cat",
    style: "pixel-2d",
    scaling: "nearest",
    states: {
      walkIn: { src: "walk-in.webp" },
      idle: { src: "idle.webp" },
      walkOut: { src: "walk-out.webp" }
    },
    thumbnail: "thumb.png"
  })
  const fullRes = Model.parseGuardianManifest(fullJson, "pixel-cat", packDir, {
    "walk-in.webp": true,
    "idle.webp": true,
    "walk-out.webp": true,
    "thumb.png": true
  })
  assert.equal(fullRes.ok, true)
  assert.equal(fullRes.pack.id, "pixel-cat")
  assert.equal(fullRes.pack.scaling, "nearest")
  assert.equal(fullRes.pack.hasWalkIn, true)
  assert.equal(fullRes.pack.hasWalkOut, true)
  assert.equal(fullRes.pack.walkInPath, `${packDir}/walk-in.webp`)
  assert.equal(fullRes.pack.idlePath, `${packDir}/idle.webp`)
  assert.equal(fullRes.pack.walkOutPath, `${packDir}/walk-out.webp`)
  assert.equal(fullRes.pack.thumbnailPath, `${packDir}/thumb.png`)
  assert.equal(fullRes.issues.length, 0)

  // Missing walkIn/walkOut/thumbnail gracefully fall back to idle
  const minimalJson = JSON.stringify({
    schemaVersion: 1,
    id: "cozy",
    style: "pixel-2d",
    states: { idle: { src: "idle.webp" } }
  })
  const minRes = Model.parseGuardianManifest(minimalJson, "cozy", packDir, { "idle.webp": true })
  assert.equal(minRes.ok, true)
  assert.equal(minRes.pack.scaling, "nearest")
  assert.equal(minRes.pack.hasWalkIn, false)
  assert.equal(minRes.pack.hasWalkOut, false)
  assert.equal(minRes.pack.walkInPath, `${packDir}/idle.webp`)
  assert.equal(minRes.pack.walkOutPath, `${packDir}/idle.webp`)
  assert.equal(minRes.pack.thumbnailPath, `${packDir}/idle.webp`)

  // Traversal in walkIn is rejected safely, falls back to idle, and records diagnostic issue
  const travWalkJson = JSON.stringify({
    schemaVersion: 1,
    id: "trav",
    states: {
      walkIn: { src: "../../secret.png" },
      idle: { src: "idle.webp" }
    }
  })
  const travWalkRes = Model.parseGuardianManifest(travWalkJson, "trav", packDir, { "idle.webp": true })
  assert.equal(travWalkRes.ok, true)
  assert.equal(travWalkRes.pack.hasWalkIn, false)
  assert.equal(travWalkRes.pack.walkInPath, `${packDir}/idle.webp`)
  assert.ok(travWalkRes.issues.length >= 1)

  // Invalid JSON / missing idle / traversal on idle fail cleanly with diagnostic issue
  assert.equal(Model.parseGuardianManifest("{bad json", "bad", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{}}', "noidle", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{"idle":{"src":"/etc/passwd"}}}', "abs", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{"idle":{"src":"missing.webp"}}}', "miss", packDir, {}).ok, false)

  // 4. Legacy loose-image backwards compatibility & multi-pack classification + describe()
  const baseDir = "/home/user/.config/omarchy/pausey-pet"
  const classified = Model.classifyCustomPetFiles([
    `${baseDir}/loose-b.png`,
    `${baseDir}/loose-a.webp`,
    `${baseDir}/pixel-cat/guardian.json`,
    `${baseDir}/pixel-cat/idle.webp`
  ], baseDir)
  assert.deepEqual([...classified.looseImages], [`${baseDir}/loose-a.webp`, `${baseDir}/loose-b.png`])
  assert.equal(classified.packs.length, 1)
  assert.equal(classified.packs[0].dirName, "pixel-cat")

  const desc = Model.buildDescribeContract("1.5.0", [fullRes.pack])
  assert.equal(desc.customGuardians.length, 1)
  assert.equal(desc.customGuardians[0].petValue, "custom:pixel-cat")
  assert.ok(desc.settableKeys.pet.customValues.includes("custom:pixel-cat"))

  // 5. Verify GuardianRenderers.js pixel matrices have uniform dimensions & valid slice depths
  const renSrc = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianRenderers.js"), "utf8")
  const renClean = renSrc.replace(/^\s*\.pragma\s+library\s*\n/, "")
  const renBox = { module: { exports: {} }, exports: {}, Math, Number, String, Array, Object, parseInt, isFinite }
  vm.runInNewContext(renClean, renBox, { filename: "GuardianRenderers.js" })
  const Ren = renBox.module.exports
  for (const frame of [Ren.PIXEL_COMPACT, ...Ren.PIXEL_IDLE_FRAMES, ...Ren.PIXEL_WALK_FRAMES]) {
    assert.ok(frame.length >= 16)
    const w0 = frame[0].length
    for (const row of frame) assert.equal(row.length, w0, "All pixel rows in a sprite frame must have uniform width")
  }
  const slices = Ren.buildVoxelCatSlices(0, false, "#60A5FA")
  assert.ok(slices.length >= 12)
})

test("Offscreen Qt 6 GuardianPet smoke (cel, pixel2d, voxel3d) and Service guardian.json discovery + doctor()", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-v15-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))

    // Create sample guardian.json packs (1 valid, 1 traversal fallback, 1 malformed JSON)
    const petRoot = path.join(tmpDir, ".config/omarchy/pausey-pet")
    const validPack = path.join(petRoot, "pixel-cat")
    const travPack = path.join(petRoot, "trav-cat")
    const brokenPack = path.join(petRoot, "broken-pack")
    fs.mkdirSync(validPack, { recursive: true })
    fs.mkdirSync(travPack, { recursive: true })
    fs.mkdirSync(brokenPack, { recursive: true })
    const samplePng = fs.readFileSync(path.join(PLUGIN_DIR, "preview.png"))
    fs.writeFileSync(path.join(validPack, "idle.png"), samplePng)
    fs.writeFileSync(path.join(validPack, "walk-in.png"), samplePng)
    fs.writeFileSync(path.join(validPack, "guardian.json"), JSON.stringify({
      schemaVersion: 1,
      id: "pixel-cat",
      name: "Pixel Cat",
      style: "pixel-2d",
      scaling: "nearest",
      states: {
        walkIn: { src: "walk-in.png" },
        idle: { src: "idle.png" }
      }
    }))
    fs.writeFileSync(path.join(travPack, "idle.png"), samplePng)
    fs.writeFileSync(path.join(travPack, "guardian.json"), JSON.stringify({
      schemaVersion: 1,
      id: "trav-cat",
      states: {
        walkIn: { src: "../secret.png" },
        idle: { src: "idle.png" }
      }
    }))
    fs.writeFileSync(path.join(brokenPack, "guardian.json"), "{not-json")

    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  Window {
    width: 720; height: 480; visible: true

    Pausey.Service { id: svc }

    Pausey.GuardianPet { id: celCompact; width: 46; height: 46; petPreset: "cel"; compact: true; active: true }
    Pausey.GuardianPet { id: celStage; width: 320; height: 200; petPreset: "cel"; compact: false; active: true; entranceEnabled: true }
    Pausey.GuardianPet { id: pixCompact; width: 46; height: 46; petPreset: "pixel2d"; compact: true; active: true }
    Pausey.GuardianPet { id: pixStage; width: 320; height: 200; petPreset: "pixel2d"; compact: false; active: true; entranceEnabled: true }
    Pausey.GuardianPet { id: voxCompact; width: 46; height: 46; petPreset: "voxel3d"; compact: true; active: true }
    Pausey.GuardianPet { id: voxStage; width: 320; height: 200; petPreset: "voxel3d"; compact: false; active: true; entranceEnabled: true }

    Timer {
      id: checkTimer
      interval: 100; running: true; repeat: true
      property int ticks: 0
      onTriggered: {
        ticks += 1
        if (!(svc.stateReady && svc.discoveredCustomGuardians.length >= 2 && svc.customGuardianIssues.length >= 2) && ticks < 40) {
          return
        }
        checkTimer.stop()
        var patchRes = svc.applyConfigPatch({ pet: "custom:pixel-cat" })
        var doc = svc.buildDoctorPayload()
        // Verify Service discovered packs and active custom guardian cleanly
        var out = {
          patchOk: patchRes.ok,
          activeId: svc.activeCustomGuardian ? svc.activeCustomGuardian.id : "",
          scaling: svc.activeCustomGuardian ? svc.activeCustomGuardian.scaling : "",
          hasWalkIn: svc.activeCustomGuardian ? svc.activeCustomGuardian.hasWalkIn : false,
          discoveredIds: svc.discoveredCustomGuardians.map(function(p) { return p.id }),
          issuesCount: doc.customGuardianIssues ? doc.customGuardianIssues.length : 0,
          celWalk: celStage.supportsWalkEntrance,
          pixWalk: pixStage.supportsWalkEntrance,
          voxWalk: voxStage.supportsWalkEntrance
        }
        // Exercise walkOut shoo state on all 3 procedural pets
        celStage.holdProgress = 0.5
        pixStage.holdProgress = 0.5
        voxStage.holdProgress = 0.5
        console.log("PAUSEY_V15_SMOKE=" + JSON.stringify(out))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const env = { ...process.env, HOME: tmpDir, QT_QPA_PLATFORM: "offscreen" }
    delete env.WAYLAND_DISPLAY
    const res = spawnSync("timeout", ["6", "quickshell", "-p", harnessPath], { encoding: "utf8", env })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_V15_SMOKE=(\{.*\})/)
    assert.ok(match, `Offscreen v1.5 smoke failed:\n${combined}`)
    assert.ok(!/WARN scene:|TypeError|ReferenceError|ERROR:/i.test(combined), `Unexpected QML/JS/Canvas warnings:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.patchOk, true)
    assert.equal(data.activeId, "pixel-cat")
    assert.equal(data.scaling, "nearest")
    assert.equal(data.hasWalkIn, true)
    assert.deepEqual(data.discoveredIds, ["pixel-cat", "trav-cat"])
    assert.ok(data.issuesCount >= 2, `Expected >= 2 non-fatal issues (broken-pack + trav-cat walkIn), got ${data.issuesCount}`)
    assert.equal(data.celWalk, true)
    assert.equal(data.pixWalk, true)
    assert.equal(data.voxWalk, true)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
