import QtQuick
import QtQuick.Controls
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model
import "PauseyStore.js" as Store

// Lazy keyboard-driven Pausey control panel anchored to BarWidget.
Panel {
  id: root
  moduleName: "io.github.lizliz404.pausey"
  ipcTarget: "io.github.lizliz404.pausey"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null
  property var service: null
  readonly property var liveService: service || Store.get()
  readonly property var barIdentity: hostWidget || root

  // "today" (calm hero + screen time + top apps) | "settings" (rhythm + guardian + behavior)
  property string panelView: "today"
  property int hoveredHour: -1
  property bool confirmClearUsage: false

  // Theme-safe colors paired with Color.popups.background (works on light & dark themes alike).
  readonly property color foreground: Commons.Color.popups.text
  readonly property color accent: Commons.Color.accent
  readonly property color urgent: bar ? bar.urgent : Commons.Color.urgent
  readonly property color warningColor: Commons.Color.warning
  readonly property color muted: Util.alpha(foreground, 0.68)
  readonly property color subtle: Util.alpha(foreground, 0.46)
  readonly property color trackColor: Util.alpha(foreground, 0.12)
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  // Preview fallbacks when rendered standalone without a live Service.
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
  property string previewPreset: "20-20-20"
  property bool previewStrictMode: false
  property bool previewSmartPauseEnabled: true
  property bool previewSoundEnabled: true
  property bool previewUsageTrackingEnabled: true
  property string previewPetPreset: "cat"
  property string previewLanguage: "auto"
  property string previewCustomPetPath: ""
  property int previewCompletedToday: 3
  property int previewBypassesToday: 0
  property int previewMaxBypasses: 2
  property int previewTotalActiveSeconds: 0
  property int previewLongestStreakSeconds: 0
  property int previewAvg7dActiveSeconds: 0
  property double previewTrackingSinceMs: 0
  property var previewHourlyActiveSeconds: []
  property var previewHourlyBreaks: []
  property var previewTopApps: []
  property int currentHourOverride: -1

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
  readonly property string preset: liveService ? liveService.preset : previewPreset
  readonly property bool strictMode: liveService ? liveService.strictMode : previewStrictMode
  readonly property bool smartPauseEnabled: liveService ? liveService.smartPauseEnabled : previewSmartPauseEnabled
  readonly property bool soundEnabled: liveService ? liveService.soundEnabled : previewSoundEnabled
  readonly property bool usageTrackingEnabled: liveService ? liveService.usageTrackingEnabled : previewUsageTrackingEnabled
  readonly property string petPreset: liveService ? liveService.petPreset : previewPetPreset
  readonly property string language: liveService ? liveService.language : previewLanguage
  readonly property string customPetPath: liveService ? liveService.customPetPath : previewCustomPetPath
  readonly property string customPetDir: liveService ? liveService.customPetDir : (Quickshell.env("HOME") + "/.config/omarchy/pausey-pet")
  readonly property int completedToday: liveService ? liveService.completedToday : previewCompletedToday
  readonly property int bypassesToday: liveService ? liveService.bypassesToday : previewBypassesToday
  readonly property int maxBypasses: liveService ? liveService.maxBypasses : previewMaxBypasses

  readonly property int totalActiveSeconds: liveService ? liveService.totalActiveSeconds : previewTotalActiveSeconds
  readonly property int longestStreakSeconds: liveService ? liveService.longestStreakSeconds : previewLongestStreakSeconds
  readonly property int avg7dActiveSeconds: liveService ? liveService.avg7dActiveSeconds : previewAvg7dActiveSeconds
  readonly property double trackingSinceMs: liveService ? liveService.trackingSinceMs : previewTrackingSinceMs
  readonly property var hourlyActiveSeconds: liveService ? liveService.hourlyActiveSeconds : previewHourlyActiveSeconds
  readonly property var hourlyBreaks: liveService ? liveService.hourlyBreaks : previewHourlyBreaks
  readonly property var topApps: liveService ? liveService.topApps : previewTopApps
  readonly property int currentHour: currentHourOverride >= 0 ? Math.min(23, currentHourOverride) : new Date().getHours()

  readonly property int maxHourlySeconds: {
    var peak = 1800
    var arr = hourlyActiveSeconds || []
    for (var i = 0; i < arr.length; i++) {
      var v = Number(arr[i]) || 0
      if (v > peak) peak = v
    }
    return Math.min(3600, peak)
  }

  readonly property bool inBreak: Model.isBreakPhase(phase)
  readonly property bool isPausedBreak: phase === Model.PHASES.BREAK_PAUSED
  readonly property bool isDeferred: !inBreak && !standby && !userIdle && deferReason !== ""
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

  // Expose the lazy content component for standalone preview composition.
  readonly property alias bodyComponent: panel.content

  // Unified keyboard cursor index across Today CTAs and Settings controls (-1 = none).
  property int focusedRow: -1
  readonly property var presetIds: ["20-20-20", "stretchly", "deep50"]
  readonly property var petIds: ["cat", "corgi", "minimal", "custom"]
  readonly property var languageIds: ["auto", "en", "zh-CN"]

  Timer {
    id: clearConfirmTimer
    interval: 4000
    repeat: false
    onTriggered: root.confirmClearUsage = false
  }

  PauseyI18n {
    id: strings
    localeOverride: root.language
  }

  onOpenedChanged: {
    if (opened) {
      panelView = "today"
      focusedRow = -1
      hoveredHour = -1
      confirmClearUsage = false
      clearConfirmTimer.stop()
      if (panel.loadedContent) Qt.callLater(function() { if (panel.loadedContent) panel.loadedContent.forceActiveFocus() })
    } else {
      hoveredHour = -1
      confirmClearUsage = false
      clearConfirmTimer.stop()
    }
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function") {
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    }
    return false
  }

  function handleClearUsageClick() {
    if (!root.confirmClearUsage) {
      root.confirmClearUsage = true
      clearConfirmTimer.restart()
    } else {
      clearConfirmTimer.stop()
      root.confirmClearUsage = false
      root.clearUsageToday()
    }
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

  function toggleStandby() {
    if (liveService) liveService.toggleStandby()
    else previewStandby = !previewStandby
  }

  function resetWork() {
    if (liveService) liveService.resetWork()
    else previewWorkedSeconds = 0
  }

  function setPreset(id) {
    var clean = Model.normalizePreset(id)
    if (liveService) liveService.setPreset(clean)
    else previewPreset = clean
  }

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

  function toggleUsageTracking() {
    if (liveService) liveService.toggleUsageTracking()
    else previewUsageTrackingEnabled = !previewUsageTrackingEnabled
  }

  function clearUsageToday() {
    if (liveService) liveService.clearUsage()
    else {
      previewTotalActiveSeconds = 0
      previewLongestStreakSeconds = 0
      previewHourlyActiveSeconds = []
      previewHourlyBreaks = []
      previewTopApps = []
    }
  }

  function openCustomPetFolder() {
    Util.execArgv(["xdg-open", root.customPetDir])
  }

  function rescanCustomPet() {
    if (liveService) liveService.scanCustomPet()
  }

  function deferLabel(code) {
    if (code === Model.DEFER_REASONS.IN_CALL || code === Model.DEFER_REASONS.POST_CALL_GRACE) return strings.t("defer.call")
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
    if (isDeferred) return strings.t("popup.deferred_title").arg(deferLabel(deferReason))
    return (upcomingKind === Model.BREAK_KINDS.LONG
      ? strings.t("popup.next_long")
      : strings.t("popup.next_micro")).arg(Model.formatCompactDuration(workRemainingSeconds))
  }

  function presetDisplayName() {
    if (preset === "stretchly") return strings.t("preset.stretchly")
    if (preset === "deep50") return strings.t("preset.deep50")
    return strings.t("preset.20_20_20")
  }

  function heroMeta() {
    if (inBreak) {
      var stateTag = isPausedBreak ? strings.t("meta.paused") : strings.t("meta.active")
      return presetDisplayName().toUpperCase() + " · " + stateTag.toUpperCase()
    }
    var nextLabel = upcomingKind === Model.BREAK_KINDS.LONG
      ? strings.t("meta.long_break")
      : strings.t("meta.microbreak")
    return presetDisplayName().toUpperCase() + " · " + nextLabel.toUpperCase()
  }

  function companionLine() {
    if (standby && !inBreak) return strings.t("pet.standby")
    if (isPausedBreak) return strings.t("paused.generic")
    if (inBreak) return strings.t("pet.resting")
    if (userIdle) return strings.t("pet.idle")
    if (isDeferred) {
      if (deferReason === Model.DEFER_REASONS.IN_CALL || deferReason === Model.DEFER_REASONS.POST_CALL_GRACE) {
        return strings.t("pet.defer_call")
      }
      if (deferReason === Model.DEFER_REASONS.DND) return strings.t("pet.defer_dnd")
      if (deferReason === Model.DEFER_REASONS.FULLSCREEN) return strings.t("pet.defer_fullscreen")
      return strings.t("pet.defer_typing")
    }
    if (phase === Model.PHASES.WARNING) {
      return strings.t("pet.warning").arg(Model.formatCompactDuration(workRemainingSeconds))
    }
    return strings.t("pet.working")
  }

  function customPetFileName() {
    if (!customPetPath) return ""
    var parts = String(customPetPath).split("/")
    return parts[parts.length - 1] || ""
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
    if (hoveredHour >= 0 && hoveredHour < 24) {
      var hStr = (hoveredHour < 10 ? "0" : "") + hoveredHour + ":00"
      var hSec = (hourlyActiveSeconds && hoveredHour < hourlyActiveSeconds.length)
        ? Math.max(0, Number(hourlyActiveSeconds[hoveredHour]) || 0) : 0
      var hBrk = (hourlyBreaks && hoveredHour < hourlyBreaks.length)
        ? Math.max(0, Number(hourlyBreaks[hoveredHour]) || 0) : 0
      var line = hStr + " · " + Model.formatDurationHuman(hSec)
      if (hBrk > 0) line += " · " + strings.tn("usage.rested_count", hBrk).arg(Commons.I18n.formatNumber(hBrk))
      return line
    }
    var restedPart = strings.tn("usage.rested_count", completedToday).arg(Commons.I18n.formatNumber(completedToday))
    var streakText = Model.formatDurationHuman(longestStreakSeconds)
    var meta = restedPart + " · " + strings.t("usage.best_streak").arg(streakText)
    if (avg7dActiveSeconds > 0) {
      meta += " · " + strings.t("usage.avg_7d").arg(Model.formatDurationHuman(avg7dActiveSeconds))
    }
    return meta
  }

  function trackingSinceText() {
    if (!(root.trackingSinceMs > 0)) return ""
    var loc = Qt.locale(Commons.I18n.formatLocale)
    var hhmm = new Date(root.trackingSinceMs).toLocaleTimeString(loc, "HH:mm")
    return strings.t("usage.since").arg(hhmm)
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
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
          if (root.panelView === "today" && !root.inBreak && root.focusedRow >= 0) {
            root.focusedRow = Math.max(0, Math.min(2, root.focusedRow + dx))
            return
          }
          if (root.panelView === "settings" && root.focusedRow >= 0 && root.focusedRow <= 2) {
            root.focusedRow = Math.max(0, Math.min(2, root.focusedRow + dx))
            return
          }
          if (root.panelView === "settings" && root.focusedRow >= 3 && root.focusedRow <= 6) {
            root.focusedRow = Math.max(3, Math.min(6, root.focusedRow + dx))
            return
          }
          if (root.panelView === "settings" && root.focusedRow >= 7 && root.focusedRow <= 9) {
            root.focusedRow = Math.max(7, Math.min(9, root.focusedRow + dx))
            return
          }
          var nextView = dx > 0 ? "settings" : "today"
          if (root.panelView !== nextView) {
            root.panelView = nextView
            root.focusedRow = -1
            root.confirmClearUsage = false
            clearConfirmTimer.stop()
          }
          return
        }
        if (dy === 0) return
        if (root.panelView === "today") {
          var todayMax = root.inBreak ? 0 : 2
          if (root.focusedRow < 0) root.focusedRow = 0
          else root.focusedRow = Math.max(0, Math.min(todayMax, root.focusedRow + dy))
          return
        }
        var settingsMax = root.totalActiveSeconds > 0 ? 14 : 13
        if (root.focusedRow < 0) root.focusedRow = 0
        else root.focusedRow = Math.max(0, Math.min(settingsMax, root.focusedRow + dy))
      }
      onActivateRequested: {
        if (root.panelView === "today") {
          if (root.inBreak) {
            root.showBreakOverlay()
          } else if (root.focusedRow === 0) {
            root.triggerBreak("")
          } else if (root.focusedRow === 1) {
            root.triggerBreak(Model.BREAK_KINDS.LONG)
          } else if (root.focusedRow === 2) {
            root.resetWork()
          }
          return
        }
        if (root.focusedRow >= 0 && root.focusedRow <= 2) {
          root.setPreset(root.presetIds[root.focusedRow])
        } else if (root.focusedRow >= 3 && root.focusedRow <= 6) {
          root.setPetPreset(root.petIds[root.focusedRow - 3])
        } else if (root.focusedRow >= 7 && root.focusedRow <= 9) {
          root.setLanguage(root.languageIds[root.focusedRow - 7])
        } else if (root.focusedRow === 10) {
          root.toggleStrict()
        } else if (root.focusedRow === 11) {
          root.toggleSmartPause()
        } else if (root.focusedRow === 12) {
          root.toggleSound()
        } else if (root.focusedRow === 13) {
          root.toggleUsageTracking()
        } else if (root.focusedRow === 14 && root.totalActiveSeconds > 0) {
          root.handleClearUsageClick()
        }
      }
      onTextKey: function(t) {
        if (t === "s" || t === "S") {
          root.panelView = root.panelView === "today" ? "settings" : "today"
          root.focusedRow = -1
          root.confirmClearUsage = false
          clearConfirmTimer.stop()
        } else if (t === "r" || t === "R") {
          if (root.inBreak) root.showBreakOverlay()
          else root.triggerBreak("")
        } else if ((t === "p" || t === "P") && !root.inBreak) {
          root.toggleStandby()
        } else if (t === "1") {
          root.setPreset("20-20-20")
        } else if (t === "2") {
          root.setPreset("stretchly")
        } else if (t === "3") {
          root.setPreset("deep50")
        }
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
          spacing: Style.space(10)

          // ---------- Compact Header Bar: Pausey + Minimal 2-Pill Mode Toggle ----------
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

            ButtonGroup {
              id: viewSwitcher
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              focusable: false
              spacing: Style.space(4)
              foreground: root.foreground
              background: Commons.Color.popups.background
              accent: root.accent
              fontFamily: root.fontFamily
              fontSize: Style.font.caption
              value: root.panelView
              options: [
                { value: "today", label: strings.t("view.today") },
                { value: "settings", label: strings.t("view.settings"), icon: "󰒓" }
              ]
              onChanged: function(selected) {
                root.panelView = selected
                root.focusedRow = -1
                root.confirmClearUsage = false
                clearConfirmTimer.stop()
              }
            }
          }

          // ==================== VIEW 1: TODAY (CALM & DIGITAL WELLBEING) ====================
          Column {
            visible: root.panelView === "today"
            width: parent.width
            spacing: Style.space(10)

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
                  color: root.isPausedBreak ? root.urgent : root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.title
                  font.bold: true
                  elide: Text.ElideRight
                }

                PlainText {
                  width: parent.width
                  text: root.heroMeta()
                  color: root.statusTone
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.caption
                  font.bold: true
                  font.letterSpacing: 1.1
                  elide: Text.ElideRight
                }

                PlainText {
                  width: parent.width
                  text: root.companionLine()
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                  wrapMode: Text.WordWrap
                  maximumLineCount: 2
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
                  implicitWidth: countdownLabel.implicitWidth + Style.space(12)
                  implicitHeight: Style.space(28)
                  radius: Style.cornerRadius
                  color: Style.normalFillFor(root.foreground, root.accent)
                  borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

                  PlainText {
                    id: countdownLabel
                    anchors.centerIn: parent
                    text: Model.formatMMSS(root.inBreak ? root.breakRemainingSeconds : root.workRemainingSeconds)
                    color: root.isPausedBreak ? root.urgent : root.foreground
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.body
                    font.bold: true
                  }
                }

                PanelActionButton {
                  visible: !root.inBreak
                  anchors.verticalCenter: parent.verticalCenter
                  size: Style.space(28)
                  bordered: true
                  iconText: root.standby ? "󰐊" : "󰏤"
                  tooltipText: (root.standby ? strings.t("action.resume") : strings.t("action.pause")) + " (P)"
                  foreground: root.foreground
                  hoverColor: root.accent
                  fontFamily: root.fontFamily
                  onClicked: root.toggleStandby()
                }
              }
            }

            // ---------- 8px Rounded Progress Track + Cycle Milestone Dots ----------
            Column {
              width: parent.width
              spacing: Style.space(5)

              Rectangle {
                width: parent.width
                height: Style.space(8)
                radius: Style.cornerRadius > 0 ? height / 2 : 0
                color: root.trackColor

                Rectangle {
                  height: parent.height
                  width: root.progressFraction > 0 ? Math.max(height, Math.round(parent.width * root.progressFraction)) : 0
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
                visible: root.microsPerLong > 0
                width: parent.width
                implicitHeight: Math.max(milestoneDots.implicitHeight, milestoneLabel.implicitHeight)

                Row {
                  id: milestoneDots
                  anchors.left: parent.left
                  anchors.verticalCenter: parent.verticalCenter
                  spacing: Style.space(5)

                  Repeater {
                    model: root.microsPerLong + 1
                    Rectangle {
                      required property int index
                      readonly property bool isLongSlot: index === root.microsPerLong
                      readonly property bool isCurrent: (root.inBreak ? root.breakKind : root.upcomingKind) === Model.BREAK_KINDS.LONG
                        ? isLongSlot
                        : (index === root.microBreaksSinceLong)
                      readonly property bool isDone: (root.inBreak ? root.breakKind : root.upcomingKind) !== Model.BREAK_KINDS.LONG
                        && index < root.microBreaksSinceLong

                      width: isLongSlot ? Style.space(16) : Style.space(6)
                      height: Style.space(6)
                      radius: height / 2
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

            // ---------- Compact CTA Row ----------
            Row {
              visible: !root.inBreak
              width: parent.width
              spacing: Style.space(6)

              Button {
                id: restNowBtn
                width: parent.width - longBreakBtn.implicitWidth - resetBtn.width - parent.spacing * 2
                bordered: true
                selected: true
                hasCursor: root.panelView === "today" && root.focusedRow === 0
                iconText: "󰈈"
                text: strings.t("action.take_break")
                tooltipText: strings.t("action.take_break") + " (R)"
                foreground: root.foreground
                background: Commons.Color.popups.background
                accent: root.accent
                fontFamily: root.fontFamily
                onClicked: root.triggerBreak("")
              }

              Button {
                id: longBreakBtn
                bordered: true
                hasCursor: root.panelView === "today" && root.focusedRow === 1
                text: strings.t("action.long_break")
                foreground: root.foreground
                background: Commons.Color.popups.background
                accent: root.accent
                fontFamily: root.fontFamily
                onClicked: root.triggerBreak(Model.BREAK_KINDS.LONG)
              }

              PanelActionButton {
                id: resetBtn
                anchors.verticalCenter: parent.verticalCenter
                size: restNowBtn.implicitHeight
                bordered: true
                hasCursor: root.panelView === "today" && root.focusedRow === 2
                iconText: "󰑐"
                tooltipText: strings.t("action.reset")
                foreground: root.foreground
                hoverColor: root.accent
                fontFamily: root.fontFamily
                onClicked: root.resetWork()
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
              background: Commons.Color.popups.background
              accent: root.accent
              fontFamily: root.fontFamily
              onClicked: root.showBreakOverlay()
            }

            PanelSeparator { foreground: root.foreground }

            // ---------- Screen Time Timeline Card (24-Hour Screen Time Chart) ----------
            BorderSurface {
              width: parent.width
              implicitHeight: screenTimeCol.implicitHeight + Style.space(18)
              radius: Style.cornerRadius
              color: Style.normalFillFor(root.foreground, root.accent)
              borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

              Column {
                id: screenTimeCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.margins: Style.space(10)
                spacing: Style.space(8)

                Item {
                  width: parent.width
                  implicitHeight: Math.max(screenTimeHeading.implicitHeight, screenTimeTotalCol.implicitHeight)

                  Column {
                    id: screenTimeHeading
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Style.space(1)

                    PanelSectionHeader {
                      text: strings.t("section.screen_time").toUpperCase()
                      foreground: root.foreground
                      fontFamily: root.fontFamily
                    }

                    PlainText {
                      visible: root.usageTrackingEnabled
                      text: root.screenTimeMeta()
                      color: root.muted
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }
                  }

                  Column {
                    id: screenTimeTotalCol
                    visible: root.usageTrackingEnabled
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: Style.space(1)

                    PlainText {
                      anchors.right: parent.right
                      text: Model.formatDurationHuman(root.totalActiveSeconds)
                      color: root.foreground
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.title
                      font.bold: true
                    }

                    PlainText {
                      visible: root.trackingSinceMs > 0
                      anchors.right: parent.right
                      text: root.trackingSinceText()
                      color: root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }
                  }
                }

                // 24-hour vertical bar chart + break dots + axis
                Column {
                  visible: root.usageTrackingEnabled
                  width: parent.width
                  spacing: Style.space(4)

                  Row {
                    id: hourlyBarsRow
                    width: parent.width
                    height: Style.space(52)
                    spacing: Style.space(3)
                    readonly property real colWidth: Math.max(3, (width - spacing * 23) / 24)

                    Repeater {
                      model: 24

                      Item {
                        required property int index
                        readonly property int sec: (root.hourlyActiveSeconds && index < root.hourlyActiveSeconds.length)
                          ? Math.max(0, Number(root.hourlyActiveSeconds[index]) || 0) : 0
                        readonly property int brk: (root.hourlyBreaks && index < root.hourlyBreaks.length)
                          ? Math.max(0, Number(root.hourlyBreaks[index]) || 0) : 0
                        readonly property bool isCurrentHour: index === root.currentHour
                        readonly property bool isHovered: root.hoveredHour === index
                        readonly property real frac: Math.min(1, sec / Math.max(1800, root.maxHourlySeconds))

                        width: hourlyBarsRow.colWidth
                        height: hourlyBarsRow.height

                        // Tiny crisp break completion dot above the hour bar
                        Rectangle {
                          visible: brk > 0
                          anchors.horizontalCenter: parent.horizontalCenter
                          anchors.top: parent.top
                          width: Style.space(4)
                          height: Style.space(4)
                          radius: width / 2
                          color: (isCurrentHour || isHovered) ? root.foreground : root.accent
                        }

                        // Vertical activity bar
                        Rectangle {
                          anchors.horizontalCenter: parent.horizontalCenter
                          anchors.bottom: parent.bottom
                          width: parent.width
                          height: sec > 0
                            ? Math.max(Style.space(4), Math.round((parent.height - Style.space(8)) * frac))
                            : Style.space(2)
                          radius: Math.min(Math.round(width / 2), Style.space(2))
                          color: isHovered
                            ? root.foreground
                            : (sec > 0
                                ? (isCurrentHour ? root.accent : Util.alpha(root.accent, 0.56))
                                : Util.alpha(root.foreground, 0.14))
                        }

                        MouseArea {
                          anchors.fill: parent
                          hoverEnabled: true
                          acceptedButtons: Qt.NoButton
                          onEntered: root.hoveredHour = index
                          onExited: if (root.hoveredHour === index) root.hoveredHour = -1
                        }
                      }
                    }
                  }

                  Item {
                    width: parent.width
                    implicitHeight: axisZero.implicitHeight

                    PlainText {
                      id: axisZero
                      anchors.left: parent.left
                      text: "00"
                      color: root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }

                    PlainText {
                      x: Math.round(parent.width * 0.25 - width / 2)
                      text: "06"
                      color: root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }

                    PlainText {
                      anchors.horizontalCenter: parent.horizontalCenter
                      text: "12"
                      color: root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }

                    PlainText {
                      x: Math.round(parent.width * 0.75 - width / 2)
                      text: "18"
                      color: root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                    }

                    PlainText {
                      anchors.right: parent.right
                      text: "23"
                      color: root.currentHour === 23 ? root.accent : root.subtle
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                      font.bold: root.currentHour === 23
                    }
                  }
                }

                PlainText {
                  visible: !root.usageTrackingEnabled
                  width: parent.width
                  wrapMode: Text.WordWrap
                  text: strings.t("usage.disabled_hint")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                }
              }
            }

            // ---------- Top Apps Card (Privacy-First Digital Wellbeing) ----------
            BorderSurface {
              width: parent.width
              implicitHeight: topAppsCol.implicitHeight + Style.space(18)
              radius: Style.cornerRadius
              color: Style.normalFillFor(root.foreground, root.accent)
              borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

              Column {
                id: topAppsCol
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.margins: Style.space(10)
                spacing: Style.space(8)

                Item {
                  width: parent.width
                  implicitHeight: Math.max(topAppsHeading.implicitHeight, localOnlyBadge.implicitHeight)

                  PanelSectionHeader {
                    id: topAppsHeading
                    anchors.left: parent.left
                    anchors.verticalCenter: parent.verticalCenter
                    text: strings.t("section.top_apps").toUpperCase()
                    foreground: root.foreground
                    fontFamily: root.fontFamily
                  }

                  PlainText {
                    id: localOnlyBadge
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    text: strings.t("usage.local_only")
                    color: root.subtle
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.caption
                  }
                }

                Column {
                  visible: root.usageTrackingEnabled && root.totalActiveSeconds > 0 && root.topApps.length > 0
                  width: parent.width
                  spacing: Style.space(7)

                  Repeater {
                    model: root.topApps

                    Column {
                      required property var modelData
                      required property int index
                      width: parent.width
                      spacing: Style.space(3)

                      Item {
                        width: parent.width
                        implicitHeight: Math.max(Style.space(16), appNameText.implicitHeight, appDurText.implicitHeight)

                        Image {
                          id: appIconImg
                          visible: modelData.appId !== "other" && String(modelData.iconSource || "") !== "" && status !== Image.Error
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
                            + Commons.I18n.formatNumber(Math.round((Number(modelData.pct !== undefined ? modelData.pct : modelData.share) || 0) * 100)) + "%"
                          color: index === 0 ? root.foreground : root.muted
                          font.family: root.fontFamily
                          font.pixelSize: Style.font.bodySmall
                          font.bold: index === 0
                        }
                      }

                      Rectangle {
                        width: parent.width
                        height: Style.space(3)
                        radius: height / 2
                        color: root.trackColor

                        Rectangle {
                          height: parent.height
                          width: Math.max(height, Math.round(parent.width * (Number(modelData.share) || 0)))
                          radius: parent.radius
                          color: index === 0 ? root.accent : Util.alpha(root.accent, 0.58)
                        }
                      }
                    }
                  }
                }

                PlainText {
                  visible: root.usageTrackingEnabled && (root.totalActiveSeconds <= 0 || root.topApps.length === 0)
                  width: parent.width
                  wrapMode: Text.WordWrap
                  text: strings.t("usage.empty_hint")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                }

                PlainText {
                  visible: !root.usageTrackingEnabled
                  width: parent.width
                  wrapMode: Text.WordWrap
                  text: strings.t("usage.disabled_apps_hint")
                  color: root.muted
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.bodySmall
                }
              }
            }
          }

          // ==================== VIEW 2: SETTINGS (RHYTHM, GUARDIAN, BEHAVIOR) ====================
          Column {
            visible: root.panelView === "settings"
            width: parent.width
            spacing: Style.space(10)

            // ---------- Rhythm Presets (3-up BorderSurface tiles) ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              PanelSectionHeader {
                text: strings.t("section.rhythm").toUpperCase()
                foreground: root.foreground
                fontFamily: root.fontFamily
              }

              Row {
                width: parent.width
                spacing: Style.space(8)
                readonly property int tileW: Math.floor((width - spacing * 2) / 3)

                PresetTile {
                  width: parent.tileW
                  title: strings.t("preset.20_20_20")
                  timing: "20m · 20s"
                  selected: root.preset === "20-20-20"
                  hasCursor: root.panelView === "settings" && root.focusedRow === 0
                  onClicked: root.setPreset("20-20-20")
                }

                PresetTile {
                  width: parent.tileW
                  title: strings.t("preset.stretchly")
                  timing: "10m · 20s"
                  selected: root.preset === "stretchly"
                  hasCursor: root.panelView === "settings" && root.focusedRow === 1
                  onClicked: root.setPreset("stretchly")
                }

                PresetTile {
                  width: Math.max(0, parent.width - parent.tileW * 2 - parent.spacing * 2)
                  title: strings.t("preset.deep50")
                  timing: "50m · 30s"
                  selected: root.preset === "deep50"
                  hasCursor: root.panelView === "settings" && root.focusedRow === 2
                  onClicked: root.setPreset("deep50")
                }
              }
            }

            // ---------- Guardian Picker (ButtonGroup + Custom Pet Hint) ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              PanelSectionHeader {
                text: strings.t("section.guardian").toUpperCase()
                foreground: root.foreground
                fontFamily: root.fontFamily
              }

              ButtonGroup {
                width: parent.width
                focusable: false
                cursorIndex: (root.panelView === "settings" && root.focusedRow >= 3 && root.focusedRow <= 6)
                  ? (root.focusedRow - 3) : -1
                spacing: Style.space(6)
                foreground: root.foreground
                background: Commons.Color.popups.background
                accent: root.accent
                fontFamily: root.fontFamily
                fontSize: Style.font.bodySmall
                value: root.petPreset
                options: [
                  { value: "cat", label: strings.t("pet.cat"), icon: "󰄛" },
                  { value: "corgi", label: strings.t("pet.corgi"), icon: "󰏩" },
                  { value: "minimal", label: strings.t("pet.minimal"), icon: "󰔟" },
                  { value: "custom", label: strings.t("pet.custom"), icon: "󰉏" }
                ]
                onChanged: function(selected) { root.setPetPreset(selected) }
              }

              BorderSurface {
                visible: root.petPreset === "custom"
                width: parent.width
                implicitHeight: Style.space(30)
                radius: Style.cornerRadius
                color: Style.normalFillFor(root.foreground, root.accent)
                borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

                Item {
                  anchors.fill: parent
                  anchors.leftMargin: Style.space(8)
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
                      size: Style.space(22)
                      iconText: "󰉋"
                      tooltipText: strings.t("pet.open_folder")
                      foreground: root.foreground
                      hoverColor: root.accent
                      fontFamily: root.fontFamily
                      onClicked: root.openCustomPetFolder()
                    }

                    PanelActionButton {
                      size: Style.space(22)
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
            }

            // ---------- Language Switcher (Auto | English | 中文) ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              PanelSectionHeader {
                text: strings.t("section.language").toUpperCase()
                foreground: root.foreground
                fontFamily: root.fontFamily
              }

              ButtonGroup {
                width: parent.width
                focusable: false
                cursorIndex: (root.panelView === "settings" && root.focusedRow >= 7 && root.focusedRow <= 9)
                  ? (root.focusedRow - 7) : -1
                spacing: Style.space(6)
                foreground: root.foreground
                background: Commons.Color.popups.background
                accent: root.accent
                fontFamily: root.fontFamily
                fontSize: Style.font.bodySmall
                value: root.language
                options: [
                  { value: "auto", label: strings.t("lang.auto") },
                  { value: "en", label: strings.t("lang.en") },
                  { value: "zh-CN", label: strings.t("lang.zh") }
                ]
                onChanged: function(selected) { root.setLanguage(selected) }
              }
            }

            // ---------- Behavior Switches Card ----------
            Column {
              width: parent.width
              spacing: Style.space(6)

              PanelSectionHeader {
                id: behaviorHeader
                text: strings.t("section.behavior").toUpperCase()
                foreground: root.foreground
                fontFamily: root.fontFamily
              }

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
                    hasCursor: root.panelView === "settings" && root.focusedRow === 10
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
                    hasCursor: root.panelView === "settings" && root.focusedRow === 11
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
                    hasCursor: root.panelView === "settings" && root.focusedRow === 12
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
                    title: strings.t("toggle.usage_title")
                    subtitle: strings.t("toggle.usage_desc")
                    checked: root.usageTrackingEnabled
                    hasCursor: root.panelView === "settings" && root.focusedRow === 13
                    onToggled: root.toggleUsageTracking()
                  }

                  PanelSeparator {
                    visible: root.totalActiveSeconds > 0
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.leftMargin: Style.space(10)
                    anchors.rightMargin: Style.space(10)
                    foreground: root.foreground
                  }

                  Item {
                    visible: root.totalActiveSeconds > 0
                    width: parent.width
                    implicitHeight: Style.space(38)

                    PlainText {
                      anchors.left: parent.left
                      anchors.leftMargin: Style.space(10)
                      anchors.right: clearUsageBtn.left
                      anchors.rightMargin: Style.space(8)
                      anchors.verticalCenter: parent.verticalCenter
                      text: strings.t("section.screen_time") + " · " + Model.formatDurationHuman(root.totalActiveSeconds)
                      color: root.muted
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                      elide: Text.ElideRight
                    }

                    Button {
                      id: clearUsageBtn
                      anchors.right: parent.right
                      anchors.rightMargin: Style.space(10)
                      anchors.verticalCenter: parent.verticalCenter
                      bordered: true
                      selected: root.confirmClearUsage
                      hasCursor: root.panelView === "settings" && root.focusedRow === 14
                      horizontalPadding: Style.space(8)
                      verticalPadding: Style.space(3)
                      fontSize: Style.font.caption
                      text: root.confirmClearUsage ? strings.t("action.confirm_clear_usage") : strings.t("action.clear_usage")
                      foreground: root.confirmClearUsage ? root.urgent : root.foreground
                      background: Commons.Color.popups.background
                      accent: root.urgent
                      fontFamily: root.fontFamily
                      onClicked: root.handleClearUsageClick()
                    }
                  }
                }
              }
            }

            // ---------- Compact Daily Rhythm StatTile Footer ----------
            Row {
              width: parent.width
              spacing: Style.space(8)
              readonly property int tileW: Math.floor((width - spacing * 2) / 3)

              StatTile {
                width: parent.tileW
                title: strings.t("stat.rested").toUpperCase()
                value: Commons.I18n.formatNumber(root.completedToday)
                detail: strings.t("stat.breaks_today")
              }

              StatTile {
                width: parent.tileW
                title: strings.t("stat.cycle").toUpperCase()
                value: root.cycleLabel()
                detail: root.upcomingKind === Model.BREAK_KINDS.LONG ? strings.t("stat.long_next") : strings.t("stat.until_long")
              }

              StatTile {
                width: Math.max(0, parent.width - parent.tileW * 2 - parent.spacing * 2)
                title: strings.t("stat.shoos_left").toUpperCase()
                value: Commons.I18n.formatNumber(root.bypassesLeft) + " / " + Commons.I18n.formatNumber(root.maxBypasses)
                detail: strings.t("stat.emergency")
              }
            }
          }

          // ---------- Quiet 1-line Keyboard Shortcut Footer ----------
          PlainText {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: strings.t("panel.shortcut_hint")
            color: root.subtle
            font.family: root.fontFamily
            font.pixelSize: Style.font.caption
          }
        }
      }
    }
  }

  component PresetTile: BorderSurface {
    id: presetTile
    property string title: ""
    property string timing: ""
    property bool selected: false
    property bool hasCursor: false
    signal clicked()

    implicitHeight: Style.space(50)
    radius: Style.cornerRadius
    color: presetMouse.pressed
      ? Style.pressedFillFor(root.foreground, root.accent)
      : (selected
          ? Style.selectedFillFor(root.foreground, root.accent)
          : ((presetMouse.containsMouse || hasCursor) ? Style.hoverFillFor(root.foreground, root.accent) : Style.normalFillFor(root.foreground, root.accent)))
    borderSpec: selected
      ? Border.flat(Util.alpha(root.accent, 0.8), Math.max(1, Style.normalBorderWidth))
      : Border.controlSpec((presetMouse.containsMouse || hasCursor) ? "hover-cursor" : "normal", root.foreground, root.accent)

    Behavior on color { ColorAnimation { duration: Style.duration(120) } }
    scale: (Style.reduceMotion || !presetMouse.pressed) ? 1.0 : 0.97
    Behavior on scale {
      NumberAnimation {
        duration: Style.duration(100)
        easing.type: Easing.OutCubic
      }
    }

    Column {
      anchors.centerIn: parent
      width: parent.width - Style.space(12)
      spacing: Style.space(2)

      PlainText {
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        text: presetTile.title
        color: presetTile.selected ? Style.selectedStateColor(root.foreground, root.accent) : root.foreground
        font.family: root.fontFamily
        font.pixelSize: Style.font.bodySmall
        font.bold: true
        elide: Text.ElideRight
      }

      PlainText {
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        text: presetTile.timing
        color: presetTile.selected ? Util.alpha(root.accent, 0.95) : root.muted
        font.family: root.fontFamily
        font.pixelSize: Style.font.caption
        elide: Text.ElideRight
      }
    }

    MouseArea {
      id: presetMouse
      anchors.fill: parent
      hoverEnabled: true
      cursorShape: Qt.PointingHandCursor
      onClicked: presetTile.clicked()
    }
  }

  component SwitchRow: Item {
    id: srow
    property string title: ""
    property string subtitle: ""
    property bool checked: false
    property bool hasCursor: false
    signal toggled()

    width: parent ? parent.width : 0
    implicitHeight: rowLabels.implicitHeight + Style.space(12)
    scale: (Style.reduceMotion || !rowMouse.pressed) ? 1.0 : 0.97
    Behavior on scale {
      NumberAnimation {
        duration: Style.duration(100)
        easing.type: Easing.OutCubic
      }
    }

    Rectangle {
      anchors.fill: parent
      anchors.margins: Style.space(2)
      radius: Style.cornerRadius
      color: (rowMouse.containsMouse || srow.hasCursor) ? Style.hoverFillFor(root.foreground, root.accent) : "transparent"
    }

    Column {
      id: rowLabels
      anchors.left: parent.left
      anchors.leftMargin: Style.space(10)
      anchors.right: rowSwitch.left
      anchors.rightMargin: Style.space(8)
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

    MouseArea {
      id: rowMouse
      anchors.fill: parent
      hoverEnabled: true
      cursorShape: Qt.PointingHandCursor
      onClicked: srow.toggled()
    }

    ToggleSwitch {
      id: rowSwitch
      anchors.right: parent.right
      anchors.rightMargin: Style.space(10)
      anchors.verticalCenter: parent.verticalCenter
      trackHeight: Style.space(18)
      interactive: true
      cursorRing: false
      checked: srow.checked
      foreground: root.foreground
      accent: root.accent
      onToggled: srow.toggled()
    }
  }

  component StatTile: BorderSurface {
    id: tile
    property string title: ""
    property string value: "—"
    property string detail: ""

    implicitHeight: Style.space(58)
    radius: Style.cornerRadius
    color: Style.normalFillFor(root.foreground, root.accent)
    borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

    Column {
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      anchors.margins: Style.space(9)
      spacing: Style.space(1)

      PlainText {
        width: parent.width
        text: tile.title
        color: root.muted
        font.family: root.fontFamily
        font.pixelSize: Style.font.caption
        font.bold: true
        font.letterSpacing: 1.0
        elide: Text.ElideRight
      }

      PlainText {
        width: parent.width
        text: tile.value
        color: root.foreground
        font.family: root.fontFamily
        font.pixelSize: Style.font.subtitle
        font.bold: true
        elide: Text.ElideRight
      }

      PlainText {
        width: parent.width
        text: tile.detail
        color: root.subtle
        font.family: root.fontFamily
        font.pixelSize: Style.font.caption
        elide: Text.ElideRight
      }
    }
  }
}
