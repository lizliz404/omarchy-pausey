import QtQuick
import qs.Commons
import qs.Commons as Commons

// Lightweight plugin i18n loader with live per-plugin language override ("auto" | "en" | "zh-CN").
// Mirrors Omarchy's Commons.Translations (WatchedFile + fallback to en.json) while allowing
// users and AI agents to switch Pausey's language independently of the host desktop locale.
QtObject {
  id: root

  property var directory: Qt.resolvedUrl("i18n")
  property string localeOverride: "auto"

  readonly property string effectiveLanguage: {
    var ov = String(localeOverride || "auto").trim()
    if (ov === "en" || ov === "zh-CN") return ov
    return Commons.I18n.language || "en"
  }
  readonly property string baseLanguage: effectiveLanguage.split("-")[0].toLowerCase()
  readonly property bool useChinese: effectiveLanguage.toLowerCase().indexOf("zh") === 0 || baseLanguage === "zh"
  readonly property string directoryPath: String(directory).replace(/^file:\/\//, "").replace(/\/+$/, "")

  readonly property var englishStrings: parseCatalog(englishFile.text)
  readonly property var chineseStrings: parseCatalog(chineseFile.text)
  readonly property var activeStrings: {
    var merged = ({})
    for (var k in englishStrings) merged[k] = englishStrings[k]
    if (useChinese) {
      for (var z in chineseStrings) merged[z] = chineseStrings[z]
    }
    return merged
  }

  function t(key, fallback) {
    var value = root.activeStrings[key]
    if (value && typeof value === "object") value = value.other
    if (typeof value === "string" && value.length > 0) return value
    return fallback !== undefined ? fallback : key
  }

  function tn(key, count, fallback) {
    var n = Math.abs(Number(count) || 0)
    var val = root.activeStrings[key]
    if (val && typeof val === "object") {
      if (!root.useChinese && n === 1 && typeof val.one === "string") return val.one
      if (typeof val.other === "string") return val.other
    }
    if (typeof val === "string" && val.length > 0) return val
    return fallback !== undefined ? fallback : key
  }

  function parseCatalog(raw) {
    try {
      var parsed = JSON.parse(raw || "{}")
      return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : ({})
    } catch (e) {
      return ({})
    }
  }

  property WatchedFile englishFile: WatchedFile {
    path: root.directoryPath !== "" ? root.directoryPath + "/en.json" : ""
  }

  property WatchedFile chineseFile: WatchedFile {
    path: root.directoryPath !== "" && root.useChinese ? root.directoryPath + "/zh-CN.json" : ""
  }
}
