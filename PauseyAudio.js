.pragma library

// Pure PipeWire stream classification helpers (unit-testable without a live audio server).
// Kept separate from Service.qml so capture-activity rules cannot regress behind QML bindings.

// A capture stream counts only while a PipeWire Link is Active and its target is an audio input stream.
// Quickshell PwLink.state stays "unlinked" unless Pipewire.links are tracked via PwObjectTracker;
// PwLinkGroup.state is unreliable in 0.3.2, so detection walks tracked links instead.
// PwNodeType flags are composite masks (AudioInStream = Audio|Stream|Source = 13), so every bit
// must match: a partial bit test would misclassify Stream/Input/Video (Video|Source = 10).
function activeCaptureNodes(links, activeLinkState, audioInStreamMask) {
  var out = []
  var seen = {}
  if (!links || !links.length) return out
  var mask = Number(audioInStreamMask)
  var active = Number(activeLinkState)
  for (var i = 0; i < links.length; i++) {
    var link = links[i]
    if (!link || Number(link.state) !== active) continue
    var node = link.target
    if (!node || !node.isStream) continue
    var type = Number(node.type) || 0
    if ((type & mask) !== mask) continue
    var key = node.id !== undefined ? String(node.id) : String(node.name || "")
    if (seen[key]) continue
    seen[key] = true
    out.push(node)
  }
  return out
}

// Dedicated dictation tools are identified by app/binary/node names only.
// Firefox/Chrome put the tab title in media.name / node.description, so matching
// those fields would misclassify a page about speech/whisper as live dictation.
function isDictationNode(node) {
  if (!node) return false
  var parts = [node.name]
  try {
    var props = node.properties
    if (props) {
      parts.push(props["application.name"], props["application.process.binary"], props["node.name"])
    }
  } catch (e) {}
  var hay = parts.filter(function(p) { return p !== null && p !== undefined && String(p) !== "" }).join(" ").toLowerCase()
  if (!hay) return false
  return /(voxtype|monologue|whisper|dictat|speech|transcrib|pw-record|parec|arecord|\bsox\b)/.test(hay)
}

// A media session or audio stream alone can belong to a background tab.
// Match it only to a visible surface explicitly marked as video.
function passiveUse(inputIdle, sessionIdle, inhibitorsEnabled, toplevels, players, links, activeState, outputMask) {
  if (inhibitorsEnabled !== true) return ""
  if (inputIdle === true && sessionIdle !== true) return "inhibitor"
  return playbackSource(toplevels, players, links, activeState, outputMask)
}

function playbackSource(toplevels, players, links, activeState, outputMask) {
  for (var i = 0; i < toplevels.length; i++) {
    var w = toplevels[i].lastIpcObject || {}
    if (w.visible !== true || w.hidden || w.mapped === false || w.contentType !== "video") continue
    var app = String(w.class || w.initialClass || "").toLowerCase()
    var reported = false
    for (var j = 0; app && j < players.length; j++) {
      var p = players[j]
      var id = String(p.desktopEntry || p.identity || "").toLowerCase().replace(/\.desktop$/, "")
      if (id !== app) continue
      if (p.isPlaying) return "mpris"
      reported = true
    }
    if (reported || !(w.pid > 0)) continue
    for (var k = 0; k < links.length; k++) {
      var link = links[k]
      if (!link || Number(link.state) !== Number(activeState)) continue
      var src = link.source
      if (!src || !src.isStream || (Number(src.type) & outputMask) !== outputMask) continue
      if (src.properties && Number(src.properties["application.process.id"]) === Number(w.pid)) return "pipewire"
    }
  }
  return ""
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { passiveUse: passiveUse, playbackSource: playbackSource, activeCaptureNodes: activeCaptureNodes, isDictationNode: isDictationNode }
}
