import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Services.Pipewire
import Quickshell.Services.Mpris
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import "PauseyModel.js" as Model
import "PauseyStore.js" as Store
import "PauseyAudio.js" as PauseyAudio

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
  property real lastUsageWallMs: Date.now()
  property string trackedAppId: ""
  property real lastPersistWallMs: 0
  property string customPetPath: ""
  property string legacyCustomPetPath: ""
  property var discoveredCustomGuardians: []
  property var customGuardianIssues: []
  property var activeCustomGuardian: null
  property var _scanLooseImages: []
  property var _scanPackQueue: []
  property var _scanFilesByDir: ({})
  property var _scanParsedPacks: []
  property var _scanIssues: []
  property int _scanPackIdx: -1
  property int _scanToken: 0
  property string overlayMode: "none" // "none" | "peek" | "break"
  property bool hyprFullscreenNow: false
  property bool dndNow: false
  property bool idleBlockedPrev: false
  property real idleRestSinceMs: 0
  property bool barLocked: false
  property bool logindLocked: false
  readonly property bool lockedNow: barLocked || logindLocked || shellFocusLockSuspected
  function setBarLocked(locked) {
    if (barLocked === locked) return
    if (stateReady) flushActiveAppSegment()
    barLocked = locked
    if (!stateReady) return
    Model.setEnvironmentSignals(modelState, { sessionUnlocked: !lockedNow })
    if (locked && overlayMode === "peek") closeOverlaySurface()
    publishState(true)
  }
  property bool shellFocusLockSuspected: false
  property int logindFailCount: 0
  property bool logindDisabled: false

  // Explicit reactive properties updated in syncPublishedProperties().
  // Qt 6 QML ignores same-reference JS object reassignments (`modelState = modelState`),
  // so every consumer-visible value is published as an explicit QML property.
  property string phase: Model.PHASES.WORKING
  property bool standby: false
  property string breakKind: Model.BREAK_KINDS.MICRO
  property string upcomingKind: Model.BREAK_KINDS.MICRO
  property int microBreaksSinceLong: 0
  property int microsPerLong: 2
  property int workedSeconds: 0
  property int workSeconds: 1200
  property int microBreakSeconds: 20
  property int longBreakSeconds: 180
  readonly property int workRemainingSeconds: Math.max(0, workSeconds - workedSeconds)
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  readonly property int breakRemainingSeconds: Math.max(0, breakDurationSeconds - breakCountedSeconds)
  property int postponeSeconds: 120
  property int holdDurationMs: 2500
  property bool postponeAvailable: false
  property string pauseReason: ""
  property string deferReason: ""
  property bool userIdle: false
  property string preset: "20-20-20"
  property bool strictMode: false
  property bool smartPauseEnabled: true
  property bool soundEnabled: true
  property int tideOpacity: 25
  property bool usageTrackingEnabled: true
  property bool autoRhythmEnabled: true
  property bool workSecondsPinned: false
  property string petPreset: "minimal"
  property string lastNonMinimalPetPreset: "custom"
  property string language: "auto"
  property int completedToday: 0
  property int microCompletedToday: 0
  property int longCompletedToday: 0
  property int bypassesToday: 0
  property int maxBypasses: 2
  property int promptIndex: 0
  property bool sessionUnlocked: true
  property int desiredIdleTimeoutSeconds: 300
  readonly property bool inBreak: Model.isBreakPhase(phase)
  readonly property bool isDeferred: !inBreak && !standby && !userIdle && workRemainingSeconds === 0 && deferReason !== ""
  readonly property string markMood: inBreak
    ? "break"
    : (standby
        ? "standby"
        : ((isDeferred || userIdle)
            ? "deferred"
            : (phase === Model.PHASES.WARNING ? "warning" : "working")))
  readonly property bool fineGranularity: inBreak || (!standby && workRemainingSeconds <= 65)

  // Zero-fork Digital Wellbeing usage properties (read from local state, zero window titles stored).
  property int totalActiveSeconds: 0
  property int currentStreakSeconds: 0
  property int longestStreakSeconds: 0
  property double trackingSinceMs: 0
  property var hourlyActiveSeconds: []
  property var hourlyBreaks: []
  property var topApps: []
  property var history30d: []
  property int avg30dActiveSeconds: 0
  // Dual-source active app identity: Wayland ToplevelManager primary + Hyprland XWayland fallback,
  // canonicalized via Omarchy's desktop-entry rules (TUI launchers & Chromium web apps).
  readonly property string rawActiveAppId: {
    try {
      var top = ToplevelManager.activeToplevel
      if (top && top.appId && String(top.appId).trim() !== "") return String(top.appId)
    } catch (e) {}
    try {
      var ht = Hyprland.activeToplevel
      if (ht) {
        if (ht.wayland && ht.wayland.appId && String(ht.wayland.appId).trim() !== "") {
          return String(ht.wayland.appId)
        }
        var ipc = ht.lastIpcObject
        if (ipc) {
          if (ipc.class && String(ipc.class).trim() !== "") return String(ipc.class)
          if (ipc.initialClass && String(ipc.initialClass).trim() !== "") return String(ipc.initialClass)
        }
      }
    } catch (e) {}
    return ""
  }
  readonly property string activeAppId: root.canonicalizeAppId(root.rawActiveAppId)

  onActiveAppIdChanged: {
    if (root.activeAppId !== root.trackedAppId) root.flushActiveAppSegment()
  }

  // Invalidate cached app icons on live Omarchy theme switches so icon-theme changes apply immediately.
  Connections {
    target: Commons.Color
    function onBackgroundChanged() {
      Store.clearAppMetaCache()
    }
    function onAccentChanged() {
      Store.clearAppMetaCache()
    }
  }

  onDesiredIdleTimeoutSecondsChanged: root.retimeIdleMonitor()

  signal dismissBarPanels()
  signal openBarPanel()
  signal closeBarPanel()
  signal toggleBarPanel()

  // Zero-fork PipeWire active microphone detection (same native path as omarchy.microphone),
  // requiring an Active link into an AudioInStream node and separating dedicated voice-dictation
  // tools (voxtype/monologue/whisper) from calls/meetings.
  readonly property var defaultMic: Pipewire.defaultAudioSource
  // Tracked stream nodes: activity/state is link-based below (PwLinkGroup.state is unreliable).
  readonly property var pipewireStreams: {
    if (!Pipewire.nodes) return []
    var nodes = Pipewire.nodes.values || []
    var streams = []
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].isStream) streams.push(nodes[i])
    }
    return streams
  }
  readonly property var pipewireLinks: Pipewire.links ? (Pipewire.links.values || []) : []
  readonly property var activeCaptureStreams: {
    return PauseyAudio.activeCaptureNodes(root.pipewireLinks, PwLinkState.Active, PwNodeType.AudioInStream)
  }
  readonly property bool micMuted: defaultMic && defaultMic.audio ? defaultMic.audio.muted === true : false
  readonly property bool dictationActive: {
    if (micMuted) return false
    var nodes = Pipewire.nodes ? (Pipewire.nodes.values || []) : []
    if (nodes.length === 0) return false
    var names = []
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].name) names.push(String(nodes[i].name))
    }
    for (var j = 0; j < root.activeCaptureStreams.length; j++) {
      var node = root.activeCaptureStreams[j]
      if (!node || !node.isStream || node.isSink !== false) continue
      if (node.audio && node.audio.muted) continue
      if (Commons.AudioNodes.isShellLevelMeter(node.name)) continue
      if (Commons.AudioNodes.platformHides(node.name, names)) continue
      if (PauseyAudio.isDictationNode(node)) return true
    }
    return false
  }
  readonly property bool micInUse: {
    if (micMuted) return false
    var nodes = Pipewire.nodes ? (Pipewire.nodes.values || []) : []
    if (nodes.length === 0) return false
    var names = []
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].name) names.push(String(nodes[i].name))
    }
    for (var j = 0; j < root.activeCaptureStreams.length; j++) {
      var node = root.activeCaptureStreams[j]
      if (!node || !node.isStream || node.isSink !== false) continue
      if (node.audio && node.audio.muted) continue
      if (Commons.AudioNodes.isShellLevelMeter(node.name)) continue
      if (Commons.AudioNodes.platformHides(node.name, names)) continue
      if (PauseyAudio.isDictationNode(node)) continue
      return true
    }
    return false
  }
  // Input idle (3s) + no compositor idle (1s) means a client is keeping us awake.
  readonly property bool idleSignalsReady: typingMonitor.enabled && sessionMonitor.enabled
  readonly property bool idleInhibited: idleSignalsReady && typingMonitor.isIdle && !sessionMonitor.isIdle
  readonly property string playbackSource: PauseyAudio.playbackSource(Hyprland.toplevels.values,
    Mpris.players.values, root.pipewireLinks, PwLinkState.Active, Number(PwNodeType.AudioOutStream))
  readonly property bool mediaPlaying: root.playbackSource !== ""
  readonly property string passiveSource: PauseyAudio.passiveUse(typingMonitor.isIdle, sessionMonitor.isIdle,
    root.idleSignalsReady, Hyprland.toplevels.values, Mpris.players.values, root.pipewireLinks,
    PwLinkState.Active, Number(PwNodeType.AudioOutStream))
  readonly property bool passiveUse: root.passiveSource !== ""
  // Any active capture (named dictation tool or anonymous browser mic) is generic recording/call.
  readonly property bool captureActive: root.micInUse || root.dictationActive
  readonly property bool effectiveUserIdle: (idleMonitor.isIdle === true) && !root.captureActive && !root.passiveUse

  // PipeWire links must be bound for PwLink.state to become Active; streams supply node properties.
  PwObjectTracker {
    objects: {
      var list = root.pipewireStreams.slice()
      if (root.defaultMic) list.push(root.defaultMic)
      var links = root.pipewireLinks
      for (var i = 0; i < links.length; i++) list.push(links[i])
      return list
    }
  }

  // Resolve Omarchy TUI launchers (`--app-id=org.omarchy.<cmd>`) and Chromium web apps (`chrome-<host>__...`)
  // using the same rules as Omarchy's first-party DockModel.js so every user's apps show real names & icons.
  function lookupDesktopEntry(appId) {
    if (!appId || appId === "other") return null
    try {
      var raw = String(appId).trim()
      var entry = DesktopEntries.heuristicLookup(raw)
      if (entry) return entry
      if (typeof DesktopEntries.byId === "function") {
        var direct = DesktopEntries.byId(raw) || DesktopEntries.byId(raw + ".desktop")
        if (direct) return direct
      }
      var values = DesktopEntries.applications ? (DesktopEntries.applications.values || []) : []
      if (values.length === 0) return null
      var lower = raw.toLowerCase()
      var noDesktop = lower.replace(/\.desktop$/, "")
      var tail = noDesktop.indexOf(".") >= 0 ? noDesktop.slice(noDesktop.lastIndexOf(".") + 1) : noDesktop
      var appIdFlag = "--app-id=" + raw
      var appIdFlagLower = "--app-id=" + lower
      var omarchyCmd = lower.indexOf("org.omarchy.") === 0 ? lower.slice("org.omarchy.".length) : ""
      var webEnd = lower.indexOf("__")
      var webHost = (lower.indexOf("chrome-") === 0 && webEnd > "chrome-".length) ? lower.slice(0, webEnd + 2) : ""

      for (var i = 0; i < values.length; i++) {
        var e = values[i]
        if (!e) continue
        var eid = String(e.id || "").toLowerCase().replace(/\.desktop$/, "")
        var sclass = String(e.startupClass || "").toLowerCase()
        var ename = String(e.name || "").toLowerCase()
        if (eid === noDesktop || sclass === lower || sclass === noDesktop || ename === noDesktop) return e
        if (webHost && sclass.indexOf(webHost) === 0) return e
        var execStr = String(e.execString || "")
        if (execStr && (execStr.indexOf(appIdFlag) >= 0 || execStr.toLowerCase().indexOf(appIdFlagLower) >= 0)) return e
        if (omarchyCmd && e.runInTerminal) {
          var cmd0 = String((e.command || [])[0] || "")
          if (cmd0.slice(cmd0.lastIndexOf("/") + 1).toLowerCase() === omarchyCmd) return e
        }
      }
      if (tail && tail !== noDesktop) {
        for (var j = 0; j < values.length; j++) {
          var e2 = values[j]
          if (!e2) continue
          var eid2 = String(e2.id || "").toLowerCase().replace(/\.desktop$/, "")
          var sclass2 = String(e2.startupClass || "").toLowerCase()
          if (eid2 === tail || sclass2 === tail) return e2
        }
      }
    } catch (e) {}
    return null
  }

  function canonicalizeAppId(rawAppId) {
    var clean = Model.normalizeAppId(rawAppId)
    if (!clean || clean === "other") return clean
    // Group Omarchy web app sub-windows & TUI launchers under their claiming desktop entry id.
    if (clean.indexOf("chrome-") === 0 || clean.indexOf("org.omarchy.") === 0) {
      var entry = root.lookupDesktopEntry(rawAppId)
      if (entry && entry.id) {
        var eid = Model.normalizeAppId(String(entry.id).replace(/\.desktop$/i, ""))
        if (eid) return eid
      }
    }
    return clean
  }

  function resolveAppIcon(appId, entry) {
    if (!appId || appId === "other") return ""
    var raw = String(appId).trim()
    var lower = raw.toLowerCase()
    var noDesktop = lower.replace(/\.desktop$/, "")
    var tail = noDesktop.indexOf(".") >= 0 ? noDesktop.slice(noDesktop.lastIndexOf(".") + 1) : ""
    var slug = noDesktop.replace(/\s+/g, "-")
    var cands = [
      entry && entry.icon ? String(entry.icon).trim() : "",
      raw,
      lower,
      noDesktop,
      tail,
      slug
    ]
    if (noDesktop.indexOf("org.omarchy.") === 0) {
      var omSuffix = noDesktop.slice("org.omarchy.".length)
      if (omSuffix && omSuffix !== "omarchy") cands.push(omSuffix)
      cands.push("omarchy")
    }
    var seen = {}
    for (var i = 0; i < cands.length; i++) {
      var cand = cands[i]
      if (!cand || seen[cand]) continue
      seen[cand] = true
      try {
        var resolved = Quickshell.iconPath(cand, true)
        if (resolved && resolved.length > 0) return resolved
      } catch (e) {}
    }
    return ""
  }

  function resolveAppMetaCached(appId) {
    var clean = Model.normalizeAppId(appId)
    if (!clean) return { name: "App", iconSource: "" }
    if (clean === "other") return { name: "Other", iconSource: "" }
    var deskCount = 0
    try {
      deskCount = DesktopEntries.applications && DesktopEntries.applications.values
        ? DesktopEntries.applications.values.length : 0
    } catch (e) {}
    Store.syncDesktopCount(deskCount)
    var hit = Store.getAppMeta(clean)
    if (hit) return hit
    var entry = root.lookupDesktopEntry(clean)
    var label = entry && entry.name ? String(entry.name) : ""
    if (!label) label = Model.prettifyAppName(clean)
    var meta = {
      name: Model.sanitizeText(label, 40) || "App",
      iconSource: root.resolveAppIcon(clean, entry)
    }
    Store.setAppMeta(clean, meta)
    return meta
  }

  function buildTopAppsList(appSeconds, totalOverrideSeconds) {
    var raw = Model.computeTopApps(appSeconds, 4, totalOverrideSeconds)
    var out = []
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i]
      var meta = root.resolveAppMetaCached(item.appId)
      out.push({
        appId: item.appId,
        name: meta.name,
        seconds: item.seconds,
        pct: item.pct,
        share: item.share,
        iconSource: meta.iconSource
      })
    }
    return out
  }

  function buildRangeData(range) {
    var agg = Model.aggregateRange(root.modelState, range, Date.now())
    agg.topApps = buildTopAppsList(agg.appSeconds, agg.totalSeconds)
    return agg
  }

  function syncPublishedProperties() {
    var st = root.modelState
    if (!st) return
    root.phase = String(st.phase || Model.PHASES.WORKING)
    root.standby = st.standby === true
    root.breakKind = st.breakKind === Model.BREAK_KINDS.LONG ? Model.BREAK_KINDS.LONG : Model.BREAK_KINDS.MICRO
    root.upcomingKind = Model.upcomingBreakKind(st)
    root.microBreaksSinceLong = st.microBreaksSinceLong
    root.microsPerLong = st.settings.microsPerLong
    root.workedSeconds = st.workedSeconds
    root.workSeconds = st.settings.workSeconds
    root.microBreakSeconds = st.settings.microBreakSeconds
    root.longBreakSeconds = st.settings.longBreakSeconds
    root.breakCountedSeconds = st.breakCountedSeconds
    root.breakDurationSeconds = Model.activeBreakDurationSeconds(st)
    root.postponeSeconds = Model.activePostponeSeconds(st)
    root.holdDurationMs = Model.holdDurationMs(st)
    root.postponeAvailable = Model.canPostpone(st)
    root.pauseReason = String(st.pauseReason || "")
    root.deferReason = st.smartPause ? String(st.smartPause.deferReason || "") : ""
    root.userIdle = st.environment ? st.environment.userIdle === true : false
    root.sessionUnlocked = st.environment ? st.environment.sessionUnlocked !== false : true
    root.preset = st.settings.preset
    root.strictMode = st.settings.strictMode === true
    root.smartPauseEnabled = st.settings.smartPauseEnabled !== false
    root.soundEnabled = st.settings.soundEnabled !== false
    root.tideOpacity = Model.clampInt(st.settings.tideOpacity, 0, 100, 25)
    root.usageTrackingEnabled = st.settings.usageTrackingEnabled !== false
    root.autoRhythmEnabled = st.settings.autoRhythmEnabled !== false
    root.workSecondsPinned = st.settings.workSecondsPinned === true
    root.petPreset = st.settings.petPreset
    root.lastNonMinimalPetPreset = st.settings.lastNonMinimalPetPreset || "custom"
    root.syncActiveCustomGuardian()
    root.language = Model.normalizeLanguage(st.settings.language)
    root.completedToday = st.completedToday
    root.microCompletedToday = st.microCompletedToday
    root.longCompletedToday = st.longCompletedToday
    root.bypassesToday = st.bypassesToday
    root.maxBypasses = st.settings.maxBypassesPerDay
    root.desiredIdleTimeoutSeconds = Model.clampInt(st.settings.idlePauseSeconds, 60, 3600, 300)
    root.promptIndex = st.promptIndex

    var usage = st.usage || Model.createEmptyUsage()
    root.totalActiveSeconds = Number(usage.totalActiveSeconds) || 0
    root.currentStreakSeconds = Number(usage.currentStreakSeconds) || 0
    root.longestStreakSeconds = Number(usage.longestStreakSeconds) || 0
    root.trackingSinceMs = Number(usage.trackingSinceMs) || 0
    root.hourlyActiveSeconds = Array.isArray(usage.hourlyActiveSeconds) ? usage.hourlyActiveSeconds.slice() : []
    root.hourlyBreaks = Array.isArray(usage.hourlyBreaks) ? usage.hourlyBreaks.slice() : []
    root.topApps = buildTopAppsList(usage.appSeconds, root.totalActiveSeconds)
    root.history30d = Model.normalizeHistory(st.history)
    root.avg30dActiveSeconds = Model.averageHistoryActiveSeconds(root.history30d)
  }

  function persistIfNeeded(force) {
    if (!root.stateReady) return
    var now = Date.now()
    if (!force && (now - root.lastPersistWallMs) < 60000) return
    root.lastPersistWallMs = now
    stateFile.setText(Model.serializeState(root.modelState) + "\n")
  }

  function publishState(forcePersist) {
    syncPublishedProperties()
    root.revision += 1
    persistIfNeeded(forcePersist === true)
  }

  // No bundled/private audio ships publicly. Try a user-placed file in
  // assets/ first; if that Process fails, retry once with the gentle
  // freedesktop system sound (see soundPlayer.onExited) so the toggle
  // always does something real; silent if neither exists. Only ever
  // called at break start/finish, never during work.
  property string soundFallbackPath: ""
  function playSound(fileName) {
    if (!root.modelState.settings.soundEnabled) return
    if (soundPlayer.running) return
    root.soundFallbackPath = fileName === "chime.ogg"
      ? "/usr/share/sounds/freedesktop/stereo/complete.oga"
      : "/usr/share/sounds/freedesktop/stereo/message-new-instant.oga"
    soundPlayer.command = ["pw-play", root.pluginDir + "/assets/" + fileName]
    soundPlayer.running = true
  }

  function summonOverlay(mode, dismissPopups) {
    if (!root.shell) return false
    if (mode === "break") {
      if (dismissPopups === true) root.dismissBarPanels()
      if (!lockVerifyProc.running) lockVerifyProc.running = true
    }
    root.overlayMode = mode
    var payload = JSON.stringify({
      mode: mode,
      phase: root.modelState.phase,
      breakKind: root.modelState.breakKind,
      petPreset: root.modelState.settings.petPreset,
      customPetPath: root.customPetPath,
      customGuardian: root.activeCustomGuardian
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
        Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !root.lockedNow })
        publishState(false)
      }
      return
    }
    if (!lockVerifyProc.running) lockVerifyProc.running = true
  }

  function triggerBreakNow(forcedKind) {
    root.flushActiveAppSegment()
    Model.requireBreak(root.modelState, Date.now(), "Manual break started", forcedKind)
    var nowMs = Date.now()
    root.lastTickWallMs = nowMs
    root.lastUsageWallMs = nowMs
    root.trackedAppId = root.activeAppId
    publishState(true)
    summonOverlay("break", true)
    playSound("purr.ogg")
    return "ok"
  }

  function showBreakOverlay() {
    if (!Model.isBreakPhase(root.modelState.phase)) return "not_in_break"
    summonOverlay("break", true)
    return "ok"
  }

  function postponeNow(secondsVal) {
    var res = Model.postponeBreak(root.modelState, secondsVal, Date.now())
    if (!res.ok) return res
    closeOverlaySurface()
    var nowMs = Date.now()
    root.lastTickWallMs = nowMs
    root.lastUsageWallMs = nowMs
    root.trackedAppId = root.activeAppId
    publishState(true)
    return res
  }

  function submitEmergencyBypass(rawReason) {
    var res = Model.emergencyBypass(root.modelState, rawReason, Date.now())
    if (!res.ok) return res
    closeOverlaySurface()
    var nowMs = Date.now()
    root.lastTickWallMs = nowMs
    root.lastUsageWallMs = nowMs
    root.trackedAppId = root.activeAppId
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
    if (clean !== "minimal") root.modelState.settings.lastNonMinimalPetPreset = clean
    publishState(true)
    if (Model.isCustomPetPreset(clean)) scanCustomPet()
    return clean
  }

  function setLanguage(lang) {
    var clean = Model.normalizeLanguage(lang)
    root.modelState.settings.language = clean
    publishState(true)
    return clean
  }

  function buildSummaryPayload() {
    var d1 = buildRangeData("1d")
    var d7 = buildRangeData("7d")
    var d30 = buildRangeData("30d")
    function compactApps(list) {
      var out = []
      for (var i = 0; i < list.length; i++) {
        out.push({
          appId: list[i].appId,
          name: list[i].name,
          seconds: list[i].seconds,
          pct: Math.round((Number(list[i].pct) || 0) * 1000) / 1000
        })
      }
      return out
    }
    return {
      pluginId: root.pluginId,
      version: root.manifest && root.manifest.version ? String(root.manifest.version) : "1.5.0",
      dayKey: root.modelState ? root.modelState.dayKey : Model.localDayKey(Date.now()),
      phase: root.phase,
      mood: root.markMood,
      standby: root.standby,
      inBreak: root.inBreak,
      breakKind: root.breakKind,
      nextBreakKind: root.upcomingKind,
      nextBreakInSeconds: root.workRemainingSeconds,
      breakRemainingSeconds: root.inBreak ? root.breakRemainingSeconds : 0,
      deferReason: root.deferReason,
      waitingToInterrupt: root.isDeferred,
      userIdle: root.userIdle,
      completedToday: root.completedToday,
      bypassesLeft: Math.max(0, root.maxBypasses - root.bypassesToday),
      settings: {
        preset: root.preset,
        workSeconds: root.workSeconds,
        microBreakSeconds: root.microBreakSeconds,
        longBreakSeconds: root.longBreakSeconds,
        microsPerLong: root.microsPerLong,
        idlePauseSeconds: root.desiredIdleTimeoutSeconds,
        petPreset: root.petPreset,
        language: root.language,
        strictMode: root.strictMode,
        smartPauseEnabled: root.smartPauseEnabled,
        soundEnabled: root.soundEnabled,
        tideOpacity: root.tideOpacity,
        usageTrackingEnabled: root.usageTrackingEnabled,
        autoRhythmEnabled: root.autoRhythmEnabled,
        lastNonMinimalPetPreset: root.lastNonMinimalPetPreset,
        workSecondsPinned: root.modelState && root.modelState.settings.workSecondsPinned === true,
        autoRhythmEffective: root.autoRhythmEnabled === true && root.workSecondsPinned !== true && (root.workSeconds % 300) === 0,
        standby: root.standby
      },
      sessionLocked: !root.sessionUnlocked,
      screenTime: {
        activeAppId: root.activeAppId,
        currentStreakSeconds: root.currentStreakSeconds,
        longestStreakSeconds: root.longestStreakSeconds,
        trackingSinceMs: root.trackingSinceMs,
        today: {
          totalActiveSeconds: d1.totalSeconds,
          totalActiveHuman: Model.formatDurationHuman(d1.totalSeconds),
          completedBreaks: d1.totalBreaks,
          topApps: compactApps(d1.topApps),
          hourlyActiveSeconds: root.hourlyActiveSeconds,
          hourlyBreaks: root.hourlyBreaks
        },
        week7d: {
          totalActiveSeconds: d7.totalSeconds,
          totalActiveHuman: Model.formatDurationHuman(d7.totalSeconds),
          dailyAvgSeconds: d7.avgSeconds,
          activeDays: d7.activeDays,
          completedBreaks: d7.totalBreaks,
          topApps: compactApps(d7.topApps)
        },
        month30d: {
          totalActiveSeconds: d30.totalSeconds,
          totalActiveHuman: Model.formatDurationHuman(d30.totalSeconds),
          dailyAvgSeconds: d30.avgSeconds,
          activeDays: d30.activeDays,
          completedBreaks: d30.totalBreaks,
          topApps: compactApps(d30.topApps)
        }
      }
    }
  }

  function buildDoctorPayload() {
    var warnings = []
    var hyprMonCount = 0
    var desktopCount = 0
    var pwNodeCount = 0
    var qsScreenCount = 0
    try { hyprMonCount = Hyprland.monitors && Hyprland.monitors.values ? Hyprland.monitors.values.length : 0 } catch (e) {}
    try { desktopCount = DesktopEntries.applications && DesktopEntries.applications.values ? DesktopEntries.applications.values.length : 0 } catch (e) {}
    try { pwNodeCount = Pipewire.nodes && Pipewire.nodes.values ? Pipewire.nodes.values.length : 0 } catch (e) {}
    try { qsScreenCount = Quickshell.screens ? Quickshell.screens.length : 0 } catch (e) {}
    var hasToplevel = false
    try { hasToplevel = !!ToplevelManager.activeToplevel } catch (e) {}
    if (!root.stateReady) warnings.push("state_not_ready")
    if (qsScreenCount === 0) warnings.push("no_wayland_screens")
    if (hyprMonCount === 0) warnings.push("hyprland_monitors_empty")
    if (desktopCount === 0) warnings.push("desktop_entries_empty")
    if (pwNodeCount === 0) warnings.push("pipewire_nodes_empty")
    if (root.logindDisabled) warnings.push("logind_monitor_unavailable")
    if (root.usageTrackingEnabled && root.activeAppId === "") warnings.push("no_active_app_detected_yet")
    if (root.customGuardianIssues && root.customGuardianIssues.length > 0) warnings.push("custom_guardian_issues")
    var selectedCustomId = Model.customGuardianIdFromPreset(root.petPreset)
    var issuesOut = Array.isArray(root.customGuardianIssues) ? root.customGuardianIssues.slice() : []
    if (selectedCustomId !== "" && !root.activeCustomGuardian) {
      warnings.push("selected_custom_guardian_missing")
      issuesOut.push({
        packDir: root.customPetDir,
        id: selectedCustomId,
        code: "selected_custom_guardian_missing",
        message: "Selected custom guardian pack not found: " + selectedCustomId
      })
    }
    var packsSummary = []
    if (Array.isArray(root.discoveredCustomGuardians)) {
      for (var gi = 0; gi < root.discoveredCustomGuardians.length; gi++) {
        var gp = root.discoveredCustomGuardians[gi]
        if (!gp) continue
        packsSummary.push({
          id: gp.id,
          name: gp.name,
          style: gp.style,
          scaling: gp.scaling,
          hasWalkIn: gp.hasWalkIn === true,
          hasWalkOut: gp.hasWalkOut === true
        })
      }
    }
    return {
      ok: root.stateReady && qsScreenCount > 0,
      pluginId: root.pluginId,
      version: root.manifest && root.manifest.version ? String(root.manifest.version) : "1.5.0",
      statePath: root.statePath,
      customPetDir: root.customPetDir,
      capabilities: {
        stateReady: root.stateReady,
        waylandScreens: qsScreenCount,
        hyprlandMonitors: hyprMonCount,
        toplevelManagerActive: hasToplevel,
        activeAppId: root.activeAppId,
        desktopEntriesCount: desktopCount,
        pipewireNodesCount: pwNodeCount,
        idleMonitorTimeoutSeconds: idleMonitor.timeout,
        sessionLocked: !root.sessionUnlocked,
        logindMonitorAvailable: !root.logindDisabled,
        micInUse: root.micInUse,
        dictationActive: root.dictationActive,
        displayOn: root.modelState.environment.displayOn,
        mediaPlaying: root.mediaPlaying,
        playbackSource: root.playbackSource,
        idleInhibited: root.idleInhibited,
        passiveSource: root.passiveSource,
        dndActive: root.dndNow,
        fullscreenActive: root.hyprFullscreenNow,
        usageTrackingEnabled: root.usageTrackingEnabled,
        customPetFound: root.customPetPath !== "",
        customGuardianCount: packsSummary.length,
        customGuardianIssuesCount: issuesOut.length
      },
      customGuardians: packsSummary,
      customGuardianIssues: issuesOut,
      warnings: warnings
    }
  }

  function applyConfigPatch(patchObj, fromUi) {
    var nowMs = Date.now()
    var res = Model.applyConfigPatch(root.modelState, patchObj, nowMs)
    if (res.ok) {
      // Agent/IPC-set workSeconds is pinned against auto-adjust; a manual
      // (UI) coarse change clears the pin. Opening the panel never writes.
      if (res.applied && res.applied.petPreset !== undefined && res.applied.petPreset !== "minimal") {
        root.modelState.settings.lastNonMinimalPetPreset = res.applied.petPreset
      }
      if (res.applied && res.applied.workSeconds !== undefined) {
        root.modelState.settings.workSecondsPinned = fromUi !== true
      }
      if (res.applied && res.applied.smartPauseEnabled === false) {
        root.modelState.smartPause.deferReason = Model.DEFER_REASONS.NONE
      }
      if (res.applied && res.applied.standby === true && root.overlayMode === "peek") {
        closeOverlaySurface()
      }
      publishState(res.changed === true)
      if (res.applied && res.applied.petPreset !== undefined && Model.isCustomPetPreset(res.applied.petPreset)) {
        scanCustomPet()
      }
    }
    res.summary = buildSummaryPayload()
    return res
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

  // Explicit user re-select of Auto: resume the preset rhythm and clear any
  // IPC pin / off-grid exact value. Merely opening the panel never calls this.
  function setAutoRhythm(on) {
    var s = root.modelState.settings
    s.autoRhythmEnabled = on === true
    if (s.autoRhythmEnabled && (s.workSecondsPinned === true || (s.workSeconds % 300) !== 0)) {
      // Restore ONLY the work interval to the preset gear; micro/long/count
      // and warn/postpone values tuned by hand stay exactly as they are.
      s.workSeconds = Model.presetWorkSeconds(s.preset)
      s.workSecondsPinned = false
      if (!Model.isBreakPhase(root.modelState.phase)) root.modelState.workedSeconds = Math.min(root.modelState.workedSeconds, Math.max(0, s.workSeconds - 1))
    }
    publishState(true)
    return root.modelState.settings.autoRhythmEnabled
  }

  function toggleAutoRhythm() {
    var s = root.modelState.settings
    var effective = s.autoRhythmEnabled !== false && s.workSecondsPinned !== true && (s.workSeconds % 300) === 0
    return setAutoRhythm(!effective)
  }

  function toggleUsageTracking() {
    root.modelState.settings.usageTrackingEnabled = !root.modelState.settings.usageTrackingEnabled
    publishState(true)
    return root.modelState.settings.usageTrackingEnabled
  }

  function clearUsage(clearHistory) {
    var nowMs = Date.now()
    var clearedDays = Model.clearUsage(root.modelState, nowMs, clearHistory === true)
    root.lastUsageWallMs = nowMs
    root.trackedAppId = root.activeAppId
    publishState(true)
    return { ok: true, action: "forget", clearedToday: true, clearedHistoryDays: clearedDays }
  }

  function toggleStandby() {
    var target = !root.modelState.standby
    var nowMs = Date.now()
    var ok = Model.setStandby(root.modelState, target, nowMs)
    if (!ok) return false
    if (target && root.overlayMode === "peek") closeOverlaySurface()
    root.lastTickWallMs = nowMs
    publishState(true)
    return true
  }

  function resetWork() {
    if (Model.isBreakPhase(root.modelState.phase)) return false
    root.modelState.workedSeconds = 0
    root.modelState.usageLedger = []
    root.modelState.phase = Model.PHASES.WORKING
    root.modelState.postponeUsedThisCycle = false
    root.modelState.smartPause.deferReason = Model.DEFER_REASONS.NONE
    if (root.overlayMode === "peek") closeOverlaySurface()
    root.lastTickWallMs = Date.now()
    publishState(true)
    return true
  }

  function syncActiveCustomGuardian() {
    if (!Model.isCustomPetPreset(root.petPreset)) {
      root.activeCustomGuardian = null
      root.customPetPath = ""
      return
    }
    var targetId = Model.customGuardianIdFromPreset(root.petPreset)
    var packs = Array.isArray(root.discoveredCustomGuardians) ? root.discoveredCustomGuardians : []
    if (targetId !== "") {
      for (var i = 0; i < packs.length; i++) {
        if (packs[i] && packs[i].id === targetId) {
          root.activeCustomGuardian = packs[i]
          root.customPetPath = packs[i].idlePath || ""
          return
        }
      }
      root.activeCustomGuardian = null
      root.customPetPath = ""
      return
    }
    if (packs.length > 0) {
      root.activeCustomGuardian = packs[0]
      root.customPetPath = packs[0].idlePath || ""
      return
    }
    if (root.legacyCustomPetPath !== "") {
      var parts = root.legacyCustomPetPath.split("/")
      var fname = parts[parts.length - 1] || "custom"
      root.activeCustomGuardian = {
        id: "",
        dirName: "",
        packDir: root.customPetDir,
        name: fname,
        style: "image",
        scaling: "smooth",
        idlePath: root.legacyCustomPetPath,
        walkInPath: root.legacyCustomPetPath,
        walkOutPath: root.legacyCustomPetPath,
        thumbnailPath: root.legacyCustomPetPath,
        hasWalkIn: false,
        hasWalkOut: false,
        isLegacy: true
      }
      root.customPetPath = root.legacyCustomPetPath
      return
    }
    root.activeCustomGuardian = null
    root.customPetPath = ""
  }

  function finishCustomPackScan() {
    var packs = Array.isArray(root._scanParsedPacks) ? root._scanParsedPacks.slice() : []
    packs.sort(function(a, b) {
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)
    })
    var deduped = []
    var seenIds = {}
    var issues = Array.isArray(root._scanIssues) ? root._scanIssues.slice() : []
    for (var i = 0; i < packs.length; i++) {
      var p = packs[i]
      if (!p || !p.id) continue
      if (seenIds[p.id]) {
        issues.push({
          packDir: p.packDir,
          id: p.id,
          code: "duplicate_pack_id",
          message: "Duplicate guardian pack id '" + p.id + "' ignored"
        })
        continue
      }
      seenIds[p.id] = true
      deduped.push(p)
    }
    root.discoveredCustomGuardians = deduped
    root.customGuardianIssues = issues
    root.legacyCustomPetPath = root._scanLooseImages.length > 0 ? root._scanLooseImages[0] : ""
    root.syncActiveCustomGuardian()
    root.revision += 1
  }

  function advanceCustomPackScan(token) {
    if (token !== root._scanToken) return
    var nextIdx = root._scanPackIdx + 1
    if (nextIdx >= root._scanPackQueue.length) {
      finishCustomPackScan()
      return
    }
    root._scanPackIdx = nextIdx
    var entry = root._scanPackQueue[nextIdx]
    packManifestReader.activeToken = token
    packManifestReader.activeIdx = nextIdx
    if (packManifestReader.path === entry.manifestPath) {
      packManifestReader.reload()
    } else {
      packManifestReader.path = entry.manifestPath
    }
  }

  function scanCustomPet() {
    if (!customPetScanner.running) customPetScanner.running = true
  }

  function retimeIdleMonitor() {
    var timeout = Math.max(1, root.desiredIdleTimeoutSeconds)
    if (idleMonitor.isIdle || idleMonitor.timeout === timeout) return
    idleMonitor.timeout = timeout
    if (root.stateReady) idleMonitorRearmTimer.restart()
  }

  function computeActiveUsageDelta(elapsedMs, wallDeltaMs, sleepCapMs) {
    var env = root.modelState.environment || {}
    var canCredit = !root.inBreak
      && root.usageTrackingEnabled
      && !root.effectiveUserIdle
      && !root.lockedNow && env.displayOn !== false
      && env.sessionUnlocked !== false
      && wallDeltaMs <= sleepCapMs
    return canCredit ? Math.max(0, elapsedMs) / 1000 : 0
  }

  function flushActiveAppSegment() {
    var nextApp = root.activeAppId
    if (!root.stateReady) {
      root.trackedAppId = nextApp
      return
    }
    var nowMs = Date.now()
    var elapsedMs = Math.max(0, nowMs - root.lastUsageWallMs)
    root.lastUsageWallMs = nowMs

    var sleepCapMs = Math.max(60000, root.modelState.settings ? root.modelState.settings.sleepGapMs : 60000)
    var seconds = computeActiveUsageDelta(elapsedMs, elapsedMs, sleepCapMs)
    if (seconds > 0) {
      Model.rolloverDayIfNeeded(root.modelState, nowMs)
      Model.recordActiveUsage(root.modelState, seconds, nowMs, root.trackedAppId)
      root.publishState(false)
    }
    root.trackedAppId = nextApp
  }

  function handleTick() {
    var nowMs = Date.now()
    var wallDeltaMs = Math.max(0, nowMs - root.lastTickWallMs)
    root.lastTickWallMs = nowMs
    var deltaSec = Math.max(1, Math.min(60, Math.round(wallDeltaMs / 1000)))

    // DPMS can change without a focus event, including during work.
    try { Hyprland.refreshMonitors() } catch (e) {}
    if (root.inBreak) {
      if (root.shellFocusLockSuspected && !lockVerifyProc.running) {
        lockVerifyProc.running = true
      }
    }
    readHyprState()

    var shellLocked = root.lockedNow

    // Capture/playback suppresses idle; any following idle edge starts rest from the block's end.
    var idleBlockedNow = root.captureActive || root.passiveUse
    if (root.idleBlockedPrev && !idleBlockedNow) root.idleRestSinceMs = nowMs
    var idleLeadSeconds = Model.nextIdleLeadSeconds(nowMs, idleMonitor.timeout, root.idleRestSinceMs, root.effectiveUserIdle)
    if (root.effectiveUserIdle) root.idleRestSinceMs = 0
    root.idleBlockedPrev = idleBlockedNow

    Model.setSmartPauseSignals(root.modelState, {
      inCall: root.captureActive,
      dndActive: root.dndNow,
      fullscreenActive: root.hyprFullscreenNow,
      passiveUse: root.passiveUse,
      typingActive: root.fineGranularity && !typingMonitor.isIdle
    }, nowMs)

    Model.setEnvironmentSignals(root.modelState, {
      userIdle: root.effectiveUserIdle,
      initialIdleSeconds: idleLeadSeconds,
      sessionUnlocked: !shellLocked,
      nowMs: nowMs
    })

    var usageElapsedMs = Math.max(0, nowMs - root.lastUsageWallMs)
    root.lastUsageWallMs = nowMs
    var sleepThresholdMs = Math.max(60000, root.modelState.settings.sleepGapMs, tickTimer.interval * 6)
    var usageDt = computeActiveUsageDelta(usageElapsedMs, wallDeltaMs, sleepThresholdMs)
    root.trackedAppId = root.activeAppId

    var outcome = Model.tick(root.modelState, deltaSec, nowMs, wallDeltaMs, tickTimer.interval, root.activeAppId, usageDt)

    if (outcome.event === "break_required") {
      publishState(true)
      summonOverlay("break", true)
      playSound("purr.ogg")
      return
    } else if (outcome.event === "break_completed") {
      closeOverlaySurface()
      playSound("chime.ogg")
    } else if (outcome.event === "safety_released") {
      closeOverlaySurface()
    } else if (Model.isBreakPhase(root.modelState.phase) && !root.modelState.environment.overlayVisible) {
      if (root.modelState.environment.displayOn && root.modelState.environment.sessionUnlocked) {
        publishState(outcome.persisted === true)
        summonOverlay("break", false)
        return
      }
    } else if (Model.shouldPeek(root.modelState)) {
      if (root.overlayMode !== "peek" && root.overlayMode !== "break") {
        summonOverlay("peek", false)
      }
    } else if (root.overlayMode === "peek" && !Model.shouldPeek(root.modelState) && !Model.isBreakPhase(root.modelState.phase)) {
      closeOverlaySurface()
    }

    publishState(outcome.persisted === true)
  }

  // Event-driven Hyprland signals (debounced 100ms like omarchy.notifications to prevent IPC storms).
  property bool hyprNeedsFullRefresh: false
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      var name = event ? String(event.name || "") : ""
      if (name === "fullscreen" || name === "openwindow" || name === "closewindow"
          || name === "movewindowv2" || name === "activewindowv2" || name === "workspacev2"
          || name === "moveworkspacev2" || name === "activespecial" || name === "activespecialv2"
          || name === "focusedmonv2") {
        root.hyprNeedsFullRefresh = true
        hyprSettle.restart()
      } else if (name === "monitoradded" || name === "monitorremoved" || name === "monitoraddedv2" || name === "monitorremovedv2") {
        hyprSettle.restart()
      }
    }
  }

  Timer {
    id: hyprSettle
    interval: 100
    repeat: false
    onTriggered: {
      try {
        Hyprland.refreshMonitors()
        if (root.hyprNeedsFullRefresh) {
          Hyprland.refreshWorkspaces()
          Hyprland.refreshToplevels()
          root.hyprNeedsFullRefresh = false
        }
      } catch (e) {}
      root.readHyprState()
    }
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
      root.lastUsageWallMs = root.lastTickWallMs
      root.trackedAppId = root.activeAppId
      root.lastPersistWallMs = Date.now()
      root.stateReady = true
      root.readHyprState()
      root.publishState(false)
      root.retimeIdleMonitor()
      root.scanCustomPet()
      if (Model.isBreakPhase(root.modelState.phase)) {
        Qt.callLater(function() { root.summonOverlay("break") })
      }
    }
    onLoadFailed: {
      if (root.loadedFromDisk) return
      root.loadedFromDisk = true
      root.modelState = Model.createState({}, Date.now())
      root.lastTickWallMs = Date.now()
      root.lastUsageWallMs = root.lastTickWallMs
      root.trackedAppId = root.activeAppId
      root.lastPersistWallMs = Date.now()
      root.stateReady = true
      root.readHyprState()
      root.publishState(true)
      root.retimeIdleMonitor()
      root.scanCustomPet()
    }
  }

  Component.onCompleted: {
    Store.set(root)
    syncPublishedProperties()
    dirMaker.running = true
    quietFile.reload()
  }

  Component.onDestruction: {
    if (root.stateReady) {
      root.flushActiveAppSegment()
      root.persistIfNeeded(true)
    }
    Store.clear(root)
  }

  // One-shot startup directory setup (never polled).
  Process {
    id: dirMaker
    command: ["mkdir", "-p", root.stateDir, root.customPetDir]
    onExited: stateFile.reload()
  }

  // One-shot scan of ~/.config/omarchy/pausey-pet/ for guardian.json packs and legacy loose images.
  FileView {
    id: packManifestReader
    printErrors: false
    property int activeToken: 0
    property int activeIdx: -1
    onLoaded: {
      if (activeToken !== root._scanToken || activeIdx !== root._scanPackIdx) return
      var item = root._scanPackQueue[activeIdx]
      if (item) {
        var relFiles = root._scanFilesByDir[item.dirName] || {}
        var parsed = Model.parseGuardianManifest(packManifestReader.text(), item.dirName, item.packDir, relFiles)
        if (parsed.ok && parsed.pack) {
          var nextPacks = root._scanParsedPacks.slice()
          nextPacks.push(parsed.pack)
          root._scanParsedPacks = nextPacks
          if (Array.isArray(parsed.issues) && parsed.issues.length > 0) {
            root._scanIssues = root._scanIssues.concat(parsed.issues)
          }
        } else if (parsed.issue) {
          var nextIssues = root._scanIssues.slice()
          nextIssues.push(parsed.issue)
          root._scanIssues = nextIssues
        }
      }
      var tok = activeToken
      Qt.callLater(function() { root.advanceCustomPackScan(tok) })
    }
    onLoadFailed: {
      if (activeToken !== root._scanToken || activeIdx !== root._scanPackIdx) return
      var item = root._scanPackQueue[activeIdx]
      if (item) {
        var nextIssues = root._scanIssues.slice()
        nextIssues.push({
          packDir: item.packDir,
          id: item.dirName,
          code: "manifest_read_failed",
          message: "Failed to read guardian.json"
        })
        root._scanIssues = nextIssues
      }
      var tok = activeToken
      Qt.callLater(function() { root.advanceCustomPackScan(tok) })
    }
  }

  Process {
    id: customPetScanner
    command: ["find", root.customPetDir, "-maxdepth", "4", "-type", "f", "-print0"]
    property string stdoutBuf: ""
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) { customPetScanner.stdoutBuf += chunk }
    }
    onStarted: stdoutBuf = ""
    onExited: function(code) {
      root._scanToken += 1
      var token = root._scanToken
      if (code === 0) {
        var lines = stdoutBuf.split("\0").filter(function(s) { return s.length > 0 })
        var classified = Model.classifyCustomPetFiles(lines, root.customPetDir)
        root._scanLooseImages = classified.looseImages
        root._scanPackQueue = classified.packs
        root._scanFilesByDir = classified.filesByDir
        root._scanParsedPacks = []
        root._scanIssues = []
        root._scanPackIdx = -1
        stdoutBuf = ""
        root.advanceCustomPackScan(token)
      } else {
        stdoutBuf = ""
        root._scanLooseImages = []
        root._scanPackQueue = []
        root._scanFilesByDir = ({})
        root._scanParsedPacks = []
        root._scanIssues = []
        root._scanPackIdx = -1
        root.finishCustomPackScan()
      }
    }
  }

  // Optional gentle sound (runs only at break start / completion when enabled;
  // command is always rewritten by playSound before running).
  Process {
    id: soundPlayer
    command: ["pw-play", "/usr/share/sounds/freedesktop/stereo/message-new-instant.oga"]
    onExited: function(code) {
      if (code === 0 || root.soundFallbackPath === "") return
      if (!root.modelState || !root.modelState.settings.soundEnabled) { root.soundFallbackPath = ""; return }
      var fallback = root.soundFallbackPath
      root.soundFallbackPath = ""
      soundPlayer.command = ["pw-play", fallback]
      soundPlayer.running = true
    }
  }

  // Event-driven D-Bus login1 signal monitor: runs ONLY during an active break (0 processes during work!).
  Timer {
    id: logindRearmTimer
    interval: 2000
    repeat: false
  }

  Process {
    id: logindMonitor
    command: ["gdbus", "monitor", "--system", "--dest", "org.freedesktop.login1"]
    running: root.stateReady && root.inBreak && !root.logindDisabled && !logindRearmTimer.running
    stdout: SplitParser {
      onRead: function(line) {
        root.logindFailCount = 0
        var evt = Model.parseLogindMonitorLine(line)
        if (!evt) return
        if (evt.type === "lock") {
          root.logindLocked = evt.locked
          if (!evt.locked) root.shellFocusLockSuspected = false
          Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !root.lockedNow })
          root.publishState(false)
        } else if (evt.type === "sleep") {
          if (evt.sleeping) {
            root.flushActiveAppSegment()
            root.persistIfNeeded(true)
          }
          Model.setEnvironmentSignals(root.modelState, { systemAwake: !evt.sleeping })
          root.publishState(false)
        }
      }
    }
    onExited: function(code) {
      if (!root.inBreak) {
        root.logindLocked = false
      } else if (root.stateReady) {
        root.logindFailCount += 1
        if (code === 127 || root.logindFailCount >= 3) {
          root.logindDisabled = true
        } else {
          logindRearmTimer.restart()
        }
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
      Model.setEnvironmentSignals(root.modelState, { sessionUnlocked: !root.lockedNow })
      stdoutBuf = ""
      root.publishState(false)
    }
  }



  // Native Wayland idle monitors (ext_idle_notify_v1, 0 forks) using Omarchy's safe enabled-pulse retime.
  Timer {
    id: idleMonitorRearmTimer
    interval: 150
    repeat: false
  }

  IdleMonitor {
    id: idleMonitor
    enabled: root.stateReady && !idleMonitorRearmTimer.running
    respectInhibitors: false
    timeout: 300
    onIsIdleChanged: {
      if (!isIdle) root.retimeIdleMonitor()
    }
  }

  IdleMonitor {
    id: typingMonitor
    enabled: root.stateReady && !root.inBreak
    respectInhibitors: false
    timeout: 3
  }

  IdleMonitor {
    id: sessionMonitor
    enabled: root.stateReady && !root.inBreak
    respectInhibitors: true
    timeout: 1
  }

  // Adaptive in-process scheduler: pauses overnight when idle with 0 workedSeconds; 5s calm work; 1s final minute/break.
  Timer {
    id: tickTimer
    interval: root.fineGranularity && !(root.isDeferred && root.passiveUse) ? 1000 : 5000
    repeat: true
    running: root.stateReady
      && (root.inBreak || ((!root.standby || root.usageTrackingEnabled) && !((root.effectiveUserIdle || root.lockedNow) && root.workedSeconds === 0)))
    onTriggered: root.handleTick()
  }

  ShellIpc {
    target: "io.github.lizliz404.pausey"

    function describe(): string {
      var ver = root.manifest && root.manifest.version ? String(root.manifest.version) : "1.5.0"
      return JSON.stringify(Model.buildDescribeContract(ver, root.discoveredCustomGuardians))
    }

    function summary(): string {
      return JSON.stringify(root.buildSummaryPayload())
    }

    function doctor(): string {
      return JSON.stringify(root.buildDoctorPayload())
    }

    function panel(action: string): string {
      var act = String(action || "").trim().toLowerCase()
      if (act === "open") {
        root.openBarPanel()
        return JSON.stringify({ ok: true, action: "open" })
      }
      if (act === "close") {
        root.closeBarPanel()
        return JSON.stringify({ ok: true, action: "close" })
      }
      if (act === "toggle") {
        root.toggleBarPanel()
        return JSON.stringify({ ok: true, action: "toggle" })
      }
      return JSON.stringify({ ok: false, error: "invalid_action", valid: ["open", "close", "toggle"] })
    }

    function set(key: string, value: string): string {
      var k = String(key || "").trim()
      if (k === "json") {
        var parsed = null
        try { parsed = JSON.parse(String(value || "")) } catch (e) { parsed = null }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return JSON.stringify({ ok: false, changed: false, applied: {}, error: "invalid_json" })
        }
        return JSON.stringify(root.applyConfigPatch(parsed))
      }
      var patch = {}
      patch[k] = value
      return JSON.stringify(root.applyConfigPatch(patch))
    }

    function rest(action: string): string {
      var k = String(action || "").trim().toLowerCase()
      if (k === "show") {
        var st = root.showBreakOverlay()
        return JSON.stringify({ ok: st === "ok", action: "show", state: st })
      }
      if (k === "reset") {
        var resetOk = root.resetWork()
        return JSON.stringify({ ok: resetOk, action: "reset" })
      }
      if (k === "postpone") {
        return JSON.stringify(root.postponeNow(0))
      }
      if (k === "next" || k === "micro" || k === "long") {
        var forced = (k === "micro" || k === "long") ? k : ""
        var started = root.triggerBreakNow(forced)
        return JSON.stringify({ ok: true, action: "rest", breakKind: started })
      }
      return JSON.stringify({ ok: false, error: "invalid_action", valid: ["next", "micro", "long", "show", "reset", "postpone"] })
    }

    function forget(): string {
      return JSON.stringify(root.clearUsage(true))
    }
  }
}
