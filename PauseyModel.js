.pragma library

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

var PET_PRESETS = ["cat", "corgi", "minimal", "custom"]

var MICRO_PROMPT_COUNT = 5
var LONG_PROMPT_COUNT = 5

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
  smartPauseEnabled: true,
  usageTrackingEnabled: true,
  petPreset: "cat"
}

function clampInt(val, min, max, fallback) {
  var n = Math.floor(Number(val))
  if (!isFinite(n)) return fallback
  if (n < min) return min
  if (n > max) return max
  return n
}

function normalizePreset(val) {
  var s = String(val || "").trim().toLowerCase()
  return PRESETS[s] ? s : "20-20-20"
}

function normalizePetPreset(val) {
  var s = String(val || "").trim().toLowerCase()
  return PET_PRESETS.indexOf(s) >= 0 ? s : "cat"
}

function sanitizeText(raw, maxLen) {
  var limit = clampInt(maxLen, 1, 512, 160)
  var s = String(raw === undefined || raw === null ? "" : raw)
  s = s.replace(/[\x00-\x1F\x7F]+/g, " ")
  s = s.replace(/[<>]/g, "")
  s = s.replace(/&/g, "and")
  s = s.replace(/\s+/g, " ").trim()
  if (s.length > limit) s = s.slice(0, limit).trim()
  return s
}

function localDayKey(nowMs) {
  var d = new Date(typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now())
  var y = d.getFullYear()
  var m = String(d.getMonth() + 1)
  var day = String(d.getDate())
  if (m.length < 2) m = "0" + m
  if (day.length < 2) day = "0" + day
  return y + "-" + m + "-" + day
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
    smartPauseEnabled: src.smartPauseEnabled !== false,
    usageTrackingEnabled: src.usageTrackingEnabled !== false,
    petPreset: normalizePetPreset(src.petPreset)
  }
}

function createEmptyUsage() {
  var hours = []
  var breaks = []
  for (var i = 0; i < 24; i++) {
    hours.push(0)
    breaks.push(0)
  }
  return {
    totalActiveSeconds: 0,
    currentStreakSeconds: 0,
    longestStreakSeconds: 0,
    trackingSinceMs: 0,
    hourlyActiveSeconds: hours,
    hourlyBreaks: breaks,
    appSeconds: {}
  }
}

function normalizeAppId(raw) {
  var s = sanitizeText(raw, 64)
  if (!s) return ""
  s = s.replace(/[^A-Za-z0-9._+\-]/g, "").slice(0, 64).toLowerCase()
  return s
}

function prettifyAppName(appId) {
  var clean = normalizeAppId(appId)
  if (!clean) return "App"
  if (clean === "other") return "Other"
  clean = clean.replace(/\.desktop$/, "")
  var parts = clean.split(".")
  var tail = parts[parts.length - 1] || clean
  if (tail.length <= 2 && parts.length > 1) tail = parts[parts.length - 2]
  var words = tail.split(/[-_]+/).filter(function(w) { return w.length > 0 })
  for (var i = 0; i < words.length; i++) {
    words[i] = words[i].charAt(0).toUpperCase() + words[i].slice(1)
  }
  return words.join(" ") || tail
}

function normalizeUsage(input) {
  var base = createEmptyUsage()
  if (!input || typeof input !== "object" || Array.isArray(input)) return base
  base.totalActiveSeconds = clampInt(input.totalActiveSeconds, 0, 86400, 0)
  base.currentStreakSeconds = clampInt(input.currentStreakSeconds, 0, 86400, 0)
  base.longestStreakSeconds = clampInt(input.longestStreakSeconds, 0, 86400, 0)
  if (typeof input.trackingSinceMs === "number" && isFinite(input.trackingSinceMs) && input.trackingSinceMs > 0) {
    base.trackingSinceMs = Math.floor(input.trackingSinceMs)
  }
  if (base.longestStreakSeconds < base.currentStreakSeconds) {
    base.longestStreakSeconds = base.currentStreakSeconds
  }
  if (Array.isArray(input.hourlyActiveSeconds)) {
    for (var h = 0; h < 24; h++) {
      base.hourlyActiveSeconds[h] = clampInt(input.hourlyActiveSeconds[h], 0, 3600, 0)
    }
  }
  if (Array.isArray(input.hourlyBreaks)) {
    for (var b = 0; b < 24; b++) {
      base.hourlyBreaks[b] = clampInt(input.hourlyBreaks[b], 0, 500, 0)
    }
  }
  if (input.appSeconds && typeof input.appSeconds === "object" && !Array.isArray(input.appSeconds)) {
    var count = 0
    for (var rawKey in input.appSeconds) {
      if (!Object.prototype.hasOwnProperty.call(input.appSeconds, rawKey)) continue
      var app = normalizeAppId(rawKey)
      if (!app) continue
      var sec = clampInt(input.appSeconds[rawKey], 0, 86400, 0)
      if (sec <= 0) continue
      if (app !== "other" && base.appSeconds[app] === undefined) {
        if (count >= 32) {
          base.appSeconds["other"] = clampInt((base.appSeconds["other"] || 0) + sec, 0, 86400, sec)
          continue
        }
        count += 1
      }
      base.appSeconds[app] = clampInt((base.appSeconds[app] || 0) + sec, 0, 86400, sec)
    }
  }
  return base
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
      typingActive: false,
      callEndedAtMs: 0,
      typingDeferStartedAtMs: 0,
      deferReason: DEFER_REASONS.NONE
    },
    usage: createEmptyUsage()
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

