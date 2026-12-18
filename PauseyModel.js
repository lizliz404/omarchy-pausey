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

var PET_PRESETS = ["cat", "corgi", "cel", "pixel2d", "voxel3d", "minimal", "custom"]
var PROCEDURAL_PET_STYLES = ["cel", "pixel2d", "voxel3d"]
var LANGUAGES = ["auto", "en", "zh-CN"]
var RANGES = ["1d", "7d", "30d"]
var HISTORY_MAX_DAYS = 30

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
  petPreset: "cat",
  language: "auto"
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

function isValidCustomGuardianId(id) {
  var s = String(id || "").trim().toLowerCase()
  if (!s || s.length > 64) return false
  if (s.indexOf("..") >= 0) return false
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(s)
}

function isProceduralPet(val) {
  var s = String(val || "").trim().toLowerCase()
  return PROCEDURAL_PET_STYLES.indexOf(s) >= 0
}

function isCustomPetPreset(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s === "custom") return true
  if (s.indexOf("custom:") === 0) return isValidCustomGuardianId(s.slice(7).trim())
  return false
}

function customGuardianIdFromPreset(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s.indexOf("custom:") !== 0) return ""
  var id = s.slice(7).trim()
  return isValidCustomGuardianId(id) ? id : ""
}

function normalizePetPreset(val) {
  var s = String(val || "").trim().toLowerCase()
  if (PET_PRESETS.indexOf(s) >= 0) return s
  if (s.indexOf("custom:") === 0) {
    var id = s.slice(7).trim()
    if (isValidCustomGuardianId(id)) return "custom:" + id
  }
  return "cat"
}

function validatePackRelativePath(rawPath) {
  if (typeof rawPath !== "string") {
    return { ok: false, code: "invalid_path_type", path: "" }
  }
  if (/[\x00-\x1f\x7f]/.test(rawPath)) {
    return { ok: false, code: "control_char_in_path", path: "" }
  }
  var rel = rawPath.trim()
  if (!rel) {
    return { ok: false, code: "empty_path", path: "" }
  }
  if (rel.charAt(0) === "/" || rel.charAt(0) === "\\" || rel.indexOf("\\") >= 0) {
    return { ok: false, code: "absolute_or_backslash_path", path: "" }
  }
  if (/^file:/i.test(rel) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rel)) {
    return { ok: false, code: "uri_scheme_rejected", path: "" }
  }
  if (rel.indexOf("..") >= 0) {
    return { ok: false, code: "path_traversal_rejected", path: "" }
  }
  rel = rel.replace(/^(\.\/)+/, "")
  if (!rel || rel === "." || rel.charAt(rel.length - 1) === "/") {
    return { ok: false, code: "invalid_relative_path", path: "" }
  }
  var segs = rel.split("/")
  for (var i = 0; i < segs.length; i++) {
    if (!segs[i] || segs[i] === "." || segs[i] === "..") {
      return { ok: false, code: "invalid_path_segment", path: "" }
    }
  }
  return { ok: true, code: "ok", path: rel }
}

function extractGuardianStateSrc(entry) {
  if (typeof entry === "string") return entry
  if (entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.src === "string") {
    return entry.src
  }
  return null
}

