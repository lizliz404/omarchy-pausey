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

if (typeof module !== "undefined" && module.exports) {
  module.exports = { activeCaptureNodes: activeCaptureNodes, isDictationNode: isDictationNode }
}
