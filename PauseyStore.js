.pragma library

// Process-wide singleton bridge between Service.qml, BarWidget.qml, and Overlay.qml.
// Ensures widgets always find the live Service even across async load order or replacement bars.
var _service = null

function set(service) {
  _service = service
}

function get() {
  return _service
}

function clear(service) {
  if (_service === service) _service = null
}
