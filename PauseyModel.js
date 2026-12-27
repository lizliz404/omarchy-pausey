.pragma library
.import "PauseyCore.js" as Core
.import "PauseyGuardian.js" as Guardian
.import "PauseyUsage.js" as Usage

// Stable public facade: QML callers keep using Model.* while implementations
// live in Core (primitives), Guardian (pack parsing), and Usage (screen time).

var clampInt = Core.clampInt
var sanitizeText = Core.sanitizeText
var localDayKey = Core.localDayKey
var nextIdleLeadSeconds = Core.nextIdleLeadSeconds
var formatMMSS = Core.formatMMSS
var formatCompactDuration = Core.formatCompactDuration
var formatDurationHuman = Core.formatDurationHuman

var PET_PRESETS = Guardian.PET_PRESETS
var PROCEDURAL_PET_STYLES = Guardian.PROCEDURAL_PET_STYLES
var MAX_CUSTOM_SCAN_FILES = Guardian.MAX_CUSTOM_SCAN_FILES
var MAX_CUSTOM_SCAN_BYTES = Guardian.MAX_CUSTOM_SCAN_BYTES
var MAX_MANIFEST_BYTES = Guardian.MAX_MANIFEST_BYTES
var isValidCustomGuardianId = Guardian.isValidCustomGuardianId
var isProceduralPet = Guardian.isProceduralPet
var isCustomPetPreset = Guardian.isCustomPetPreset
var customGuardianIdFromPreset = Guardian.customGuardianIdFromPreset
var normalizePetPreset = Guardian.normalizePetPreset
var validatePackRelativePath = Guardian.validatePackRelativePath
var parseGuardianManifest = Guardian.parseGuardianManifest
var classifyCustomPetFiles = Guardian.classifyCustomPetFiles
var appendCustomScanChunk = Guardian.appendCustomScanChunk
var parseManifestStat = Guardian.parseManifestStat

var RANGES = Usage.RANGES
var HISTORY_MAX_DAYS = Usage.HISTORY_MAX_DAYS
var normalizeRange = Usage.normalizeRange
var createEmptyUsage = Usage.createEmptyUsage
var normalizeAppId = Usage.normalizeAppId
var normalizeDayAppSeconds = Usage.normalizeDayAppSeconds
var normalizeHistory = Usage.normalizeHistory
var averageHistoryActiveSeconds = Usage.averageHistoryActiveSeconds
var niceCeilingSeconds = Usage.niceCeilingSeconds
var aggregateRange = Usage.aggregateRange
var prettifyAppName = Usage.prettifyAppName
var normalizeUsage = Usage.normalizeUsage
var rolloverDayIfNeeded = Usage.rolloverDayIfNeeded
var clearUsage = Usage.clearUsage
var recordActiveUsage = Usage.recordActiveUsage
var computeTopApps = Usage.computeTopApps

var SCHEMA_VERSION = 3

var PHASES = {
  WORKING: "working",
  WARNING: "warning",
  BREAK_REQUIRED: "break_required",
  BREAK_ACTIVE: "break_active",
  BREAK_PAUSED: "break_paused"
}

var BREAK_KINDS = {
  MICRO: "micro",
  LONG: "long"
}

var PAUSE_REASONS = {
  NONE: "",
  DISPLAY_OFF: "display_off",
  SESSION_LOCKED: "session_locked",
  SYSTEM_SLEEPING: "system_sleeping",
  OVERLAY_HIDDEN: "overlay_hidden",
  APP_RESTARTED: "app_restarted"
}

var DEFER_REASONS = {
  NONE: "",
  IN_CALL: "in_call",
  POST_CALL_GRACE: "post_call_grace",
  DND: "dnd",
  FULLSCREEN: "fullscreen",
  PASSIVE: "passive",
  TYPING_GRACE: "typing_grace"
}

var PRESETS = {
  "20-20-20": {
    id: "20-20-20",
    workSeconds: 20 * 60,
    microBreakSeconds: 20,
    longBreakSeconds: 3 * 60,
    microsPerLong: 2,
    microWarnSeconds: 10,
    longWarnSeconds: 20,
    microPostponeSeconds: 2 * 60,
    longPostponeSeconds: 5 * 60
  },
  stretchly: {
    id: "stretchly",
    workSeconds: 10 * 60,
    microBreakSeconds: 20,
    longBreakSeconds: 5 * 60,
    microsPerLong: 2,
    microWarnSeconds: 10,
    longWarnSeconds: 30,
    microPostponeSeconds: 2 * 60,
    longPostponeSeconds: 5 * 60
  },
  deep50: {
    id: "deep50",
    workSeconds: 50 * 60,
    microBreakSeconds: 30,
    longBreakSeconds: 5 * 60,
    microsPerLong: 1,
    microWarnSeconds: 15,
    longWarnSeconds: 30,
    microPostponeSeconds: 3 * 60,
    longPostponeSeconds: 5 * 60
  }
}

var LANGUAGES = ["auto", "en", "zh-CN"]

// Prompt pool sizes must match the prompt.micro.*/prompt.long.* catalogs in
// i18n/en.json + i18n/zh-CN.json (asserted by tests/break-stage-20s.test.mjs).
var MICRO_PROMPT_COUNT = 12
var LONG_PROMPT_COUNT = 8

var DEFAULT_SETTINGS = {
  preset: "20-20-20",
  workSeconds: 20 * 60,
  microBreakSeconds: 20,
  longBreakSeconds: 3 * 60,
  microsPerLong: 2,
  microWarnSeconds: 10,
  longWarnSeconds: 20,
  microPostponeSeconds: 2 * 60,
  longPostponeSeconds: 5 * 60,
  strictMode: false,
  maxBypassesPerDay: 2,
  idlePauseSeconds: 5 * 60,
  postCallGraceSeconds: 15,
  typingGraceSeconds: 12,
  sleepGapMs: 60000,
  soundEnabled: true,
  tideOpacity: 25,
  smartPauseEnabled: true,
  usageTrackingEnabled: true,
  autoRhythmEnabled: true,
  workSecondsPinned: false,
  petPreset: "minimal",
  lastNonMinimalPetPreset: "custom",
  language: "auto"
}


function normalizePreset(val) {
  var s = String(val || "").trim().toLowerCase()
  return PRESETS[s] ? s : "20-20-20"
}



function normalizeLanguage(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s === "en" || s === "en-us" || s === "en-gb" || s === "english") return "en"
  if (s === "zh" || s === "zh-cn" || s === "zh-hans" || s === "zh-tw" || s === "chinese") return "zh-CN"
  return "auto"
}


