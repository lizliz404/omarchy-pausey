import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, Model, Audio, loadQmlJs, sleepMs, startHeadlessWayland, fs, os, path, vm, spawn, spawnSync, fileURLToPath } from "./lib/harness.mjs"

test("Visible video counts without input, hidden players and background music do not", () => {
  const window = { visible: true, mapped: true, contentType: "video", class: "org.example.viewer", pid: 73 }
  const playing = { desktopEntry: "org.example.viewer.desktop", isPlaying: true }
  const stream = { state: 1, source: { type: 21, isStream: true, properties: { "application.process.id": "73" } } }
  function signal(w, players = [], links = []) {
    return Audio.playbackSource([{ lastIpcObject: w }], players, links, 1, 21)
  }
  assert.equal(signal(window), "")
  assert.equal(signal(window, [playing]), "mpris")
  assert.equal(signal({ ...window, visible: false }, [playing], [stream]), "")
  assert.equal(signal({ ...window, hidden: true }, [playing]), "")
  assert.equal(signal(window, [{ ...playing, isPlaying: false }], [stream]), "")
  assert.equal(signal(window, [], [stream]), "pipewire")
  assert.equal(signal({ ...window, pid: 88 }, [], [stream]), "")
  assert.equal(signal({ ...window, contentType: "none" }, [playing], [stream]), "")
  assert.equal(signal({ ...window, class: "org.example.unrelated" }, [playing]), "")

  const base = Date.now()
  const st = Model.createState({ workSeconds: 300, idlePauseSeconds: 60, usageTrackingEnabled: true, smartPauseEnabled: true }, base)
  Model.setSmartPauseSignals(st, { fullscreenActive: true }, base)
  for (let seconds = 5; seconds <= 600; seconds += 5) {
    const idle = seconds >= 60 && !signal(window, [playing])
    Model.setEnvironmentSignals(st, { userIdle: idle })
    Model.tick(st, 5, base + seconds * 1000, 5000, 5000, "viewer", idle ? 0 : 5)
  }
  assert.equal(st.workedSeconds, 300)
  assert.equal(st.usage.totalActiveSeconds, 600)
  assert.equal(st.smartPause.deferReason, "fullscreen")
  Model.setSmartPauseSignals(st, { fullscreenActive: false, passiveUse: true }, base + 600000)
  assert.equal(Model.tick(st, 5, base + 605000, 5000, 5000, "viewer", 5).deferReason, "passive")
  assert.equal(Model.shouldPeek(st), false)
  Model.setSmartPauseSignals(st, { passiveUse: false }, base + 605000)
  Model.setEnvironmentSignals(st, { userIdle: true, initialIdleSeconds: 0, nowMs: base + 605000 })
  assert.equal(st.usage.totalActiveSeconds, 605)
})

test("PipeWire capture activity: suspended/video nodes never freeze breaks; dictation ignores tab titles", () => {
  // Quickshell 0.3.2 exports composite PwNodeType masks and PwLinkState values (Active = 4).
  const ACTIVE_STATE = 4
  const SUSPENDED_STATE = 3
  const AUDIO_IN_STREAM = 13 // Audio | Stream | Source
  const AUDIO_OUT_STREAM = 21 // Audio | Stream | Sink
  const VIDEO_SOURCE = 10 // Video | Source

  const activeAudioNode = {
    id: 201,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "RecordStream",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome", "media.name": "Meet call" }
  }
  const suspendedNode = {
    id: 202,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "RecordStream",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome" }
  }
  const activeVideoNode = {
    id: 203,
    isStream: true,
    type: VIDEO_SOURCE,
    name: "OBS Video Capture",
    properties: { "application.name": "OBS Studio", "application.process.binary": "obs" }
  }
  const outputStreamNode = {
    id: 204,
    isStream: true,
    type: AUDIO_OUT_STREAM,
    name: "Google Chrome",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome" }
  }

  // Node presence alone (suspended link or no link) must not count as capture.
  assert.equal(Audio.activeCaptureNodes([], ACTIVE_STATE, AUDIO_IN_STREAM).length, 0)
  assert.equal(
    Audio.activeCaptureNodes([{ state: SUSPENDED_STATE, target: suspendedNode }], ACTIVE_STATE, AUDIO_IN_STREAM).length,
    0,
    "A suspended capture node must not be counted without an Active link"
  )
  // Active audio capture counts; active video capture must not look like a microphone call
  // (its Video|Source type partially overlaps AudioInStream's Source bit but fails the full mask).
  const activeAudio = Audio.activeCaptureNodes([{ state: ACTIVE_STATE, target: activeAudioNode }], ACTIVE_STATE, AUDIO_IN_STREAM)
  assert.equal(activeAudio.length, 1)
  assert.equal(activeAudio[0], activeAudioNode)
  const activeMix = Audio.activeCaptureNodes(
    [
      { state: ACTIVE_STATE, target: activeAudioNode },
      { state: ACTIVE_STATE, target: activeVideoNode },
      { state: ACTIVE_STATE, target: outputStreamNode }
    ],
    ACTIVE_STATE,
    AUDIO_IN_STREAM
  )
  assert.equal(activeMix.length, 1, "Video/output streams must not count as an audio capture stream")
  // Duplicate links to the same capture node collapse into one active node.
  assert.equal(
    Audio.activeCaptureNodes(
      [
        { state: ACTIVE_STATE, target: activeAudioNode },
        { state: ACTIVE_STATE, target: activeAudioNode }
      ],
      ACTIVE_STATE,
      AUDIO_IN_STREAM
    ).length,
    1
  )

  // Browser tab titles (media.name / node.description) must never classify a stream as dictation.
  const browserOnSpeechTab = {
    name: "RecordStream",
    description: "Whisper transcription tutorial - Firefox",
    properties: {
      "application.name": "Firefox",
      "application.process.binary": "firefox",
      "media.name": "Whisper transcription tutorial",
      "node.description": "Dictation web page"
    }
  }
  assert.equal(Audio.isDictationNode(browserOnSpeechTab), false, "Browser media.name/description must not mark dictation")
  assert.equal(Audio.isDictationNode({
    name: "voxtype",
    properties: { "application.name": "voxtype", "application.process.binary": "voxtype", "media.name": "x" }
  }), true)
  assert.equal(Audio.isDictationNode({
    name: "parec",
    properties: { "application.name": "pw-record" }
  }), true)
  // Live VoxType + pw-record dual capture: both active streams classify as dictation.
  const voxType = {
    id: 301,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "VoxType",
    properties: { "application.name": "VoxType", "application.process.binary": "voxtype" }
  }
  const pwRecord = {
    id: 302,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "pw-record",
    properties: { "application.name": "pw-record", "application.process.binary": "pw-record" }
  }
  const dual = Audio.activeCaptureNodes(
    [{ state: ACTIVE_STATE, target: voxType }, { state: ACTIVE_STATE, target: pwRecord }],
    ACTIVE_STATE,
    AUDIO_IN_STREAM
  )
  assert.equal(dual.length, 2)
  assert.ok(dual.every(Audio.isDictationNode), "both VoxType and pw-record streams must hold dictation active")
  // Browser anonymous mic (Doubao web voice): not a named dictation tool, still generic capture -> micInUse.
  const browserMic = {
    id: 401,
    isStream: true,
    type: AUDIO_IN_STREAM,
    name: "Chrome",
    properties: { "application.name": "Google Chrome", "application.process.binary": "chrome", "media.name": "Voice recognition" }
  }
  assert.equal(Audio.isDictationNode(browserMic), false, "anonymous browser mic must not depend on app-name recognition")
  assert.equal(Audio.activeCaptureNodes([{ state: ACTIVE_STATE, target: browserMic }], ACTIVE_STATE, AUDIO_IN_STREAM).length, 1)
})

