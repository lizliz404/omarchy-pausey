import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, Model, Audio, loadQmlJs, sleepMs, startHeadlessWayland, fs, os, path, vm, spawn, spawnSync, fileURLToPath } from "./lib/harness.mjs"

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

test("Split windows credit only focus, including fractional segments and dictation", () => {
  const now = new Date(2026, 3, 1, 10).getTime()
  const st = Model.createState({ workSeconds: 60 }, now)
  Model.setSmartPauseSignals(st, { inCall: true }, now)
  for (let i = 1; i <= 60; i++) {
    Model.recordActiveUsage(st, 0.9, now + i * 1000 - 100, "editor")
    Model.tick(st, 1, now + i * 1000, 1000, 1000, "browser", 0.1)
  }
  assert.deepEqual({ ...st.usage.appSeconds }, { editor: 54, browser: 6 })
  assert.equal(st.usage.totalActiveSeconds, 60)
  assert.equal(st.workedSeconds, 60)
  assert.equal(Model.tick(st, 1, now + 61000, 1000, 1000, "browser").event, "deferred")
  assert.equal(st.usage.appSeconds.browser, 7)
  Model.setEnvironmentSignals(st, { sessionUnlocked: false })
  Model.tick(st, 1, now + 62000, 1000, 1000, "browser")
  assert.equal(st.usage.totalActiveSeconds, 61)
})