function normalizeSettings(input) {
  var src = input && typeof input === "object" ? input : {}
  var presetId = normalizePreset(src.preset)
  var p = PRESETS[presetId]
  return {
    preset: presetId,
    workSeconds: clampInt(src.workSeconds, 60, 4 * 3600, p.workSeconds),
    microBreakSeconds: clampInt(src.microBreakSeconds, 10, 5 * 60, p.microBreakSeconds),
    longBreakSeconds: clampInt(src.longBreakSeconds, 30, 30 * 60, p.longBreakSeconds),
    microsPerLong: clampInt(src.microsPerLong, 0, 8, p.microsPerLong),
    microWarnSeconds: clampInt(src.microWarnSeconds, 5, 60, p.microWarnSeconds),
    longWarnSeconds: clampInt(src.longWarnSeconds, 5, 90, p.longWarnSeconds),
    microPostponeSeconds: clampInt(src.microPostponeSeconds, 30, 15 * 60, p.microPostponeSeconds),
    longPostponeSeconds: clampInt(src.longPostponeSeconds, 60, 20 * 60, p.longPostponeSeconds),
    strictMode: src.strictMode === true,
    maxBypassesPerDay: clampInt(src.maxBypassesPerDay, 0, 10, DEFAULT_SETTINGS.maxBypassesPerDay),
    idlePauseSeconds: clampInt(src.idlePauseSeconds, 60, 3600, DEFAULT_SETTINGS.idlePauseSeconds),
    postCallGraceSeconds: clampInt(src.postCallGraceSeconds, 0, 120, DEFAULT_SETTINGS.postCallGraceSeconds),
    typingGraceSeconds: clampInt(src.typingGraceSeconds, 0, 30, DEFAULT_SETTINGS.typingGraceSeconds),
    sleepGapMs: clampInt(src.sleepGapMs, 60000, 300000, DEFAULT_SETTINGS.sleepGapMs),
    soundEnabled: src.soundEnabled !== false,
    tideOpacity: clampInt(src.tideOpacity, 0, 100, DEFAULT_SETTINGS.tideOpacity),
    smartPauseEnabled: src.smartPauseEnabled !== false,
    usageTrackingEnabled: src.usageTrackingEnabled !== false,
    autoRhythmEnabled: src.autoRhythmEnabled !== false,
    workSecondsPinned: src.workSecondsPinned === true,
    petPreset: normalizePetPreset(src.petPreset || DEFAULT_SETTINGS.petPreset),
    lastNonMinimalPetPreset: (function() {
      var pet = normalizePetPreset(src.petPreset || DEFAULT_SETTINGS.petPreset)
      if (pet !== "minimal") return pet
      var remembered = normalizePetPreset(src.lastNonMinimalPetPreset || "")
      return remembered !== "minimal" ? remembered : DEFAULT_SETTINGS.lastNonMinimalPetPreset
    })(),
    language: normalizeLanguage(src.language)
  }
}


function createState(settingsInput, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var settings = normalizeSettings(settingsInput)
  return {
    schemaVersion: SCHEMA_VERSION,
    dayKey: localDayKey(ts),
    phase: PHASES.WORKING,
    standby: false,
    breakKind: settings.microsPerLong === 0 ? BREAK_KINDS.LONG : BREAK_KINDS.MICRO,
    microBreaksSinceLong: 0,
    workedSeconds: 0,
    breakCountedSeconds: 0,
    ignoredBreakSeconds: 0,
    pauseReason: PAUSE_REASONS.NONE,
    postponeUsedThisCycle: false,
    completedToday: 0,
    microCompletedToday: 0,
    longCompletedToday: 0,
    bypassesToday: 0,
    safetyReleasesToday: 0,
    promptIndex: 0,
    microPromptIndex: 0,
    longPromptIndex: 0,
    lastUpdatedMs: ts,
    settings: settings,
    environment: {
      overlayVisible: false,
      overlayScreens: 0,
      expectedScreens: 1,
      displayOn: true,
      sessionUnlocked: true,
      systemAwake: true,
      userIdle: false,
      idleSeconds: 0
    },
    smartPause: {
      inCall: false,
      dndActive: false,
      fullscreenActive: false,
      passiveUse: false,
      typingActive: false,
      callEndedAtMs: 0,
      typingDeferStartedAtMs: 0,
      deferReason: DEFER_REASONS.NONE
    },
    usage: createEmptyUsage(),
    history: []
  }
}

function isBreakPhase(phase) {
  return phase === PHASES.BREAK_REQUIRED || phase === PHASES.BREAK_ACTIVE || phase === PHASES.BREAK_PAUSED
}

function upcomingBreakKind(state) {
  if (!state || !state.settings) return BREAK_KINDS.MICRO
  if (state.settings.microsPerLong <= 0) return BREAK_KINDS.LONG
  return state.microBreaksSinceLong >= state.settings.microsPerLong
    ? BREAK_KINDS.LONG
    : BREAK_KINDS.MICRO
}

function activeBreakDurationSeconds(state) {
  if (!state || !state.settings) return 20
  var kind = isBreakPhase(state.phase) ? state.breakKind : upcomingBreakKind(state)
  return kind === BREAK_KINDS.LONG
    ? state.settings.longBreakSeconds
    : state.settings.microBreakSeconds
}

function activeWarnSeconds(state) {
  if (!state || !state.settings) return 10
  var kind = upcomingBreakKind(state)
  return kind === BREAK_KINDS.LONG
    ? state.settings.longWarnSeconds
    : state.settings.microWarnSeconds
}

function activePostponeSeconds(state) {
  if (!state || !state.settings) return 120
  var kind = isBreakPhase(state.phase) ? state.breakKind : upcomingBreakKind(state)
  return kind === BREAK_KINDS.LONG
    ? state.settings.longPostponeSeconds
    : state.settings.microPostponeSeconds
}

function holdDurationMs(state) {
  return state && state.settings && state.settings.strictMode ? 3000 : 2500
}

function failSafeTimeoutSeconds(state) {
  var dur = activeBreakDurationSeconds(state)
  return Math.max(120, Math.min(600, dur * 2))
}


function canCountBreakSecond(env) {
  if (!env) return false
  return env.overlayVisible === true
    && env.displayOn === true
    && env.sessionUnlocked === true
    && env.systemAwake === true
}

function primaryPauseReason(env) {
  if (!env) return PAUSE_REASONS.OVERLAY_HIDDEN
  if (!env.systemAwake) return PAUSE_REASONS.SYSTEM_SLEEPING
  if (!env.sessionUnlocked) return PAUSE_REASONS.SESSION_LOCKED
  if (!env.displayOn) return PAUSE_REASONS.DISPLAY_OFF
  if (!env.overlayVisible) return PAUSE_REASONS.OVERLAY_HIDDEN
  return PAUSE_REASONS.NONE
}

function canPostpone(state) {
  if (!state || !state.settings) return false
  if (state.settings.strictMode) return false
  if (state.postponeUsedThisCycle) return false
  if (state.standby) return false
  if (state.phase === PHASES.WARNING) return true
  if (state.phase === PHASES.BREAK_REQUIRED) return true
  if (state.phase === PHASES.BREAK_ACTIVE && state.breakCountedSeconds <= 15) return true
  return false
}

function shouldPeek(state) {
  if (!state || state.standby || isBreakPhase(state.phase)) return false
  if (!state.environment.displayOn || !state.environment.sessionUnlocked || state.environment.userIdle) return false
  if (state.smartPause && state.smartPause.deferReason !== DEFER_REASONS.NONE) return false
  var remaining = Math.max(0, state.settings.workSeconds - state.workedSeconds)
  var warn = activeWarnSeconds(state)
  return remaining > 0 && remaining <= warn
}

function presetWorkSeconds(presetId) { return PRESETS[normalizePreset(presetId)].workSeconds }

