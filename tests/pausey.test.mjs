import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = path.resolve(__dirname, "..")

function loadModel() {
  const src = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyModel.js"), "utf8")
  // Strip Qt QML `.pragma library` directive for Node execution.
  const cleanSrc = src.replace(/^\s*\.pragma\s+library\s*\n/, "")
  const sandbox = { module: { exports: {} }, exports: {}, Date, Math, Number, String, Array, Object, JSON, isFinite }
  vm.runInNewContext(cleanSrc, sandbox, { filename: "PauseyModel.js" })
  return sandbox.module.exports
}

const Model = loadModel()

test("Stretchly dual-tier rhythm alternates microbreaks and long breaks across presets", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  assert.equal(st.settings.workSeconds, 1200)
  assert.equal(st.settings.microBreakSeconds, 20)
  assert.equal(st.settings.longBreakSeconds, 180)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.MICRO)

  // Complete 2 microbreaks -> 3rd cycle must be a long break.
  for (let cycle = 0; cycle < 2; cycle++) {
    Model.requireBreak(st, now + cycle * 1000)
    assert.equal(st.breakKind, Model.BREAK_KINDS.MICRO)
    Model.setOverlayState(st, true, 1, 1, now + cycle * 1000)
    for (let s = 0; s < 20; s++) {
      Model.tick(st, 1, now + s * 1000, 1000)
    }
    assert.equal(st.phase, Model.PHASES.WORKING)
  }
  assert.equal(st.microCompletedToday, 2)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.LONG)

  // Now trigger long break and complete 180s.
  Model.requireBreak(st, now + 50000)
  assert.equal(st.breakKind, Model.BREAK_KINDS.LONG)
  Model.setOverlayState(st, true, 1, 1, now + 50000)
  for (let s = 0; s < 180; s++) {
    Model.tick(st, 1, now + 50000 + s * 1000, 1000)
  }
  assert.equal(st.longCompletedToday, 1)
  assert.equal(st.completedToday, 3)
  assert.equal(st.microBreaksSinceLong, 0)
  assert.equal(Model.upcomingBreakKind(st), Model.BREAK_KINDS.MICRO)

  // Switch preset to deep50 and verify boundaries.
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

  // Count 5 valid seconds.
  for (let i = 0; i < 5; i++) Model.tick(st, 1, now + i * 1000, 1000)
  assert.equal(st.breakCountedSeconds, 5)
  assert.equal(st.phase, Model.PHASES.BREAK_ACTIVE)

  // Display turned off -> MUST NOT count.
  Model.setEnvironmentSignals(st, { displayOn: false })
  let res = Model.tick(st, 1, now + 6000, 1000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.DISPLAY_OFF)
  assert.equal(st.breakCountedSeconds, 5)

  // Display back on, session locked -> MUST NOT count.
  Model.setEnvironmentSignals(st, { displayOn: true, sessionUnlocked: false })
  res = Model.tick(st, 1, now + 7000, 1000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.SESSION_LOCKED)
  assert.equal(st.breakCountedSeconds, 5)

  // Unlock + partial multi-monitor coverage (1 of 2 screens) -> MUST NOT count.
  Model.setEnvironmentSignals(st, { sessionUnlocked: true })
  Model.setOverlayState(st, true, 1, 2, now + 8000)
  res = Model.tick(st, 1, now + 8000, 1000)
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.OVERLAY_HIDDEN)
  assert.equal(st.breakCountedSeconds, 5)

  // Full coverage restored, then laptop sleeps 25s -> MUST NOT grant free rest.
  Model.setOverlayState(st, true, 2, 2, now + 9000)
  res = Model.tick(st, 1, now + 34000, 25000)
  assert.equal(res.event, "break_paused")
  assert.equal(st.pauseReason, Model.PAUSE_REASONS.SYSTEM_SLEEPING)
  assert.equal(st.breakCountedSeconds, 5)

  // Normal awake tick resumes counting.
  res = Model.tick(st, 1, now + 35000, 1000)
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
    outcome = Model.tick(st, 1, now + i * 1000, 1000)
  }
  assert.equal(outcome.event, "safety_released")
  assert.equal(st.phase, Model.PHASES.WORKING)
  assert.equal(st.completedToday, 0)
  assert.equal(st.safetyReleasesToday, 1)
})

test("Restart recovery restores unfinished break without granting free credit", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  Model.requireBreak(st, now)
  Model.setOverlayState(st, true, 1, 1, now)
  for (let i = 0; i < 8; i++) Model.tick(st, 1, now + i * 1000, 1000)
  const raw = Model.serializeState(st)

  const restored = Model.restoreAfterRestart(raw, {}, now + 30000)
  assert.equal(restored.phase, Model.PHASES.BREAK_REQUIRED)
  assert.equal(restored.breakCountedSeconds, 8)
  assert.equal(restored.completedToday, 0)
})