test("Rejected JSON leaves the entire rhythm and reminder state untouched", () => {
  const st = Model.createState({}, Date.now())
  const before = JSON.stringify(st)
  for (const invalid of [{ unknown: 1 }, { microsPerLong: 9 }, { workSeconds: 0 }, { longBreakSeconds: 60.5 }]) {
    const result = Model.applyConfigPatch(st, { preset: "stretchly", standby: true, workSeconds: 900, ...invalid })
    assert.equal(result.ok, false)
    assert.equal(Object.keys(result.applied).length, 0)
    assert.equal(JSON.stringify(st), before)
  }
  assert.ok(Model.applyConfigPatch(st, { workSeconds: 900, microsPerLong: "3" }).ok)
  assert.equal(st.settings.microsPerLong, 3)
  assert.equal(st.settings.workSeconds, 900)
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

test("Public default is minimal; legacy/private stored presets still restore", () => {
  const now = 1700000000000
  assert.equal(Model.DEFAULT_SETTINGS.petPreset, "minimal")
  const st = Model.createState({}, now)
  assert.equal(st.settings.petPreset, "minimal")
  assert.equal(Model.normalizePetPreset("dragon"), "minimal")
  assert.equal(Model.normalizePetPreset(""), "minimal")
  assert.equal(Model.normalizePetPreset("cat"), "cat")
  assert.equal(Model.normalizePetPreset("seal"), "seal")
  assert.equal(Model.normalizePetPreset("custom:polar"), "custom:polar")
  const restored = Model.restoreAfterRestart(JSON.stringify({ settings: { petPreset: "dragon" } }), {}, now + 1000)
  assert.equal(restored.settings.petPreset, "minimal")
  const legacy = Model.restoreAfterRestart(JSON.stringify({ settings: { petPreset: "custom:polar" } }), {}, now + 1000)
  assert.equal(legacy.settings.petPreset, "custom:polar")
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const timerExpr = serviceSrc.match(/id:\s*tickTimer[\s\S]*?running:\s*([\s\S]*?)\n\s*onTriggered/)[1]
  assert.ok(timerExpr.includes("root.lockedNow") && !timerExpr.includes("!root.lockedNow"), "startup timer runs when unlocked; lock pauses only idle+zero state")
  assert.ok(!/\(root\.effectiveUserIdle \|\| !root\.lockedNow\)/.test(timerExpr), "inverted lock term would stop the timer at startup")
})

test("Display-off and locked ticks are inactive: no work advance, no usage, no peek", () => {
  const now = new Date(2026, 3, 1, 10).getTime()
  const st = Model.createState({ workSeconds: 60 }, now)
  st.workedSeconds = 58
  Model.setEnvironmentSignals(st, { sessionUnlocked: false })
  assert.equal(Model.shouldPeek(st), false)
  const res = Model.tick(st, 5, now + 5000, 5000, 5000, "editor")
  assert.equal(res.event, "inactive")
  assert.equal(st.workedSeconds, 58)
  assert.equal(st.usage.totalActiveSeconds, 0)
  Model.setEnvironmentSignals(st, { sessionUnlocked: true, displayOn: false })
  assert.equal(Model.tick(st, 5, now + 10000, 5000, 5000, "editor").event, "inactive")
  assert.equal(st.workedSeconds, 58)
  assert.equal(st.usage.totalActiveSeconds, 0)
})

test("SegmentedBar is one capsule rail with a single sliding thumb, and interface chrome carries no bare hex", () => {
  const bar = fs.readFileSync(path.join(PLUGIN_DIR, "SegmentedBar.qml"), "utf8")
  assert.ok(/id:\s*track/.test(bar) && /BorderSurface/.test(bar), "SegmentedBar must have one BorderSurface track")
  assert.ok(/id:\s*thumb/.test(bar), "SegmentedBar must have one sliding thumb")
  assert.ok(/radius:\s*height \/ 2/.test(bar), "track must be a capsule (radius = height / 2)")
  assert.ok(/Behavior on x/.test(bar) && /enabled:\s*!Style\.reduceMotion/.test(bar), "thumb slides on x and skips animation under reduced motion")
  assert.ok(/Style\.selectedFillFor/.test(bar) && /Style\.selectedStateColor/.test(bar), "selection chrome must use native Style tokens")
  assert.ok(!/delegate:\s*BorderSurface/.test(bar), "labels must not be separate bordered blocks")
  assert.ok(!/spacing:\s*root\.spacing/.test(bar), "rail has no gaps between segments")

  const hex = /#[0-9a-fA-F]{3,8}\b/
  // Pet artwork is the only exception: procedural drawing code and its palettes.
  const petArtwork = new Set(["Seal.qml", "ProceduralGuardian.qml", "GuardianRenderers.js"])
  const files = fs.readdirSync(PLUGIN_DIR).filter((f) => /\.(qml|js)$/.test(f) && !petArtwork.has(f))
  for (const file of files) {
    const src = fs.readFileSync(path.join(PLUGIN_DIR, file), "utf8")
    assert.ok(!hex.test(src), `${file} must use Commons.Color/Style tokens instead of bare hex`)
  }
})

test("Rhythm UI snaps coarse while agent IPC keeps exact seconds; break screen is minimal-or-custom", () => {
  const panel = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  // Manual gears only: a few common values in index space; exact IPC seconds
  // (e.g. 916) display untouched until the user explicitly moves a slider.
  assert.ok(panel.includes('[300, 600, 900, 1200, 1500, 1800, 2700, 3000, 3600, 5400]'), "work gears are few common values")
  assert.ok(panel.includes("[10, 20, 30, 60, 120, 180, 300]"), "micro gears are few common values")
  assert.ok(panel.includes("[60, 120, 180, 300, 600, 900, 1200, 1800]"), "long gears are few common values")
  assert.ok(panel.includes("function nearestGearIndex(index, seconds)"), "off-gear values resolve to the nearest gear only on explicit manual moves")
  // Break screen: exactly two buckets; legacy values land in custom without a rewrite.
  assert.ok(panel.includes('readonly property var petIds: ["minimal", "custom"]'), "pet selector must offer minimal/custom only")
  assert.ok(!panel.includes('{ value: "seal"'), "seal must not be a top-level break-screen choice")
  assert.ok(/petBucket:\s*root\.petPreset === "minimal" \? "minimal" : "custom"/.test(panel), "legacy presets must bucket into custom")
  assert.ok(panel.includes("function selectPetBucket"), "bucket selection must preserve stored legacy values")

  // The exact machine path (agent/IPC) is untouched by UI snapping.
  const now = 1700000000000
  const st = Model.createState({ workSeconds: 900 }, now)
  const exact = Model.applyConfigPatch(st, { workSeconds: 1234, microBreakSeconds: 17 }, now + 1000)
  assert.equal(exact.ok, true)
  assert.equal(st.settings.workSeconds, 1234)
  assert.equal(st.settings.microBreakSeconds, 17)
  // Legacy stored presets survive normalization/restore (no migration rewrite).
  for (const legacy of ["seal", "cat", "corgi", "custom:polar"]) {
    const restored = Model.restoreAfterRestart(JSON.stringify({ settings: { petPreset: legacy } }), {}, now + 2000)
    assert.equal(restored.settings.petPreset, legacy)
  }
})

test("Auto rhythm nudges only coarse values; remembered custom pet survives minimal", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20", workSeconds: 1200 }, now)
  assert.equal(st.settings.autoRhythmEnabled, true)
  st.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(st), 1500)
  st.postponeUsedThisCycle = false
  assert.equal(Model.autoAdjustRhythm(st), 1200)
  // Exact agent-set seconds off the coarse grid are never rewritten.
  const exact = Model.createState({ workSeconds: 1234 }, now)
  exact.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(exact), null)
  assert.equal(exact.settings.workSeconds, 1234)
  // Postpone nudge caps at the 5400s gear ceiling; it must never shrink a longer interval.
  const high = Model.createState({ preset: "20-20-20", workSeconds: 3600 }, now)
  high.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(high), 3900)
  const ceiling = Model.createState({ preset: "20-20-20", workSeconds: 5400 }, now)
  ceiling.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(ceiling), null)
  assert.equal(ceiling.settings.workSeconds, 5400)
  // Disabled means disabled.
  const off = Model.createState({ workSeconds: 1200, autoRhythmEnabled: false }, now)
  off.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(off), null)
  assert.equal(off.settings.workSeconds, 1200)
  // IPC boolean key works.
  assert.equal(Model.applyConfigPatch(off, { autoRhythmEnabled: true }, now + 1000).ok, true)
  assert.equal(off.settings.autoRhythmEnabled, true)
  // Old custom choice is remembered across a minimal detour and restarts.
  const remembered = Model.createState({ petPreset: "minimal", lastNonMinimalPetPreset: "custom:polar" }, now)
  assert.equal(remembered.settings.petPreset, "minimal")
  assert.equal(remembered.settings.lastNonMinimalPetPreset, "custom:polar")
  const polar = Model.createState({ petPreset: "custom:polar" }, now)
  assert.equal(polar.settings.lastNonMinimalPetPreset, "custom:polar")
  const panel = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  assert.ok(panel.includes("lastNonMinimalPetPreset || \"custom\""), "Panel must restore the remembered custom choice")
  assert.ok(!/section\.system|relatedProc|relatedProcessText|pgrep/.test(panel), "Runtime diagnostics stay out of the ordinary-user popup")
})