function applyPreset(state, presetId, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var id = normalizePreset(presetId)
  var p = PRESETS[id]
  state.settings.preset = id
  state.settings.workSeconds = p.workSeconds
  state.settings.microBreakSeconds = p.microBreakSeconds
  state.settings.longBreakSeconds = p.longBreakSeconds
  state.settings.microsPerLong = p.microsPerLong
  state.settings.microWarnSeconds = p.microWarnSeconds
  state.settings.longWarnSeconds = p.longWarnSeconds
  state.settings.microPostponeSeconds = p.microPostponeSeconds
  state.settings.longPostponeSeconds = p.longPostponeSeconds
  if (!isBreakPhase(state.phase)) {
    state.workedSeconds = Math.min(state.workedSeconds, Math.max(0, p.workSeconds - 1))
    state.microBreaksSinceLong = Math.min(state.microBreaksSinceLong, p.microsPerLong)
    state.breakKind = upcomingBreakKind(state)
  }
  state.lastUpdatedMs = ts
  return id
}

function setEnvironmentSignals(state, patch) {
  if (!state || !patch || typeof patch !== "object") return
  var env = state.environment
  if (typeof patch.displayOn === "boolean") env.displayOn = patch.displayOn
  if (typeof patch.sessionUnlocked === "boolean") env.sessionUnlocked = patch.sessionUnlocked
  if (typeof patch.systemAwake === "boolean") env.systemAwake = patch.systemAwake
  if (typeof patch.userIdle === "boolean") {
    var wasIdle = env.userIdle === true
    env.userIdle = patch.userIdle
    if (patch.userIdle && !wasIdle) {
      var idleLeadSeconds = clampInt(patch.initialIdleSeconds, 0, 86400, 0)
      env.idleSeconds = idleLeadSeconds
      // System IdleMonitor edge: roll back the real usage credited during the
      // no-input lead-in. Capture/call, locks and restarted sessions are never touched.
      var creditedWork = !isBreakPhase(state.phase) && state.standby !== true
        && env.displayOn === true && env.sessionUnlocked === true && env.systemAwake === true
      if (creditedWork && (!state.smartPause || state.smartPause.inCall !== true)) {
        var edgeTs = typeof patch.nowMs === "number" && isFinite(patch.nowMs)
          ? patch.nowMs : (state.lastUpdatedMs || 0)
        Usage.rollbackRecentUsage(state, edgeTs - idleLeadSeconds * 1000)
        state.usageLedger = []
      }
    }
  }
  if (patch.sessionUnlocked === false || patch.displayOn === false || patch.systemAwake === false) {
    state.usageLedger = []
  }
  if (typeof patch.expectedScreens === "number" && isFinite(patch.expectedScreens)) {
    env.expectedScreens = clampInt(patch.expectedScreens, 1, 16, env.expectedScreens)
  }
}

function setSmartPauseSignals(state, patch, nowMs) {
  if (!state || !patch || typeof patch !== "object") return
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var sp = state.smartPause
  if (typeof patch.inCall === "boolean") {
    if (sp.inCall && !patch.inCall) {
      sp.callEndedAtMs = ts
    }
    sp.inCall = patch.inCall
  }
  if (typeof patch.dndActive === "boolean") sp.dndActive = patch.dndActive
  if (typeof patch.passiveUse === "boolean") sp.passiveUse = patch.passiveUse
  if (typeof patch.fullscreenActive === "boolean") sp.fullscreenActive = patch.fullscreenActive
  if (typeof patch.typingActive === "boolean") {
    sp.typingActive = patch.typingActive
    if (!patch.typingActive) sp.typingDeferStartedAtMs = 0
  }
}

function computeDeferReason(state, nowMs) {
  if (!state.settings.smartPauseEnabled) return DEFER_REASONS.NONE
  var sp = state.smartPause
  if (sp.inCall) return DEFER_REASONS.IN_CALL
  if (sp.callEndedAtMs > 0 && (nowMs - sp.callEndedAtMs) < state.settings.postCallGraceSeconds * 1000) {
    return DEFER_REASONS.POST_CALL_GRACE
  }
  if (sp.dndActive) return DEFER_REASONS.DND
  if (sp.fullscreenActive) return DEFER_REASONS.FULLSCREEN
  if (sp.passiveUse) return DEFER_REASONS.PASSIVE
  var remaining = Math.max(0, state.settings.workSeconds - state.workedSeconds)
  if (remaining <= 5 && sp.typingActive && state.settings.typingGraceSeconds > 0) {
    if (sp.typingDeferStartedAtMs === 0) sp.typingDeferStartedAtMs = nowMs
    if ((nowMs - sp.typingDeferStartedAtMs) < state.settings.typingGraceSeconds * 1000) {
      return DEFER_REASONS.TYPING_GRACE
    }
  }
  return DEFER_REASONS.NONE
}

function setOverlayState(state, visible, screenCount, expectedScreens, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var expected = clampInt(expectedScreens, 1, 16, state.environment.expectedScreens || 1)
  var covered = clampInt(screenCount, 0, 16, visible ? expected : 0)
  state.environment.expectedScreens = expected
  state.environment.overlayScreens = covered
  state.environment.overlayVisible = visible === true && covered >= expected
  state.lastUpdatedMs = ts

  if (state.phase === PHASES.BREAK_REQUIRED && canCountBreakSecond(state.environment)) {
    state.phase = PHASES.BREAK_ACTIVE
    state.pauseReason = PAUSE_REASONS.NONE
  } else if (state.phase === PHASES.BREAK_ACTIVE && !state.environment.overlayVisible) {
    state.phase = PHASES.BREAK_PAUSED
    state.pauseReason = PAUSE_REASONS.OVERLAY_HIDDEN
  } else if (state.phase === PHASES.BREAK_PAUSED && canCountBreakSecond(state.environment)) {
    state.phase = PHASES.BREAK_ACTIVE
    state.pauseReason = PAUSE_REASONS.NONE
  }
}

function requireBreak(state, nowMs, note, forcedKind) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  rolloverDayIfNeeded(state, ts)
  var kind = forcedKind === BREAK_KINDS.LONG || forcedKind === BREAK_KINDS.MICRO
    ? forcedKind
    : upcomingBreakKind(state)
  state.standby = false
  state.breakKind = kind
  state.phase = canCountBreakSecond(state.environment) ? PHASES.BREAK_ACTIVE : PHASES.BREAK_REQUIRED
  state.breakCountedSeconds = 0
  state.ignoredBreakSeconds = 0
  state.pauseReason = PAUSE_REASONS.NONE
  state.usageLedger = []
  state.smartPause.deferReason = DEFER_REASONS.NONE
  state.smartPause.typingDeferStartedAtMs = 0
  // Per-kind continuous rotation: each kind shows its current prompt, then advances
  // its own counter, so micro and long prompts each cycle through the whole pool with
  // no repeats within a cycle and neither kind disturbs the other's sequence.
  // state.promptIndex mirrors the active kind's index for the existing
  // Service -> Overlay -> BreakStage contract.
  if (kind === BREAK_KINDS.LONG) {
    state.promptIndex = clampInt(state.longPromptIndex, 0, LONG_PROMPT_COUNT - 1, 0)
    state.longPromptIndex = (state.promptIndex + 1) % LONG_PROMPT_COUNT
  } else {
    state.promptIndex = clampInt(state.microPromptIndex, 0, MICRO_PROMPT_COUNT - 1, 0)
    state.microPromptIndex = (state.promptIndex + 1) % MICRO_PROMPT_COUNT
  }
  state.lastUpdatedMs = ts
}

