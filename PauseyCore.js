.pragma library

// Shared pure primitives and duration formatters used by the model, usage,
// and guardian modules. No state or QML dependencies.

function clampInt(val, min, max, fallback) {
  var n = Math.floor(Number(val))
  if (!isFinite(n)) return fallback
  if (n < min) return min
  if (n > max) return max
  return n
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

// Rest starts when the system idle edge fires, or earlier from the end of a
// capture/playback block that suppressed system idle. Never later than the
// configured idle timeout.
function nextIdleLeadSeconds(nowMs, timeoutSeconds, restSinceMs, effectiveIdle) {
  var timeout = Math.max(1, Math.floor(Number(timeoutSeconds) || 300))
  if (effectiveIdle !== true || !(Number(restSinceMs) > 0)) return timeout
  var elapsed = Math.floor(Math.max(0, Number(nowMs) - Number(restSinceMs)) / 1000)
  return Math.min(timeout, elapsed)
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    clampInt: clampInt,
    sanitizeText: sanitizeText,
    localDayKey: localDayKey,
    nextIdleLeadSeconds: nextIdleLeadSeconds,
    formatMMSS: formatMMSS,
    formatCompactDuration: formatCompactDuration,
    formatDurationHuman: formatDurationHuman
  }
}
