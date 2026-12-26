.pragma library
.import "PauseyCore.js" as Core

// Guardian preset validation and custom guardian.json pack discovery/parsing.
// Owns all path-safety rules for user-supplied guardian packs.

var PET_PRESETS = ["seal", "cat", "corgi", "cel", "pixel2d", "voxel3d", "minimal", "custom"]
var PROCEDURAL_PET_STYLES = ["cel", "pixel2d", "voxel3d"]
var MAX_CUSTOM_SCAN_FILES = 512
var MAX_CUSTOM_SCAN_BYTES = 262144
var MAX_MANIFEST_BYTES = 65536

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
  return "minimal"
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
  if (!rawJson || typeof rawJson !== "string" || rawJson.length > MAX_MANIFEST_BYTES) {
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

  var name = Core.sanitizeText(obj.name !== undefined ? obj.name : idRaw, 48) || idRaw
  var style = Core.sanitizeText(obj.style !== undefined ? obj.style : "custom", 32).toLowerCase() || "custom"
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

function appendCustomScanChunk(buf, chunk, fileCount, maxBytes, maxFiles) {
  var bCap = maxBytes > 0 ? maxBytes : MAX_CUSTOM_SCAN_BYTES
  var fCap = maxFiles > 0 ? maxFiles : MAX_CUSTOM_SCAN_FILES
  var text = String(chunk || "")
  var cur = String(buf || "")
  var count = Number(fileCount) || 0
  var truncated = false
  var start = 0
  while (start < text.length) {
    var nul = text.indexOf("\0", start)
    var end = nul >= 0 ? nul + 1 : text.length
    var piece = text.slice(start, end)
    if (nul >= 0 && count >= fCap) {
      truncated = true
      break
    }
    if (cur.length + piece.length > bCap) {
      truncated = true
      break
    }
    cur += piece
    if (nul >= 0) count += 1
    start = end
    if (nul >= 0 && count >= fCap) {
      if (start < text.length) truncated = true
      break
    }
  }
  return { buf: cur, fileCount: count, truncated: truncated }
}

function parseManifestStat(rawOutput, maxBytes) {
  var cap = maxBytes > 0 ? maxBytes : MAX_MANIFEST_BYTES
  var line = String(rawOutput || "").trim()
  var sep = line.lastIndexOf(":")
  if (sep <= 0) {
    return { ok: false, code: "manifest_stat_failed", message: "Unable to stat guardian.json" }
  }
  var ftype = line.slice(0, sep).trim()
  var sizeStr = line.slice(sep + 1).trim()
  if (ftype !== "regular file") {
    return { ok: false, code: "invalid_manifest_type", message: "guardian.json must be a regular file" }
  }
  if (!/^\d+$/.test(sizeStr)) {
    return { ok: false, code: "manifest_stat_failed", message: "Invalid guardian.json size" }
  }
  var size = Number(sizeStr)
  if (size <= 0 || size > cap) {
    return { ok: false, code: "invalid_manifest_size", message: "guardian.json is empty or exceeds 64 KiB" }
  }
  return { ok: true, size: size }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PET_PRESETS: PET_PRESETS,
    PROCEDURAL_PET_STYLES: PROCEDURAL_PET_STYLES,
    MAX_CUSTOM_SCAN_FILES: MAX_CUSTOM_SCAN_FILES,
    MAX_CUSTOM_SCAN_BYTES: MAX_CUSTOM_SCAN_BYTES,
    MAX_MANIFEST_BYTES: MAX_MANIFEST_BYTES,
    isValidCustomGuardianId: isValidCustomGuardianId,
    isProceduralPet: isProceduralPet,
    isCustomPetPreset: isCustomPetPreset,
    customGuardianIdFromPreset: customGuardianIdFromPreset,
    normalizePetPreset: normalizePetPreset,
    validatePackRelativePath: validatePackRelativePath,
    parseGuardianManifest: parseGuardianManifest,
    classifyCustomPetFiles: classifyCustomPetFiles,
    appendCustomScanChunk: appendCustomScanChunk,
    parseManifestStat: parseManifestStat
  }
}