// Auto rhythm (default on): at a completed break, nudge the work interval
// by one coarse 5-minute step — up when the break was postponed, otherwise
// back toward the active preset. Off-grid (exact agent/IPC) values are left
// untouched, so precise machine configuration always wins.
function autoAdjustRhythm(state) {
  if (!state || !state.settings || state.settings.autoRhythmEnabled === false) return null
  if (state.settings.workSecondsPinned === true) return null
  var cur = state.settings.workSeconds
  if (typeof cur !== "number" || (cur % 300) !== 0) return null
  var presetWork = PRESETS[normalizePreset(state.settings.preset)].workSeconds
  var next = cur
  // Cap at the manual gear ceiling (5400s): never shrink a longer interval.
  if (state.postponeUsedThisCycle === true) next = Math.min(5400, cur + 300)
  else if (cur > presetWork) next = Math.max(presetWork, cur - 300)
  else if (cur < presetWork) next = Math.min(presetWork, cur + 300)
  if (next === cur) return null
  state.settings.workSeconds = next
  return next
}

function finishCycleAfterBreak(state, completed, nowMs) {
  if (completed) autoAdjustRhythm(state)
  if (completed) {
    if (state.breakKind === BREAK_KINDS.LONG) {
      state.microBreaksSinceLong = 0
      state.longCompletedToday += 1
    } else {
      state.microBreaksSinceLong += 1
      state.microCompletedToday += 1
    }
    state.completedToday += 1
    if (state.usage && state.settings && state.settings.usageTrackingEnabled !== false) {
      var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
      var hour = clampInt(new Date(ts).getHours(), 0, 23, 0)
      if (!Array.isArray(state.usage.hourlyBreaks) || state.usage.hourlyBreaks.length !== 24) {
        state.usage = normalizeUsage(state.usage)
      }
      state.usage.hourlyBreaks[hour] = clampInt((state.usage.hourlyBreaks[hour] || 0) + 1, 0, 500, 1)
      state.usage.currentStreakSeconds = 0
    }
  }
  state.phase = PHASES.WORKING
  state.workedSeconds = 0
  state.breakCountedSeconds = 0
  state.ignoredBreakSeconds = 0
  state.pauseReason = PAUSE_REASONS.NONE
  state.postponeUsedThisCycle = false
  state.smartPause.deferReason = DEFER_REASONS.NONE
  state.smartPause.typingDeferStartedAtMs = 0
  state.usageLedger = []
  state.breakKind = upcomingBreakKind(state)
}

function postponeBreak(state, customSeconds, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  if (!canPostpone(state)) {
    return { ok: false, error: state.settings.strictMode ? "strict_mode" : "not_allowed" }
  }
  var defaultSec = activePostponeSeconds(state)
  var secs = clampInt(customSeconds, 30, 15 * 60, defaultSec)
  state.postponeUsedThisCycle = true
  state.phase = PHASES.WORKING
  state.breakCountedSeconds = 0
  state.ignoredBreakSeconds = 0
  state.pauseReason = PAUSE_REASONS.NONE
  state.workedSeconds = Math.max(0, state.settings.workSeconds - secs)
  state.usageLedger = []
  state.smartPause.deferReason = DEFER_REASONS.NONE
  state.smartPause.typingDeferStartedAtMs = 0
  state.lastUpdatedMs = ts
  return { ok: true, postponedSeconds: secs }
}

function emergencyBypass(state, rawReason, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  rolloverDayIfNeeded(state, ts)
  if (!isBreakPhase(state.phase)) {
    return { ok: false, error: "not_in_break" }
  }
  if (state.bypassesToday >= state.settings.maxBypassesPerDay) {
    return { ok: false, error: "limit_reached" }
  }
  sanitizeText(rawReason || "Hold-to-shoo", 120)
  state.bypassesToday += 1
  finishCycleAfterBreak(state, false)
  state.lastUpdatedMs = ts
  return { ok: true, bypassesToday: state.bypassesToday }
}

function setStandby(state, on, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  if (isBreakPhase(state.phase) && on === true) return false
  state.standby = on === true
  state.usageLedger = []
  if (state.standby) {
    state.smartPause.deferReason = DEFER_REASONS.NONE
  }
  state.lastUpdatedMs = ts
  return true
}