test("Installed exact workSeconds=916 is never rewritten by open/auto; IPC pin wins", () => {
  const now = 1700000000000
  const st = Model.createState({ workSeconds: 916, petPreset: "custom:polar" }, now)
  st.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(st), null)
  assert.equal(st.settings.workSeconds, 916)
  const pinned = Model.createState({ workSeconds: 1500, workSecondsPinned: true }, now)
  pinned.postponeUsedThisCycle = true
  assert.equal(Model.autoAdjustRhythm(pinned), null)
  assert.equal(pinned.settings.workSeconds, 1500)
  const svc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(svc.includes("workSecondsPinned = fromUi !== true"), "IPC sets pin, UI clears it")
  const contract = Model.buildDescribeContract("pausey-ipc")
  assert.ok(contract.settableKeys.autoRhythmEnabled, "autoRhythm must be IPC-describable")
  assert.ok(contract.settableKeys.workSecondsPinned, "pin must be IPC-describable")
})

test("Whole-5-minute snap grid intersects auto-adjust; pet switches sync remembered custom", () => {
  const now = 1700000000000
  const snap = (v, step) => Math.round(v / step) * step
  assert.equal(snap(916, 300), 900)
  assert.equal(snap(1200, 300) % 300, 0)
  // IPC patch to a non-minimal pet syncs the remembered value in Model.
  const st = Model.createState({ petPreset: "minimal" }, now)
  assert.equal(Model.applyConfigPatch(st, { pet: "custom:polar" }, now + 1000).ok, true)
  assert.equal(st.settings.lastNonMinimalPetPreset, "custom:polar")
  assert.equal(Model.applyConfigPatch(st, { petPreset: "minimal" }, now + 2000).ok, true)
  assert.equal(st.settings.lastNonMinimalPetPreset, "custom:polar")
  const svc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(svc.includes('if (clean !== "minimal") root.modelState.settings.lastNonMinimalPetPreset = clean'), "Service.setPetPreset must sync remembered custom")
})

