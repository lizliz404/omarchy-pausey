import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Services.Pipewire
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import "PauseyModel.js" as Model

Item {
  id: root

  // Injected by omarchy-shell's service loader.
  property var shell: null

  readonly property string pluginId: "io.github.lizliz404.pausey"
  readonly property string pluginDir: Qt.resolvedUrl(".").toString().replace(/^file:\/\//, "").replace(/\/$/, "")
  readonly property string home: Quickshell.env("HOME")
  readonly property string stateDir: home + "/.local/state/omarchy-pausey"
  readonly property string statePath: stateDir + "/state.json"
  readonly property string customPetDir: home + "/.config/omarchy/pausey-pet"
  readonly property string quietStatePath: home + "/.local/state/omarchy/notifications/quiet.json"
  readonly property string wallpaperLinkPath: home + "/.local/state/omarchy/current/background"

  property var modelState: Model.createState({}, Date.now())
  property int revision: 0
  property bool stateReady: false
  property bool loadedFromDisk: false
  property real lastTickWallMs: Date.now()
  property real lastPersistWallMs: 0
  property string customPetPath: ""
  property string overlayMode: "none" // "none" | "peek" | "break"
  property bool hyprFullscreenNow: false
  property bool dndNow: false
  property bool logindLocked: false
  property bool shellFocusLockSuspected: false

  // Reactive state for BarWidget & Overlay (zero-copy bindings).
  readonly property string phase: modelState.phase
  readonly property bool standby: modelState.standby === true
  readonly property string breakKind: modelState.breakKind
  readonly property string upcomingKind: Model.upcomingBreakKind(modelState)
  readonly property int microBreaksSinceLong: modelState.microBreaksSinceLong
  readonly property int microsPerLong: modelState.settings.microsPerLong
  readonly property int workedSeconds: modelState.workedSeconds
  readonly property int workSeconds: modelState.settings.workSeconds
  readonly property int workRemainingSeconds: Math.max(0, workSeconds - workedSeconds)
  readonly property int breakCountedSeconds: modelState.breakCountedSeconds
  readonly property int breakDurationSeconds: Model.activeBreakDurationSeconds(modelState)
  readonly property int breakRemainingSeconds: Math.max(0, breakDurationSeconds - breakCountedSeconds)
  readonly property int postponeSeconds: Model.activePostponeSeconds(modelState)
  readonly property int holdDurationMs: Model.holdDurationMs(modelState)
  readonly property bool postponeAvailable: Model.canPostpone(modelState)
  readonly property string pauseReason: modelState.pauseReason
  readonly property string deferReason: modelState.smartPause.deferReason
  readonly property bool userIdle: modelState.environment.userIdle === true
  readonly property string preset: modelState.settings.preset
  readonly property bool strictMode: modelState.settings.strictMode
  readonly property bool smartPauseEnabled: modelState.settings.smartPauseEnabled
  readonly property bool soundEnabled: modelState.settings.soundEnabled
  readonly property bool usageTrackingEnabled: modelState.settings.usageTrackingEnabled !== false
  readonly property string petPreset: modelState.settings.petPreset
  readonly property int completedToday: modelState.completedToday
  readonly property int microCompletedToday: modelState.microCompletedToday
  readonly property int longCompletedToday: modelState.longCompletedToday
  readonly property int bypassesToday: modelState.bypassesToday
  readonly property int maxBypasses: modelState.settings.maxBypassesPerDay
  readonly property int promptIndex: modelState.promptIndex
  readonly property bool inBreak: Model.isBreakPhase(phase)
  readonly property bool fineGranularity: inBreak || workRemainingSeconds <= 65

  // Zero-fork Digital Wellbeing usage properties (read from local state, zero window titles stored).
  readonly property int totalActiveSeconds: modelState.usage ? modelState.usage.totalActiveSeconds : 0
  readonly property int longestStreakSeconds: modelState.usage ? modelState.usage.longestStreakSeconds : 0
  readonly property var hourlyActiveSeconds: modelState.usage && Array.isArray(modelState.usage.hourlyActiveSeconds)
    ? modelState.usage.hourlyActiveSeconds : []
  readonly property var hourlyBreaks: modelState.usage && Array.isArray(modelState.usage.hourlyBreaks)
    ? modelState.usage.hourlyBreaks : []
  readonly property var topApps: {
    var _rev = root.revision
    var raw = Model.computeTopApps(modelState.usage ? modelState.usage.appSeconds : null, 4)
    var out = []
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i]
      var label = ""
      if (item.appId !== "other") {
        try {
          var entry = DesktopEntries.heuristicLookup(item.appId)
          if (entry && entry.name) label = String(entry.name)
        } catch (e) {}
      }
      if (!label) label = Model.prettifyAppName(item.appId)
      out.push({
        appId: item.appId,
        name: Model.sanitizeText(label, 40) || "App",
        seconds: item.seconds,
        share: item.share
      })
    }
    return out
  }
  readonly property string activeAppId: {
    try {
      var top = ToplevelManager.activeToplevel
      return top && top.appId ? String(top.appId) : ""
    } catch (e) {
      return ""
    }
  }

  signal dismissBarPanels()

  // Zero-fork PipeWire active microphone / call detection (same native path as omarchy.microphone).
  readonly property var defaultMic: Pipewire.defaultAudioSource
  readonly property var captureStreams: {
    if (!Pipewire.nodes) return []
    var nodes = Pipewire.nodes.values || []
    var streams = []
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].isStream && nodes[i].isSink === false) streams.push(nodes[i])
    }
    return streams
  }
  readonly property bool micMuted: defaultMic && defaultMic.audio ? defaultMic.audio.muted === true : false
  readonly property bool micInUse: {
    var nodes = Pipewire.nodes ? Pipewire.nodes.values : []
    if (!nodes || nodes.length === 0) return false
    var names = []
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].name) names.push(String(nodes[i].name))
    }
    for (var j = 0; j < root.captureStreams.length; j++) {
      var node = root.captureStreams[j]
      if (!node || !node.isStream || node.isSink !== false) continue
      if (node.audio && node.audio.muted) continue
      if (Commons.AudioNodes.isShellLevelMeter(node.name)) continue
      if (Commons.AudioNodes.platformHides(node.name, names)) continue
      return !micMuted
    }
    return false
  }

  PwObjectTracker {
    objects: {
      var list = root.captureStreams.slice()
      if (root.defaultMic) list.push(root.defaultMic)
      return list
    }
  }

  function persistIfNeeded(force) {
    if (!root.stateReady) return
    var now = Date.now()
    if (!force && (now - root.lastPersistWallMs) < 60000) return
    root.lastPersistWallMs = now
    stateFile.setText(Model.serializeState(root.modelState) + "\n")
  }

  function publishState(forcePersist) {
    root.modelState = root.modelState
    root.revision += 1
    persistIfNeeded(forcePersist === true)
  }

  function playSound(fileName) {
    if (!root.modelState.settings.soundEnabled) return
    if (soundPlayer.running) return
    soundPlayer.command = ["pw-play", root.pluginDir + "/assets/" + fileName]
    soundPlayer.running = true
  }

  function summonOverlay(mode) {
    if (!root.shell) return false
    if (mode === "break") {
      root.dismissBarPanels()
      if (!lockVerifyProc.running) lockVerifyProc.running = true
    }
    root.overlayMode = mode
    var payload = JSON.stringify({
      mode: mode,
      phase: root.modelState.phase,
      breakKind: root.modelState.breakKind,
      petPreset: root.modelState.settings.petPreset,
      customPetPath: root.customPetPath
    })
    return root.shell.summon(root.pluginId, payload)
  }

  function closeOverlaySurface() {
    root.overlayMode = "none"
    root.shellFocusLockSuspected = false
    if (root.shell) root.shell.hide(root.pluginId)
  }

  function readHyprState() {
    try {
      var monitors = Hyprland.monitors ? Hyprland.monitors.values : []
      var monInfo = Model.evaluateHyprMonitors(monitors)
      Model.setEnvironmentSignals(root.modelState, {
        displayOn: monInfo.displayOn,
        expectedScreens: monInfo.expectedScreens
      })
      var toplevels = Hyprland.toplevels ? Hyprland.toplevels.values : []
      root.hyprFullscreenNow = Model.evaluateHyprFullscreen(toplevels, monitors)
    } catch (e) {}
  }

  function reportOverlayState(visible, screenCount, totalScreens, mode) {
    var countsAsBreakOverlay = visible === true && mode === "break"
    Model.setOverlayState(
      root.modelState,
      countsAsBreakOverlay,
      countsAsBreakOverlay ? screenCount : 0,
      totalScreens,
      Date.now()
    )
    if (!visible) root.overlayMode = "none"
    publishState(true)
  }

  // Triggered by Overlay.qml ONLY when the exclusive break surface loses focus (e.g. WlSessionLock).
  function reportOverlayFocusChanged(hasFocus) {
    if (!root.inBreak) return
    if (hasFocus) {
      if (root.shellFocusLockSuspected) {
        root.shellFocusLockSuspected = false
        Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !root.logindLocked })
        publishState(false)
      }
      return
    }
    if (!lockVerifyProc.running) lockVerifyProc.running = true
  }

  function triggerBreakNow(forcedKind) {
    Model.requireBreak(root.modelState, Date.now(), "Manual break started", forcedKind)
    root.lastTickWallMs = Date.now()
    publishState(true)
    summonOverlay("break")
    playSound("purr.ogg")
    return "ok"
  }

  function showBreakOverlay() {
    if (!Model.isBreakPhase(root.modelState.phase)) return "not_in_break"
    summonOverlay("break")
    return "ok"
  }

  function postponeNow(secondsVal) {
    var res = Model.postponeBreak(root.modelState, secondsVal, Date.now())
    if (!res.ok) return res
    closeOverlaySurface()
    root.lastTickWallMs = Date.now()
    publishState(true)
    return res
  }

  function submitEmergencyBypass(rawReason) {
    var res = Model.emergencyBypass(root.modelState, rawReason, Date.now())
    if (!res.ok) return res
    closeOverlaySurface()
    root.lastTickWallMs = Date.now()
    publishState(true)
    return res
  }

  function setPreset(presetId) {
    var id = Model.applyPreset(root.modelState, presetId, Date.now())
    publishState(true)
    return id
  }

  function setPetPreset(preset) {
    var clean = Model.normalizePetPreset(preset)
    root.modelState.settings.petPreset = clean
    if (clean === "custom") scanCustomPet()
    publishState(true)
    return clean
  }

  function toggleStrictMode() {
    root.modelState.settings.strictMode = !root.modelState.settings.strictMode
    publishState(true)
    return root.modelState.settings.strictMode
  }

  function toggleSound() {
    root.modelState.settings.soundEnabled = !root.modelState.settings.soundEnabled
    publishState(true)
    return root.modelState.settings.soundEnabled
  }

  function toggleSmartPause() {
    root.modelState.settings.smartPauseEnabled = !root.modelState.settings.smartPauseEnabled
    if (!root.modelState.settings.smartPauseEnabled) {
      root.modelState.smartPause.deferReason = Model.DEFER_REASONS.NONE
    }
    publishState(true)
    return root.modelState.settings.smartPauseEnabled
  }

  function toggleUsageTracking() {
    root.modelState.settings.usageTrackingEnabled = !root.modelState.settings.usageTrackingEnabled
    publishState(true)
    return root.modelState.settings.usageTrackingEnabled
  }

  function clearUsage() {
    Model.clearUsage(root.modelState, Date.now())
    publishState(true)
    return true
  }

  function toggleStandby() {
    var target = !root.modelState.standby
    var ok = Model.setStandby(root.modelState, target, Date.now())
    if (!ok) return false
    if (target && root.overlayMode === "peek") closeOverlaySurface()
    if (!target) root.lastTickWallMs = Date.now()
    publishState(true)
    return true
  }

  function resetWork() {
    if (Model.isBreakPhase(root.modelState.phase)) return false
    root.modelState.workedSeconds = 0
    root.modelState.phase = Model.PHASES.WORKING
    root.modelState.postponeUsedThisCycle = false
    root.modelState.smartPause.deferReason = Model.DEFER_REASONS.NONE
    if (root.overlayMode === "peek") closeOverlaySurface()
    root.lastTickWallMs = Date.now()
    publishState(true)
    return true
  }

  function scanCustomPet() {
    if (!customPetScanner.running) customPetScanner.running = true
  }

  function handleTick() {
    var nowMs = Date.now()
    var wallDeltaMs = Math.max(0, nowMs - root.lastTickWallMs)
    root.lastTickWallMs = nowMs
    var deltaSec = Math.max(1, Math.min(60, Math.round(wallDeltaMs / 1000)))

    // During active breaks, refresh Hyprland monitors over the persistent in-process Unix socket (0 forks!)
    // so DPMS blanking pauses earned-rest counting immediately.
    if (root.inBreak) {
      try { Hyprland.refreshMonitors() } catch (e) {}
    }
    readHyprState()

    var shellLocked = root.logindLocked || root.shellFocusLockSuspected

    Model.setEnvironmentSignals(root.modelState, {
      userIdle: idleMonitor.isIdle === true,
      initialIdleSeconds: idleMonitor.timeout,
      sessionUnlocked: !shellLocked
    })

    Model.setSmartPauseSignals(root.modelState, {
      inCall: root.micInUse,
      dndActive: root.dndNow,
      fullscreenActive: root.hyprFullscreenNow,
      typingActive: root.fineGranularity && !typingMonitor.isIdle
    }, nowMs)

    var outcome = Model.tick(root.modelState, deltaSec, nowMs, wallDeltaMs, tickTimer.interval, root.activeAppId)

    if (outcome.event === "break_required") {
      summonOverlay("break")
      playSound("purr.ogg")
    } else if (outcome.event === "break_completed") {
      closeOverlaySurface()
      playSound("chime.ogg")
    } else if (outcome.event === "safety_released") {
      closeOverlaySurface()
    } else if (Model.isBreakPhase(root.modelState.phase) && !root.modelState.environment.overlayVisible) {
      if (root.modelState.environment.displayOn && root.modelState.environment.sessionUnlocked) {
        summonOverlay("break")
      }
    } else if (Model.shouldPeek(root.modelState)) {
      if (root.overlayMode !== "peek" && root.overlayMode !== "break") {
        summonOverlay("peek")
      }
    } else if (root.overlayMode === "peek" && !Model.shouldPeek(root.modelState) && !Model.isBreakPhase(root.modelState.phase)) {
      closeOverlaySurface()
    }

    publishState(outcome.persisted === true)
  }

  // Event-driven Hyprland signals (persistent socket, 0 subprocess forks).
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      var name = event ? String(event.name || "") : ""
      if (name === "fullscreen" || name === "openwindow" || name === "closewindow"
          || name === "movewindowv2" || name === "activewindowv2" || name === "workspacev2"
          || name === "moveworkspacev2" || name === "activespecial" || name === "activespecialv2"
          || name === "focusedmonv2") {
        try {
          Hyprland.refreshMonitors()
          Hyprland.refreshWorkspaces()
          Hyprland.refreshToplevels()
        } catch (e) {}
        hyprSettle.restart()
      } else if (name === "monitoradded" || name === "monitorremoved" || name === "monitoraddedv2" || name === "monitorremovedv2") {
        try { Hyprland.refreshMonitors() } catch (e) {}
        hyprSettle.restart()
      }
    }
  }

  Timer {
    id: hyprSettle
    interval: 150
    repeat: false
    onTriggered: root.readHyprState()
  }

  // Zero-fork Omarchy Do Not Disturb watcher (~/.local/state/omarchy/notifications/quiet.json).
  FileView {
    id: quietFile
    path: root.quietStatePath
    watchChanges: true
    printErrors: false
    onLoaded: root.dndNow = Model.parseQuietJson(quietFile.text())
    onFileChanged: quietFile.reload()
    onLoadFailed: root.dndNow = false
  }

  // Persistent state file (written ONLY on transitions or 60s checkpoints — never every second).
  FileView {
    id: stateFile
    path: root.statePath
    atomicWrites: true
    printErrors: false
    onLoaded: {
      if (root.loadedFromDisk) return
      root.loadedFromDisk = true
      try {
        root.modelState = Model.restoreAfterRestart(stateFile.text(), {}, Date.now())
      } catch (e) {
        root.modelState = Model.createState({}, Date.now())
      }
      root.lastTickWallMs = Date.now()
      root.lastPersistWallMs = Date.now()
      root.stateReady = true
      root.readHyprState()
      root.publishState(false)
      if (root.modelState.settings.petPreset === "custom") root.scanCustomPet()
      if (Model.isBreakPhase(root.modelState.phase)) {
        Qt.callLater(function() { root.summonOverlay("break") })
      }
    }
    onLoadFailed: {
      if (root.loadedFromDisk) return
      root.loadedFromDisk = true
      root.modelState = Model.createState({}, Date.now())
      root.lastTickWallMs = Date.now()
      root.lastPersistWallMs = Date.now()
      root.stateReady = true
      root.readHyprState()
      root.publishState(true)
    }
  }

  Component.onCompleted: {
    dirMaker.running = true
    quietFile.reload()
  }

  // One-shot startup directory setup (never polled).
  Process {
    id: dirMaker
    command: ["mkdir", "-p", root.stateDir, root.customPetDir]
    onExited: stateFile.reload()
  }

  // One-shot scan ONLY when user picks custom pet.
  Process {
    id: customPetScanner
    command: ["find", root.customPetDir, "-maxdepth", "1", "-type", "f", "(", "-iname", "*.webp", "-o", "-iname", "*.gif", "-o", "-iname", "*.png", "-o", "-iname", "*.jpg", ")", "-print0"]
    property string stdoutBuf: ""
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) { customPetScanner.stdoutBuf += chunk }
    }
    onStarted: stdoutBuf = ""
    onExited: function(code) {
      if (code === 0) {
        var lines = stdoutBuf.split("\0").filter(function(s) { return s.length > 0 }).sort()
        root.customPetPath = lines.length > 0 ? lines[0] : ""
      } else {
        root.customPetPath = ""
      }
      stdoutBuf = ""
      root.revision += 1
    }
  }

  // Optional gentle sound (runs only at break start / completion when enabled).
  Process {
    id: soundPlayer
    command: ["pw-play", root.pluginDir + "/assets/purr.ogg"]
  }

  // Event-driven D-Bus login1 signal monitor: runs ONLY during an active break (0 processes during work!).
  Process {
    id: logindMonitor
    command: ["gdbus", "monitor", "--system", "--dest", "org.freedesktop.login1"]
    running: root.stateReady && root.inBreak
    stdout: SplitParser {
      onRead: function(line) {
        var evt = Model.parseLogindMonitorLine(line)
        if (!evt) return
        if (evt.type === "lock") {
          root.logindLocked = evt.locked
          Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !evt.locked })
          root.publishState(false)
        } else if (evt.type === "sleep") {
          Model.setEnvironmentSignals(root.modelState, { systemAwake: !evt.sleeping })
          root.publishState(false)
        }
      }
    }
    onExited: {
      if (!root.inBreak) {
        root.logindLocked = false
      } else if (root.stateReady) {
        logindRearmTimer.restart()
      }
    }
  }

  Timer {
    id: logindRearmTimer
    interval: 2000
    repeat: false
    onTriggered: {
      if (root.stateReady && root.inBreak && !logindMonitor.running) {
        logindMonitor.running = true
      }
    }
  }

  // One-shot WlSessionLock confirmation fired ONLY if break overlay loses exclusive focus.
  Process {
    id: lockVerifyProc
    command: ["omarchy-shell", "lock", "isLocked"]
    property string stdoutBuf: ""
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) { lockVerifyProc.stdoutBuf += chunk }
    }
    onStarted: stdoutBuf = ""
    onExited: function(code) {
      var locked = code === 0 && String(stdoutBuf).trim() === "true"
      root.shellFocusLockSuspected = locked
      Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !(locked || root.logindLocked) })
      stdoutBuf = ""
      root.publishState(false)
    }
  }

  // Native Wayland idle monitors (ext_idle_notify_v1, 0 forks).
  IdleMonitor {
    id: idleMonitor
    timeout: Math.min(60, root.modelState.settings.idlePauseSeconds)
  }

  IdleMonitor {
    id: typingMonitor
    enabled: root.fineGranularity && !root.inBreak
    timeout: 3
  }

  // Adaptive in-process scheduler: 5s during calm work, 1s during final minute/break, OFF in standby.
  Timer {
    id: tickTimer
    interval: root.fineGranularity ? 1000 : 5000
    repeat: true
    running: root.stateReady && (!root.standby || root.inBreak)
    onTriggered: root.handleTick()
  }

  ShellIpc {
    target: "io.github.lizliz404.pausey"

    function status(): string {
      return Model.serializeState(root.modelState)
    }

    function breakNow(): string {
      return root.triggerBreakNow("")
    }

    function microBreakNow(): string {
      return root.triggerBreakNow(Model.BREAK_KINDS.MICRO)
    }

    function longBreakNow(): string {
      return root.triggerBreakNow(Model.BREAK_KINDS.LONG)
    }

    function showOverlay(): string {
      return root.showBreakOverlay()
    }

    function postpone(): string {
      return JSON.stringify(root.postponeNow(0))
    }

    function bypass(reason: string): string {
      return JSON.stringify(root.submitEmergencyBypass(reason))
    }

    function setPreset(presetId: string): string {
      return root.setPreset(presetId)
    }

    function setPet(preset: string): string {
      return root.setPetPreset(preset)
    }

    function toggleStrict(): string {
      return root.toggleStrictMode() ? "strict" : "gentle"
    }

    function toggleSound(): string {
      return root.toggleSound() ? "on" : "off"
    }

    function toggleSmartPause(): string {
      return root.toggleSmartPause() ? "on" : "off"
    }

    function toggleStandby(): string {
      return root.toggleStandby() ? "ok" : "blocked_during_break"
    }

    function resetWork(): string {
      return root.resetWork() ? "ok" : "blocked_during_break"
    }

    function toggleUsageTracking(): string {
      return root.toggleUsageTracking() ? "on" : "off"
    }

    function clearUsage(): string {
      root.clearUsage()
      return "ok"
    }
  }
}
