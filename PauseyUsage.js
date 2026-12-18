.pragma library
.import "PauseyCore.js" as Core

// Screen-time accounting, 30-day history, range aggregation, top apps, and
// day rollover. Operates on the shared state object but owns only usage fields.

var RANGES = ["1d", "7d", "30d"]
var HISTORY_MAX_DAYS = 30

function normalizeRange(val) {
  var s = String(val || "").trim().toLowerCase()
  if (s === "7d" || s === "week" || s === "7") return "7d"
  if (s === "30d" || s === "month" || s === "30") return "30d"
  return "1d"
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
  var s = Core.sanitizeText(raw, 96)
  if (!s) return ""
  s = s.replace(/[^A-Za-z0-9._+\-]/g, "").slice(0, 96).toLowerCase()
  return s
}

function normalizeDayAppSeconds(input, maxKeys) {
  var cap = Core.clampInt(maxKeys, 1, 32, 12)
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  var pairs = []
  var otherSec = 0
  for (var rawKey in input) {
    if (!Object.prototype.hasOwnProperty.call(input, rawKey)) continue
    var app = normalizeAppId(rawKey)
    var sec = Core.clampInt(input[rawKey], 0, 86400, 0)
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
      out[pairs[i].appId] = Core.clampInt((out[pairs[i].appId] || 0) + pairs[i].seconds, 0, 86400, pairs[i].seconds)
    } else {
      otherSec += pairs[i].seconds
    }
  }
  if (otherSec > 0) out["other"] = Core.clampInt(otherSec, 0, 86400, otherSec)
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
      totalActiveSeconds: Core.clampInt(item.totalActiveSeconds, 0, 86400, 0),
      completedToday: Core.clampInt(item.completedToday, 0, 500, 0),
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
  var todayKey = Core.localDayKey(ts)
  var usage = state && state.usage ? normalizeUsage(state.usage) : createEmptyUsage()
  var completedToday = state ? Core.clampInt(state.completedToday, 0, 500, 0) : 0
  var history = state ? normalizeHistory(state.history) : []

  if (range === "1d") {
    var curHour = Core.clampInt(nowDate.getHours(), 0, 23, 0)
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
    var dk = Core.localDayKey(d.getTime())
    var rec = byDay[dk]
    var sec = rec ? Core.clampInt(rec.totalActiveSeconds, 0, 86400, 0) : 0
    var brk = rec ? Core.clampInt(rec.completedToday, 0, 500, 0) : 0
    if (sec > peakD) peakD = sec
    if (sec > 0) activeDays += 1
    totalSec += sec
    totalBrk += brk
    if (rec && rec.appSeconds && typeof rec.appSeconds === "object") {
      for (var ak in rec.appSeconds) {
        if (!Object.prototype.hasOwnProperty.call(rec.appSeconds, ak)) continue
        var cleanId = normalizeAppId(ak)
        var asec = Core.clampInt(rec.appSeconds[ak], 0, 86400, 0)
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
  base.totalActiveSeconds = Core.clampInt(input.totalActiveSeconds, 0, 86400, 0)
  base.currentStreakSeconds = Core.clampInt(input.currentStreakSeconds, 0, 86400, 0)
  base.longestStreakSeconds = Core.clampInt(input.longestStreakSeconds, 0, 86400, 0)
  if (typeof input.trackingSinceMs === "number" && isFinite(input.trackingSinceMs) && input.trackingSinceMs > 0) {
    base.trackingSinceMs = Math.floor(input.trackingSinceMs)
  }
  if (base.longestStreakSeconds < base.currentStreakSeconds) {
    base.longestStreakSeconds = base.currentStreakSeconds
  }
  if (Array.isArray(input.hourlyActiveSeconds)) {
    for (var h = 0; h < 24; h++) {
      base.hourlyActiveSeconds[h] = Core.clampInt(input.hourlyActiveSeconds[h], 0, 3600, 0)
    }
  }
  if (Array.isArray(input.hourlyBreaks)) {
    for (var b = 0; b < 24; b++) {
      base.hourlyBreaks[b] = Core.clampInt(input.hourlyBreaks[b], 0, 500, 0)
    }
  }
  if (input.appSeconds && typeof input.appSeconds === "object" && !Array.isArray(input.appSeconds)) {
    var count = 0
    for (var rawKey in input.appSeconds) {
      if (!Object.prototype.hasOwnProperty.call(input.appSeconds, rawKey)) continue
      var app = normalizeAppId(rawKey)
      if (!app) continue
      var sec = Core.clampInt(input.appSeconds[rawKey], 0, 86400, 0)
      if (sec <= 0) continue
      if (app !== "other" && base.appSeconds[app] === undefined) {
        if (count >= 32) {
          base.appSeconds["other"] = Core.clampInt((base.appSeconds["other"] || 0) + sec, 0, 86400, sec)
          continue
        }
        count += 1
      }
      base.appSeconds[app] = Core.clampInt((base.appSeconds[app] || 0) + sec, 0, 86400, sec)
    }
  }
  return base
}

function rolloverDayIfNeeded(state, nowMs) {
  var key = Core.localDayKey(nowMs)
  if (state.dayKey !== key) {
    var prevSec = state.usage ? Core.clampInt(state.usage.totalActiveSeconds, 0, 86400, 0) : 0
    var prevBreaks = Core.clampInt(state.completedToday, 0, 500, 0)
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
  var delta = Core.clampInt(dt, 0, 86400, 0)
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
  var hour = Core.clampInt(new Date(ts).getHours(), 0, 23, 0)
  u.totalActiveSeconds = Core.clampInt(u.totalActiveSeconds + delta, 0, 86400, delta)
  u.currentStreakSeconds = Core.clampInt(u.currentStreakSeconds + delta, 0, 86400, delta)
  if (u.currentStreakSeconds > u.longestStreakSeconds) {
    u.longestStreakSeconds = u.currentStreakSeconds
  }
  u.hourlyActiveSeconds[hour] = Core.clampInt((u.hourlyActiveSeconds[hour] || 0) + delta, 0, 3600, delta)

  var app = normalizeAppId(activeAppId)
  if (app) {
    if (!u.appSeconds || typeof u.appSeconds !== "object") u.appSeconds = {}
    if (Object.prototype.hasOwnProperty.call(u.appSeconds, app)) {
      u.appSeconds[app] = Core.clampInt(u.appSeconds[app] + delta, 0, 86400, delta)
    } else {
      var distinctCount = 0
      for (var k in u.appSeconds) {
        if (Object.prototype.hasOwnProperty.call(u.appSeconds, k) && k !== "other") distinctCount += 1
      }
      if (distinctCount < 32) {
        u.appSeconds[app] = Core.clampInt(delta, 0, 86400, delta)
      } else {
        u.appSeconds["other"] = Core.clampInt((u.appSeconds["other"] || 0) + delta, 0, 86400, delta)
      }
    }
  }
}

function computeTopApps(appSeconds, maxItems, totalOverrideSeconds) {
  var cap = Core.clampInt(maxItems, 1, 16, 4)
  if (!appSeconds || typeof appSeconds !== "object") return []
  var entries = []
  var otherExisting = 0
  for (var k in appSeconds) {
    if (!Object.prototype.hasOwnProperty.call(appSeconds, k)) continue
    var appId = normalizeAppId(k)
    var sec = Core.clampInt(appSeconds[k], 0, 30 * 86400, 0)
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    RANGES: RANGES,
    HISTORY_MAX_DAYS: HISTORY_MAX_DAYS,
    normalizeRange: normalizeRange,
    normalizeAppId: normalizeAppId,
    prettifyAppName: prettifyAppName,
    createEmptyUsage: createEmptyUsage,
    normalizeUsage: normalizeUsage,
    normalizeDayAppSeconds: normalizeDayAppSeconds,
    normalizeHistory: normalizeHistory,
    averageHistoryActiveSeconds: averageHistoryActiveSeconds,
    niceCeilingSeconds: niceCeilingSeconds,
    aggregateRange: aggregateRange,
    computeTopApps: computeTopApps,
    rolloverDayIfNeeded: rolloverDayIfNeeded,
    clearUsage: clearUsage,
    recordActiveUsage: recordActiveUsage
  }
}