test("Re-selecting Auto resumes preset from pin/916; switch shows effective state; sliders node-snap live", () => {
  const svc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(svc.includes("function setAutoRhythm(on)"), "Service must expose explicit setAutoRhythm")
  assert.ok(svc.includes("s.workSecondsPinned === true || (s.workSeconds % 300) !== 0"), "resume only when pinned or off-grid")
  assert.ok(svc.includes("s.workSeconds = Model.presetWorkSeconds(s.preset)"), "resume restores only the work interval")
  assert.ok(!svc.slice(svc.indexOf("function setAutoRhythm(on)"), svc.indexOf("function toggleAutoRhythm")).includes("applyPreset"), "re-enabling auto must not reset micro/long/count")
  assert.ok(svc.includes("root.soundFallbackPath") && svc.includes('["pw-play", root.pluginDir + "/assets/" + fileName]') && svc.includes('["pw-play", fallback]'), "sound fallback is QML-level Process retry, no shell")
  assert.ok(!svc.includes('"sh"') && !svc.includes("'sh'"), "playSound must not invoke a shell")
  assert.ok(svc.includes("s.workSecondsPinned = false"), "resume clears the IPC pin")
  const panel = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  assert.ok(panel.includes('Model.presetWorkSeconds("20-20-20")') && !panel.includes("previewWorkSeconds = 1200"), "panel preview resumes to the preset gear, not a hardcoded value")
  assert.ok(panel.includes("effectiveAutoRhythm: root.autoRhythmEnabled && !root.workSecondsPinned && (root.workSeconds % 300) === 0"), "visible auto state must equal effective state")
  assert.ok(panel.includes("checked: root.effectiveAutoRhythm"), "switch must bind effective state, not raw setting")
  assert.ok(panel.includes("subtitle: root.autoRhythmStateText()"), "row subtitle must show the three-state text")
  assert.ok(panel.includes("root.workSecondsPinned ? strings.t(\"toggle.auto_rhythm_agent_desc\")"), "only pinned values are labelled agent-locked")
  assert.ok(svc.includes("autoRhythmEffective: root.autoRhythmEnabled === true && root.workSecondsPinned !== true && (root.workSeconds % 300) === 0"), "summary must expose the effective auto state")
  const enAuto = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
  assert.ok(enAuto["toggle.auto_rhythm_agent_desc"].includes("%1") && enAuto["toggle.auto_rhythm_manual_desc"].includes("only the work interval"), "agent/manual copy shows real duration and work-only restore")
  assert.ok(panel.includes("[300, 600, 900, 1200, 1500, 1800, 2700, 3000, 3600, 5400]"), "work gears are the few common values")
  assert.ok(panel.includes("[10, 20, 30, 60, 120, 180, 300]"), "micro gears are few common values")
  assert.ok(panel.includes("[60, 120, 180, 300, 600, 900, 1200, 1800]"), "long gears are few common values")
  assert.ok(panel.includes("tickCount: root.rhythmGears[index].length"), "one visible tick per gear")
  assert.ok(panel.includes("value: root.nearestGearIndex(index, modelData.value)"), "slider works in gear-index space")
  assert.ok(panel.includes("onMoved: function(v) { slider.liveValue = root.snappedGearIndex(index, v) }"), "drag must snap live, not only on release")
  assert.ok(panel.includes("onReleased: function(v) { root.changeRhythm(index, root.rhythmGears[index][root.snappedGearIndex(index, v)]) }"), "release lands on the snapped gear")
  assert.ok(panel.includes("function stepRhythm(index, dx)"), "keyboard steps gear-to-gear")
  assert.ok(svc.includes("/usr/share/sounds/freedesktop/stereo/complete.oga") && svc.includes("/usr/share/sounds/freedesktop/stereo/message-new-instant.oga"), "missing bundled audio falls back to gentle system sounds")
  // Opening never writes: no setAutoRhythm/applyPreset/changeRhythm on the open path.
  const opened = panel.slice(panel.indexOf("onOpenedChanged"), panel.indexOf("onOpenedChanged") + 600)
  assert.ok(!opened.includes("setAutoRhythm") && !opened.includes("applyPreset") && !opened.includes("changeRhythm"), "opening panel must not change rhythm")
  // Custom with no files must say so honestly instead of implying a pack is active.
  const en = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
  assert.ok(en["pet.custom_hint"].includes("showing Minimal") && en["pet.custom_hint"].includes("poster"), "empty custom hint names the minimal fallback and poster entry")
})