test("Workspace-scoped Hyprland fullscreen, monitor filtering, quiet.json, logind, and sanitization", () => {
  // Disabled and FALLBACK monitors are filtered out
  const disabledOnly = Model.evaluateHyprMonitors([
    { name: "FALLBACK", width: 800, height: 600 },
    { name: "HDMI-1", width: 0, height: 0, lastIpcObject: { disabled: true, dpmsStatus: true } }
  ])
  assert.equal(disabledOnly.expectedScreens, 0)
  assert.equal(disabledOnly.displayOn, false)

  const monOn = Model.evaluateHyprMonitors([
    { name: "eDP-1", width: 1920, height: 1080, lastIpcObject: { dpmsStatus: false } },
    { name: "DP-1", width: 2560, height: 1440, lastIpcObject: { dpmsStatus: true } }
  ])
  assert.equal(monOn.displayOn, true)
  assert.equal(monOn.expectedScreens, 2)

  // Workspace-scoped fullscreen: fullscreen on inactive workspace 3 must NOT trigger
  const monitors = [{ name: "eDP-1", activeWorkspace: { id: 1, name: "1" }, lastIpcObject: { disabled: false } }]
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 3, name: "3" }, lastIpcObject: { fullscreen: 2 } }], monitors),
    false
  )
  // Fullscreen on active workspace 1 DOES trigger
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 2 } }], monitors),
    true
  )
  // Maximized (fullscreen=1) on active workspace does NOT trigger
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 1 } }], monitors),
    false
  )
  // Special workspace overrides regular workspace visibility
  const specialMonitors = [{
    name: "eDP-1",
    activeWorkspace: { id: 1, name: "1" },
    lastIpcObject: { disabled: false, specialWorkspace: { id: -99, name: "special:term" } }
  }]
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: 1, name: "1" }, lastIpcObject: { fullscreen: 2 } }], specialMonitors),
    false
  )
  assert.equal(
    Model.evaluateHyprFullscreen([{ workspace: { id: -99, name: "special:term" }, lastIpcObject: { fullscreen: 2 } }], specialMonitors),
    true
  )

  assert.equal(Model.parseQuietJson('{"dnd": true}'), true)
  assert.equal(Model.parseQuietJson('{"dnd": false}'), false)
  assert.equal(Model.parseQuietJson("not json"), false)

  assert.deepEqual(
    { ...Model.parseLogindMonitorLine("member=PrepareForSleep (true,)") },
    { type: "sleep", sleeping: true }
  )
  assert.deepEqual(
    { ...Model.parseLogindMonitorLine("{'LockedHint': <true>}") },
    { type: "lock", locked: true }
  )

  const cleaned = Model.sanitizeText('<img src="https://evil.invalid/x"> <b>Break & Rest</b>\n\tnow', 80)
  assert.ok(!cleaned.includes("<"))
  assert.ok(!cleaned.includes(">"))
  assert.ok(!cleaned.includes("\n"))
})