function tick(state, deltaSeconds, nowMs, wallDeltaMs, expectedIntervalMs, activeAppId, usageDeltaSeconds) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var dt = clampInt(deltaSeconds, 1, 60, 1)
  var usageDt = (usageDeltaSeconds === undefined || usageDeltaSeconds === null)
    ? dt
    : Math.max(0, Math.min(86400, Number(usageDeltaSeconds) || 0))
  rolloverDayIfNeeded(state, ts)
  state.lastUpdatedMs = ts

  var expectedMs = clampInt(expectedIntervalMs, 1000, 30000, 5000)
  var sleepThresholdMs = Math.max(60000, state.settings.sleepGapMs, expectedMs * 6)
  var sleepDetected = typeof wallDeltaMs === "number" && isFinite(wallDeltaMs) && wallDeltaMs > sleepThresholdMs
  if (sleepDetected) {
    state.environment.systemAwake = false
  }

  // Natural idle recovery while working: long away time pauses work clock and clears break debt on return.
  if (!isBreakPhase(state.phase)) {
    if (state.standby) {
      if (sleepDetected) state.environment.systemAwake = true
      if (!sleepDetected && !state.environment.userIdle && state.environment.displayOn && state.environment.sessionUnlocked && usageDt > 0) {
        recordActiveUsage(state, usageDt, ts, activeAppId)
      }
      state.environment.idleSeconds = 0
      return { event: "standby", phase: state.phase, persisted: false }
    }

    if (sleepDetected) {
      state.environment.systemAwake = true
      state.environment.idleSeconds = 0
      state.usageLedger = []
      var resetOnWake = false
      // Real laptop sleep naturally rests the user: reset current work window gently.
      if (wallDeltaMs >= state.settings.idlePauseSeconds * 1000) {
        if (state.workedSeconds > 0 || state.microBreaksSinceLong > 0 || state.phase !== PHASES.WORKING) {
          resetOnWake = true
        }
        state.workedSeconds = 0
        state.microBreaksSinceLong = 0
        state.phase = PHASES.WORKING
        state.postponeUsedThisCycle = false
        state.breakKind = upcomingBreakKind(state)
        if (state.usage) state.usage.currentStreakSeconds = 0
      }
      return { event: "woke_from_sleep", phase: state.phase, persisted: resetOnWake }
    }

    if (!state.environment.displayOn || !state.environment.sessionUnlocked) {
      return { event: "inactive", phase: state.phase, persisted: false }
    }
    // Active capture/call overrides system idle for work accrual (never interrupts, never rests).
    if (state.smartPause.inCall) {
      state.environment.idleSeconds = 0
    }
    if (state.environment.userIdle && !state.smartPause.inCall) {
      state.environment.idleSeconds = clampInt((state.environment.idleSeconds || 0) + dt, 0, 86400, dt)
      state.smartPause.deferReason = DEFER_REASONS.NONE
      return { event: "user_idle", phase: state.phase, persisted: false }
    }

    if ((state.environment.idleSeconds || 0) > 0) {
      var restedIdle = state.environment.idleSeconds >= state.settings.idlePauseSeconds
      state.environment.idleSeconds = 0
      if (restedIdle) {
        var changedByIdle = state.workedSeconds > 0 || state.microBreaksSinceLong > 0 || state.phase !== PHASES.WORKING
        state.workedSeconds = 0
        state.microBreaksSinceLong = 0
        state.phase = PHASES.WORKING
        state.postponeUsedThisCycle = false
        state.smartPause.deferReason = DEFER_REASONS.NONE
        state.breakKind = upcomingBreakKind(state)
        state.usageLedger = []
        if (state.usage) state.usage.currentStreakSeconds = 0
        return { event: "idle_reset", phase: state.phase, persisted: changedByIdle }
      }
    }

    if (usageDt > 0) recordActiveUsage(state, usageDt, ts, activeAppId)

    var defer = computeDeferReason(state, ts)
    state.smartPause.deferReason = defer

    var prevPhase = state.phase
    state.workedSeconds = Math.min(state.settings.workSeconds, state.workedSeconds + dt)
    var left = Math.max(0, state.settings.workSeconds - state.workedSeconds)
    var warn = activeWarnSeconds(state)

    if (left === 0) {
      if (defer !== DEFER_REASONS.NONE) {
        // The interval is complete. Only the interruption waits.
        return { event: "deferred", deferReason: defer, phase: state.phase, persisted: false }
      }
      requireBreak(state, ts)
      return { event: "break_required", breakKind: state.breakKind, phase: state.phase, persisted: true }
    }

    if (left <= warn) {
      state.phase = PHASES.WARNING
      return { event: prevPhase !== PHASES.WARNING ? "warning_entered" : "working", phase: state.phase, persisted: prevPhase !== PHASES.WARNING }
    }

    state.phase = PHASES.WORKING
    return { event: "working", phase: state.phase, persisted: false }
  }

  // Inside a break phase: Earned Rest verification!
  var targetBreakSeconds = activeBreakDurationSeconds(state)
  var valid = canCountBreakSecond(state.environment)

  if (sleepDetected) {
    state.phase = PHASES.BREAK_PAUSED
    state.pauseReason = PAUSE_REASONS.SYSTEM_SLEEPING
    state.ignoredBreakSeconds += clampInt(Math.round(wallDeltaMs / 1000), 1, 600, dt)
    state.environment.systemAwake = true
    if (state.ignoredBreakSeconds >= failSafeTimeoutSeconds(state)) {
      state.safetyReleasesToday += 1
      finishCycleAfterBreak(state, false)
      return { event: "safety_released", phase: state.phase, persisted: true }
    }
    return { event: "break_paused", pauseReason: state.pauseReason, phase: state.phase, persisted: true }
  }

  if (!valid) {
    var reason = primaryPauseReason(state.environment)
    var changedToPaused = state.phase !== PHASES.BREAK_PAUSED || state.pauseReason !== reason
    state.phase = PHASES.BREAK_PAUSED
    state.pauseReason = reason
    state.ignoredBreakSeconds += dt
    if (state.ignoredBreakSeconds >= failSafeTimeoutSeconds(state)) {
      state.safetyReleasesToday += 1
      finishCycleAfterBreak(state, false)
      return { event: "safety_released", phase: state.phase, persisted: true }
    }
    return { event: "break_paused", pauseReason: reason, phase: state.phase, persisted: changedToPaused }
  }

  var resumed = state.phase !== PHASES.BREAK_ACTIVE
  state.phase = PHASES.BREAK_ACTIVE
  state.pauseReason = PAUSE_REASONS.NONE
  state.breakCountedSeconds = Math.min(targetBreakSeconds, state.breakCountedSeconds + dt)

  if (state.breakCountedSeconds >= targetBreakSeconds) {
    var finishedKind = state.breakKind
    finishCycleAfterBreak(state, true, ts)
    return { event: "break_completed", breakKind: finishedKind, phase: state.phase, persisted: true }
  }

  return { event: resumed ? "break_resumed" : "break_tick", phase: state.phase, persisted: resumed }
}

function serializeState(state) {
  if (!state) return "{}"
  return JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    dayKey: state.dayKey,
    phase: state.phase,
    standby: state.standby === true,
    breakKind: state.breakKind === BREAK_KINDS.LONG ? BREAK_KINDS.LONG : BREAK_KINDS.MICRO,
    microBreaksSinceLong: clampInt(state.microBreaksSinceLong, 0, 16, 0),
    workedSeconds: clampInt(state.workedSeconds, 0, 4 * 3600, 0),
    breakCountedSeconds: clampInt(state.breakCountedSeconds, 0, 3600, 0),
    ignoredBreakSeconds: clampInt(state.ignoredBreakSeconds, 0, 3600, 0),
    pauseReason: sanitizeText(state.pauseReason, 32),
    postponeUsedThisCycle: state.postponeUsedThisCycle === true,
    completedToday: clampInt(state.completedToday, 0, 500, 0),
    microCompletedToday: clampInt(state.microCompletedToday, 0, 500, 0),
    longCompletedToday: clampInt(state.longCompletedToday, 0, 500, 0),
    bypassesToday: clampInt(state.bypassesToday, 0, 50, 0),
    safetyReleasesToday: clampInt(state.safetyReleasesToday, 0, 50, 0),
    promptIndex: clampInt(state.promptIndex, 0, 100, 0),
    microPromptIndex: clampInt(state.microPromptIndex, 0, MICRO_PROMPT_COUNT - 1, 0),
    longPromptIndex: clampInt(state.longPromptIndex, 0, LONG_PROMPT_COUNT - 1, 0),
    lastUpdatedMs: state.lastUpdatedMs || Date.now(),
    settings: normalizeSettings(state.settings),
    usage: normalizeUsage(state.usage),
    history: normalizeHistory(state.history)
  })
}

function restoreAfterRestart(rawJson, fallbackSettings, nowMs) {
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var base = createState(fallbackSettings, ts)
  if (!rawJson || typeof rawJson !== "string" || rawJson.length > 131072) return base

  var parsed
  try {
    parsed = JSON.parse(rawJson)
  } catch (e) {
    return base
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return base

  var state = createState(parsed.settings || fallbackSettings, ts)
  state.dayKey = typeof parsed.dayKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dayKey)
    ? parsed.dayKey : localDayKey(ts)
  state.standby = parsed.standby === true
  state.breakKind = parsed.breakKind === BREAK_KINDS.LONG ? BREAK_KINDS.LONG : BREAK_KINDS.MICRO
  state.microBreaksSinceLong = clampInt(parsed.microBreaksSinceLong, 0, state.settings.microsPerLong, 0)
  state.workedSeconds = clampInt(parsed.workedSeconds, 0, state.settings.workSeconds, 0)
  state.postponeUsedThisCycle = parsed.postponeUsedThisCycle === true
  state.completedToday = clampInt(parsed.completedToday, 0, 500, 0)
  state.microCompletedToday = clampInt(parsed.microCompletedToday, 0, 500, 0)
  state.longCompletedToday = clampInt(parsed.longCompletedToday, 0, 500, 0)
  state.bypassesToday = clampInt(parsed.bypassesToday, 0, 50, 0)
  state.safetyReleasesToday = clampInt(parsed.safetyReleasesToday, 0, 50, 0)
  state.promptIndex = clampInt(parsed.promptIndex, 0, 100, 0)
  // Per-kind counters; legacy saves without them seed from the shared promptIndex.
  state.microPromptIndex = clampInt(parsed.microPromptIndex, 0, MICRO_PROMPT_COUNT - 1,
    state.promptIndex % MICRO_PROMPT_COUNT)
  state.longPromptIndex = clampInt(parsed.longPromptIndex, 0, LONG_PROMPT_COUNT - 1,
    state.promptIndex % LONG_PROMPT_COUNT)
  state.promptIndex = state.breakKind === BREAK_KINDS.LONG ? state.longPromptIndex : state.microPromptIndex
  state.usage = normalizeUsage(parsed.usage)
  state.history = normalizeHistory(parsed.history)

  rolloverDayIfNeeded(state, ts)

  if (isBreakPhase(parsed.phase)) {
    var target = state.breakKind === BREAK_KINDS.LONG
      ? state.settings.longBreakSeconds : state.settings.microBreakSeconds
    state.breakCountedSeconds = clampInt(parsed.breakCountedSeconds, 0, Math.max(0, target - 1), 0)
    state.ignoredBreakSeconds = clampInt(parsed.ignoredBreakSeconds, 0, 3600, 0)
    state.phase = PHASES.BREAK_REQUIRED
    state.pauseReason = PAUSE_REASONS.APP_RESTARTED
    state.standby = false
  } else {
    state.phase = state.workedSeconds >= state.settings.workSeconds - activeWarnSeconds(state)
      ? PHASES.WARNING : PHASES.WORKING
  }

  return state
}