function parseGuardianManifest(rawJson, packDirName, packDirAbs, existingRelFiles) {
  var dirName = String(packDirName || "").trim()
  var baseDir = String(packDirAbs || "").replace(/\/+$/, "")
  var fallbackId = dirName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "")
  if (!rawJson || typeof rawJson !== "string" || rawJson.length > 65536) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: fallbackId || dirName, code: "invalid_manifest_size", message: "guardian.json is empty or exceeds 64 KiB" }
    }
  }
  var obj
  try {
    obj = JSON.parse(rawJson)
  } catch (e) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: fallbackId || dirName, code: "invalid_json", message: "guardian.json failed JSON.parse" }
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: fallbackId || dirName, code: "invalid_manifest_object", message: "guardian.json root must be a JSON object" }
    }
  }
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== 1) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: fallbackId || dirName, code: "unsupported_schema_version", message: "Unsupported schemaVersion: " + String(obj.schemaVersion) }
    }
  }

  var idRaw = obj.id !== undefined ? String(obj.id).trim().toLowerCase() : fallbackId
  if (!isValidCustomGuardianId(idRaw)) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: fallbackId || dirName, code: "invalid_pack_id", message: "Invalid guardian pack id" }
    }
  }

  var name = sanitizeText(obj.name !== undefined ? obj.name : idRaw, 48) || idRaw
  var style = sanitizeText(obj.style !== undefined ? obj.style : "custom", 32).toLowerCase() || "custom"
  var rawScaling = obj.scaling !== undefined ? String(obj.scaling).trim().toLowerCase() : ""
  var scaling = (rawScaling === "nearest" || rawScaling === "smooth")
    ? rawScaling
    : ((style.indexOf("pixel") >= 0 || style.indexOf("voxel") >= 0) ? "nearest" : "smooth")

  var states = obj.states && typeof obj.states === "object" && !Array.isArray(obj.states) ? obj.states : null
  var idleSrc = states ? extractGuardianStateSrc(states.idle) : null
  if (idleSrc === null) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: idRaw, code: "missing_idle_state", field: "states.idle", message: "guardian.json is missing required states.idle.src" }
    }
  }
  var idleCheck = validatePackRelativePath(idleSrc)
  if (!idleCheck.ok) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: idRaw, code: idleCheck.code, field: "states.idle", message: "Rejected unsafe states.idle path" }
    }
  }
  if (existingRelFiles && !existingRelFiles[idleCheck.path]) {
    return {
      ok: false,
      issue: { packDir: baseDir, id: idRaw, code: "missing_idle_file", field: "states.idle", message: "Referenced states.idle file does not exist: " + idleCheck.path }
    }
  }

  var idlePath = baseDir + "/" + idleCheck.path
  var issues = []

  function resolveOptionalAsset(rawVal, fieldName) {
    if (rawVal === null || rawVal === undefined) {
      return { supplied: false, path: idlePath }
    }
    var check = validatePackRelativePath(rawVal)
    if (!check.ok) {
      issues.push({ packDir: baseDir, id: idRaw, code: check.code, field: fieldName, message: "Rejected unsafe " + fieldName + " path; falling back to idle" })
      return { supplied: false, path: idlePath }
    }
    if (existingRelFiles && !existingRelFiles[check.path]) {
      issues.push({ packDir: baseDir, id: idRaw, code: "missing_asset_file", field: fieldName, message: "Missing " + fieldName + " file (" + check.path + "); falling back to idle" })
      return { supplied: false, path: idlePath }
    }
    return { supplied: true, path: baseDir + "/" + check.path }
  }

  var walkInRes = resolveOptionalAsset(states ? extractGuardianStateSrc(states.walkIn) : null, "states.walkIn")
  var walkOutRes = resolveOptionalAsset(states ? extractGuardianStateSrc(states.walkOut) : null, "states.walkOut")
  var thumbRes = resolveOptionalAsset(typeof obj.thumbnail === "string" ? obj.thumbnail : null, "thumbnail")

  return {
    ok: true,
    pack: {
      id: idRaw,
      dirName: dirName,
      packDir: baseDir,
      name: name,
      style: style,
      scaling: scaling,
      idlePath: idlePath,
      walkInPath: walkInRes.path,
      walkOutPath: walkOutRes.path,
      thumbnailPath: thumbRes.path,
      hasWalkIn: walkInRes.supplied,
      hasWalkOut: walkOutRes.supplied,
      isLegacy: false
    },
    issues: issues
  }
}

function classifyCustomPetFiles(absPaths, customPetDir) {
  var base = String(customPetDir || "").replace(/\/+$/, "")
  var prefix = base ? base + "/" : ""
  var looseImages = []
  var packsByDir = {}
  var filesByDir = {}
  var list = Array.isArray(absPaths) ? absPaths : []
  for (var i = 0; i < list.length; i++) {
    var full = String(list[i] || "")
    if (!full) continue
    var rel = prefix && full.indexOf(prefix) === 0 ? full.slice(prefix.length) : full
    rel = rel.replace(/^\/+/, "")
    if (!rel) continue
    var slash = rel.indexOf("/")
    if (slash < 0) {
      if (/\.(webp|gif|png|jpe?g)$/i.test(rel)) {
        looseImages.push(base + "/" + rel)
      }
      continue
    }
    var dirName = rel.slice(0, slash)
    var subRel = rel.slice(slash + 1)
    if (!dirName || !subRel || dirName === "." || dirName === "..") continue
    if (!filesByDir[dirName]) filesByDir[dirName] = {}
    filesByDir[dirName][subRel] = true
    if (subRel === "guardian.json") {
      packsByDir[dirName] = {
        dirName: dirName,
        packDir: base + "/" + dirName,
        manifestPath: base + "/" + dirName + "/guardian.json"
      }
    }
  }
  looseImages.sort()
  var packDirNames = Object.keys(packsByDir).sort()
  var packs = []
  for (var j = 0; j < packDirNames.length; j++) {
    packs.push(packsByDir[packDirNames[j]])
  }
  return {
    looseImages: looseImages,
    packs: packs,
    filesByDir: filesByDir
  }
}