function rolloverDayIfNeeded(state, nowMs) {
  var key = localDayKey(nowMs)
  if (state.dayKey !== key) {
    state.dayKey = key
    state.completedToday = 0
    state.microCompletedToday = 0
    state.longCompletedToday = 0
    state.bypassesToday = 0
    state.safetyReleasesToday = 0
    state.usage = createEmptyUsage()
  }
}

function clearUsage(state, nowMs) {
  if (!state) return
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  state.usage = createEmptyUsage()
  state.lastUpdatedMs = ts
}

function recordActiveUsage(state, dt, nowMs, activeAppId) {
  if (!state || !state.settings || state.settings.usageTrackingEnabled === false) return
  var delta = clampInt(dt, 0, 86400, 0)
  if (delta <= 0) return
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  if (!state.usage || typeof state.usage !== "object") state.usage = createEmptyUsage()
  var u = state.usage
  if (!Array.isArray(u.hourlyActiveSeconds) || u.hourlyActiveSeconds.length !== 24) {
    u = normalizeUsage(u)
    state.usage = u
  }
  if (!u.trackingSinceMs || u.trackingSinceMs <= 0) {
    u.trackingSinceMs = Math.floor(ts)
  }
  var hour = clampInt(new Date(ts).getHours(), 0, 23, 0)
  u.totalActiveSeconds = clampInt(u.totalActiveSeconds + delta, 0, 86400, delta)
  u.currentStreakSeconds = clampInt(u.currentStreakSeconds + delta, 0, 86400, delta)
  if (u.currentStreakSeconds > u.longestStreakSeconds) {
    u.longestStreakSeconds = u.currentStreakSeconds
  }
  u.hourlyActiveSeconds[hour] = clampInt((u.hourlyActiveSeconds[hour] || 0) + delta, 0, 3600, delta)

  var app = normalizeAppId(activeAppId)
  if (app) {
    if (!u.appSeconds || typeof u.appSeconds !== "object") u.appSeconds = {}
    if (u.appSeconds[app] !== undefined) {
      u.appSeconds[app] = clampInt(u.appSeconds[app] + delta, 0, 86400, delta)
    } else {
      var distinctCount = 0
      for (var k in u.appSeconds) {
        if (Object.prototype.hasOwnProperty.call(u.appSeconds, k) && k !== "other") distinctCount += 1
      }
      if (distinctCount < 32) {
        u.appSeconds[app] = clampInt(delta, 0, 86400, delta)
      } else {
        u.appSeconds["other"] = clampInt((u.appSeconds["other"] || 0) + delta, 0, 86400, delta)
      }
    }
  }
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
  if (state.smartPause && state.smartPause.deferReason !== DEFER_REASONS.NONE) return false
  var remaining = Math.max(0, state.settings.workSeconds - state.workedSeconds)
  var warn = activeWarnSeconds(state)
  return remaining > 0 && remaining <= warn
}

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
      env.idleSeconds = clampInt(patch.initialIdleSeconds, 0, 86400, 0)
    }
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
  state.smartPause.deferReason = DEFER_REASONS.NONE
  state.smartPause.typingDeferStartedAtMs = 0
  state.promptIndex = (state.promptIndex + 1) % (kind === BREAK_KINDS.LONG ? LONG_PROMPT_COUNT : MICRO_PROMPT_COUNT)
  state.lastUpdatedMs = ts
}

