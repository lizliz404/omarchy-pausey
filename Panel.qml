import QtQuick
import QtQuick.Controls
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model
import "PauseyStore.js" as Store

// The panel reads the same effective rhythm as the shell IPC.
Panel {
  id: root
  moduleName: "io.github.lizliz404.pausey"
  manageIpc: false

  property Item anchorItem: null
  property var hostWidget: null
  property var service: null

  readonly property var liveService: root.service || Store.get()

  readonly property var barIdentity: root.hostWidget || root
  readonly property string fontFamily: root.bar ? root.bar.fontFamily : Style.font.family
  readonly property color foreground: Commons.Color.popups.text
  readonly property color muted: Util.alpha(foreground, 0.72)
  readonly property color subtle: Util.alpha(foreground, 0.60)
  readonly property color accent: Commons.Color.accent
  readonly property color urgent: Commons.Color.urgent
  readonly property color warningColor: Commons.Color.warning
  readonly property color trackColor: Util.alpha(foreground, 0.14)

  // Active view & chart time range ("1d" | "7d" | "30d").
  property string panelView: "today"
  property string timeRange: "1d"
  property int hoveredChartIdx: -1

  // Standalone preview fallbacks (when rendered without Service).
  property string previewPhase: Model.PHASES.WORKING
  property bool previewStandby: false
  property bool previewUserIdle: false
  property string previewBreakKind: Model.BREAK_KINDS.MICRO
  property string previewUpcomingKind: Model.BREAK_KINDS.MICRO
  property int previewMicroBreaksSinceLong: 1
  property int previewMicrosPerLong: 2
  property int previewWorkedSeconds: 420
  property int previewWorkSeconds: 20 * 60
  property int previewBreakCountedSeconds: 0
  property int previewBreakDurationSeconds: 20
  property string previewDeferReason: ""
  property int previewMicroSeconds: 20
  property int previewLongSeconds: 180
  property bool previewStrictMode: false
  property bool previewSmartPauseEnabled: true
  property bool previewSoundEnabled: true
  property bool previewAutoRhythmEnabled: true
  property bool previewWorkSecondsPinned: false
  property string previewPetPreset: "minimal"
  property string previewLastNonMinimalPetPreset: "custom"
  property string previewLanguage: "auto"
  property string previewCustomPetPath: ""
  property var previewCustomGuardian: null
  property var previewDiscoveredCustomGuardians: []
  property int previewCompletedToday: 3
  property int previewBypassesToday: 0
  property int previewMaxBypasses: 2
  property int previewTotalActiveSeconds: 0
  property int previewLongestStreakSeconds: 0
  property double previewTrackingSinceMs: 0
  property var previewHourlyActiveSeconds: []
  property var previewHourlyBreaks: []
  property var previewTopApps: []
  property var previewHistory: []
  property int currentHourOverride: -1

  readonly property int liveRevision: liveService ? liveService.revision : 0
  readonly property string phase: liveService ? liveService.phase : previewPhase
  readonly property bool standby: liveService ? liveService.standby : previewStandby
  readonly property bool userIdle: liveService ? liveService.userIdle : previewUserIdle
  readonly property string breakKind: liveService ? liveService.breakKind : previewBreakKind
  readonly property string upcomingKind: liveService ? liveService.upcomingKind : previewUpcomingKind
  readonly property int microBreaksSinceLong: liveService ? liveService.microBreaksSinceLong : previewMicroBreaksSinceLong
  readonly property int microsPerLong: liveService ? liveService.microsPerLong : previewMicrosPerLong
  readonly property int workedSeconds: liveService ? liveService.workedSeconds : previewWorkedSeconds
  readonly property int workSeconds: liveService ? liveService.workSeconds : previewWorkSeconds
  readonly property int breakCountedSeconds: liveService ? liveService.breakCountedSeconds : previewBreakCountedSeconds
  readonly property int breakDurationSeconds: liveService ? liveService.breakDurationSeconds : previewBreakDurationSeconds
  readonly property string deferReason: liveService ? liveService.deferReason : previewDeferReason
  readonly property int microSeconds: liveService ? liveService.microBreakSeconds : previewMicroSeconds
  readonly property int longSeconds: liveService ? liveService.longBreakSeconds : previewLongSeconds
  readonly property bool strictMode: liveService ? liveService.strictMode : previewStrictMode
  readonly property bool smartPauseEnabled: liveService ? liveService.smartPauseEnabled : previewSmartPauseEnabled
  readonly property bool soundEnabled: liveService ? liveService.soundEnabled : previewSoundEnabled
  readonly property bool autoRhythmEnabled: liveService ? liveService.autoRhythmEnabled : previewAutoRhythmEnabled
  readonly property bool workSecondsPinned: liveService ? liveService.workSecondsPinned === true : previewWorkSecondsPinned
  // Shown auto = enabled + unpinned + on-grid.
  readonly property bool effectiveAutoRhythm: root.autoRhythmEnabled && !root.workSecondsPinned && (root.workSeconds % 300) === 0
  readonly property string petPreset: liveService ? liveService.petPreset : previewPetPreset
  readonly property string lastNonMinimalPetPreset: liveService ? (liveService.lastNonMinimalPetPreset || "custom") : previewLastNonMinimalPetPreset
  property string relatedProcessText: ""
  readonly property string language: liveService ? liveService.language : previewLanguage
  readonly property string customPetPath: liveService ? liveService.customPetPath : previewCustomPetPath
  readonly property var customGuardian: liveService ? liveService.activeCustomGuardian : previewCustomGuardian
  readonly property var discoveredCustomGuardians: liveService ? liveService.discoveredCustomGuardians : previewDiscoveredCustomGuardians
  readonly property bool isCustomPetSelected: Model.isCustomPetPreset(root.petPreset)
  // Two break-screen choices only; legacy stored values bucket into custom
  // without rewriting the saved setting.
  readonly property string petBucket: root.petPreset === "minimal" ? "minimal" : "custom"
  readonly property string customPetDir: liveService ? liveService.customPetDir : (Quickshell.env("HOME") + "/.config/omarchy/pausey-pet")
  readonly property int completedToday: liveService ? liveService.completedToday : previewCompletedToday
  readonly property int bypassesToday: liveService ? liveService.bypassesToday : previewBypassesToday
  readonly property int maxBypasses: liveService ? liveService.maxBypasses : previewMaxBypasses
  readonly property int longestStreakSeconds: liveService ? liveService.longestStreakSeconds : previewLongestStreakSeconds
  readonly property double trackingSinceMs: liveService ? liveService.trackingSinceMs : previewTrackingSinceMs

  readonly property bool inBreak: Model.isBreakPhase(phase)
  readonly property bool isPausedBreak: phase === Model.PHASES.BREAK_PAUSED
  readonly property bool isDeferred: !inBreak && !standby && !userIdle && workRemainingSeconds === 0 && deferReason !== ""
  readonly property int workRemainingSeconds: Math.max(0, workSeconds - workedSeconds)
  readonly property int breakRemainingSeconds: Math.max(0, breakDurationSeconds - breakCountedSeconds)
  readonly property int bypassesLeft: Math.max(0, maxBypasses - bypassesToday)
  readonly property real progressFraction: inBreak
    ? (breakDurationSeconds > 0 ? Math.min(1, breakCountedSeconds / breakDurationSeconds) : 0)
    : (workSeconds > 0 ? Math.min(1, workedSeconds / workSeconds) : 0)
  readonly property color statusTone: isPausedBreak
    ? urgent
    : ((inBreak || phase === Model.PHASES.WARNING)
        ? accent
        : ((isDeferred || userIdle) ? warningColor : (standby ? muted : accent)))
  readonly property string markMood: liveService
    ? liveService.markMood
    : (inBreak
        ? "break"
        : (standby
            ? "standby"
            : ((isDeferred || userIdle)
                ? "deferred"
                : (phase === Model.PHASES.WARNING ? "warning" : "working"))))
  readonly property bool isVisualActive: root.opened || !root.liveService

  // Range-aggregated Screen Time + Top Apps for 1D / 7D / 30D (gated when closed for zero tick work).
  readonly property var rangeData: {
    if (!root.isVisualActive) {
      return { range: root.timeRange, buckets: [], ceilingSeconds: 1800, totalSeconds: 0, totalBreaks: 0, avgSeconds: 0, activeDays: 0, topApps: [] }
    }
    var _rev = root.liveRevision
    if (liveService && typeof liveService.buildRangeData === "function") {
      return liveService.buildRangeData(root.timeRange)
    }
    var nowMs = root.currentHourOverride >= 0
      ? new Date(2026, 5, 15, Math.min(23, root.currentHourOverride), 30, 0).getTime()
      : Date.now()
    var fakeState = {
      dayKey: Model.localDayKey(nowMs),
      completedToday: root.previewCompletedToday,
      usage: {
        totalActiveSeconds: root.previewTotalActiveSeconds,
        hourlyActiveSeconds: root.previewHourlyActiveSeconds,
        hourlyBreaks: root.previewHourlyBreaks,
        appSeconds: {}
      },
      history: root.previewHistory
    }
    var agg = Model.aggregateRange(fakeState, root.timeRange, nowMs)
    agg.topApps = root.previewTopApps
    return agg
  }

  readonly property var activeTopApps: rangeData && Array.isArray(rangeData.topApps) ? rangeData.topApps : []
  readonly property int activeTotalSeconds: rangeData ? (Number(rangeData.totalSeconds) || 0) : 0
  readonly property int activeTotalBreaks: rangeData ? (Number(rangeData.totalBreaks) || 0) : 0
  readonly property int activeAvgSeconds: rangeData ? (Number(rangeData.avgSeconds) || 0) : 0

  // Expose lazy content component for standalone preview composition.
  readonly property alias bodyComponent: panel.content
  readonly property var keyboardPanel: panel

  // Keyboard cursor index (-1 = none).
  // Today uses 0,1 for breaks and 3..5 for the time range.
  // Settings uses 0..3 for rhythm, 4..5 for scenes, 10..11 for custom, 12..18 for language and behavior.
  property int focusedRow: -1
  readonly property var petIds: ["minimal", "custom"]
  // Manual gears only (index-space slider, ticks == snap nodes); exact seconds stay IPC-only.
  readonly property var rhythm: [{ key: "workSeconds", label: strings.t("rhythm.work"), value: workSeconds }, { key: "microBreakSeconds", label: strings.t("action.take_break"), value: microSeconds }, { key: "longBreakSeconds", label: strings.t("action.long_break"), value: longSeconds }, { key: "microsPerLong", label: strings.t("rhythm.count"), value: microsPerLong }]
  readonly property var rhythmGears: [[300, 600, 900, 1200, 1500, 1800, 2700, 3000, 3600, 5400], [10, 20, 30, 60, 120, 180, 300], [60, 120, 180, 300, 600, 900, 1200, 1800], [0, 1, 2, 3, 4, 5, 6, 7, 8]]
  readonly property var languageIds: ["auto", "en", "zh-CN"]
  readonly property var rangeIds: ["1d", "7d", "30d"]

  PauseyI18n {
    id: strings
    localeOverride: root.language
  }
  Process { // shell process: sampled on open, every 5s while open, idle closed
    id: relatedProc; command: ["pgrep", "-a", "-x", "quickshell"]
    onStarted: root.relatedProcessText = ""
    stdout: SplitParser {
      onRead: function(line) { var t = String(line || "").trim(); if (t !== "") root.relatedProcessText = t }
    }
  }
  Timer {
    interval: 5000; repeat: true
    running: root.opened && root.panelView === "today"
    onTriggered: root.sampleRelatedProcess()
  }
  onOpenedChanged: {
    if (opened) {
      panelView = "today"
      focusedRow = -1
      hoveredChartIdx = -1
      root.sampleRelatedProcess()
      if (panel.loadedContent) Qt.callLater(function() { if (panel.loadedContent) panel.loadedContent.forceActiveFocus() })
    } else {
      hoveredChartIdx = -1
    }
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function") {
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    }
    return false
  }

  function triggerBreak(forcedKind) {
    var svc = root.liveService
    var kind = forcedKind || ""
    close()
    Qt.callLater(function() {
      if (svc) svc.triggerBreakNow(kind)
    })
  }

  function showBreakOverlay() {
    var svc = root.liveService
    close()
    Qt.callLater(function() {
      if (svc) svc.showBreakOverlay()
    })
  }

  // Nearest gear for a seconds value; off-gear IPC values keep their real readout until an explicit manual move.
  function nearestGearIndex(index, seconds) { var g = rhythmGears[index], best = 0; for (var i = 1; i < g.length; i++) if (Math.abs(g[i] - seconds) < Math.abs(g[best] - seconds)) best = i; return best }
  function snappedRhythmValue(index, seconds) { return rhythmGears[index][nearestGearIndex(index, seconds)] }
  function snappedGearIndex(index, gearPos) { var g = rhythmGears[index]; return Math.max(0, Math.min(g.length - 1, Math.round(gearPos))) }
  function stepRhythm(index, dx) { var g = rhythmGears[index]; changeRhythm(index, g[Math.max(0, Math.min(g.length - 1, nearestGearIndex(index, rhythm[index].value) + dx))]) }

  function changeRhythm(index, value) {
    var row = rhythm[index]
    var patch = {}
    patch[row.key] = snappedRhythmValue(index, value)
    if (liveService) liveService.applyConfigPatch(patch, true)
    else if (index === 0) { previewWorkSeconds = patch[row.key]; previewWorkSecondsPinned = false }
    else if (index === 1) previewMicroSeconds = patch[row.key]
    else if (index === 2) previewLongSeconds = patch[row.key]
    else previewMicrosPerLong = patch[row.key]
  }

  function selectPetBucket(bucket) {
    if (bucket === "minimal") setPetPreset("minimal")
    // Returning to custom restores the remembered choice; legacy values stay.
    else if (root.petPreset === "minimal") setPetPreset(root.lastNonMinimalPetPreset || "custom")
  }

  // Three honest states: auto effective / agent-pinned exact value / manual (incl. legacy off-grid, never labelled agent).
  function autoRhythmStateText() { var d = Model.formatMMSS(root.workSeconds); return root.effectiveAutoRhythm ? strings.t("toggle.auto_rhythm_desc").arg(d) : root.workSecondsPinned ? strings.t("toggle.auto_rhythm_agent_desc").arg(d) : strings.t("toggle.auto_rhythm_manual_desc").arg(d) }
  function toggleAutoRhythm() {
    if (liveService) liveService.toggleAutoRhythm()
    else {
      previewAutoRhythmEnabled = !root.effectiveAutoRhythm
      if (previewAutoRhythmEnabled && (previewWorkSecondsPinned || (previewWorkSeconds % 300) !== 0)) { previewWorkSeconds = Model.presetWorkSeconds("20-20-20"); previewWorkSecondsPinned = false }
    }
  }

  function sampleRelatedProcess() { if (!relatedProc.running) relatedProc.running = true }

  function setPetPreset(id) {
    var clean = Model.normalizePetPreset(id)
    if (liveService) liveService.setPetPreset(clean)
    else previewPetPreset = clean
  }

  function setLanguage(lang) {
    var clean = Model.normalizeLanguage(lang)
    if (liveService) liveService.setLanguage(clean)
    else previewLanguage = clean
  }

  function toggleStrict() {
    if (liveService) liveService.toggleStrictMode()
    else previewStrictMode = !previewStrictMode
  }

  function toggleSmartPause() {
    if (liveService) liveService.toggleSmartPause()
    else previewSmartPauseEnabled = !previewSmartPauseEnabled
  }

  function toggleSound() {
    if (liveService) liveService.toggleSound()
    else previewSoundEnabled = !previewSoundEnabled
  }

  function openCustomPetFolder() {
    Util.execArgv(["xdg-open", root.customPetDir])
  }

  function rescanCustomPet() {
    if (liveService) liveService.scanCustomPet()
  }

  function deferLabel(code) {
    if (code === Model.DEFER_REASONS.POST_CALL_GRACE) return strings.t("defer.grace")
    if (code === Model.DEFER_REASONS.IN_CALL) return strings.t("defer.call")
    if (code === Model.DEFER_REASONS.DND) return strings.t("defer.dnd")
    if (code === Model.DEFER_REASONS.FULLSCREEN) return strings.t("defer.fullscreen")
    if (code === Model.DEFER_REASONS.TYPING_GRACE) return strings.t("defer.typing")
    return ""
  }



  function heroTitle() {
    if (standby && !inBreak) return strings.t("popup.standby_title")
    if (isPausedBreak) return strings.t("popup.break_paused_title")
    if (inBreak) {
      return breakKind === Model.BREAK_KINDS.LONG
        ? strings.t("popup.resting_long_title")
        : strings.t("popup.resting_micro_title")
    }
    if (userIdle) return strings.t("popup.idle_title")
    if (isDeferred) return strings.t("popup.deferred_title")
    return upcomingKind === Model.BREAK_KINDS.LONG ? strings.t("popup.next_long") : strings.t("popup.next_micro")
  }

  function heroMeta() {
    if (standby && !inBreak) return strings.t("meta.paused")
    if (isDeferred) return deferLabel(deferReason)
    var duration = (inBreak ? breakKind : upcomingKind) === Model.BREAK_KINDS.LONG ? longSeconds : microSeconds
    return strings.t("meta.duration").arg(Model.formatCompactDuration(duration))
  }


  function customPetFileName() {
    if (customGuardian && customGuardian.name) return String(customGuardian.name)
    if (!customPetPath) return ""
    var parts = String(customPetPath).split("/")
    return parts[parts.length - 1] || ""
  }

  function customPackOptions() {
    var list = Array.isArray(root.discoveredCustomGuardians) ? root.discoveredCustomGuardians : []
    var opts = []
    for (var i = 0; i < list.length; i++) {
      var p = list[i]
      if (!p || !p.id) continue
      opts.push({ value: "custom:" + p.id, label: p.name || p.id })
    }
    return opts
  }

  function activeCustomPackOptionValue() {
    var opts = customPackOptions()
    if (opts.length === 0) return ""
    var cid = Model.customGuardianIdFromPreset(root.petPreset)
    if (cid !== "") return "custom:" + cid
    return opts[0].value
  }

  function cycleLabel() {
    if (microsPerLong <= 0) return strings.t("stat.long_mode")
    var total = microsPerLong + 1
    var step = Math.min(total, microBreaksSinceLong + 1)
    return Commons.I18n.formatNumber(step) + " / " + Commons.I18n.formatNumber(total)
  }

  function cycleSummaryText() {
    if (microsPerLong <= 0) return strings.t("stat.long_mode")
    if (upcomingKind === Model.BREAK_KINDS.LONG) return strings.t("cycle.long_next")
    return strings.t("cycle.until_long").arg(cycleLabel())
  }

  function screenTimeMeta() {
    var restedPart = strings.tn("usage.rested_count", activeTotalBreaks).arg(Commons.I18n.formatNumber(activeTotalBreaks))
    if (timeRange === "1d") {
      var streakText = Model.formatDurationHuman(longestStreakSeconds)
      return restedPart + " · " + strings.t("usage.best_streak").arg(streakText)
    }
    var avgText = Model.formatDurationHuman(activeAvgSeconds)
    return restedPart + " · " + strings.t("usage.avg_daily").arg(avgText)
  }



  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    popoutSwitching: root.popoutSwitching
    popoutSwitchClosing: root.popoutSwitchClosing
    centerOnBar: false
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(380))
    contentHeight: panel.fittedContentHeight(panel.loadedContentHeight)

    content: PanelKeyCatcher {
      id: keyCatcher
      implicitHeight: Math.min(panelColumn.implicitHeight, panel.availableCardHeight > 0 ? panel.availableCardHeight : panelColumn.implicitHeight)
      anchors.fill: parent
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }

      onMoveRequested: function(dx, dy) {
        if (dx !== 0) {
          if (root.panelView === "today") {
            if (!root.inBreak && root.focusedRow >= 0 && root.focusedRow <= 1) {
              root.focusedRow = Math.max(0, Math.min(1, root.focusedRow + dx))
            } else if (root.focusedRow >= 3 && root.focusedRow <= 5) {
              root.focusedRow = Math.max(3, Math.min(5, root.focusedRow + dx))
            }
            return
          }
          // Settings horizontal moves stay inside multi-column controls (never eject back to Today).
          if (root.focusedRow >= 0 && root.focusedRow <= 3) {
            root.stepRhythm(root.focusedRow, dx)
          } else if (root.focusedRow >= 4 && root.focusedRow <= 5) {
            root.focusedRow = Math.max(4, Math.min(5, root.focusedRow + dx))
          } else if (root.isCustomPetSelected && (root.focusedRow === 10 || root.focusedRow === 11)) {
            root.focusedRow = dx > 0 ? 11 : 10
          } else if (root.focusedRow >= 12 && root.focusedRow <= 14) {
            root.focusedRow = Math.max(12, Math.min(14, root.focusedRow + dx))
          }
          return
        }
        if (dy === 0) return
        if (root.panelView === "today") {
          var todayStops = root.inBreak ? [0, 3, 4, 5] : [0, 1, 3, 4, 5]
          var ti = todayStops.indexOf(root.focusedRow)
          if (ti < 0) root.focusedRow = todayStops[0]
          else root.focusedRow = todayStops[Math.max(0, Math.min(todayStops.length - 1, ti + dy))]
          return
        }
        var settingsStops = root.isCustomPetSelected
          ? [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17, 18]
          : [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18]
        var si = settingsStops.indexOf(root.focusedRow)
        if (si < 0) root.focusedRow = settingsStops[0]
        else root.focusedRow = settingsStops[Math.max(0, Math.min(settingsStops.length - 1, si + dy))]
      }

      onActivateRequested: {
        if (root.panelView === "today") {
          if (root.inBreak && root.focusedRow <= 0) root.showBreakOverlay()
          else if (root.focusedRow === 0) root.triggerBreak(Model.BREAK_KINDS.MICRO)
          else if (root.focusedRow === 1) root.triggerBreak(Model.BREAK_KINDS.LONG)
          else if (root.focusedRow >= 3 && root.focusedRow <= 5) {
            root.timeRange = root.rangeIds[root.focusedRow - 3]
            root.hoveredChartIdx = -1
          }
          return
        }
        if (root.focusedRow >= 4 && root.focusedRow <= 5) root.selectPetBucket(root.petIds[root.focusedRow - 4])
        else if (root.focusedRow === 10) root.openCustomPetFolder()
        else if (root.focusedRow === 11) root.rescanCustomPet()
        else if (root.focusedRow >= 12 && root.focusedRow <= 14) root.setLanguage(root.languageIds[root.focusedRow - 12])
        else if (root.focusedRow === 15) root.toggleStrict()
        else if (root.focusedRow === 16) root.toggleSmartPause()
        else if (root.focusedRow === 17) root.toggleSound()
        else if (root.focusedRow === 18) root.toggleAutoRhythm()
      }



      ScrollView {
        id: scrollArea
        anchors.fill: parent
        clip: true
        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
        ScrollBar.vertical.policy: ScrollBar.AlwaysOff

        Binding {
          target: scrollArea.contentItem
          property: "interactive"
          value: panelColumn.implicitHeight > scrollArea.height
        }

        Column {
          id: panelColumn
          width: scrollArea.availableWidth
          spacing: Style.space(12)

          // ---------- Compact Header Bar: Pausey + Equal-Width Today | Settings ----------
          Item {
            width: parent.width
            implicitHeight: Math.max(brandRow.implicitHeight, viewSwitcher.implicitHeight)

            Row {
              id: brandRow
              anchors.left: parent.left
              anchors.verticalCenter: parent.verticalCenter
              spacing: Style.space(6)

              PauseyMark {
                iconSize: Style.space(16)
                color: root.statusTone
                mood: root.markMood
                active: root.isVisualActive
                anchors.verticalCenter: parent.verticalCenter
              }

              PlainText {
                text: strings.t("app.name")
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: Style.font.subtitle
                font.bold: true
                anchors.verticalCenter: parent.verticalCenter
              }
            }

            SegmentedBar {
              id: viewSwitcher
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              width: Style.space(156)
              segmentHeight: Style.space(26)
              spacing: Style.space(4)
              compact: true
              foreground: root.foreground
              accent: root.accent
              fontFamily: root.fontFamily
              fontSize: Style.font.caption
              value: root.panelView
              options: [
                { value: "today", label: strings.t("view.today") },
                { value: "settings", label: strings.t("view.settings") }
              ]
              onChanged: function(selected) {
                root.panelView = selected
                root.focusedRow = -1
              }
            }
          }

          // ==================== VIEW 1: TODAY ====================
          Column {
            visible: root.panelView === "today"
            width: parent.width
            spacing: Style.space(12)

            // ---------- Cohesive Break Hero + Progress + CTA Group ----------
            Column {
              width: parent.width
              spacing: Style.space(8)

            // ---------- Hero Break Card ----------
            Item {
              width: parent.width
              implicitHeight: Math.max(petBadge.height, heroLabels.implicitHeight, heroTrailing.implicitHeight)

              BorderSurface {
                id: petBadge
                width: Style.space(52)
                height: Style.space(52)
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                radius: Style.cornerRadius
                clip: true
                color: Util.alpha(root.statusTone, 0.12)
                borderSpec: Border.flat(Util.alpha(root.statusTone, 0.30), 1)

                GuardianPet {
                  anchors.fill: parent
                  anchors.margins: Style.space(4)
                  petPreset: root.petPreset
                  customPetPath: root.customPetPath
                  customGuardian: root.customGuardian
                  active: root.isVisualActive
                  paused: root.standby || root.isPausedBreak || root.userIdle
                  compact: true
                }
              }

              Column {
                id: heroLabels
                anchors.left: petBadge.right
                anchors.leftMargin: Style.space(12)
                anchors.right: heroTrailing.left
                anchors.rightMargin: Style.space(10)
                anchors.verticalCenter: parent.verticalCenter
                spacing: Style.space(2)

                PlainText {
                  width: parent.width
                  text: root.heroTitle()
                  color: root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.subtitle
                  font.bold: true
                  elide: Text.ElideRight
                }

                PlainText {
                  width: parent.width
                  text: root.heroMeta()
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Math.max(9, Style.font.caption - 1)
                  font.letterSpacing: 0.7
                  elide: Text.ElideRight
                }


              }

              Row {
                id: heroTrailing
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: Style.space(6)

                BorderSurface {
                  anchors.verticalCenter: parent.verticalCenter
                  implicitWidth: Style.space(84)
                  implicitHeight: Style.space(28)
                  radius: Style.cornerRadius
                  color: Util.alpha(root.statusTone, 0.12)
                  borderSpec: Border.flat(Util.alpha(root.statusTone, 0.34), 1)

                  PlainText {
                    id: countdownLabel
                    anchors.centerIn: parent
                    text: root.inBreak
                      ? Model.formatMMSS(root.breakRemainingSeconds)
                      : root.isDeferred || root.standby ? "…" : Model.formatMMSS(root.workRemainingSeconds)
                    color: root.inBreak ? root.statusTone : root.foreground
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.bodySmall
                    font.bold: true
                    font.features: ({ "tnum": 1 })
                  }
                }


              }
            }

            // ---------- Progress Track + Cycle Milestones ----------
            Column {
              width: parent.width
              spacing: Style.space(5)

              Rectangle {
                width: parent.width
                height: Style.space(6)
                radius: Style.cornerRadius > 0 ? height / 2 : 0
                color: root.trackColor
                clip: true

                Rectangle {
                  height: parent.height
                  width: Math.max(root.progressFraction > 0 ? height : 0, Math.round(parent.width * root.progressFraction))
                  radius: parent.radius
                  color: root.statusTone

                  Behavior on width {
                    NumberAnimation {
                      duration: Style.duration(220)
                      easing.type: Easing.OutCubic
                    }
                  }
                }
              }

              Item {
                width: parent.width
                implicitHeight: Math.max(Style.space(18), Style.font.caption * 1.5)

                Row {
                  id: milestoneRow
                  anchors.left: parent.left
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(5)

                  Repeater {
                    model: Math.max(1, root.microsPerLong + 1)

                    Rectangle {
                      required property int index
                      readonly property bool isLongSlot: index === root.microsPerLong
                      readonly property bool isCurrent: (root.inBreak ? root.breakKind : root.upcomingKind) === Model.BREAK_KINDS.LONG
                        ? isLongSlot : (index === root.microBreaksSinceLong)
                      readonly property bool isDone: (root.inBreak ? root.breakKind : root.upcomingKind) !== Model.BREAK_KINDS.LONG
                        && index < root.microBreaksSinceLong

                      width: isLongSlot ? Style.space(16) : Style.space(6)
                      height: Style.space(6)
                      radius: Style.cornerRadius > 0 ? height / 2 : 0
                      anchors.verticalCenter: parent.verticalCenter
                      color: isCurrent
                        ? root.statusTone
                        : (isDone ? Util.alpha(root.foreground, 0.48) : Util.alpha(root.foreground, 0.16))
                    }
                  }
                }

                PlainText {
                  id: milestoneLabel
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter
                  text: root.cycleSummaryText()
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.caption
                }
              }
            }

            // ---------- Compact CTA Row (transparent Button default — zero double-alpha) ----------
            Row {
              visible: !root.inBreak
              width: parent.width
              spacing: Style.space(6)

              Button {
                id: restNowBtn
                objectName: "shortBreak"
                width: (parent.width - parent.spacing) / 2
                height: Style.space(36)
                bordered: true
                hasCursor: root.panelView === "today" && root.focusedRow === 0
                text: strings.t("action.take_break")
                foreground: root.foreground
                accent: root.accent
                fontFamily: root.fontFamily
                onClicked: root.triggerBreak(Model.BREAK_KINDS.MICRO)
              }

              Button {
                id: longBreakBtn
                objectName: "longBreak"
                width: restNowBtn.width
                height: restNowBtn.height
                bordered: true
                hasCursor: root.panelView === "today" && root.focusedRow === 1
                text: strings.t("action.long_break")
                foreground: root.foreground
                accent: root.accent
                fontFamily: root.fontFamily
                onClicked: root.triggerBreak(Model.BREAK_KINDS.LONG)
              }


            }

            Button {
              visible: root.inBreak
              width: parent.width
              bordered: true
              selected: true
              hasCursor: root.panelView === "today" && root.focusedRow === 0
              iconText: "󰏦"
              text: strings.t("action.return_break")
              foreground: root.foreground
              accent: root.accent
              fontFamily: root.fontFamily
              onClicked: root.showBreakOverlay()
            }
            } // end Break Hero + Progress + CTA Group

            PanelSeparator { foreground: root.foreground }

            // ---------- Screen Time Card (Magpie-Grade 1D / 7D / 30D Chart) ----------
            BorderSurface {
              width: parent.width
              implicitHeight: screenTimeCol.implicitHeight + Style.space(24)
              radius: Style.cornerRadius
              color: Style.normalFillFor(root.foreground, root.accent)
              borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

              Column {
                id: screenTimeCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.margins: Style.space(12)
                spacing: Style.space(6)

                Item {
                  width: parent.width
                  implicitHeight: Math.max(Style.space(40), Style.font.body * 3)

                  Column {
                    id: screenTimeLeft
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Style.space(2)

                    Row {
                      spacing: Style.space(6)

                      SectionLabel {
                        text: strings.t("section.screen_time")
                        anchors.verticalCenter: parent.verticalCenter
                      }

                      PlainText {
                        text: Model.formatDurationHuman(root.activeTotalSeconds)
                        color: root.foreground
                        font.family: root.fontFamily
                        font.pixelSize: Style.font.body
                        font.bold: true
                        anchors.verticalCenter: parent.verticalCenter
                      }
                    }

                    PlainText {
                      width: Math.max(0, screenTimeRight.x - Style.space(8))
                      elide: Text.ElideRight
                      text: root.screenTimeMeta()
                      color: root.muted
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }
                  }

                  SegmentedBar {
                    id: screenTimeRight
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    width: Style.space(120)
                    segmentHeight: Style.space(28)
                    spacing: Style.space(2)
                    pill: true
                    compact: true
                    foreground: root.foreground
                    accent: root.accent
                    fontFamily: root.fontFamily
                    fontSize: Math.max(9, Style.font.caption - 1)
                    value: root.timeRange
                    cursorIndex: (root.panelView === "today" && root.focusedRow >= 3 && root.focusedRow <= 5)
                      ? (root.focusedRow - 3) : -1
                    options: [
                      { value: "1d", label: strings.t("range.1d") },
                      { value: "7d", label: strings.t("range.7d") },
                      { value: "30d", label: strings.t("range.30d") }
                    ]
                    onChanged: function(selected) {
                      root.timeRange = selected
                      root.hoveredChartIdx = -1
                    }
                  }
                }

                ScreenTimeChart {
                  width: parent.width
                  range: root.timeRange
                  buckets: root.rangeData ? root.rangeData.buckets : []
                  ceilingSeconds: root.rangeData ? root.rangeData.ceilingSeconds : 1800
                  foreground: root.foreground
                  accent: root.accent
                  muted: root.muted
                  subtle: root.subtle
                  fontFamily: root.fontFamily
                  strings: strings
                  hoveredIndex: root.hoveredChartIdx
                  onHoveredIndexChanged: root.hoveredChartIdx = hoveredIndex
                }
              }
            }

            // ---------- Local Top Apps Card (Honest % Bars, Collapses Cleanly on Day 1) ----------
            BorderSurface {
              visible: root.activeTopApps.length > 0
              width: parent.width
              implicitHeight: topAppsCol.implicitHeight + Style.space(24)
              radius: Style.cornerRadius
              color: Style.normalFillFor(root.foreground, root.accent)
              borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

              Column {
                id: topAppsCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.margins: Style.space(12)
                spacing: Style.space(8)

                Item {
                  width: parent.width
                  implicitHeight: Math.max(Style.space(18), Style.font.caption * 1.5)

                  SectionLabel {
                    id: topAppsTitle
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    text: strings.t("section.top_apps")
                  }

                  PlainText {
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    text: strings.t("usage.local_only")
                    color: root.subtle
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.caption
                  }
                }

                Column {
                  width: parent.width
                  spacing: Style.space(7)

                  Repeater {
                    model: root.activeTopApps

                    delegate: Column {
                      required property var modelData
                      required property int index
                      readonly property real pctVal: Math.max(0, Math.min(1, Number(modelData.pct) || 0))
                      width: parent.width
                      spacing: Style.space(3)

                      Item {
                        width: parent.width
                        implicitHeight: Math.max(Style.space(16), appNameText.implicitHeight)

                        Image {
                          id: appIconImg
                          visible: String(modelData.iconSource || "") !== "" && status === Image.Ready
                          anchors.left: parent.left
                          anchors.verticalCenter: parent.verticalCenter
                          width: Style.space(16)
                          height: Style.space(16)
                          source: String(modelData.iconSource || "")
                          sourceSize: Qt.size(
                            Math.max(16, Math.round(width * (Screen.devicePixelRatio || 1))),
                            Math.max(16, Math.round(height * (Screen.devicePixelRatio || 1)))
                          )
                          fillMode: Image.PreserveAspectFit
                          smooth: true
                          mipmap: true
                          asynchronous: true
                        }

                        PlainText {
                          visible: !appIconImg.visible
                          anchors.left: parent.left
                          anchors.verticalCenter: parent.verticalCenter
                          width: Style.space(16)
                          horizontalAlignment: Text.AlignHCenter
                          text: modelData.appId === "other" ? "󰍻" : "󰣆"
                          color: root.subtle
                          font.family: root.fontFamily
                          font.pixelSize: Style.font.bodySmall
                        }

                        PlainText {
                          id: appNameText
                          anchors.left: parent.left
                          anchors.leftMargin: Style.space(22)
                          anchors.right: appDurText.left
                          anchors.rightMargin: Style.space(8)
                          anchors.verticalCenter: parent.verticalCenter
                          text: modelData.appId === "other" ? strings.t("usage.other_app") : modelData.name
                          color: root.foreground
                          font.family: root.fontFamily
                          font.pixelSize: Style.font.bodySmall
                          elide: Text.ElideRight
                        }

                        PlainText {
                          id: appDurText
                          anchors.right: parent.right
                          anchors.verticalCenter: parent.verticalCenter
                          text: Model.formatDurationHuman(modelData.seconds)
                            + " · "
                            + Commons.I18n.formatNumber(Math.round(pctVal * 100)) + "%"
                          color: index === 0 ? root.foreground : root.muted
                          font.family: root.fontFamily
                          font.pixelSize: Style.font.bodySmall
                          font.bold: index === 0
                          font.features: ({ "tnum": 1 })
                        }
                      }

                      // Honest total-share bar width: 43% renders as 43% of the track (never a lying 100% bar).
                      Rectangle {
                        width: parent.width
                        height: Style.space(3)
                        radius: Style.cornerRadius > 0 ? height / 2 : 0
                        color: root.trackColor

                        Rectangle {
                          height: parent.height
                          width: pctVal > 0 ? Math.max(Style.space(3), Math.round(parent.width * pctVal)) : 0
                          radius: parent.radius
                          color: index === 0 ? root.accent : Util.alpha(root.accent, 0.58)
                        }
                      }
                    }
                  }
                }
              }
            }

            // Quiet 1-line Day-1 hint when no app time recorded yet (instead of an empty card box).
            PlainText {
              visible: root.activeTopApps.length === 0
              width: parent.width
              horizontalAlignment: Text.AlignHCenter
              height: Math.max(Style.space(18), Style.font.caption * 1.5)
              verticalAlignment: Text.AlignVCenter
              text: strings.t("usage.empty_hint")
              maximumLineCount: 1
              elide: Text.ElideRight
              color: root.subtle
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
              wrapMode: Text.WordWrap
            }

            // Pausey runtime state (see relatedProc); no generic host stats.
            Column {
              width: parent.width
              spacing: Style.space(6)

              SectionLabel { height: Math.max(Style.space(18), Style.font.caption * 1.5); text: strings.t("section.system") }

              Row {
                width: parent.width
                height: Math.max(Style.space(18), Style.font.caption * 1.5)
                spacing: Style.space(8)
                PlainText {
                  width: Style.space(116)
                  text: strings.t("system.process")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideRight
                }
                PlainText {
                  width: parent.width - Style.space(124)
                  text: root.relatedProcessText !== "" ? root.relatedProcessText : "—"
                  maximumLineCount: 1
                  color: root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideMiddle
                }
              }
              Row {
                width: parent.width
                height: Math.max(Style.space(18), Style.font.caption * 1.5)
                spacing: Style.space(8)
                PlainText {
                  width: Style.space(116)
                  text: strings.t("system.state")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideRight
                }
                PlainText {
                  width: parent.width - Style.space(124)
                  text: root.heroTitle()
                  maximumLineCount: 1
                  color: root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideRight
                }
              }
              Row {
                width: parent.width
                height: Math.max(Style.space(18), Style.font.caption * 1.5)
                spacing: Style.space(8)
                PlainText {
                  width: Style.space(116)
                  text: strings.t("system.records")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideRight
                }
                PlainText {
                  width: parent.width - Style.space(124)
                  text: root.screenTimeMeta()
                  maximumLineCount: 1
                  color: root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  elide: Text.ElideRight
                }
              }
            }
          }

          // ==================== VIEW 2: SETTINGS (PIXEL-SYMMETRIC & COMPACT) ====================
          Column {
            visible: root.panelView === "settings"
            width: parent.width
            spacing: Style.space(12)

            Column {
              width: parent.width
              spacing: Style.space(6)
              SectionLabel { text: strings.t("section.rhythm") }
              Repeater {
                model: root.rhythm
                delegate: Row {
                  required property var modelData
                  required property int index
                  width: parent.width
                  spacing: Style.space(8)
                  PlainText {
                    width: Style.space(116)
                    anchors.verticalCenter: parent.verticalCenter
                    text: modelData.label
                    color: root.focusedRow === index ? root.accent : root.foreground
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.bodySmall
                    elide: Text.ElideRight
                  }
                  PanelSlider {
                    id: slider
                    width: parent.width - Style.space(200)
                    integer: true
                    minimum: 0
                    maximum: root.rhythmGears[index].length - 1
                    step: 1
                    tickCount: root.rhythmGears[index].length
                    value: root.nearestGearIndex(index, modelData.value)
                    onMoved: function(v) { slider.liveValue = root.snappedGearIndex(index, v) }
                    onReleased: function(v) { root.changeRhythm(index, root.rhythmGears[index][root.snappedGearIndex(index, v)]) }
                  }
                  PlainText {
                    anchors.verticalCenter: parent.verticalCenter
                    readonly property int shown: slider.dragging ? root.rhythmGears[index][root.snappedGearIndex(index, slider.liveValue)] : modelData.value
                    width: Style.space(68)
                    horizontalAlignment: Text.AlignRight
                    text: index === 3 ? String(shown) : Model.formatMMSS(shown)
                    color: root.foreground
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.bodySmall
                  }
                }
              }
            }
            Column {
              width: parent.width
              spacing: Style.space(6)

              SectionLabel { text: strings.t("section.guardian") }

              SegmentedBar {
                width: parent.width
                segmentHeight: Style.space(32)
                spacing: Style.space(6)
                compact: true
                foreground: root.foreground
                accent: root.accent
                fontFamily: root.fontFamily
                fontSize: Style.font.bodySmall
                value: root.petBucket
                cursorIndex: root.focusedRow >= 4 && root.focusedRow <= 5 ? root.focusedRow - 4 : -1
                options: [
                  { value: "minimal", label: strings.t("pet.minimal") },
                  { value: "custom", label: strings.t("pet.custom") }
                ]
                onChanged: function(selected) { root.selectPetBucket(selected) }
              }

              BorderSurface {
                visible: root.isCustomPetSelected
                width: parent.width
                implicitHeight: Style.space(34)
                radius: Style.cornerRadius
                color: Style.normalFillFor(root.foreground, root.accent)
                borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

                Item {
                  anchors.fill: parent
                  anchors.leftMargin: Style.space(10)
                  anchors.rightMargin: Style.space(4)

                  PlainText {
                    anchors.left: parent.left
                    anchors.right: customPetActions.left
                    anchors.rightMargin: Style.space(6)
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.customPetFileName() !== ""
                      ? strings.t("pet.custom_active").arg(root.customPetFileName())
                      : strings.t("pet.custom_hint")
                    color: root.customPetFileName() !== "" ? root.foreground : root.muted
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.caption
                    elide: Text.ElideMiddle
                  }

                  Row {
                    id: customPetActions
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Style.space(2)

                    PanelActionButton {
                      size: Style.space(28)
                      hasCursor: root.panelView === "settings" && root.focusedRow === 10
                      iconText: "󰉋"
                      tooltipText: strings.t("pet.open_folder")
                      foreground: root.foreground
                      hoverColor: root.accent
                      fontFamily: root.fontFamily
                      onClicked: root.openCustomPetFolder()
                    }

                    PanelActionButton {
                      size: Style.space(28)
                      hasCursor: root.panelView === "settings" && root.focusedRow === 11
                      iconText: "󰑐"
                      tooltipText: strings.t("pet.rescan")
                      foreground: root.foreground
                      hoverColor: root.accent
                      fontFamily: root.fontFamily
                      onClicked: root.rescanCustomPet()
                    }
                  }
                }
              }

              // Compact pack selector row when custom is selected and packs exist
              SegmentedBar {
                readonly property var packOpts: root.customPackOptions()
                visible: root.isCustomPetSelected && packOpts.length > 0 && packOpts.length <= 3
                width: parent.width
                segmentHeight: Style.space(26)
                spacing: Style.space(6)
                compact: true
                foreground: root.foreground
                accent: root.accent
                fontFamily: root.fontFamily
                fontSize: Style.font.caption
                value: root.activeCustomPackOptionValue()
                options: packOpts
                onChanged: function(selected) { root.setPetPreset(selected) }
              }

              Flow {
                readonly property var packOpts: root.customPackOptions()
                visible: root.isCustomPetSelected && packOpts.length > 3
                width: parent.width
                spacing: Style.space(6)

                Repeater {
                  model: parent.packOpts

                  delegate: BorderSurface {
                    id: packPill
                    required property var modelData
                    readonly property bool isSel: modelData.value === root.activeCustomPackOptionValue()
                    implicitWidth: Math.min(parent.width, packPillTxt.implicitWidth + Style.space(14))
                    height: Style.space(26)
                    radius: Style.cornerRadius
                    color: packPillMouse.pressed
                      ? Style.pressedFillFor(root.foreground, root.accent)
                      : (isSel
                          ? Style.selectedFillFor(root.foreground, root.accent)
                          : (packPillMouse.containsMouse ? Style.hoverFillFor(root.foreground, root.accent) : "transparent"))
                    borderSpec: isSel
                      ? Border.flat(Util.alpha(root.accent, 0.72), Style.normalBorderWidth)
                      : Border.controlSpec(packPillMouse.containsMouse ? "hover-cursor" : "normal", root.foreground, root.accent)

                    PlainText {
                      id: packPillTxt
                      anchors.centerIn: parent
                      width: Math.min(implicitWidth, packPill.width - Style.space(10))
                      text: modelData.label
                      color: packPill.isSel ? Style.selectedStateColor(root.foreground, root.accent) : root.foreground
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                      font.bold: packPill.isSel
                      elide: Text.ElideRight
                    }

                    MouseArea {
                      id: packPillMouse
                      anchors.fill: parent
                      hoverEnabled: true
                      cursorShape: Qt.PointingHandCursor
                      onClicked: root.setPetPreset(packPill.modelData.value)
                    }
                  }
                }
              }
            }

            // ---------- Language (100% full-width 3 equal segments) ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              SectionLabel { text: strings.t("section.language") }

              SegmentedBar {
                width: parent.width
                segmentHeight: Style.space(32)
                spacing: Style.space(6)
                foreground: root.foreground
                accent: root.accent
                fontFamily: root.fontFamily
                fontSize: Style.font.bodySmall
                value: root.language
                cursorIndex: (root.panelView === "settings" && root.focusedRow >= 12 && root.focusedRow <= 14)
                  ? (root.focusedRow - 12) : -1
                options: [
                  { value: "auto", label: strings.t("lang.auto") },
                  { value: "en", label: strings.t("lang.en") },
                  { value: "zh-CN", label: strings.t("lang.zh") }
                ]
                onChanged: function(selected) { root.setLanguage(selected) }
              }
            }

            // ---------- Behavior (3 Core Switches — Zero Clutter) ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              SectionLabel { text: strings.t("section.behavior") }

              BorderSurface {
                width: parent.width
                implicitHeight: behaviorCol.implicitHeight + Style.space(8)
                radius: Style.cornerRadius
                color: Style.normalFillFor(root.foreground, root.accent)
                borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

                Column {
                  id: behaviorCol
                  anchors.left: parent.left
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter

                  SwitchRow {
                    title: strings.t("toggle.strict_title")
                    subtitle: strings.t("toggle.strict_desc")
                    checked: root.strictMode
                    hasCursor: root.panelView === "settings" && root.focusedRow === 15
                    onToggled: root.toggleStrict()
                  }

                  PanelSeparator {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Style.space(10)
                    anchors.rightMargin: Style.space(10)
                    foreground: root.foreground
                  }

                  SwitchRow {
                    title: strings.t("toggle.smart_pause_title")
                    subtitle: strings.t("toggle.smart_pause_desc")
                    checked: root.smartPauseEnabled
                    hasCursor: root.panelView === "settings" && root.focusedRow === 16
                    onToggled: root.toggleSmartPause()
                  }

                  PanelSeparator {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Style.space(10)
                    anchors.rightMargin: Style.space(10)
                    foreground: root.foreground
                  }

                  SwitchRow {
                    title: strings.t("toggle.sound_title")
                    subtitle: strings.t("toggle.sound_desc")
                    checked: root.soundEnabled
                    hasCursor: root.panelView === "settings" && root.focusedRow === 17
                    onToggled: root.toggleSound()
                  }
                  PanelSeparator {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Style.space(10)
                    anchors.rightMargin: Style.space(10)
                    foreground: root.foreground
                  }

                  SwitchRow {
                    title: strings.t("toggle.auto_rhythm_title")
                    subtitle: root.autoRhythmStateText()
                    checked: root.effectiveAutoRhythm
                    hasCursor: root.panelView === "settings" && root.focusedRow === 18
                    onToggled: root.toggleAutoRhythm()
                  }
                }
              }
            }
          }


        }
      }
    }
  }

  // Light- and dark-theme-safe uppercase tracked section header (avoids Qt.darker on black light-theme ink).
  component SectionLabel: PlainText {
    property string labelText: ""
    color: root.muted
    font.family: root.fontFamily
    font.pixelSize: Style.font.caption
    font.letterSpacing: 1.0
    font.bold: true
    font.capitalization: Font.AllUppercase
  }

  component SwitchRow: Item {
    id: srow
    property string title: ""
    property string subtitle: ""
    property bool checked: false
    property bool hasCursor: false
    signal toggled()

    width: parent.width
    implicitHeight: Math.max(Style.space(44), srowContent.implicitHeight + Style.space(14))

    Rectangle {
      anchors.fill: parent
      anchors.margins: Style.space(2)
      radius: Style.cornerRadius > 0 ? Math.max(2, Style.cornerRadius - 1) : 0
      color: srowMouse.pressed
        ? Style.pressedFillFor(root.foreground, root.accent)
        : ((srowMouse.containsMouse || srow.hasCursor) ? Style.hoverFillFor(root.foreground, root.accent) : "transparent")
      Behavior on color { ColorAnimation { duration: Style.duration(90) } }
    }

    Item {
      id: srowContent
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      anchors.leftMargin: Style.space(10)
      anchors.rightMargin: Style.space(10)
      implicitHeight: Math.max(srowLabels.implicitHeight, srowSwitch.implicitHeight)

      Column {
        id: srowLabels
        anchors.left: parent.left
        anchors.right: srowSwitch.left
        anchors.rightMargin: Style.space(10)
        anchors.verticalCenter: parent.verticalCenter
        spacing: Style.space(1)

        PlainText {
          width: parent.width
          text: srow.title
          color: root.foreground
          font.family: root.fontFamily
          font.pixelSize: Style.font.bodySmall
          font.bold: true
          elide: Text.ElideRight
        }

        PlainText {
          width: parent.width
          text: srow.subtitle
          color: root.muted
          font.family: root.fontFamily
          font.pixelSize: Style.font.caption
          elide: Text.ElideRight
        }
      }

      ToggleSwitch {
        id: srowSwitch
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        checked: srow.checked
        interactive: false
        foreground: root.foreground
        accent: root.accent
      }
    }

    MouseArea {
      id: srowMouse
      anchors.fill: parent
      hoverEnabled: true
      cursorShape: Qt.PointingHandCursor
      onClicked: srow.toggled()
    }
  }
}