test("System idle edge accurately rolls back real usage for the no-input lead-in only", () => {
  const now = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300, usageTrackingEnabled: true }, now)
  for (let i = 0; i < 80; i++) {
    Model.tick(st, 5, now + (i + 1) * 5000, 5000, 5000, "editor")
  }
  assert.equal(st.workedSeconds, 400)
  assert.equal(st.usage.totalActiveSeconds, 400)
  assert.equal(st.usage.appSeconds.editor, 400)
  // Existing system IdleMonitor fires at its configured 300s threshold.
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 300, nowMs: now + 400000 })
  assert.equal(st.workedSeconds, 400, "work clock is left to the existing idle_reset lifecycle")
  assert.equal(st.usage.totalActiveSeconds, 100, "the 300s no-input lead-in is removed from real usage")
  assert.equal(st.usage.appSeconds.editor, 100)
  assert.equal(st.usage.currentStreakSeconds, 100)
  assert.equal(st.usage.longestStreakSeconds, 100)
  assert.equal(st.usage.hourlyActiveSeconds[10], 100)
  let t = now + 400000
  for (let i = 0; i < 5; i++) {
    t += 5000
    assert.equal(Model.tick(st, 5, t, 5000, 5000, "editor", 0).event, "user_idle")
  }
  assert.equal(st.usage.totalActiveSeconds, 100, "idle ticks do not roll back twice")
  Model.setEnvironmentSignals(st, { userIdle: false })
  t += 5000
  const back = Model.tick(st, 5, t, 5000, 5000, "editor", 5)
  assert.equal(back.event, "idle_reset")
  assert.equal(st.workedSeconds, 0)
  assert.equal(st.usage.totalActiveSeconds, 100, "real usage survives the work-cycle reset")
})

test("Usage rollback subtracts only the exact app/hour credits inside the idle lead-in window", () => {
  const base = new Date(2026, 5, 15, 9, 59, 0, 0).getTime()
  const st = Model.createState({ workSeconds: 1800, idlePauseSeconds: 300, usageTrackingEnabled: true }, base)
  for (let i = 0; i < 40; i++) {
    Model.tick(st, 5, base + (i + 1) * 5000, 5000, 5000, "alpha")
  }
  for (let i = 40; i < 80; i++) {
    Model.tick(st, 5, base + (i + 1) * 5000, 5000, 5000, "beta")
  }
  assert.equal(st.usage.totalActiveSeconds, 400)
  assert.equal(st.usage.appSeconds.alpha, 200)
  assert.equal(st.usage.appSeconds.beta, 200)
  // Cutoff = base+100s: last 300s remove ticks 21..40 (alpha, 100s) and 41..80 (beta, 200s).
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 300, nowMs: base + 400000 })
  assert.equal(st.usage.totalActiveSeconds, 100)
  assert.equal(st.usage.appSeconds.alpha, 100, "kept alpha credit stays on alpha")
  assert.equal(st.usage.appSeconds.beta || 0, 0, "rolled-back beta credit leaves no residue")
  assert.equal(st.usage.currentStreakSeconds, 100)
  assert.equal(st.usage.longestStreakSeconds, 100)
  assert.equal(st.usage.hourlyActiveSeconds[9], 55, "first-hour credit is restored exactly")
  assert.equal(st.usage.hourlyActiveSeconds[10], 45, "second-hour credit is restored exactly")
})