// --- Zero-fork native signal parsers ---

function evaluateHyprMonitors(monitors) {
  if (!monitors || !monitors.length) {
    return { displayOn: true, expectedScreens: 1, known: false }
  }
  var anyOn = false
  var count = 0
  var sawDpms = false
  for (var i = 0; i < monitors.length; i++) {
    var m = monitors[i]
    if (!m) continue
    var ipc = m.lastIpcObject
    if (m.name === "FALLBACK") continue
    if (ipc && ipc.disabled === true) continue
    var w = typeof m.width === "number" ? m.width : (ipc && typeof ipc.width === "number" ? ipc.width : 1)
    var h = typeof m.height === "number" ? m.height : (ipc && typeof ipc.height === "number" ? ipc.height : 1)
    if (w <= 0 || h <= 0) continue
    count += 1
    if (ipc && typeof ipc.dpmsStatus === "boolean") {
      sawDpms = true
      if (ipc.dpmsStatus) anyOn = true
    } else {
      anyOn = true
    }
  }
  if (count === 0) {
    return { displayOn: false, expectedScreens: 0, known: true }
  }
  return {
    displayOn: sawDpms ? anyOn : true,
    expectedScreens: count,
    known: sawDpms
  }
}

function evaluateHyprFullscreen(toplevels, monitors) {
  if (!toplevels || !toplevels.length) return false

  var scoped = Array.isArray(monitors)
  var visibleIds = {}
  var visibleNames = {}
  if (scoped) {
    if (monitors.length === 0) return false
    var anyWorkspace = false
    for (var m = 0; m < monitors.length; m++) {
      var mon = monitors[m]
      if (!mon || mon.name === "FALLBACK") continue
      var monIpc = mon.lastIpcObject
      if (monIpc && monIpc.disabled === true) continue
      var special = monIpc && monIpc.specialWorkspace ? monIpc.specialWorkspace : null
      var specialName = special && special.name ? String(special.name) : ""
      if (specialName) {
        visibleNames[specialName] = true
        if (typeof special.id === "number" && isFinite(special.id) && special.id !== 0) {
          visibleIds[String(special.id)] = true
        }
        anyWorkspace = true
        continue
      }
      var ws = mon.activeWorkspace || (monIpc && monIpc.activeWorkspace) || null
      if (!ws) continue
      if (ws.id !== undefined && ws.id !== null) {
        visibleIds[String(ws.id)] = true
        anyWorkspace = true
      }
      if (ws.name) {
        visibleNames[String(ws.name)] = true
        anyWorkspace = true
      }
    }
    if (!anyWorkspace) return false
  }

  for (var i = 0; i < toplevels.length; i++) {
    var t = toplevels[i]
    if (!t) continue
    var ipc = t.lastIpcObject || {}
    if (scoped) {
      var tws = t.workspace || ipc.workspace || null
      if (!tws) continue
      var idMatch = tws.id !== undefined && tws.id !== null && visibleIds[String(tws.id)] === true
      var nameMatch = tws.name && visibleNames[String(tws.name)] === true
      if (!idMatch && !nameMatch) continue
    }
    if ((Number(ipc.fullscreen) & 2) !== 0) {
      return true
    }
  }
  return false
}

function parseQuietJson(raw) {
  if (!raw || typeof raw !== "string" || raw.length > 4096) return false
  try {
    var obj = JSON.parse(raw)
    return !!(obj && obj.dnd === true)
  } catch (e) {
    return false
  }
}

function parseLogindMonitorLine(line) {
  var s = String(line || "")
  if (s.indexOf("PrepareForSleep") >= 0) {
    if (s.indexOf("true") >= 0) return { type: "sleep", sleeping: true }
    if (s.indexOf("false") >= 0) return { type: "sleep", sleeping: false }
  }
  if (s.indexOf("LockedHint") >= 0) {
    if (s.indexOf("true") >= 0) return { type: "lock", locked: true }
    if (s.indexOf("false") >= 0) return { type: "lock", locked: false }
  }
  if (s.indexOf("org.freedesktop.login1.Session.Lock") >= 0) {
    return { type: "lock", locked: true }
  }
  if (s.indexOf("org.freedesktop.login1.Session.Unlock") >= 0) {
    return { type: "lock", locked: false }
  }
  return null
}


function parseBoolArg(val) {
  if (typeof val === "boolean") return val
  var s = String(val === undefined || val === null ? "" : val).trim().toLowerCase()
  if (s === "true" || s === "1" || s === "on" || s === "yes") return true
  if (s === "false" || s === "0" || s === "off" || s === "no") return false
  return null
}

var RHYTHM_KEYS = {
  tideOpacity: { type: "integer", min: 0, max: 100 },
  workSeconds: { type: "integer", min: 60, max: 14400 },
  microBreakSeconds: { type: "integer", min: 10, max: 300 },
  longBreakSeconds: { type: "integer", min: 30, max: 1800 },
  microsPerLong: { type: "integer", min: 0, max: 8 },
  idlePauseSeconds: { type: "integer", min: 60, max: 3600 }
}

function applyConfigPatch(state, patch, nowMs) {
  if (!state) return { ok: false, changed: false, applied: {}, error: "invalid_patch" }
  // Only settings and smartPause have nested writes. Never copy the activity history.
  var draft = Object.assign({}, state, {
    settings: Object.assign({}, state.settings), smartPause: Object.assign({}, state.smartPause)
  })
  var result = patchDraft(draft, patch, nowMs)
  if (!result.ok) result.applied = {}
  else if (result.changed) Object.assign(state, draft)
  return result
}

