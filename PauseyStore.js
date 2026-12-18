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

// Pure JS app-metadata cache (avoids QML property mutation inside Panel binding evaluation).
var _appMetaCache = {}
var _appMetaDesktopCount = -1

function syncDesktopCount(count) {
  if (count !== _appMetaDesktopCount) {
    _appMetaCache = {}
    _appMetaDesktopCount = count
  }
}

function clearAppMetaCache() {
  _appMetaCache = {}
}

function getAppMeta(key) {
  return Object.prototype.hasOwnProperty.call(_appMetaCache, key) ? _appMetaCache[key] : null
}

function setAppMeta(key, meta) {
  _appMetaCache[key] = meta
}
