import QtQuick
import Quickshell.Io

// Fail-closed private state persistence gate for ~/.local/state/omarchy-pausey/state.json.
//
// Guarantees:
// 1. Neither loading nor saving proceeds until stateDir is verified as a non-symlink
//    0700 directory owned by the current user and any existing state.json is verified
//    as a non-symlink, single-link 0600 regular file.
// 2. Every write runs under umask 077 via scripts/private-state.sh, writing the JSON
//    payload over stdin into a 0600 mktemp file inside stateDir and atomically
//    replacing state.json — zero post-hoc chmod timer, zero 0644 window, and zero
//    payload exposure in process argv.
// 3. Any directory/permission/symlink/ownership/write safeguard failure permanently
//    transitions status to "disabled" so persistence stays fail-closed while the
//    in-memory session continues uninterrupted.
Item {
  id: store
  visible: false

  property string helperScript: ""
  property string stateDir: ""
  property string statePath: ""

  // "pending" -> "ready" (safeguards verified) | "disabled" (fail-closed)
  property string status: "pending"
  readonly property bool persistenceReady: status === "ready"
  readonly property bool persistenceDisabled: status === "disabled"
  property string failureReason: ""

  readonly property int maxStateBytes: 4194304

  property bool _loadStarted: false
  property bool _saveInFlight: false
  property string _queuedPayload: ""
  property bool _hasQueuedPayload: false

  signal loaded(string content, bool existed)
  signal disabled(string reason)
  signal saved()

  function startLoad() {
    if (_loadStarted || status === "disabled") return
    _loadStarted = true
    if (helperScript === "" || stateDir === "" || statePath === "") {
      disablePersistence("invalid_state_paths")
      return
    }
    loadProc.stdoutBuf = ""
    loadProc.stderrBuf = ""
    loadProc.overflow = false
    loadProc.command = ["sh", store.helperScript, "load", store.stateDir, store.statePath]
    loadProc.running = true
  }

  function requestSave(payloadText) {
    if (status !== "ready") return false
    var payload = typeof payloadText === "string" ? payloadText : ""
    if (payload.length === 0) return false
    if (_saveInFlight) {
      _queuedPayload = payload
      _hasQueuedPayload = true
      return true
    }
    _startSave(payload)
    return true
  }

  function _startSave(payloadText) {
    if (status !== "ready") return
    _saveInFlight = true
    saveProc.inFlightPayload = payloadText
    saveProc.stderrBuf = ""
    saveProc.command = ["sh", store.helperScript, "write", store.stateDir, store.statePath]
    saveProc.stdinEnabled = true
    saveProc.running = true
  }

  function disablePersistence(reason) {
    var msg = String(reason || "persistence_safeguard_failed").trim()
    if (msg === "") msg = "persistence_safeguard_failed"
    var wasDisabled = (store.status === "disabled")
    store.status = "disabled"
    if (store.failureReason === "") store.failureReason = msg
    store._hasQueuedPayload = false
    store._queuedPayload = ""
    console.warn("Pausey: local state persistence disabled (" + store.failureReason + "); continuing in-memory only")
    if (!wasDisabled) store.disabled(store.failureReason)
  }

  Process {
    id: loadProc
    property string stdoutBuf: ""
    property string stderrBuf: ""
    property bool overflow: false
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (loadProc.overflow) return
        var s = String(chunk || "")
        if (loadProc.stdoutBuf.length + s.length > store.maxStateBytes) {
          loadProc.overflow = true
          loadProc.running = false
          return
        }
        loadProc.stdoutBuf += s
      }
    }
    stderr: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (loadProc.stderrBuf.length < 512) {
          loadProc.stderrBuf += String(chunk || "").slice(0, 512 - loadProc.stderrBuf.length)
        }
      }
    }
    onStarted: {
      stdoutBuf = ""
      stderrBuf = ""
      overflow = false
    }
    onExited: function(code) {
      var raw = stdoutBuf
      var err = stderrBuf.trim()
      var hitOverflow = overflow
      stdoutBuf = ""
      stderrBuf = ""
      overflow = false
      if (hitOverflow || code !== 0) {
        store.disablePersistence(hitOverflow ? "state_file_too_large" : (err || ("state_init_failed_" + code)))
        return
      }
      store.status = "ready"
      store.loaded(raw, raw.trim().length > 0)
    }
  }

  Process {
    id: saveProc
    property string inFlightPayload: ""
    property string stderrBuf: ""
    stderr: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (saveProc.stderrBuf.length < 512) {
          saveProc.stderrBuf += String(chunk || "").slice(0, 512 - saveProc.stderrBuf.length)
        }
      }
    }
    onStarted: {
      saveProc.write(saveProc.inFlightPayload)
      saveProc.stdinEnabled = false
    }
    onExited: function(code) {
      store._saveInFlight = false
      saveProc.inFlightPayload = ""
      var err = saveProc.stderrBuf.trim()
      saveProc.stderrBuf = ""
      if (code !== 0) {
        store.disablePersistence(err || ("state_write_failed_" + code))
        return
      }
      store.saved()
      if (store._hasQueuedPayload && store.status === "ready") {
        var nextPayload = store._queuedPayload
        store._queuedPayload = ""
        store._hasQueuedPayload = false
        Qt.callLater(function() { store._startSave(nextPayload) })
      }
    }
  }
}