function patchDraft(state, patch, nowMs) {
  if (!state || !patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { ok: false, changed: false, applied: {}, error: "invalid_patch" }
  }
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var applied = {}
  var changed = false
  var unknown = []

  // Apply preset first only when preset actually changes so explicit overrides in repeated patches stay idempotent.
  if (Object.prototype.hasOwnProperty.call(patch, "preset")) {
    var nextPreset = normalizePreset(patch.preset)
    if (String(patch.preset || "").trim().toLowerCase() !== nextPreset) {
      return { ok: false, changed: false, applied: {}, error: "invalid_preset" }
    }
    if (state.settings.preset !== nextPreset) {
      applyPreset(state, nextPreset, ts)
      changed = true
    }
    applied.preset = state.settings.preset
  }

  for (var rawKey in patch) {
    if (!Object.prototype.hasOwnProperty.call(patch, rawKey)) continue
    if (rawKey === "preset") continue
    var val = patch[rawKey]
    if (rawKey === "pet" || rawKey === "petPreset") {
      var petStr = String(val || "").trim().toLowerCase()
      var validPet = PET_PRESETS.indexOf(petStr) >= 0
        || (petStr.indexOf("custom:") === 0 && isValidCustomGuardianId(petStr.slice(7).trim()))
      if (!validPet) {
        return { ok: false, changed: false, applied: applied, error: "invalid_pet" }
      }
      if (state.settings.petPreset !== petStr) {
        state.settings.petPreset = petStr
        changed = true
      }
      if (petStr !== "minimal" && state.settings.lastNonMinimalPetPreset !== petStr) {
        state.settings.lastNonMinimalPetPreset = petStr
        changed = true
      }
      applied.petPreset = state.settings.petPreset
    } else if (rawKey === "language") {
      var langStr = String(val || "").trim().toLowerCase()
      if (["auto", "en", "en-us", "en-gb", "english", "zh", "zh-cn", "zh-hans", "zh-tw", "chinese"].indexOf(langStr) < 0) {
        return { ok: false, changed: false, applied: applied, error: "invalid_language" }
      }
      var normLang = normalizeLanguage(langStr)
      if (state.settings.language !== normLang) {
        state.settings.language = normLang
        changed = true
      }
      applied.language = state.settings.language
    } else if (rawKey === "strictMode" || rawKey === "smartPauseEnabled" || rawKey === "soundEnabled" || rawKey === "usageTrackingEnabled" || rawKey === "autoRhythmEnabled" || rawKey === "workSecondsPinned") {
      var b = parseBoolArg(val)
      if (b === null) {
        return { ok: false, changed: false, applied: applied, error: "invalid_boolean_" + rawKey }
      }
      if (state.settings[rawKey] !== b) {
        state.settings[rawKey] = b
        changed = true
      }
      applied[rawKey] = b
    } else if (rawKey === "standby") {
      var sb = parseBoolArg(val)
      if (sb === null) {
        return { ok: false, changed: false, applied: applied, error: "invalid_boolean_standby" }
      }
      if (isBreakPhase(state.phase) && sb) {
        return { ok: false, changed: false, applied: applied, error: "blocked_during_break" }
      }
      if (state.standby !== sb) {
        setStandby(state, sb, ts)
        changed = true
      }
      applied.standby = state.standby
    } else if (Object.prototype.hasOwnProperty.call(RHYTHM_KEYS, rawKey)) {
      var spec = RHYTHM_KEYS[rawKey]
      var n = Number(val)
      if (!/^\d+$/.test(String(val)) || (typeof val !== "string" && typeof val !== "number") || n < spec.min || n > spec.max) {
        return { ok: false, changed: false, applied: {}, error: "invalid_" + rawKey }
      }
      if (state.settings[rawKey] !== n) {
        state.settings[rawKey] = n
        if (rawKey === "workSeconds") state.workedSeconds = Math.min(state.workedSeconds, n)
        if (rawKey === "microsPerLong" && !isBreakPhase(state.phase)) {
          state.microBreaksSinceLong = Math.min(state.microBreaksSinceLong, n)
          state.breakKind = upcomingBreakKind(state)
        }
        changed = true
      }
      applied[rawKey] = n
    } else {
      unknown.push(rawKey)
    }
  }

  if (unknown.length > 0) {
    return { ok: false, changed: false, applied: applied, error: "unknown_key:" + unknown.join(",") }
  }
  if (changed) state.lastUpdatedMs = ts
  return { ok: true, changed: changed, applied: applied }
}