function normalizeLanguage(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s === "en" || s === "en-us" || s === "en-gb" || s === "english") return "en"
  if (s === "zh" || s === "zh-cn" || s === "zh-hans" || s === "zh-tw" || s === "chinese") return "zh-CN"
  return "auto"
}

function normalizeRange(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s === "7d" || s === "week" || s === "7") return "7d"
  if (s === "30d" || s === "month" || s === "30") return "30d"
  return "1d"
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
    petPreset: normalizePetPreset(src.petPreset),
    language: normalizeLanguage(src.language)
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
  var s = sanitizeText(raw, 96)
  if (!s) return ""
  s = s.replace(/[^A-Za-z0-9._+\-]/g, "").slice(0, 96).toLowerCase()
  return s
}

function normalizeDayAppSeconds(input, maxKeys) {
  var cap = clampInt(maxKeys, 1, 32, 12)
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  var pairs = []
  var otherSec = 0
  for (var rawKey in input) {
    if (!Object.prototype.hasOwnProperty.call(input, rawKey)) continue
    var app = normalizeAppId(rawKey)
    var sec = clampInt(input[rawKey], 0, 86400, 0)
    if (!app || sec <= 0) continue
    if (app === "other") {
      otherSec += sec
    } else {
      pairs.push({ appId: app, seconds: sec })
    }
  }
  pairs.sort(function(a, b) {
    if (b.seconds !== a.seconds) return b.seconds - a.seconds
    return a.appId < b.appId ? -1 : (a.appId > b.appId ? 1 : 0)
  })
  var out = {}
  for (var i = 0; i < pairs.length; i++) {
    if (i < cap) {
      out[pairs[i].appId] = clampInt((out[pairs[i].appId] || 0) + pairs[i].seconds, 0, 86400, pairs[i].seconds)
    } else {
      otherSec += pairs[i].seconds
    }
  }
  if (otherSec > 0) out["other"] = clampInt(otherSec, 0, 86400, otherSec)
  return out
}

function normalizeHistory(input) {
  if (!Array.isArray(input)) return []
  var byDay = {}
  var out = []
  for (var i = 0; i < input.length; i++) {
    var item = input[i]
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    var dk = typeof item.dayKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.dayKey) ? item.dayKey : ""
    if (!dk || byDay[dk]) continue
    byDay[dk] = true
    var apps = normalizeDayAppSeconds(item.appSeconds, 12)
    var topId = normalizeAppId(item.topAppId || "")
    if (!topId) {
      var top = computeTopApps(apps, 1)
      if (top.length > 0 && top[0].appId !== "other") topId = top[0].appId
    }
    out.push({
      dayKey: dk,
      totalActiveSeconds: clampInt(item.totalActiveSeconds, 0, 86400, 0),
      completedToday: clampInt(item.completedToday, 0, 500, 0),
      topAppId: topId,
      appSeconds: apps
    })
  }
  out.sort(function(a, b) {
    return a.dayKey < b.dayKey ? -1 : (a.dayKey > b.dayKey ? 1 : 0)
  })
  if (out.length > HISTORY_MAX_DAYS) out = out.slice(out.length - HISTORY_MAX_DAYS)
  return out
}

function averageHistoryActiveSeconds(history) {
  var list = normalizeHistory(history)
  var sum = 0
  var count = 0
  for (var i = 0; i < list.length; i++) {
    if (list[i].totalActiveSeconds > 0) {
      sum += list[i].totalActiveSeconds
      count += 1
    }
  }
  return count > 0 ? Math.round(sum / count) : 0
}