test("Recording suppresses idle and ends with rest starting at capture end, never deducting recorded work", () => {
  const now = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300 }, now)
  Model.setSmartPauseSignals(st, { inCall: true }, now)
  let t = now
  for (let i = 0; i < 80; i++) {
    t += 5000
    Model.tick(st, 5, t, 5000, 5000, "browser")
  }
  assert.equal(st.workedSeconds, 400)
  assert.equal(st.usage.totalActiveSeconds, 400)
  assert.equal(st.usage.appSeconds.browser, 400)
  assert.equal((st.usageLedger || []).length, 0, "capture credits are never rollback-eligible")

  // Capture stops while the system IdleMonitor has been idle all along: rest starts now (0s lead).
  Model.setSmartPauseSignals(st, { inCall: false }, t)
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 0, nowMs: t })
  assert.equal(st.workedSeconds, 400)
  assert.equal(st.usage.totalActiveSeconds, 400, "recorded work is not deducted at capture end")
  assert.equal(st.environment.idleSeconds, 0)
  let res = Model.tick(st, 5, t + 5000, 5000, 5000, "browser", 0)
  assert.equal(res.event, "user_idle")
  assert.equal(st.workedSeconds, 400)
  // Short return after capture end: rest has not reached idlePauseSeconds, so recorded work survives.
  Model.setEnvironmentSignals(st, { userIdle: false })
  res = Model.tick(st, 5, t + 10000, 5000, 5000, "browser", 5)
  assert.notEqual(res.event, "idle_reset")
  assert.equal(st.workedSeconds, 405)
  assert.equal(st.usage.totalActiveSeconds, 405)

  // A full rest counted from capture end still resets the cycle, while usage keeps the recorded work.
  const st2 = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300 }, now)
  Model.setSmartPauseSignals(st2, { inCall: true }, now)
  t = now
  for (let i = 0; i < 80; i++) {
    t += 5000
    Model.tick(st2, 5, t, 5000, 5000, "browser")
  }
  Model.setSmartPauseSignals(st2, { inCall: false }, t)
  Model.setEnvironmentSignals(st2, { userIdle: true, initialIdleSeconds: 0, nowMs: t })
  for (let i = 0; i < 60; i++) {
    t += 5000
    Model.tick(st2, 5, t, 5000, 5000, "browser", 0)
  }
  Model.setEnvironmentSignals(st2, { userIdle: false })
  t += 5000
  res = Model.tick(st2, 5, t, 5000, 5000, "browser", 5)
  assert.equal(res.event, "idle_reset", "300s of rest from capture end is honored")
  assert.equal(st2.workedSeconds, 0)
  assert.equal(st2.usage.totalActiveSeconds, 400, "recorded work remains in real usage")
})