function buildDescribeContract(version, discoveredCustomGuardians) {
  var customList = []
  var customValues = []
  if (Array.isArray(discoveredCustomGuardians)) {
    for (var i = 0; i < discoveredCustomGuardians.length; i++) {
      var g = discoveredCustomGuardians[i]
      if (!g || !g.id) continue
      var petValue = "custom:" + g.id
      customValues.push(petValue)
      customList.push({
        id: g.id,
        petValue: petValue,
        name: g.name || g.id,
        style: g.style || "custom",
        scaling: g.scaling || "smooth",
        hasWalkIn: g.hasWalkIn === true,
        hasWalkOut: g.hasWalkOut === true
      })
    }
  }
  var prefix = "omarchy-shell io.github.lizliz404.pausey"
  return {
    pluginId: "io.github.lizliz404.pausey",
    name: "Pausey",
    version: String(version || "1.5.0"),
    ipcTarget: "io.github.lizliz404.pausey",
    invocation: prefix + " <command> <required-args...>",
    arityNote: "Quickshell ShellIpc enforces exact argument counts. Every parameter listed in a command's `args` array is strictly required.",
    booleanWireFormat: {
      truthy: ["true", "1", "on", "yes"],
      falsy: ["false", "0", "off", "no"]
    },
    standbyMeaning: "When `standby` is true, break reminders are paused (screen-time tracking still runs unless `usageTrackingEnabled` is false).",
    phases: [PHASES.WORKING, PHASES.WARNING, PHASES.BREAK_ACTIVE, PHASES.BREAK_PAUSED],
    moods: ["working", "warning", "break", "deferred", "standby"],
    invariants: [
      "100% local & offline; zero network requests",
      "Screen time records sanitized appId totals (30-day rolling); window titles and URLs are never read or saved",
      "Disable tracking anytime via `set usageTrackingEnabled false`, or wipe today + 30-day history via `forget`",
      "All settings mutations go through idempotent `set <key> <value>` (or atomic `set json '<jsonObject>'`)"
    ],
    commands: {
      describe: {
        arity: 0,
        args: [],
        idempotent: true,
        returns: "json",
        summary: "Self-describing machine contract (commands, exact arity, keys, examples, custom guardians)",
        examples: [prefix + " describe"]
      },
      summary: {
        arity: 0,
        args: [],
        idempotent: true,
        returns: "json",
        summary: "Live break status, settings, and 1D/7D/30D screen time + Top Apps JSON (replaces raw status)",
        examples: [prefix + " summary"]
      },
      doctor: {
        arity: 0,
        args: [],
        idempotent: true,
        returns: "json",
        summary: "Cross-machine Omarchy/Wayland capability, native signal health, and custom guardian diagnostics",
        examples: [prefix + " doctor"]
      },
      panel: {
        arity: 1,
        args: [{ name: "action", type: "enum", required: true, values: ["open", "close", "toggle"] }],
        idempotent: true,
        returns: "json",
        summary: "Open, close, or toggle the Pausey bar panel",
        examples: [prefix + " panel open", prefix + " panel close", prefix + " panel toggle"]
      },
      set: {
        arity: 2,
        args: [
          { name: "key", type: "string", required: true, note: "Any key in settableKeys, or literal 'json' for an atomic JSON patch object" },
          { name: "value", type: "string", required: true }
        ],
        idempotent: true,
        returns: "json",
        summary: "Idempotently update one setting (or pass key='json' with a JSON object to update several atomically)",
        examples: [
          prefix + " set preset deep50",
          prefix + " set pet voxel3d",
          prefix + " set standby true",
          prefix + " set usageTrackingEnabled false",
          prefix + " set json '{\"preset\":\"20-20-20\",\"strictMode\":false,\"pet\":\"cel\"}'"
        ]
      },
      rest: {
        arity: 1,
        args: [{ name: "action", type: "enum", required: true, values: ["next", "micro", "long", "show", "reset", "postpone"] }],
        idempotent: false,
        returns: "json",
        summary: "Start break (next/micro/long), re-show active break overlay (show), reset work cycle (reset), or postpone (postpone; requires strictMode: false)",
        examples: [
          prefix + " rest next",
          prefix + " rest long",
          prefix + " rest postpone",
          prefix + " rest reset"
        ]
      },
      forget: {
        arity: 0,
        args: [],
        idempotent: true,
        returns: "json",
        summary: "Wipe today's and all 30-day archived local screen-time / Top Apps history from state.json",
        examples: [prefix + " forget"]
      }
    },
    settableKeys: {
      preset: { type: "enum", values: ["20-20-20", "stretchly", "deep50"] },
      pet: { type: "enum", values: PET_PRESETS, customPattern: "custom:<id>", customValues: customValues, alias: "petPreset" },
      language: { type: "enum", values: LANGUAGES },
      strictMode: { type: "boolean", note: "When true, postpone is disabled during breaks" },
      smartPauseEnabled: { type: "boolean", note: "Defer breaks during mic calls, DND, fullscreen, passive use, or active typing" },
      soundEnabled: { type: "boolean", note: "Play gentle chimes on break start/finish" },
      tideOpacity: { type: "integer", min: 0, max: 100, note: "Tide effect opacity 0..100, default 25; 0 turns the tide off" },
      standby: { type: "boolean", note: "Pause or resume break reminders" },
      usageTrackingEnabled: { type: "boolean", note: "Record local sanitized appId screen time (30-day rolling)" },
      autoRhythmEnabled: { type: "boolean", note: "Default on: nudge coarse work interval by 5 min at completed breaks. Effective state is in summary settings.autoRhythmEffective (enabled && !pinned && on the 300s grid); turning it back on restores only workSeconds to the preset" },
      workSecondsPinned: { type: "boolean", note: "True only when workSeconds was set via IPC/agent (agent exact-value lock). Legacy off-grid values (e.g. 916) are NOT pinned and count as manual" },
      workSeconds: RHYTHM_KEYS.workSeconds,
      microBreakSeconds: RHYTHM_KEYS.microBreakSeconds,
      longBreakSeconds: RHYTHM_KEYS.longBreakSeconds,
      microsPerLong: RHYTHM_KEYS.microsPerLong,
      idlePauseSeconds: RHYTHM_KEYS.idlePauseSeconds
    },
    errorCodes: [
      "invalid_action",
      "invalid_json",
      "invalid_patch",
      "invalid_preset",
      "invalid_pet",
      "invalid_language",
      "invalid_boolean_<key>",
      "invalid_<rhythmKey>",
      "blocked_during_break",
      "unknown_key:<keys>",
      "strict_mode",
      "already_postponed",
      "not_postponable",
      "not_in_break"
    ],
    doctorWarningCodes: [
      "state_not_ready",
      "state_persistence_disabled",
      "no_wayland_screens",
      "hyprland_monitors_empty",
      "desktop_entries_empty",
      "pipewire_nodes_empty",
      "logind_monitor_unavailable",
      "no_active_app_detected_yet",
      "custom_guardian_issues",
      "selected_custom_guardian_missing"
    ],
    customGuardians: customList
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PHASES: PHASES,
    BREAK_KINDS: BREAK_KINDS,
    PAUSE_REASONS: PAUSE_REASONS,
    DEFER_REASONS: DEFER_REASONS,
    PET_PRESETS: PET_PRESETS,
    MAX_CUSTOM_SCAN_FILES: MAX_CUSTOM_SCAN_FILES,
    MAX_CUSTOM_SCAN_BYTES: MAX_CUSTOM_SCAN_BYTES,
    MAX_MANIFEST_BYTES: MAX_MANIFEST_BYTES,
    MICRO_PROMPT_COUNT: MICRO_PROMPT_COUNT,
    LONG_PROMPT_COUNT: LONG_PROMPT_COUNT,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    clampInt: clampInt,
    normalizePreset: normalizePreset,
    isProceduralPet: isProceduralPet,
    isCustomPetPreset: isCustomPetPreset,
    customGuardianIdFromPreset: customGuardianIdFromPreset,
    normalizePetPreset: normalizePetPreset,
    validatePackRelativePath: validatePackRelativePath,
    parseGuardianManifest: parseGuardianManifest,
    classifyCustomPetFiles: classifyCustomPetFiles,
    appendCustomScanChunk: appendCustomScanChunk,
    parseManifestStat: parseManifestStat,
    normalizeLanguage: normalizeLanguage,
    normalizeAppId: normalizeAppId,
    prettifyAppName: prettifyAppName,
    sanitizeText: sanitizeText,
    localDayKey: localDayKey,
    nextIdleLeadSeconds: nextIdleLeadSeconds,
    createEmptyUsage: createEmptyUsage,
    normalizeHistory: normalizeHistory,
    averageHistoryActiveSeconds: averageHistoryActiveSeconds,
    aggregateRange: aggregateRange,
    createState: createState,
    rolloverDayIfNeeded: rolloverDayIfNeeded,
    applyConfigPatch: applyConfigPatch,
    buildDescribeContract: buildDescribeContract,
    isBreakPhase: isBreakPhase,
    upcomingBreakKind: upcomingBreakKind,
    activeBreakDurationSeconds: activeBreakDurationSeconds,
    activePostponeSeconds: activePostponeSeconds,
    holdDurationMs: holdDurationMs,
    failSafeTimeoutSeconds: failSafeTimeoutSeconds,
    canPostpone: canPostpone,
    shouldPeek: shouldPeek,
    applyPreset: applyPreset,
    presetWorkSeconds: presetWorkSeconds,
    setEnvironmentSignals: setEnvironmentSignals,
    setSmartPauseSignals: setSmartPauseSignals,
    setOverlayState: setOverlayState,
    requireBreak: requireBreak,
    postponeBreak: postponeBreak,
    autoAdjustRhythm: autoAdjustRhythm,
    emergencyBypass: emergencyBypass,
    setStandby: setStandby,
    clearUsage: clearUsage,
    recordActiveUsage: recordActiveUsage,
    tick: tick,
    serializeState: serializeState,
    restoreAfterRestart: restoreAfterRestart,
    evaluateHyprMonitors: evaluateHyprMonitors,
    evaluateHyprFullscreen: evaluateHyprFullscreen,
    parseQuietJson: parseQuietJson,
    parseLogindMonitorLine: parseLogindMonitorLine,
    formatMMSS: formatMMSS,
    formatCompactDuration: formatCompactDuration,
    formatDurationHuman: formatDurationHuman,
    computeTopApps: computeTopApps
  }
}