function niceCeilingSeconds(maxSec, isHourly) {
  var v = Math.max(0, Number(maxSec) || 0)
  if (isHourly) {
    if (v <= 1800) return 1800
    return 3600
  }
  var steps = [3600, 7200, 14400, 21600, 28800, 43200, 57600, 86400]
  for (var i = 0; i < steps.length; i++) {
    if (v <= steps[i]) return steps[i]
  }
  return 86400
}

function aggregateRange(state, rangeInput, nowMs) {
  var range = normalizeRange(rangeInput)
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var nowDate = new Date(ts)
  var todayKey = localDayKey(ts)
  var usage = state && state.usage ? normalizeUsage(state.usage) : createEmptyUsage()
  var completedToday = state ? clampInt(state.completedToday, 0, 500, 0) : 0
  var history = state ? normalizeHistory(state.history) : []

  if (range === "1d") {
    var curHour = clampInt(nowDate.getHours(), 0, 23, 0)
    var buckets = []
    var peakH = 0
    for (var h = 0; h < 24; h++) {
      var hs = usage.hourlyActiveSeconds[h] || 0
      var hb = usage.hourlyBreaks[h] || 0
      if (hs > peakH) peakH = hs
      buckets.push({
        key: (h < 10 ? "0" : "") + h,
        label: (h < 10 ? "0" : "") + h + ":00",
        seconds: hs,
        breaks: hb,
        isCurrent: h === curHour
      })
    }
    return {
      range: "1d",
      buckets: buckets,
      ceilingSeconds: niceCeilingSeconds(peakH, true),
      totalSeconds: usage.totalActiveSeconds,
      totalBreaks: completedToday,
      avgSeconds: averageHistoryActiveSeconds(history),
      activeDays: usage.totalActiveSeconds > 0 ? 1 : 0,
      appSeconds: usage.appSeconds
    }
  }

  var days = range === "30d" ? 30 : 7
  var byDay = {}
  for (var i = 0; i < history.length; i++) {
    byDay[history[i].dayKey] = history[i]
  }
  // Live today always supersedes any archived entry for todayKey.
  byDay[todayKey] = {
    dayKey: todayKey,
    totalActiveSeconds: usage.totalActiveSeconds,
    completedToday: completedToday,
    appSeconds: usage.appSeconds
  }

  var dayBuckets = []
  var mergedApps = {}
  var totalSec = 0
  var totalBrk = 0
  var activeDays = 0
  var peakD = 0
  var weekdayShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

  for (var offset = days - 1; offset >= 0; offset--) {
    var d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - offset, 12, 0, 0, 0)
    var dk = localDayKey(d.getTime())
    var rec = byDay[dk]
    var sec = rec ? clampInt(rec.totalActiveSeconds, 0, 86400, 0) : 0
    var brk = rec ? clampInt(rec.completedToday, 0, 500, 0) : 0
    if (sec > peakD) peakD = sec
    if (sec > 0) activeDays += 1
    totalSec += sec
    totalBrk += brk
    if (rec && rec.appSeconds && typeof rec.appSeconds === "object") {
      for (var ak in rec.appSeconds) {
        if (!Object.prototype.hasOwnProperty.call(rec.appSeconds, ak)) continue
        var cleanId = normalizeAppId(ak)
        var asec = clampInt(rec.appSeconds[ak], 0, 86400, 0)
        if (!cleanId || asec <= 0) continue
        mergedApps[cleanId] = (mergedApps[cleanId] || 0) + asec
      }
    }
    var mm = String(d.getMonth() + 1)
    var dd = String(d.getDate())
    var mdLabel = (mm.length < 2 ? "0" + mm : mm) + "-" + (dd.length < 2 ? "0" + dd : dd)
    dayBuckets.push({
      key: range === "7d" ? weekdayShort[d.getDay()] : mdLabel,
      label: mdLabel + " (" + weekdayShort[d.getDay()] + ")",
      dayKey: dk,
      weekday: d.getDay(),
      seconds: sec,
      breaks: brk,
      isCurrent: dk === todayKey
    })
  }

  return {
    range: range,
    buckets: dayBuckets,
    ceilingSeconds: niceCeilingSeconds(peakD, false),
    totalSeconds: totalSec,
    totalBreaks: totalBrk,
    avgSeconds: activeDays > 0 ? Math.round(totalSec / activeDays) : 0,
    activeDays: activeDays,
    appSeconds: mergedApps
  }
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