test("Recording ending before the system idle timeout still starts rest at capture end without deducting voice", () => {
  const now = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300 }, now)
  Model.setSmartPauseSignals(st, { inCall: true }, now)
  let t = now
  for (let i = 0; i < 40; i++) {
    t += 5000
    Model.tick(st, 5, t, 5000, 5000, "browser")
  }
  const captureEnd = t
  assert.equal(st.workedSeconds, 200)
  assert.equal(st.usage.totalActiveSeconds, 200)
  // Capture ends at 200s; system idle threshold (300s since last input) has not fired yet.
  Model.setSmartPauseSignals(st, { inCall: false }, captureEnd)
  assert.equal(Model.nextIdleLeadSeconds(captureEnd, 300, captureEnd, false), 300)
  // 100s later the system idle fires; rest is counted from capture end, so the lead is 100s.
  for (let i = 0; i < 20; i++) {
    t += 5000
    Model.tick(st, 5, t, 5000, 5000, "browser")
  }
  const lead = Model.nextIdleLeadSeconds(t, 300, captureEnd, true)
  assert.equal(lead, 100)
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: lead, nowMs: t })
  assert.equal(st.usage.totalActiveSeconds, 200, "recording stays; only the post-capture rest lead-in is removed")
  assert.equal(st.usage.appSeconds.browser, 200)
  assert.equal(st.environment.idleSeconds, 100)
  // Immediate return after only 100s rest since capture end must not reset the cycle.
  t += 5000
  assert.equal(Model.tick(st, 5, t, 5000, 5000, "browser", 0).event, "user_idle")
  Model.setEnvironmentSignals(st, { userIdle: false })
  t += 5000
  const back = Model.tick(st, 5, t, 5000, 5000, "browser", 5)
  assert.notEqual(back.event, "idle_reset")
  assert.ok(st.workedSeconds >= 200, "recorded work is not swallowed")
  assert.equal(st.usage.totalActiveSeconds, 205)
})

test("Usage rollback ledger is bounded by the configured idle window, not a fixed hour", () => {
  const base = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ workSeconds: 3600, idlePauseSeconds: 60, usageTrackingEnabled: true }, base)
  for (let i = 0; i < 240; i++) {
    Model.tick(st, 5, base + (i + 1) * 5000, 5000, 5000, "editor")
  }
  assert.ok(Array.isArray(st.usageLedger))
  assert.ok(st.usageLedger.length <= 13, `60s idle window must keep ~12 credits, got ${st.usageLedger.length}`)
  assert.equal(st.usage.totalActiveSeconds, 1200, "window pruning must not alter recorded usage")
})

test("Idle edge never deducts during capture/call or when screen/lock made the window inactive", () => {
  const now = 1700000000000
  const voice = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300 }, now)
  voice.workedSeconds = 400
  Model.setSmartPauseSignals(voice, { inCall: true }, now)
  Model.setEnvironmentSignals(voice, { userIdle: true, initialIdleSeconds: 300, nowMs: now })
  assert.equal(voice.workedSeconds, 400, "voice/recording is never deducted")
  const res = Model.tick(voice, 5, now + 5000, 5000, 5000, "editor", 5)
  assert.notEqual(res.event, "user_idle")
  assert.equal(voice.workedSeconds, 405, "capture/call keeps work accumulating across idle")
  assert.equal(voice.usage.totalActiveSeconds, 5)

  const locked = Model.createState({ workSeconds: 1200, idlePauseSeconds: 300 }, now)
  locked.workedSeconds = 400
  Model.recordActiveUsage(locked, 400, now, "editor")
  assert.equal(locked.usage.totalActiveSeconds, 400)
  Model.setEnvironmentSignals(locked, { sessionUnlocked: false })
  Model.setEnvironmentSignals(locked, { userIdle: true, initialIdleSeconds: 300, nowMs: now + 300000 })
  assert.equal(locked.workedSeconds, 400, "locked time was never credited, so idle edge must not deduct")
  assert.equal(locked.usage.totalActiveSeconds, 400, "lock clears rollback scope so no prior close is deducted")
})