test("Gentle vs Strict postpone and Hold-to-Shoo emergency bypass budget", () => {
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20", strictMode: false, maxBypassesPerDay: 2 }, now)
  st.workedSeconds = st.settings.workSeconds - 8
  st.phase = Model.PHASES.WARNING
  assert.equal(Model.canPostpone(st), true)

  // Postpone once succeeds; second postpone in same cycle is blocked.
  const p1 = Model.postponeBreak(st, 120, now)
  assert.equal(p1.ok, true)
  assert.equal(st.workedSeconds, st.settings.workSeconds - 120)
  st.phase = Model.PHASES.WARNING
  assert.equal(Model.canPostpone(st), false)

  // Strict mode disallows postpone entirely and increases hold duration to 3000ms.
  st.postponeUsedThisCycle = false
  st.settings.strictMode = true
  assert.equal(Model.canPostpone(st), false)
  assert.equal(Model.holdDurationMs(st), 3000)

  // Emergency bypass respects daily limit and never counts as completed break.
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

  // In call -> deferred
  Model.setSmartPauseSignals(st, { inCall: true }, now)
  let res = Model.tick(st, 1, now + 1000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.IN_CALL)

  // Call ends -> post-call grace holds for 15s
  Model.setSmartPauseSignals(st, { inCall: false }, now + 2000)
  res = Model.tick(st, 1, now + 5000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.POST_CALL_GRACE)

  // After grace expires, DND defers
  Model.setSmartPauseSignals(st, { dndActive: true }, now + 20000)
  res = Model.tick(st, 1, now + 21000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.DND)

  // DND off, fullscreen on -> defers
  Model.setSmartPauseSignals(st, { dndActive: false, fullscreenActive: true }, now + 22000)
  res = Model.tick(st, 1, now + 23000, 1000)
  assert.equal(res.event, "deferred")
  assert.equal(res.deferReason, Model.DEFER_REASONS.FULLSCREEN)

  // All clear -> triggers break!
  Model.setSmartPauseSignals(st, { fullscreenActive: false, typingActive: false }, now + 24000)
  res = Model.tick(st, 1, now + 25000, 1000)
  assert.equal(res.event, "break_required")
})

test("Native zero-fork parsers handle Hyprland, quiet.json, logind, and markup sanitization", () => {
  const monOff = Model.evaluateHyprMonitors([{ lastIpcObject: { dpmsStatus: false } }])
  assert.equal(monOff.displayOn, false)
  assert.equal(monOff.known, true)

  const monOn = Model.evaluateHyprMonitors([
    { lastIpcObject: { dpmsStatus: false } },
    { lastIpcObject: { dpmsStatus: true } }
  ])
  assert.equal(monOn.displayOn, true)
  assert.equal(monOn.expectedScreens, 2)

  assert.equal(Model.evaluateHyprFullscreen([{ lastIpcObject: { fullscreen: 2 } }]), true)
  assert.equal(Model.evaluateHyprFullscreen([{ lastIpcObject: { fullscreen: 1 } }]), false)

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

test("Static quality & security gates: zero high-frequency subprocess polling, PlainText only, zero bash -c, zero engineer jargon in UI", () => {
  const qmlFiles = ["Service.qml", "Overlay.qml", "BreakStage.qml", "BarWidget.qml", "PopupContent.qml", "GuardianPet.qml", "PlainText.qml"]
  for (const file of qmlFiles) {
    const content = fs.readFileSync(path.join(PLUGIN_DIR, file), "utf8")
    // No bash -c / sh -c shell interpolation anywhere
    assert.ok(!/\b(?:bash|sh)\s+-l?c\b/.test(content), `${file} must not invoke bash/sh -c`)
    // No legacy subprocess polling commands
    assert.ok(!/"hyprctl"/.test(content), `${file} must not fork hyprctl`)
    assert.ok(!/"loginctl"/.test(content), `${file} must not fork loginctl`)
    assert.ok(!/"wpctl"/.test(content), `${file} must not fork wpctl`)
    // Every raw Text {} block (outside PlainText.qml itself) must not exist — use PlainText!
    if (file !== "PlainText.qml") {
      assert.ok(!/^\s*Text\s*\{/m.test(content), `${file} must use PlainText instead of raw Text`)
    }
    // No engineer debug jargon leaked into UI QML
    for (const forbidden of ["failSafeRemaining", "ignoredBreakSeconds", "displayVerified", "lockVerified", "Unverified"]) {
      if (file !== "Service.qml") {
        assert.ok(!content.includes(forbidden), `${file} must not expose internal debug identifier ${forbidden}`)
      }
    }
  }

  // Verify i18n files have matching keys and zero engineer jargon
  const en = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
  const zhCN = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/zh-CN.json"), "utf8"))
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zhCN).sort())
  const allStrings = JSON.stringify(en) + JSON.stringify(zhCN)
  for (const jargon of ["Unverified", "ignoredBreak", "failSafe", "未验证", "fail-safe"]) {
    assert.ok(!allStrings.includes(jargon), `i18n must not contain debug jargon: ${jargon}`)
  }

  // Verify Overlay uses true lock-screen Exclusive keyboard focus
  const overlaySrc = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  assert.ok(overlaySrc.includes("WlrKeyboardFocus.Exclusive"), "Overlay must use WlrKeyboardFocus.Exclusive for breaks")

  // Verify animated pets ship real multi-frame animated WebP assets and GuardianPet controls playback
  for (const petAsset of ["assets/pet-cat.webp", "assets/pet-corgi.webp"]) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, petAsset))
    assert.ok(raw.subarray(0, 4).toString("ascii") === "RIFF", `${petAsset} must be RIFF/WebP`)
    assert.ok(raw.includes(Buffer.from("ANIM")), `${petAsset} must contain WebP ANIM chunk`)
    assert.ok(raw.includes(Buffer.from("ANMF")), `${petAsset} must contain multiple WebP ANMF frames`)
  }
  const petQml = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianPet.qml"), "utf8")
  assert.ok(petQml.includes("AnimatedImage"), "GuardianPet must use AnimatedImage")
  assert.ok(petQml.includes("playing:"), "GuardianPet must bind playing state for pause/reduceMotion")
})