function rolloverDayIfNeeded(state, nowMs) {
  var key = localDayKey(nowMs)
  if (state.dayKey !== key) {
    var prevSec = state.usage ? clampInt(state.usage.totalActiveSeconds, 0, 86400, 0) : 0
    var prevBreaks = clampInt(state.completedToday, 0, 500, 0)
    if (state.dayKey && /^\d{4}-\d{2}-\d{2}$/.test(state.dayKey) && (prevSec > 0 || prevBreaks > 0)) {
      var dayApps = state.usage ? normalizeDayAppSeconds(state.usage.appSeconds, 12) : {}
      var top = computeTopApps(dayApps, 1)
      var topId = top.length > 0 && top[0].appId !== "other" ? top[0].appId : ""
      var hist = normalizeHistory(state.history)
      var entry = {
        dayKey: state.dayKey,
        totalActiveSeconds: prevSec,
        completedToday: prevBreaks,
        topAppId: topId,
        appSeconds: dayApps
      }
      var replaced = false
      for (var i = 0; i < hist.length; i++) {
        if (hist[i].dayKey === state.dayKey) {
          hist[i] = entry
          replaced = true
          break
        }
      }
      if (!replaced) hist.push(entry)
      state.history = normalizeHistory(hist)
    }
    state.dayKey = key
    state.completedToday = 0
    state.microCompletedToday = 0
    state.longCompletedToday = 0
    state.bypassesToday = 0
    state.safetyReleasesToday = 0
    state.usage = createEmptyUsage()
  }
}