test("Generic recording/call counts work across idle threshold and deadline without interrupting; stats and cycle stay consistent", () => {
  const now = 1700000000000
  const st = Model.createState({ workSeconds: 300, smartPauseEnabled: true, postCallGraceSeconds: 15, idlePauseSeconds: 300 }, now)
  // Generic browser anonymous mic maps to inCall through Service.captureActive (micInUse || dictationActive).
  Model.setSmartPauseSignals(st, { inCall: true }, now)
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 300 })
  let t = now
  let last = null
  for (let i = 0; i < 80; i++) {
    t += 5000
    last = Model.tick(st, 5, t, 5000, 5000, "browser")
    assert.notEqual(last.event, "break_required", "recording/call must not interrupt at the deadline")
  }
  assert.equal(st.workedSeconds, 300, "work accumulates to the deadline and holds waiting")
  assert.equal(last.event, "deferred")
  assert.equal(last.deferReason, Model.DEFER_REASONS.IN_CALL)
  assert.equal(Model.isBreakPhase(st.phase), false)
  assert.equal(st.completedToday, 0)
  assert.equal(st.microBreaksSinceLong, 0)
  assert.equal(st.usage.totalActiveSeconds, 400, "screen-time stats keep accumulating during capture/call")
  assert.equal(st.usage.appSeconds.browser, 400)

  // Ending the call (Service effectiveUserIdle becomes false with it): post-call grace still defers, then the pending break fires normally.
  Model.setSmartPauseSignals(st, { inCall: false }, t)
  Model.setEnvironmentSignals(st, { userIdle: false })
  t += 5000
  last = Model.tick(st, 5, t, 5000, 5000, "browser")
  assert.equal(last.event, "deferred")
  assert.equal(last.deferReason, Model.DEFER_REASONS.POST_CALL_GRACE)
  t += 12000
  last = Model.tick(st, 5, t, 12000, 5000, "browser")
  assert.equal(last.event, "break_required")
  assert.equal(Model.isBreakPhase(st.phase), true)
  assert.equal(st.completedToday, 0)
})

test("tideOpacity setting: quiet default 25, 0 turns tide off, IPC 0..100, persistence and legacy restore", () => {
  const now = 1700000000000
  const st = Model.createState({}, now)
  assert.equal(st.settings.tideOpacity, 25)
  assert.equal(Model.applyConfigPatch(st, { tideOpacity: 0 }, now + 1000).ok, true)
  assert.equal(st.settings.tideOpacity, 0)
  assert.equal(Model.applyConfigPatch(st, { tideOpacity: 100 }, now + 2000).ok, true)
  assert.equal(st.settings.tideOpacity, 100)
  const ok50 = Model.applyConfigPatch(st, { tideOpacity: "50" }, now + 3000)
  assert.equal(ok50.ok, true)
  assert.equal(ok50.applied.tideOpacity, 50)
  assert.equal(st.settings.tideOpacity, 50)
  for (const bad of [-1, 101, 50.5, "abc", ""]) {
    const before = st.settings.tideOpacity
    const res = Model.applyConfigPatch(st, { tideOpacity: bad }, now + 4000)
    assert.equal(res.ok, false, `tideOpacity=${bad} must be rejected`)
    assert.equal(res.error, "invalid_tideOpacity")
    assert.equal(st.settings.tideOpacity, before)
  }
  // Atomic JSON patch and preset changes preserve the tide setting.
  assert.equal(Model.applyConfigPatch(st, { tideOpacity: 0, workSeconds: 1500 }, now + 5500).ok, true)
  Model.applyPreset(st, "stretchly", now + 6000)
  assert.equal(st.settings.tideOpacity, 0)
  assert.equal(Model.applyConfigPatch(st, { tideOpacity: 50 }, now + 7000).ok, true)
  // Persist -> restore keeps the value; legacy saves without it use the quiet default.
  const restored = Model.restoreAfterRestart(Model.serializeState(st), {}, now + 8000)
  assert.equal(restored.settings.tideOpacity, 50)
  const offRestored = Model.restoreAfterRestart(JSON.stringify({ settings: { tideOpacity: 0 } }), {}, now + 9000)
  assert.equal(offRestored.settings.tideOpacity, 0)
  const legacy = Model.restoreAfterRestart(JSON.stringify({ settings: { preset: "20-20-20" } }), {}, now + 10000)
  assert.equal(legacy.settings.tideOpacity, 25)
  const clamped = Model.restoreAfterRestart(JSON.stringify({ settings: { tideOpacity: 250 } }), {}, now + 11000)
  assert.equal(clamped.settings.tideOpacity, 100)
  const contract = Model.buildDescribeContract("x")
  assert.equal(contract.settableKeys.tideOpacity.type, "integer")
  assert.equal(contract.settableKeys.tideOpacity.min, 0)
  assert.equal(contract.settableKeys.tideOpacity.max, 100)
})