function finishCycleAfterBreak(state, completed, nowMs) {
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
    : clampInt(usageDeltaSeconds, 0, 86400, 0)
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

    if (state.environment.userIdle) {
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
        if (state.usage) state.usage.currentStreakSeconds = 0
        return { event: "idle_reset", phase: state.phase, persisted: changedByIdle }
      }
    }

    if (usageDt > 0) recordActiveUsage(state, usageDt, ts, activeAppId)

    var defer = computeDeferReason(state, ts)
    state.smartPause.deferReason = defer
    if (defer !== DEFER_REASONS.NONE) {
      var remaining = Math.max(0, state.settings.workSeconds - state.workedSeconds)
      if (remaining <= 1) {
        return { event: "deferred", deferReason: defer, phase: state.phase, persisted: false }
      }
    }

    var prevPhase = state.phase
    state.workedSeconds = Math.min(state.settings.workSeconds, state.workedSeconds + dt)
    var left = Math.max(0, state.settings.workSeconds - state.workedSeconds)
    var warn = activeWarnSeconds(state)

    if (left === 0) {
      if (defer !== DEFER_REASONS.NONE) {
        state.workedSeconds = Math.max(0, state.settings.workSeconds - 1)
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
    lastUpdatedMs: state.lastUpdatedMs || Date.now(),
    settings: normalizeSettings(state.settings),
    usage: normalizeUsage(state.usage)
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
  state.usage = normalizeUsage(parsed.usage)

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

function formatMMSS(totalSeconds) {
  var sec = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  var m = Math.floor(sec / 60)
  var s = sec % 60
  return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s
}

function formatCompactDuration(totalSeconds) {
  var sec = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  if (sec < 60) return sec + "s"
  var m = Math.ceil(sec / 60)
  return m + "m"
}

function formatPaddedDuration(totalSeconds) {
  var s = formatCompactDuration(totalSeconds)
  while (s.length < 3) s = " " + s
  return s
}

function formatDurationHuman(totalSeconds) {
  var sec = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  if (sec < 60) return sec > 0 ? "< 1m" : "0m"
  var mins = Math.floor(sec / 60)
  var h = Math.floor(mins / 60)
  var m = mins % 60
  if (h > 0) return m > 0 ? h + "h " + m + "m" : h + "h"
  return mins + "m"
}

function computeTopApps(appSeconds, maxItems) {
  var cap = clampInt(maxItems, 1, 16, 4)
  if (!appSeconds || typeof appSeconds !== "object") return []
  var entries = []
  var otherExisting = 0
  var maxSec = 0
  for (var k in appSeconds) {
    if (!Object.prototype.hasOwnProperty.call(appSeconds, k)) continue
    var appId = normalizeAppId(k)
    var sec = clampInt(appSeconds[k], 0, 86400, 0)
    if (!appId || sec <= 0) continue
    if (appId === "other") {
      otherExisting += sec
      continue
    }
    entries.push({ appId: appId, seconds: sec })
  }
  entries.sort(function(a, b) {
    if (b.seconds !== a.seconds) return b.seconds - a.seconds
    return a.appId < b.appId ? -1 : (a.appId > b.appId ? 1 : 0)
  })
  var top = entries.slice(0, cap)
  var restSec = otherExisting
  for (var i = cap; i < entries.length; i++) {
    restSec += entries[i].seconds
  }
  if (restSec > 0) {
    top.push({ appId: "other", seconds: restSec })
  }
  var totalSec = 0
  for (var j = 0; j < top.length; j++) {
    if (top[j].seconds > maxSec) maxSec = top[j].seconds
    totalSec += top[j].seconds
  }
  for (var m = 0; m < top.length; m++) {
    top[m].pct = totalSec > 0 ? (top[m].seconds / totalSec) : 0
    top[m].share = maxSec > 0 ? Math.max(0.06, top[m].seconds / maxSec) : 0
  }
  return top
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    PHASES: PHASES,
    BREAK_KINDS: BREAK_KINDS,
    PAUSE_REASONS: PAUSE_REASONS,
    DEFER_REASONS: DEFER_REASONS,
    PRESETS: PRESETS,
    PET_PRESETS: PET_PRESETS,
    MICRO_PROMPT_COUNT: MICRO_PROMPT_COUNT,
    LONG_PROMPT_COUNT: LONG_PROMPT_COUNT,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    clampInt: clampInt,
    normalizePreset: normalizePreset,
    normalizePetPreset: normalizePetPreset,
    normalizeAppId: normalizeAppId,
    prettifyAppName: prettifyAppName,
    sanitizeText: sanitizeText,
    localDayKey: localDayKey,
    normalizeSettings: normalizeSettings,
    createEmptyUsage: createEmptyUsage,
    normalizeUsage: normalizeUsage,
    createState: createState,
    isBreakPhase: isBreakPhase,
    upcomingBreakKind: upcomingBreakKind,
    activeBreakDurationSeconds: activeBreakDurationSeconds,
    activeWarnSeconds: activeWarnSeconds,
    activePostponeSeconds: activePostponeSeconds,
    holdDurationMs: holdDurationMs,
    failSafeTimeoutSeconds: failSafeTimeoutSeconds,
    canCountBreakSecond: canCountBreakSecond,
    primaryPauseReason: primaryPauseReason,
    canPostpone: canPostpone,
    shouldPeek: shouldPeek,
    applyPreset: applyPreset,
    setEnvironmentSignals: setEnvironmentSignals,
    setSmartPauseSignals: setSmartPauseSignals,
    setOverlayState: setOverlayState,
    requireBreak: requireBreak,
    postponeBreak: postponeBreak,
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
    formatPaddedDuration: formatPaddedDuration,
    formatDurationHuman: formatDurationHuman,
    computeTopApps: computeTopApps
  }
}