function clearUsage(state, nowMs, clearHistory) {
  if (!state) return 0
  var ts = typeof nowMs === "number" && isFinite(nowMs) ? nowMs : Date.now()
  var clearedDays = 0
  state.usage = createEmptyUsage()
  if (clearHistory === true) {
    clearedDays = Array.isArray(state.history) ? state.history.length : 0
    state.history = []
  }
  state.lastUpdatedMs = ts
  return clearedDays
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
    if (Object.prototype.hasOwnProperty.call(u.appSeconds, app)) {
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
  if (m >= 100) return Math.round(m / 60) + "h"
  return m + "m"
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

function computeTopApps(appSeconds, maxItems, totalOverrideSeconds) {
  var cap = clampInt(maxItems, 1, 16, 4)
  if (!appSeconds || typeof appSeconds !== "object") return []
  var entries = []
  var otherExisting = 0
  for (var k in appSeconds) {
    if (!Object.prototype.hasOwnProperty.call(appSeconds, k)) continue
    var appId = normalizeAppId(k)
    var sec = clampInt(appSeconds[k], 0, 30 * 86400, 0)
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
  var sumSec = 0
  for (var j = 0; j < top.length; j++) {
    sumSec += top[j].seconds
  }
  var denom = Math.max(sumSec, Math.max(0, Number(totalOverrideSeconds) || 0))
  for (var m = 0; m < top.length; m++) {
    var p = denom > 0 ? Math.min(1, top[m].seconds / denom) : 0
    top[m].pct = p
    top[m].share = p
  }
  return top
}

function parseBoolArg(val) {
  if (typeof val === "boolean") return val
  var s = String(val === undefined || val === null ? "" : val).trim().toLowerCase()
  if (s === "true" || s === "1" || s === "on" || s === "yes") return true
  if (s === "false" || s === "0" || s === "off" || s === "no") return false
  return null
}

// Idempotent agent-first patch helper for `set <key> <val>` and `configure <json>`.
function applyConfigPatch(state, patch, nowMs) {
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
    } else if (rawKey === "strictMode" || rawKey === "smartPauseEnabled" || rawKey === "soundEnabled" || rawKey === "usageTrackingEnabled") {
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
    } else if (rawKey === "workSeconds") {
      var ws = clampInt(val, 60, 4 * 3600, -1)
      if (ws < 0) return { ok: false, changed: false, applied: applied, error: "invalid_workSeconds" }
      if (state.settings.workSeconds !== ws) {
        state.settings.workSeconds = ws
        state.workedSeconds = Math.min(state.workedSeconds, ws)
        changed = true
      }
      applied.workSeconds = ws
    } else if (rawKey === "microBreakSeconds") {
      var mbs = clampInt(val, 10, 5 * 60, -1)
      if (mbs < 0) return { ok: false, changed: false, applied: applied, error: "invalid_microBreakSeconds" }
      if (state.settings.microBreakSeconds !== mbs) {
        state.settings.microBreakSeconds = mbs
        changed = true
      }
      applied.microBreakSeconds = mbs
    } else if (rawKey === "longBreakSeconds") {
      var lbs = clampInt(val, 30, 30 * 60, -1)
      if (lbs < 0) return { ok: false, changed: false, applied: applied, error: "invalid_longBreakSeconds" }
      if (state.settings.longBreakSeconds !== lbs) {
        state.settings.longBreakSeconds = lbs
        changed = true
      }
      applied.longBreakSeconds = lbs
    } else if (rawKey === "idlePauseSeconds") {
      var ips = clampInt(val, 60, 3600, -1)
      if (ips < 0) return { ok: false, changed: false, applied: applied, error: "invalid_idlePauseSeconds" }
      if (state.settings.idlePauseSeconds !== ips) {
        state.settings.idlePauseSeconds = ips
        changed = true
      }
      applied.idlePauseSeconds = ips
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
      smartPauseEnabled: { type: "boolean", note: "Defer breaks during mic calls, DND, fullscreen, or active typing" },
      soundEnabled: { type: "boolean", note: "Play gentle chimes on break start/finish" },
      standby: { type: "boolean", note: "Pause or resume break reminders" },
      usageTrackingEnabled: { type: "boolean", note: "Record local sanitized appId screen time (30-day rolling)" },
      workSeconds: { type: "integer", min: 60, max: 14400 },
      microBreakSeconds: { type: "integer", min: 10, max: 300 },
      longBreakSeconds: { type: "integer", min: 30, max: 1800 },
      idlePauseSeconds: { type: "integer", min: 60, max: 3600 }
    },
    errorCodes: [
      "invalid_action",
      "invalid_json",
      "invalid_patch",
      "invalid_preset",
      "invalid_pet",
      "invalid_language",
      "invalid_boolean_<key>",
      "blocked_during_break",
      "unknown_key:<keys>",
      "strict_mode",
      "already_postponed",
      "not_postponable",
      "not_in_break"
    ],
    doctorWarningCodes: [
      "state_not_ready",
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
    SCHEMA_VERSION: SCHEMA_VERSION,
    PHASES: PHASES,
    BREAK_KINDS: BREAK_KINDS,
    PAUSE_REASONS: PAUSE_REASONS,
    DEFER_REASONS: DEFER_REASONS,
    PRESETS: PRESETS,
    PET_PRESETS: PET_PRESETS,
    PROCEDURAL_PET_STYLES: PROCEDURAL_PET_STYLES,
    LANGUAGES: LANGUAGES,
    RANGES: RANGES,
    HISTORY_MAX_DAYS: HISTORY_MAX_DAYS,
    MICRO_PROMPT_COUNT: MICRO_PROMPT_COUNT,
    LONG_PROMPT_COUNT: LONG_PROMPT_COUNT,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    clampInt: clampInt,
    normalizePreset: normalizePreset,
    isValidCustomGuardianId: isValidCustomGuardianId,
    isProceduralPet: isProceduralPet,
    isCustomPetPreset: isCustomPetPreset,
    customGuardianIdFromPreset: customGuardianIdFromPreset,
    normalizePetPreset: normalizePetPreset,
    validatePackRelativePath: validatePackRelativePath,
    parseGuardianManifest: parseGuardianManifest,
    classifyCustomPetFiles: classifyCustomPetFiles,
    normalizeLanguage: normalizeLanguage,
    normalizeRange: normalizeRange,
    normalizeAppId: normalizeAppId,
    prettifyAppName: prettifyAppName,
    sanitizeText: sanitizeText,
    localDayKey: localDayKey,
    normalizeSettings: normalizeSettings,
    createEmptyUsage: createEmptyUsage,
    normalizeUsage: normalizeUsage,
    normalizeDayAppSeconds: normalizeDayAppSeconds,
    normalizeHistory: normalizeHistory,
    averageHistoryActiveSeconds: averageHistoryActiveSeconds,
    niceCeilingSeconds: niceCeilingSeconds,
    aggregateRange: aggregateRange,
    createState: createState,
    rolloverDayIfNeeded: rolloverDayIfNeeded,
    applyConfigPatch: applyConfigPatch,
    buildDescribeContract: buildDescribeContract,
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
    formatDurationHuman: formatDurationHuman,
    computeTopApps: computeTopApps
  }
}