test("Static safety, Overlay non-break/Window.active invariants, Omarchy UI kit usage, and i18n parity", () => {
  const qmlFiles = ["Service.qml", "PrivateStateStore.qml", "CustomGuardianScanner.qml", "Overlay.qml", "BreakStage.qml", "BarWidget.qml", "Panel.qml", "SegmentedBar.qml", "ScreenTimeChart.qml", "GuardianPet.qml", "ProceduralGuardian.qml", "PauseyMark.qml", "PauseyI18n.qml", "PlainText.qml"]
  for (const file of qmlFiles) {
    const content = fs.readFileSync(path.join(PLUGIN_DIR, file), "utf8")
    assert.ok(!/(?:\b(?:bash|sh)\s+-l?c\b|\[\s*["'](?:bash|sh)["']\s*,\s*["']-c["'])/.test(content), `${file} must not invoke bash/sh -c (string or argv form)`)
    assert.ok(!/"hyprctl"/.test(content), `${file} must not fork hyprctl`)
    assert.ok(!/"loginctl"/.test(content), `${file} must not fork loginctl`)
    assert.ok(!/"wpctl"/.test(content), `${file} must not fork wpctl`)
    if (file !== "PlainText.qml") {
      assert.ok(!/^\s*Text\s*\{/m.test(content), `${file} must use PlainText instead of raw Text (no AutoText)`)
    }
    for (const forbidden of ["failSafeRemaining", "ignoredBreakSeconds", "displayVerified", "lockVerified", "Unverified"]) {
      if (file !== "Service.qml") {
        assert.ok(!content.includes(forbidden), `${file} must not expose internal debug identifier ${forbidden}`)
      }
    }
  }

  // Overlay multi-monitor, exit-fade, and Window.active invariants
  const overlaySrc = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  assert.ok(overlaySrc.includes("WlrKeyboardFocus.Exclusive"), "Overlay must use WlrKeyboardFocus.Exclusive for active breaks")
  assert.ok(overlaySrc.includes("root.opened && panel.visible"), "Overlay must drop Exclusive keyboardFocus immediately when !root.opened")
  assert.ok(overlaySrc.includes("enabled: root.opened && root.mode === \"break\""), "Overlay break MouseArea must disable during exit fade so clicks are never swallowed")
  assert.ok(overlaySrc.includes("Hyprland.focusedMonitor"), "Overlay must prefer focusedMonitor instead of Quickshell.screens[0]")
  assert.ok(!overlaySrc.includes("Quickshell.screens[0]"), "Overlay must never hardcode Quickshell.screens[0]")
  assert.ok(overlaySrc.includes('root.barPos !== "bottom"') && overlaySrc.includes("Style.gapsOut"), "Overlay must anchor Peek top-right under the bar")
  assert.ok(overlaySrc.includes("peekAlive || breakAlive"), "Overlay must keep PanelWindow.visible alive during exit opacity fade")
  assert.ok(overlaySrc.includes("breakStageLoader") && overlaySrc.includes("active: panel.breakStageMounted"), "Overlay must mount BreakStage lazily via Loader so 0 wallpaper/Canvas FBOs sit in idle RAM")
  assert.ok(!overlaySrc.includes("Util.alpha(Commons.Color.popups.background"), "Overlay must honor host popups.background alpha without hardcoding opacity")
  assert.ok(!overlaySrc.includes("Commons.Color.muted"), "Overlay Peek must derive subtitle from popups.text instead of low-contrast Commons.Color.muted")
  assert.ok(overlaySrc.includes("id: fillHoldAnim") && overlaySrc.includes("id: retractHoldAnim"), "Overlay must drive Hold-to-Shoo smoothly via NumberAnimation (not 25fps Timer)")
  // Window.active must only live inside Item (keyCatcher), never directly under PanelWindow
  const panelHeaderSection = overlaySrc.slice(overlaySrc.indexOf("PanelWindow {"), overlaySrc.indexOf("id: keyCatcher"))
  assert.ok(!panelHeaderSection.includes("Window.active"), "Window.active must not be attached directly to PanelWindow")

  // Service.qml accuracy, non-clamped IdleMonitor, PipeWire mediaPlaying, logindMonitor declarative binding, & app icons
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(serviceSrc.includes("pipewireStreams") && serviceSrc.includes("PwObjectTracker"), "Service must track PipeWire stream nodes and links via PwObjectTracker")
  assert.ok(serviceSrc.includes("mediaPlaying"), "Service must detect active PipeWire playback streams")
  assert.ok(!/IdleMonitor\s*\{[\s\S]*?id:\s*idleMonitor[\s\S]*?Math\.min\(60/.test(serviceSrc), "Service must NOT clamp IdleMonitor timeout to 60s")
  assert.ok(serviceSrc.includes("retimeIdleMonitor()") && serviceSrc.includes("idleMonitorRearmTimer"), "Service must use safe enabled-pulse retimeIdleMonitor")
  assert.ok(serviceSrc.includes("running: root.stateReady && root.inBreak && !root.logindDisabled && !logindRearmTimer.running"), "logindMonitor must preserve declarative running binding with failure circuit-breaker")
  assert.ok(!/logindMonitor\.running\s*=\s*true/.test(serviceSrc), "Service must never overwrite logindMonitor.running imperatively")
  assert.ok(serviceSrc.includes("flushActiveAppSegment()"), "Service must flush active app usage on window focus switch")
  assert.ok(serviceSrc.includes("Quickshell.iconPath"), "Service must resolve native desktop icons in-process via Quickshell.iconPath")
  assert.ok(!serviceSrc.includes("shell.sessionLocked") && !serviceSrc.includes("shellSessionLock"), "Service must not read shell.sessionLocked (third-party service facades never bind it); use logind/lockVerify paths")
  assert.match(serviceSrc, /id: idleMonitor[^}]*respectInhibitors: false/)
  assert.match(serviceSrc, /id: typingMonitor[^}]*respectInhibitors: false/)
  assert.match(serviceSrc, /id: sessionMonitor[^}]*respectInhibitors: true/)
  assert.ok(serviceSrc.includes("typingMonitor.isIdle && !sessionMonitor.isIdle"))
  assert.ok(!serviceSrc.includes('serviceFor("omarchy.idle")'), "Service doctor must not probe first-party omarchy.idle via third-party serviceFor")
  assert.ok(!serviceSrc.includes('"application-x-executable"'), "resolveAppIcon should let Panel fall back cleanly to monochrome glyph instead of generic executable icon")
  assert.ok(serviceSrc.includes("try {"), "Service must guard stateFile.onLoaded parsing")

  // Panel.qml uses Omarchy-native kit, equal-width SegmentedBar, ScreenTimeChart (1D/7D/30D), zero double-alpha Buttons, and closed-panel animation gating
  const panelSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  for (const nativeComp of ["KeyboardPanel", "PanelKeyCatcher", "PanelSeparator", "SegmentedBar", "ScreenTimeChart", "ToggleSwitch", "PanelActionButton", "PauseyMark"]) {
    assert.ok(panelSrc.includes(nativeComp), `Panel.qml must use component ${nativeComp}`)
  }
  assert.ok(panelSrc.includes("ScrollBar.vertical.policy: ScrollBar.AlwaysOff"), "Panel.qml must hide inner vertical scrollbar")
  assert.ok(panelSrc.includes("modelData.iconSource"), "Panel.qml Top Apps must render iconSource")
  assert.ok(panelSrc.includes("active: root.isVisualActive"), "Panel.qml must pause GuardianPet and PauseyMark animations when closed")
  assert.ok(!panelSrc.includes("guardianGlyph"), "Panel.qml header must use PauseyMark instead of pet glyph")
  assert.ok(!panelSrc.includes("background: Commons.Color.popups.background"), "Panel.qml buttons must stay transparent to avoid double-alpha on translucent themes")
  assert.ok(!panelSrc.includes("clearUsage"), "Panel.qml Settings must not carry Clear today clutter")
  assert.ok(!/^\s*(?:readonly\s+)?property\s+\w+\s+opened\b/m.test(panelSrc), "Panel.qml must inherit `opened` from qs.Ui.Panel instead of declaring its own")
  assert.ok(panelSrc.includes("manageIpc: false"), "Panel.qml must set manageIpc: false since Service.qml owns ShellIpc")
  const audioSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyAudio.js"), "utf8")
  const audioCode = audioSrc.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")
  assert.ok(serviceSrc.includes("PauseyAudio.activeCaptureNodes") && serviceSrc.includes("activeCaptureStreams"), "Service.qml must gate capture on Active PipeWire links via PauseyAudio")
  assert.ok(serviceSrc.includes("Pipewire.links") && /PwObjectTracker\s*\{[\s\S]*?root\.pipewireLinks/.test(serviceSrc), "Service must track Pipewire.links so PwLink.state becomes Active")
  assert.ok(!serviceSrc.includes("linkGroups"), "Service must not trust PwLinkGroup.state (always unlinked in Quickshell 0.3.2)")
  assert.ok(serviceSrc.includes("PauseyAudio.isDictationNode"), "Service.qml must separate dictation capture streams from calls")
  assert.ok(serviceSrc.includes("readonly property bool captureActive: root.micInUse || root.dictationActive"), "Service must combine named dictation and anonymous mic into generic capture activity")
  assert.ok(serviceSrc.includes("effectiveUserIdle: (idleMonitor.isIdle === true) && !root.captureActive && !root.passiveUse"), "system idle must not stop work while any capture/recording is active")
  assert.ok(serviceSrc.includes("inCall: root.captureActive"), "generic recording/call must defer breaks instead of interrupting")
  assert.ok(serviceSrc.includes("Model.nextIdleLeadSeconds(nowMs, idleMonitor.timeout, root.idleRestSinceMs, root.effectiveUserIdle)"), "rest after capture/media must start at unblock time, not from stale system idle")
  assert.ok(serviceSrc.includes("if (root.idleBlockedPrev && !idleBlockedNow) root.idleRestSinceMs = nowMs"), "Service must remember when a capture/playback block ends")
  assert.ok(serviceSrc.includes("initialIdleSeconds: idleLeadSeconds") && serviceSrc.includes("nowMs: nowMs"), "Service must pass the idle edge lead time and timestamp for accurate usage rollback")
  assert.ok(serviceSrc.includes("root.modelState.usageLedger = []"), "resetWork must clear the usage rollback ledger")
  assert.ok(serviceSrc.includes("property int tideOpacity: 25"), "Service must publish tideOpacity with quiet default 25")
  assert.ok(serviceSrc.includes("root.tideOpacity = Model.clampInt(st.settings.tideOpacity, 0, 100, 25)"), "Service must publish stored tideOpacity 0..100")
  assert.ok(serviceSrc.includes("tideOpacity: root.tideOpacity"), "summary settings must expose tideOpacity")
  assert.ok(!/media\.name/.test(audioCode) && !/node\.description/.test(audioCode), "Dictation classifier must ignore browser tab titles in media.name/node.description")

  // BarWidget.qml & PauseyMark.qml: living state-reactive Canvas mark (no MultiEffect shader blanking)
  const barWidgetSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  const barWidgetCode = barWidgetSrc.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")
  assert.ok(barWidgetSrc.includes("PauseyMark") && barWidgetSrc.includes("mood: root.markMood"), "BarWidget.qml must render state-reactive PauseyMark")
  assert.ok(!barWidgetSrc.includes("guardianGlyph"), "BarWidget.qml must decouple brand mark from guardianGlyph")
  assert.ok(!barWidgetSrc.includes("syncFromService"), "BarWidget.qml must bind directly to Service published properties instead of manually mirroring modelState")
  assert.ok(barWidgetSrc.includes("active: !root.isPreview && root.panelRequested"), "BarWidget must lazy-load Panel.qml on first open")
  assert.ok(barWidgetSrc.includes("acceptsUnderFullscreen"), "BarWidget.qml must opt in to host underFullscreen injection (plugin bar apis never carry it)")
  assert.ok(!/bar\.underFullscreen/.test(barWidgetSrc), "BarWidget.qml must read root.underFullscreen, never bar.underFullscreen")
  assert.ok(barWidgetCode.includes("QsWindow") && !barWidgetCode.includes("bar.screen") && !barWidgetCode.includes("isPrimaryScreen") && !barWidgetCode.includes("focusedScreenName"), "isTargetBarForIpc must resolve the widget's own window screen (PluginBarApi has no screen/isPrimaryScreen)")
  const markSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PauseyMark.qml"), "utf8")
  assert.ok(markSrc.includes("Canvas") && markSrc.includes("property string mood") && markSrc.includes("property bool active") && !markSrc.includes("MultiEffect"), "PauseyMark.qml must use pure Canvas with state-reactive mood, active gate, and no MultiEffect")

  // BreakStage.qml GPU halo scaling, armed entrance fade, GPU hold-to-shoo scale, & reduceMotion support
  const stageSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BreakStage.qml"), "utf8")
  assert.ok(stageSrc.includes("stageOpacity") && stageSrc.includes("entranceArmed"), "BreakStage.qml must arm entrance fade on mount so lazy Loader triggers 0->1 fade")
  assert.ok(!stageSrc.includes("width: ringContainer.width * (0.86"), "BreakStage breathing halo must animate scale, never width/height")
  assert.ok(stageSrc.includes("xScale:") && !stageSrc.includes("Math.round((parent.width - 2) * stage.holdProgress)"), "BreakStage ShooHoldPill must animate GPU Scale, never layout width")
  assert.ok(stageSrc.includes("stage.isPrimary && stage.opened && !stage.isPaused"), "BreakStage breathing animation must run on primary monitor only")
  assert.ok(stageSrc.includes("scale: Style.reduceMotion ?"), "BreakStage must honor Style.reduceMotion")

  // ScreenTimeChart.qml tooltip surface + continuous hover scrub
  const chartSrc = fs.readFileSync(path.join(PLUGIN_DIR, "ScreenTimeChart.qml"), "utf8")
  assert.ok(chartSrc.includes("Commons.Color.tooltip.background"), "ScreenTimeChart hoverTip must use tooltip.background to avoid double-alpha on translucent popups")
  assert.ok(chartSrc.includes("onEffectiveSpacingScaleChanged"), "ScreenTimeChart gridCanvas must repaint on live spacing scale changes")

  // Verify ToplevelManager / DesktopEntries usage tracking in Service.qml uses try/catch and never accesses window title
  assert.ok(serviceSrc.includes("ToplevelManager.activeToplevel"), "Service must read ToplevelManager.activeToplevel")
  assert.ok(serviceSrc.includes("DesktopEntries.heuristicLookup"), "Service must resolve app names via DesktopEntries.heuristicLookup")
  assert.ok(!/activeToplevel\.title/.test(serviceSrc), "Service must never read/store window titles for usage tracking")

  // Host shell.qml (`panelLoader.onLoaded`) injects `item.service = shell.serviceFor(...)`; never declare `service` readonly!
  const overlaySrcCheck = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  const barSrcCheck = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  assert.ok(!/readonly\s+property\s+var\s+service\b/.test(overlaySrcCheck), "Overlay.qml must keep `service` writable for shell.qml panelLoader injection")
  assert.ok(!/readonly\s+property\s+var\s+service\b/.test(barSrcCheck), "BarWidget.qml must keep `service` writable for host injection")

  // i18n key parity, placeholder parity, and zero dead/missing keys across all catalogs
  const i18nFiles = fs.readdirSync(path.join(PLUGIN_DIR, "i18n")).filter((f) => f.endsWith(".json")).sort()
  assert.deepEqual(i18nFiles, ["en.json", "zh-CN.json"])
  const enObj = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, "i18n/en.json"), "utf8"))
  const enKeys = Object.keys(enObj).sort()
  const extractPlaceholders = (val) => {
    const str = typeof val === "string" ? val : Object.values(val).join(" ")
    return [...new Set([...str.matchAll(/%\d+/g)].map((m) => m[0]))].sort()
  }
  for (const locFile of i18nFiles) {
    const raw = fs.readFileSync(path.join(PLUGIN_DIR, "i18n", locFile), "utf8")
    const obj = JSON.parse(raw)
    assert.deepEqual(Object.keys(obj).sort(), enKeys, `${locFile} keys must match en.json`)
    for (const k of enKeys) {
      assert.deepEqual(extractPlaceholders(obj[k]), extractPlaceholders(enObj[k]), `${locFile} placeholder mismatch on key ${k}`)
    }
    if (locFile !== "en.json") {
      assert.ok(!raw.includes("Stretchly"), `${locFile} must not expose raw Stretchly string`)
    }
    for (const jargon of ["Unverified", "ignoredBreak", "failSafe", "未验证", "fail-safe"]) {
      assert.ok(!raw.includes(jargon), `${locFile} must not contain debug jargon: ${jargon}`)
    }
  }
  const allCode = qmlFiles.concat(["PauseyModel.js"]).map((f) => fs.readFileSync(path.join(PLUGIN_DIR, f), "utf8")).join("\n")
  const usedKeys = new Set([...allCode.matchAll(/strings\.tn?\(\s*"([^"]+)"/g)].map((m) => m[1]))
  for (const used of usedKeys) {
    assert.ok(Object.prototype.hasOwnProperty.call(enObj, used), `Missing i18n key in en.json: ${used}`)
  }
  for (const k of enKeys) {
    if (k.startsWith("prompt.micro.") || k.startsWith("prompt.long.")) continue
    assert.ok(usedKeys.has(k), `Unused dead i18n key in en.json: ${k}`)
  }

  // Public tree ships no personal artwork or sounds: cat/corgi pets, polar
  // pack and bundled audio are not distribution assets. The built-in break
  // screen is minimal; any artwork belongs to a user-supplied custom pack.
  for (const shipped of [
    "assets/pet-cat.webp", "assets/pet-cat-walk.webp",
    "assets/pet-corgi.webp", "assets/pet-corgi-walk.webp",
    "assets/chime.ogg", "assets/purr.ogg",
    "packs/polar/guardian.json", "packs/polar/idle.webp", "packs/polar/walk.webp",
  ]) {
    assert.ok(!fs.existsSync(path.join(PLUGIN_DIR, shipped)), `${shipped} must not ship in the public tree`)
  }
  const petQml = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianPet.qml"), "utf8")
  assert.ok(petQml.includes("AnimatedImage"), "GuardianPet must use AnimatedImage")
  assert.ok(petQml.includes("walkImageUrl"), "GuardianPet must wire walking entrance sprite")
  assert.ok(petQml.includes("Style.reduceMotion"), "GuardianPet must respect Style.reduceMotion")
  assert.ok(petQml.includes("playing:"), "GuardianPet must bind playing state for pause/reduceMotion")
  assert.ok((petQml.match(/sourceSize:/g) || []).length >= 3, "GuardianPet must decode animated/custom sprites downscaled via sourceSize")
  assert.ok(petQml.includes("Util.fileUrl"), "GuardianPet must URL-encode custom pet paths via Util.fileUrl")
})

test("Digital Wellbeing usage tracking: 5000ms ticks, hourly/app caps, zero idle/break leak, rollover, and clearUsage", () => {
  // Use local 10:00 AM timestamp
  const baseDate = new Date(2026, 5, 15, 10, 0, 0, 0).getTime()
  const st = Model.createState({ preset: "20-20-20", usageTrackingEnabled: true }, baseDate)
  const hour10 = new Date(baseDate).getHours()

  // 12 ticks of 5000ms = 60s active in ghostty + 60s in firefox (with unsafe title-like chars sanitized!)
  for (let i = 1; i <= 12; i++) {
    Model.tick(st, 5, baseDate + i * 5000, 5000, 5000, "com.mitchellh.ghostty")
  }
  for (let i = 13; i <= 24; i++) {
    Model.tick(st, 5, baseDate + i * 5000, 5000, 5000, "firefox<script>")
  }
  assert.equal(st.usage.totalActiveSeconds, 120)
  assert.equal(st.usage.currentStreakSeconds, 120)
  assert.equal(st.usage.longestStreakSeconds, 120)
  assert.equal(st.usage.trackingSinceMs, baseDate + 5000)
  assert.equal(st.usage.hourlyActiveSeconds[hour10], 120)
  assert.equal(st.usage.appSeconds["com.mitchellh.ghostty"], 60)
  assert.equal(st.usage.appSeconds["firefoxscript"], 60)

  // Idle and disabled tracking MUST NOT accumulate usage, while standby DOES track active screen time
  Model.setEnvironmentSignals(st, { userIdle: true })
  Model.tick(st, 5, baseDate + 130000, 5000, 5000, "com.mitchellh.ghostty")
  Model.setEnvironmentSignals(st, { userIdle: false })
  st.environment.idleSeconds = 0
  Model.setStandby(st, true, baseDate + 135000)
  Model.tick(st, 5, baseDate + 140000, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 125, "standby must still track screen time when user is active and tracking is enabled")
  assert.equal(st.workedSeconds, 120, "standby must NOT advance break countdown")
  Model.setStandby(st, false, baseDate + 145000)
  assert.equal(st.usage.totalActiveSeconds, 125)

  // Disable tracking -> no new accumulation
  st.settings.usageTrackingEnabled = false
  Model.tick(st, 5, baseDate + 150000, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 125)
  st.settings.usageTrackingEnabled = true

  // Complete a break -> increments hourlyBreaks[hour] and resets currentStreakSeconds (while keeping longestStreakSeconds!)
  const brkTime = baseDate + 160000
  Model.requireBreak(st, brkTime)
  Model.setOverlayState(st, true, 1, 1, brkTime)
  for (let s = 1; s <= 20; s++) {
    Model.tick(st, 1, brkTime + s * 1000, 1000, 1000, "com.mitchellh.ghostty")
  }
  assert.equal(st.usage.hourlyBreaks[hour10], 1)
  assert.equal(st.usage.currentStreakSeconds, 0)
  assert.equal(st.usage.longestStreakSeconds, 125)

  // A late-arriving app can still be the most used.
  for (let a = 1; a <= 35; a++) {
    Model.recordActiveUsage(st, 10, baseDate + 200000 + a * 1000, `app-${a}`)
  }
  Model.recordActiveUsage(st, 3600, baseDate + 250000, "late")
  assert.equal(Model.computeTopApps(st.usage.appSeconds, 4)[0].appId, "late")
  assert.equal(JSON.parse(Model.serializeState(st)).usage.appSeconds.late, 3600)

  const top = Model.computeTopApps(st.usage.appSeconds, 4)
  assert.equal(top.length, 5) // top 4 + other
  assert.equal(top[4].appId, "other")
  const pctSum = top.reduce((acc, item) => acc + item.pct, 0)
  assert.ok(Math.abs(pctSum - 1) < 1e-9, `Top Apps pct must sum to 1.0, got ${pctSum}`)
  assert.ok(top[0].pct < 1 && top[0].pct > 0, "Top App pct must be total-relative, not 100% when other apps exist")
  assert.equal(top[0].share, top[0].pct, "Top Apps bar fill must match honest total percentage (no 100% bar next to 43%)")

  // Normal 2-app distribution: honest share === pct (75% / 25%)
  const twoApps = Model.computeTopApps({ "google-chrome": 300, "paseo": 100 }, 4)
  assert.ok(Math.abs(twoApps[0].pct - 0.75) < 1e-9)
  assert.equal(twoApps[0].share, twoApps[0].pct)
  assert.ok(Math.abs(twoApps[1].pct - 0.25) < 1e-9)
  assert.equal(twoApps[1].share, twoApps[1].pct)

  // Malformed usage payload in state.json never throws
  const malformed = JSON.stringify({
    dayKey: Model.localDayKey(baseDate),
    usage: {
      totalActiveSeconds: "bad",
      hourlyActiveSeconds: [99999, -5],
      hourlyBreaks: "not-array",
      appSeconds: ["bad"]
    }
  })
  const restored = Model.restoreAfterRestart(malformed, {}, baseDate + 300000)
  assert.equal(restored.usage.hourlyActiveSeconds.length, 24)
  assert.equal(restored.usage.hourlyActiveSeconds[0], 3600)
  assert.equal(restored.usage.hourlyActiveSeconds[1], 0)
  assert.equal(restored.usage.hourlyBreaks.length, 24)

  // Midnight rollover resets usage & trackingSinceMs automatically
  const nextDay = new Date(2026, 5, 16, 8, 0, 0, 0).getTime()
  Model.tick(st, 5, nextDay, 5000, 5000, "com.mitchellh.ghostty")
  assert.equal(st.usage.totalActiveSeconds, 5)
  assert.equal(st.usage.hourlyBreaks[hour10], 0)
  assert.equal(st.usage.trackingSinceMs, nextDay)

  // clearUsage resets everything cleanly including trackingSinceMs
  Model.clearUsage(st, nextDay + 5000)
  assert.equal(st.usage.totalActiveSeconds, 0)
  assert.equal(st.usage.trackingSinceMs, 0)
  assert.deepEqual(Object.keys(st.usage.appSeconds), [])
})

test("Qt6 QML reactivity regression: Service never uses same-ref modelState no-op and publishes workedSeconds, usage, topApps, and inBreak reactively", () => {
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  assert.ok(
    !/root\.modelState\s*=\s*root\.modelState/.test(serviceSrc),
    "Service.qml must NEVER rely on `root.modelState = root.modelState` (Qt 6 QML no-op that freezes all downstream bindings)"
  )
  assert.ok(serviceSrc.includes("syncPublishedProperties()"), "Service.qml must explicitly publish scalar/array properties")

  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-react-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const bgDir = path.join(tmpDir, ".local/state/omarchy/current")
    fs.mkdirSync(bgDir, { recursive: true })
    fs.writeFileSync(path.join(bgDir, "background"), fs.readFileSync(path.join(PLUGIN_DIR, "preview.png")))
    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import Quickshell
import "${pluginUrl}" as Pausey
import "${pluginUrl}/PauseyModel.js" as Model

ShellRoot {
  id: harness
  property int boundWorked: svc.workedSeconds
  property int boundActive: svc.totalActiveSeconds
  property bool boundInBreak: svc.inBreak
  property int boundTopAppsLen: svc.topApps ? svc.topApps.length : 0
  property var summonedModes: []
  property int dismissCount: 0

  QtObject {
    id: fakeShell
    property bool sessionLocked: false
    property var bar: ({ position: "top", barHidden: false, fontFamily: "monospace" })
    function serviceFor(id) { return svc }
    function summon(id, payloadJson) {
      var p = JSON.parse(payloadJson || "{}")
      var list = harness.summonedModes.slice()
      list.push({ mode: p.mode, inBreakAtSummon: svc.inBreak, phaseAtSummon: svc.phase })
      harness.summonedModes = list
      return true
    }
    function hide(id) { return true }
  }

  Pausey.Service {
    id: svc
    shell: fakeShell
    onDismissBarPanels: harness.dismissCount += 1
  }

  Timer {
    interval: 150
    running: true
    repeat: false
    onTriggered: {
      var t0 = Date.now()
      svc.modelState = Model.createState({ preset: "20-20-20", usageTrackingEnabled: true }, t0)
      svc.publishState(false)
      Model.tick(svc.modelState, 5, t0 + 5000, 5000, 5000, "com.mitchellh.ghostty")
      svc.publishState(false)
      var beforeTickClock = svc.lastTickWallMs
      var beforeUsageClock = svc.lastUsageWallMs
      var beforeRemainder = svc.modelState.usage.remainderMs
      var tideDefault = svc.tideOpacity
      var tideOffRes = svc.applyConfigPatch({ tideOpacity: 0 })
      var tideOffOk = tideOffRes.ok === true && svc.tideOpacity === 0 && tideOffRes.summary.settings.tideOpacity === 0
      var tideOnRes = svc.applyConfigPatch({ tideOpacity: 25 })
      var tideRestoredOk = tideOnRes.ok === true && svc.tideOpacity === 25
      var patchRes = svc.applyConfigPatch({ language: "zh-CN" })
      var clocksPreserved = svc.lastTickWallMs === beforeTickClock
        && svc.lastUsageWallMs === beforeUsageClock
        && svc.modelState.usage.remainderMs === beforeRemainder
      var doc = svc.buildDoctorPayload()
      var deadLockCap = Object.prototype.hasOwnProperty.call(doc.capabilities, "shellSessionLockAvailable")
      var afterTick = {
        worked: harness.boundWorked,
        active: harness.boundActive,
        inBreak: harness.boundInBreak,
        topAppsLen: harness.boundTopAppsLen,
        trackingSinceMs: svc.trackingSinceMs,
        hasIconField: svc.topApps && svc.topApps.length > 0 && ("iconSource" in svc.topApps[0]),
        hourlySum: svc.hourlyActiveSeconds.reduce(function(a, b) { return a + b }, 0),
        clocksPreserved: clocksPreserved,
        patchChanged: patchRes.changed === true,
        deadLockCap: deadLockCap,
        tideDefault: tideDefault,
        tideOffOk: tideOffOk,
        tideRestoredOk: tideRestoredOk,
        hasCaptureProp: typeof svc.captureActive === "boolean" && svc.captureActive === false,
        idleBlockPrevReset: svc.idleBlockedPrev === false,
        hasIdleRestProp: svc.idleRestSinceMs === 0
      }
      svc.lastTickWallMs = Date.now() - 5000
      svc.lastUsageWallMs = Date.now() - 5000
      svc.handleTick()
      var handleTickOk = svc.modelState && svc.modelState.settings && typeof svc.workedSeconds === "number"
      svc.modelState.usageLedger = [{ ts: 1 }]
      var resetOk = svc.resetWork()
      var resetLedgerCleared = resetOk === true && (!svc.modelState.usageLedger || svc.modelState.usageLedger.length === 0)
      svc.triggerBreakNow("micro")
      var afterBreak = {
        inBreak: harness.boundInBreak,
        phase: svc.phase,
        summoned: harness.summonedModes,
        dismissCount: harness.dismissCount
      }
      afterBreak.resetLedgerCleared = resetLedgerCleared
      afterBreak.handleTickOk = handleTickOk
      console.log("PAUSEY_QS_RESULT=" + JSON.stringify({ afterTick: afterTick, afterBreak: afterBreak }))
      Qt.quit()
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const env = { ...process.env, HOME: tmpDir, QT_QPA_PLATFORM: "offscreen" }
    delete env.WAYLAND_DISPLAY
    const res = spawnSync(
      "timeout",
      ["5", "quickshell", "-p", harnessPath],
      { encoding: "utf8", env }
    )
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_QS_RESULT=(\{.*\})/)
    assert.ok(match, `Quickshell reactivity harness failed to produce result:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.afterTick.worked, 5, "bound svc.workedSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.active, 5, "bound svc.totalActiveSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.hourlySum, 5, "svc.hourlyActiveSeconds must update reactively in Qt 6")
    assert.equal(data.afterTick.topAppsLen, 1, "bound svc.topApps must update reactively in Qt 6")
    assert.ok(data.afterTick.trackingSinceMs > 0, "svc.trackingSinceMs must update reactively in Qt 6")
    assert.equal(data.afterTick.hasIconField, true, "svc.topApps items must expose iconSource")
    assert.equal(data.afterTick.patchChanged, true, "applyConfigPatch({language}) must report changed")
    assert.equal(data.afterTick.tideDefault, 25, "real Service must default tideOpacity to 25")
    assert.equal(data.afterTick.tideOffOk, true, "real Service tideOpacity=0 must turn tide off and show in summary")
    assert.equal(data.afterTick.tideRestoredOk, true, "real Service tideOpacity must restore to 25 through existing IPC patch")
    assert.equal(data.afterTick.clocksPreserved, true, "applyConfigPatch must never reset tick/usage clocks (frequent patches would freeze the work clock)")
    assert.equal(data.afterTick.deadLockCap, false, "doctor must not advertise unbound shell.sessionLocked capability")
    assert.equal(data.afterTick.hasCaptureProp, true, "real Service must expose generic captureActive")
    assert.equal(data.afterTick.idleBlockPrevReset, true, "real Service must initialize idle capture-block latch")
    assert.equal(data.afterTick.hasIdleRestProp, true, "real Service must expose the capture-end rest timestamp")
    assert.equal(data.afterBreak.handleTickOk, true, "real Service handleTick must run with the new idle lead logic")
    assert.equal(data.afterBreak.resetLedgerCleared, true, "real Service resetWork must clear the usage rollback ledger")
    assert.equal(data.afterTick.inBreak, false)
    assert.equal(data.afterBreak.inBreak, true, "bound svc.inBreak must flip to true reactively in Qt 6")
    assert.equal(data.afterBreak.phase, "break_required")
    assert.equal(data.afterBreak.summoned.length, 1, "triggerBreakNow must summon overlay")
    assert.equal(data.afterBreak.summoned[0].inBreakAtSummon, true, "svc.inBreak MUST already be true when Overlay.open() runs")
    assert.equal(data.afterBreak.dismissCount, 1)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("Open-source repo hygiene, asset reachability, README IPC parity, storefront bounds, and offscreen QML component smoke", () => {
  // 1. No internal harness files or symlinks inside the plugin tree
  assert.ok(!fs.existsSync(path.join(PLUGIN_DIR, "paseo.json")), "Internal paseo.json must not be shipped in the public plugin repo")
  const walkNoSymlinks = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === ".git") continue
      const full = path.join(dir, ent.name)
      assert.ok(!fs.lstatSync(full).isSymbolicLink(), `Marketplace forbids symlinks: ${full}`)
      if (ent.isDirectory()) walkNoSymlinks(full)
    }
  }
  walkNoSymlinks(PLUGIN_DIR)

  // 2. Every file in assets/ must be referenced by runtime QML/JS
  const runtimeSrc = fs.readdirSync(PLUGIN_DIR)
    .filter((f) => f.endsWith(".qml") || f.endsWith(".js"))
    .map((f) => fs.readFileSync(path.join(PLUGIN_DIR, f), "utf8"))
    .join("\n")
  const assetsDir = path.join(PLUGIN_DIR, "assets")
  const shippedAssets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : []
  for (const asset of shippedAssets) {
    assert.ok(runtimeSrc.includes(asset), `Unreferenced asset in assets/: ${asset}`)
  }

  // 3. Minimal Agent-First IPC budget (<= 7 commands, near Omarchy median of 6) + exact arity & README parity
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const ipcBlock = serviceSrc.slice(serviceSrc.indexOf("ShellIpc {"))
  const ipcMethods = [...ipcBlock.matchAll(/function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/g)].map((m) => ({
    name: m[1],
    arity: m[2].trim() === "" ? 0 : m[2].split(",").length
  }))
  const ipcNames = ipcMethods.map((m) => m.name)
  const readmeSrc = fs.readFileSync(path.join(PLUGIN_DIR, "README.md"), "utf8")
  const contract = Model.buildDescribeContract("1.5.0")
  assert.ok(ipcNames.length >= 6 && ipcNames.length <= 7, `Keep ShellIpc razor-lean (6..7 commands), got ${ipcNames.length}: ${ipcNames.join(", ")}`)
  assert.deepEqual(Object.keys(contract.commands).sort(), [...ipcNames].sort(), "describe() commands must match ShellIpc 1:1")
  assert.ok(contract.arityNote && contract.booleanWireFormat && Array.isArray(contract.errorCodes) && Array.isArray(contract.doctorWarningCodes))
  assert.ok(Object.prototype.hasOwnProperty.call(contract.settableKeys, "usageTrackingEnabled"), "describe().settableKeys must honestly expose usageTrackingEnabled")
  for (const m of ipcMethods) {
    const spec = contract.commands[m.name]
    assert.equal(spec.arity, m.arity, `describe().commands.${m.name}.arity (${spec.arity}) must match ShellIpc signature (${m.arity})`)
    assert.ok(Array.isArray(spec.examples) && spec.examples.length >= 1, `describe().commands.${m.name} must include runnable examples`)
    assert.ok(readmeSrc.includes(`io.github.lizliz404.pausey ${m.name}`), `README.md is missing ShellIpc command: ${m.name}`)
  }

  // 4. Storefront preview.png & preview.gif header, dimension, and size caps
  const pngBuf = fs.readFileSync(path.join(PLUGIN_DIR, "preview.png"))
  assert.equal(pngBuf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "preview.png must be a valid PNG")
  const pngW = pngBuf.readUInt32BE(16)
  const pngH = pngBuf.readUInt32BE(20)
  assert.ok(pngW > 0 && pngW <= 1600 && pngH > 0 && pngH <= 900, `preview.png dimensions out of bounds: ${pngW}x${pngH}`)
  assert.ok(pngBuf.length <= 1024 * 1024, `preview.png exceeds 1 MiB cap (${pngBuf.length} B)`)

  // preview.gif is optional: the marketplace requires one root preview, and
  // preview.png above satisfies it. If a gif ships, it must stay in bounds.
  const gifPath = path.join(PLUGIN_DIR, "preview.gif")
  if (fs.existsSync(gifPath)) {
    const gifBuf = fs.readFileSync(gifPath)
    assert.equal(gifBuf.subarray(0, 6).toString("ascii"), "GIF89a", "preview.gif must be a valid GIF89a")
    const gifW = gifBuf.readUInt16LE(6)
    const gifH = gifBuf.readUInt16LE(8)
    assert.ok(gifW > 0 && gifW <= 960 && gifH > 0 && gifH <= 540, `preview.gif dimensions out of bounds: ${gifW}x${gifH}`)
    assert.ok(gifBuf.length <= 4 * 1024 * 1024, `preview.gif exceeds 4 MiB cap (${gifBuf.length} B)`)
  }

  // 5. Run `omarchy plugin validate` when omarchy CLI is available
  if (spawnSync("which", ["omarchy"], { encoding: "utf8" }).status === 0) {
    const val = spawnSync("omarchy", ["plugin", "validate", PLUGIN_DIR], { encoding: "utf8" })
    assert.equal(val.status, 0, `omarchy plugin validate failed:\n${val.stdout}\n${val.stderr}`)
  }

  // 6. Real Qt 6 QML host contract under an isolated headless Wayland compositor:
  // real Omarchy Ui/KeyboardPanel (no fake), real BarWidget -> Panel injection,
  // real Overlay coverage, and BreakStage/GuardianPet/PauseyMark rendering.
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return
  const wl = startHeadlessWayland()
  if (!wl) return
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-ui-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  id: harness
  property int summonCount: 0
  property int hideCount: 0
  property var summonedModes: []

  QtObject {
    id: fakeShell
    property bool sessionLocked: false
    property var bar: ({ position: "top", barHidden: false, fontFamily: "monospace" })
    function serviceFor(id) { return svc }
    function summon(id, payloadJson) {
      var p = JSON.parse(payloadJson || "{}")
      var list = harness.summonedModes.slice()
      list.push(p.mode || "")
      harness.summonedModes = list
      harness.summonCount += 1
      return true
    }
    function hide(id) { harness.hideCount += 1; return true }
  }

  QtObject {
    id: fakeBar
    property bool sessionLocked: false
    property color barForeground: "#ffffff"
    property color foreground: "#ffffff"
    property color background: "#000000"
    property color urgent: "#ff0000"
    property string fontFamily: "monospace"
    property string position: "top"
    property bool vertical: false
    property int barSize: 28
    property var activePopout: null
    property var clickTargets: []
    property var shell: fakeShell
    property bool foregroundAnimationEnabled: true
    property bool traySectionDragActive: false
    property bool traySectionPopoutOpen: false
    property bool barHidden: false
    function showTooltip(target, text) {}
    function hideTooltip(target) {}
    function registerClickTarget(target) {}
    function unregisterClickTarget(target) {}
    function requestPopout(owner) {}
    function releasePopout(owner) {}
    function notePopoutCard(card) {}
    function popoutCardFor(owner) { return null }
    function switchPanelFrom(owner, dir) { return false }
    function targetBelongsToWindow(t, w) { return false }
    function moduleWidgets(id) { return [bw] }
    function barSizeFor(name) { return 28 }
  }

  Pausey.Service { id: svc; shell: fakeShell }
  Pausey.Overlay { id: ov; service: svc; shell: fakeShell }

  Window {
    width: 640; height: 640; visible: true
    Pausey.BarWidget { id: bw; bar: fakeBar; moduleName: "io.github.lizliz404.pausey" }
    Pausey.PauseyMark { id: mark; iconSize: 16; mood: "working" }
    Pausey.GuardianPet { id: pet; width: 120; height: 80; compact: true; active: false }
    Pausey.BreakStage { id: stage; width: 640; height: 400; opened: true; enableWallpaperBlur: false; skipPetEntrance: true }
  }

  Timer {
    id: poll
    function byName(item, name) {
      if (item.objectName === name) return item
      for (var i = 0; i < item.children.length; ++i) {
        var found = byName(item.children[i], name)
        if (found) return found
      }
      return null
    }
    function geometry() {
      var content = bw.panelItem.keyboardPanel.loadedContent
      var a = byName(content, "shortBreak"), b = byName(content, "longBreak")
      return [a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height, content.implicitHeight]
    }
    interval: 60
    repeat: true
    running: true
    property int phase: 0
    property int ticks: 0
    property var result: ({})
    onTriggered: {
      ticks += 1
      if (phase === 0) {
        if (!svc.stateReady && ticks < 80) return
        var moods = ["working", "warning", "break", "deferred", "standby"]
        for (var i = 0; i < moods.length; i++) mark.mood = moods[i]
        svc.applyConfigPatch({ language: "en", pet: "seal" })
        bw.open()
        phase = 10
      } else if (phase === 10) {
        result.en = geometry()
        svc.applyConfigPatch({ language: "zh-CN" })
        phase = 11
      } else if (phase === 11) {
        result.zh = geometry()
        bw.panelItem.panelView = "settings"
        bw.panelItem.changeRhythm(3, 4)
        result.count = svc.buildSummaryPayload().settings.microsPerLong
        fakeBar.sessionLocked = true
        result.locked = !svc.sessionUnlocked && svc.computeActiveUsageDelta(5000, 5000, 60000) === 0
        fakeBar.sessionLocked = false
        result.unlocked = svc.sessionUnlocked
        phase = 1
      } else if (phase === 1) {
        var p = bw.panelItem
        var kp = p ? p.keyboardPanel : null
        result.barPanelLoaded = p !== null
        result.barPanelOpened = bw.opened === true && p !== null && p.opened === true
        result.panelContentLoaded = kp !== null && kp.loadedContent !== null
        result.panelVisible = kp !== null && kp.visible === true
        result.panelFocusTarget = kp !== null && kp.focusTarget === kp.loadedContent
        result.panelClampOk = kp !== null && kp.fittedContentHeight(99999, 100) <= 100 && kp.fittedContentHeight(10) <= 100
        result.panelServiceInjected = p !== null && p.service === svc
        result.anchorInjected = p !== null && p.anchorItem !== null
        bw.close()
        bw.underFullscreen = true
        result.markStopsUnderFullscreen = bw.markActive === false
        bw.underFullscreen = false
        result.markResumesAfterFullscreen = bw.markActive === true
        phase = 2
      } else if (phase === 2) {
        result.barPanelClosed = bw.opened === false
        svc.triggerBreakNow("micro")
        ov.open(JSON.stringify({ mode: "break" }))
        phase = 3
      } else if (phase === 3) {
        result.overlayOpened = ov.opened === true
        result.overlayVisible = svc.modelState.environment.overlayVisible === true
        result.overlayPhase = svc.phase
        result.overlayScreens = svc.modelState.environment.overlayScreens
        result.overlayExpected = svc.modelState.environment.expectedScreens
        ov.beginHoldShoo()
        ov.cancelHoldShoo()
        result.holdReleased = ov.holdingShoo === false
        ov.close()
        phase = 4
      } else if (phase === 4) {
        result.overlayClosed = ov.opened === false
        result.overlayPausedAfterClose = svc.phase === "break_paused"
        console.log("PAUSEY_REAL_UI_RESULT=" + JSON.stringify(result))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const res = spawnSync("timeout", ["8", "quickshell", "-p", harnessPath], {
      encoding: "utf8",
      env: wl.env({ HOME: tmpDir })
    })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_REAL_UI_RESULT=(\{.*\})/)
    assert.ok(match, `Real Qt/Wayland UI smoke failed:\n${combined}`)
    assert.ok(!/WARN scene:|TypeError|ReferenceError|ERROR:/i.test(combined), `Unexpected QML warnings/errors:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.deepEqual(data.en, data.zh, "Language changes must preserve action geometry and panel height")
    assert.ok(data.en[2] > 0 && data.en[2] === data.en[6] && data.en[3] === data.en[7])
    assert.equal(data.count, 4)
    assert.equal(data.locked, true)
    assert.equal(data.unlocked, true)
    assert.equal(data.barPanelLoaded, true, "BarWidget must load the real Panel after open()")
    assert.equal(data.barPanelOpened, true, "BarWidget.open() must open the real Ui.Panel lifecycle")
    assert.equal(data.panelContentLoaded, true, "Real KeyboardPanel must build loadedContent when opened")
    assert.equal(data.panelVisible, true, "Real KeyboardPanel must map visible when open")
    assert.equal(data.panelFocusTarget, true, "Real KeyboardPanel focusTarget must point at loadedContent")
    assert.equal(data.panelClampOk, true, "Real KeyboardPanel fittedContentHeight must clamp to cap")
    assert.equal(data.panelServiceInjected, true, "Host loader injection must pass the live Service into Panel")
    assert.equal(data.anchorInjected, true, "Host loader injection must pass the real anchor item into Panel")
    assert.equal(data.barPanelClosed, true, "BarWidget.close() must close the panel lifecycle")
    assert.equal(data.markStopsUnderFullscreen, true, "BarWidget mark animation must pause when host injects underFullscreen")
    assert.equal(data.markResumesAfterFullscreen, true, "BarWidget mark animation must resume when fullscreen ends")
    assert.equal(data.overlayOpened, true, "Overlay break mode must open")
    assert.equal(data.overlayVisible, true, "Overlay must report full real-screen coverage into Service")
    assert.equal(data.overlayPhase, "break_active")
    assert.ok(data.overlayScreens >= 1 && data.overlayScreens === data.overlayExpected)
    assert.equal(data.holdReleased, true, "Cancel hold-to-shoo must release the hold state")
    assert.equal(data.overlayClosed, true)
    assert.equal(data.overlayPausedAfterClose, true)
  } finally {
    wl.stop()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
