import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model
import "PauseyStore.js" as Store

// Bar pill widget for Pausey and host for the lazy KeyboardPanel.
BarWidget {
  id: root
  moduleName: "io.github.lizliz404.pausey"
  implicitWidth: root.iconOnly ? iconButton.implicitWidth : button.implicitWidth
  implicitHeight: root.iconOnly ? iconButton.implicitHeight : button.implicitHeight

  readonly property bool isPreview: root.bar === null || root.moduleName === "preview"
  // Writable so host loaders injecting `item.service` never throw a read-only assignment TypeError.
  property var service: !isPreview
    ? ((bar && bar.shell ? bar.shell.serviceFor("io.github.lizliz404.pausey") : null) || Store.get())
    : null

  readonly property string barMode: String(setting("barMode", "Timer"))
  readonly property bool iconOnly: barMode === "Icon"

  // Writable preview overrides (used by `omarchy agent look plugin --set ...` when Service is absent).
  property string phase: Model.PHASES.WORKING
  property bool standby: false
  property bool userIdle: false
  property string upcomingKind: Model.BREAK_KINDS.MICRO
  property int workedSeconds: 240
  property int workSeconds: 20 * 60
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  property string deferReason: ""

  // Direct reactive bindings to Service.qml's published properties (no manual state mirror).
  readonly property string livePhase: (!isPreview && service) ? service.phase : phase
  readonly property bool liveStandby: (!isPreview && service) ? service.standby : standby
  readonly property bool liveUserIdle: (!isPreview && service) ? service.userIdle : userIdle
  readonly property string liveUpcomingKind: (!isPreview && service) ? service.upcomingKind : upcomingKind
  readonly property int liveWorkedSeconds: (!isPreview && service) ? service.workedSeconds : workedSeconds
  readonly property int liveWorkSeconds: (!isPreview && service) ? service.workSeconds : workSeconds
  readonly property int liveBreakCountedSeconds: (!isPreview && service) ? service.breakCountedSeconds : breakCountedSeconds
  readonly property int liveBreakDurationSeconds: (!isPreview && service) ? service.breakDurationSeconds : breakDurationSeconds
  readonly property string liveDeferReason: (!isPreview && service) ? service.deferReason : deferReason

  readonly property bool inBreak: Model.isBreakPhase(livePhase)
  readonly property bool isPausedBreak: livePhase === Model.PHASES.BREAK_PAUSED
  readonly property bool isDeferred: !inBreak && !liveStandby && !liveUserIdle && workRemainingSeconds === 0 && liveDeferReason !== ""
  readonly property int workRemainingSeconds: Math.max(0, liveWorkSeconds - liveWorkedSeconds)
  readonly property int breakRemainingSeconds: Math.max(0, liveBreakDurationSeconds - liveBreakCountedSeconds)
  readonly property real progressFraction: inBreak
    ? (liveBreakDurationSeconds > 0 ? Math.min(1, liveBreakCountedSeconds / liveBreakDurationSeconds) : 0)
    : (liveWorkSeconds > 0 ? Math.min(1, liveWorkedSeconds / liveWorkSeconds) : 0)

  // ---- Panel forwarding contract (lazy-loaded on first open to save per-monitor RAM) ----
  property var panelItem: null
  property bool panelRequested: false
  property string pendingPanelAction: ""
  readonly property bool opened: panelItem ? panelItem.opened === true : false
  readonly property bool popoutSwitchClosing: panelItem ? panelItem.popoutSwitchClosing === true : false
  readonly property real openPanelIndicatorWidth: root.iconOnly ? -1 : timerContentRow.width

  function ensureService() {
    if (root.isPreview || root.service) return root.service
    var s = (root.bar && root.bar.shell && typeof root.bar.shell.serviceFor === "function")
      ? root.bar.shell.serviceFor("io.github.lizliz404.pausey") : null
    if (!s) s = Store.get()
    if (s) root.service = s
    return root.service
  }

  function open() {
    ensureService()
    if (!panelLoader.item) {
      pendingPanelAction = "open"
      panelRequested = true
      return
    }
    injectPanel()
    if (panelItem) panelItem.open()
  }
  function close() {
    pendingPanelAction = ""
    if (panelItem) panelItem.close()
  }
  function togglePanel() {
    ensureService()
    if (!panelLoader.item) {
      pendingPanelAction = "toggle"
      panelRequested = true
      return
    }
    injectPanel()
    if (panelItem) panelItem.toggle()
  }
  function closeForPopoutSwitch() { if (panelItem) panelItem.closeForPopoutSwitch() }

  function injectPanel() {
    var target = panelLoader.item
    if (!target) return
    panelItem = target
    if ("bar" in target) target.bar = root.bar
    if ("settings" in target) target.settings = root.settings
    if ("anchorItem" in target) target.anchorItem = root.iconOnly ? iconButton : button
    if ("hostWidget" in target) target.hostWidget = root
    if ("service" in target) target.service = root.service
  }

  onBarChanged: { injectPanel(); syncLock() }
  onSettingsChanged: injectPanel()
  onIconOnlyChanged: injectPanel()
  // The installed widget receives lock state on the bar facade, unlike the service.
  readonly property bool barLocked: !!(bar && bar.sessionLocked)
  function syncLock() {
    if (!isPreview && service && typeof service.setBarLocked === "function") service.setBarLocked(barLocked)
  }
  onBarLockedChanged: syncLock()
  onServiceChanged: { injectPanel(); syncLock() }

  PauseyI18n {
    id: strings
    localeOverride: (!root.isPreview && root.service) ? root.service.language : "auto"
  }

  function deferLabel(code) {
    if (code === Model.DEFER_REASONS.POST_CALL_GRACE) return strings.t("defer.grace")
    if (code === Model.DEFER_REASONS.IN_CALL) return strings.t("defer.call")
    if (code === Model.DEFER_REASONS.DND) return strings.t("defer.dnd")
    if (code === Model.DEFER_REASONS.PASSIVE) return strings.t("defer.passive")
    if (code === Model.DEFER_REASONS.FULLSCREEN) return strings.t("defer.fullscreen")
    if (code === Model.DEFER_REASONS.TYPING_GRACE) return strings.t("defer.typing")
    return ""
  }

  function barText() {
    if (root.vertical) return ""
    if (root.inBreak) return Model.formatCompactDuration(root.breakRemainingSeconds)
    return root.isDeferred || root.liveStandby ? "…" : Model.formatCompactDuration(root.workRemainingSeconds)
  }

  readonly property color barActiveTone: root.isPausedBreak
    ? Commons.Color.urgent
    : Commons.Color.accent
  // The host only pushes `underFullscreen` into widgets that opt in; a plugin
  // bar api has no such property, so reading it there was always false and the
  // mark kept animating behind fullscreen video.
  readonly property bool acceptsUnderFullscreen: true
  readonly property bool markActive: !root.underFullscreen

  readonly property color timerInkColor: {
    var baseFg = root.bar ? root.bar.barForeground : Commons.Color.foreground
    var activeOn = (root.livePhase === Model.PHASES.WARNING && !root.isDeferred && !root.liveUserIdle) || root.inBreak
    return activeOn ? root.barActiveTone : baseFg
  }

  readonly property string markMood: (!isPreview && service)
    ? service.markMood
    : (inBreak
        ? "break"
        : (liveStandby
            ? "standby"
            : ((isDeferred || liveUserIdle)
                ? "deferred"
                : (livePhase === Model.PHASES.WARNING ? "warning" : "working"))))

  function barTooltip() {
    var raw = ""
    if (root.liveStandby && !root.inBreak) raw = strings.t("tooltip.standby")
    else if (root.isPausedBreak) raw = strings.t("tooltip.break_paused")
    else if (root.inBreak) raw = strings.t("tooltip.break_active").arg(Model.formatMMSS(root.breakRemainingSeconds))
    else if (root.liveUserIdle) raw = strings.t("tooltip.idle").arg(Model.formatCompactDuration(root.workRemainingSeconds))
    else if (root.isDeferred) raw = strings.t("tooltip.deferred_time").arg(deferLabel(root.liveDeferReason))
    else {
      raw = (root.liveUpcomingKind === Model.BREAK_KINDS.LONG
        ? strings.t("tooltip.next_long")
        : strings.t("tooltip.next_micro")).arg(Model.formatCompactDuration(root.workRemainingSeconds))
    }
    return Model.sanitizeText(raw, 180)
  }

  function handleBarPress(mouseButton) {
    if (mouseButton === Qt.LeftButton) {
      root.togglePanel()
    } else if (mouseButton === Qt.RightButton && !root.inBreak) {
      if (root.service) root.service.toggleStandby()
    } else if (mouseButton === Qt.MiddleButton && !root.inBreak) {
      if (root.service) root.service.triggerBreakNow("")
    }
  }

  Loader {
    id: panelLoader
    active: !root.isPreview && root.panelRequested
    asynchronous: false
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      var act = root.pendingPanelAction
      root.pendingPanelAction = ""
      if (act === "open" && root.panelItem) root.panelItem.open()
      else if (act === "toggle" && root.panelItem) root.panelItem.toggle()
    }
  }

  // Plugin bar widgets receive a host facade with no `screen` and no
  // `isPrimaryScreen`; the old check always fell through to `true` and every
  // monitor answered an IPC open at once. Resolve our own window's screen and
  // compare it with Hyprland's focused monitor.
  function isTargetBarForIpc() {
    if (!root.bar) return false
    var win = root.QsWindow ? root.QsWindow.window : null
    var ownScreen = (win && win.screen && win.screen.name) ? String(win.screen.name) : ""
    var mon = Hyprland.focusedMonitor
    var focused = (mon && mon.name) ? String(mon.name) : ""
    if (!ownScreen || !focused) return true
    return ownScreen === focused
  }

  Connections {
    target: root.service
    function onDismissBarPanels() {
      if (root.opened) root.close()
    }
    function onOpenBarPanel() {
      if (root.isTargetBarForIpc()) root.open()
    }
    function onCloseBarPanel() {
      if (root.opened) root.close()
    }
    function onToggleBarPanel() {
      if (root.opened) root.close()
      else if (root.isTargetBarForIpc()) root.togglePanel()
    }
  }

  Timer {
    id: serviceRetryTimer
    interval: 500
    repeat: true
    running: !root.isPreview && !root.service
    onTriggered: {
      if (root.ensureService()) root.injectPanel()
    }
  }

  Component.onCompleted: {
    if (!root.isPreview) root.ensureService()
  }

  TextMetrics {
    id: workSlotProbe
    font.family: root.bar ? root.bar.fontFamily : Style.font.family
    font.pixelSize: Style.font.body
    text: "88m"
  }

  TextMetrics {
    id: timerValueMetrics
    font.family: root.bar ? root.bar.fontFamily : Style.font.family
    font.pixelSize: Style.font.body
    text: root.barText()
  }

  FontMetrics {
    id: timerFontMetrics
    font.family: root.bar ? root.bar.fontFamily : Style.font.family
    font.pixelSize: Style.font.body
  }

  readonly property real timerLabelSlotWidth: root.vertical
    ? 0
    : Math.ceil(Math.max(workSlotProbe.width, timerValueMetrics.width))

  WidgetButton {
    id: button
    anchors.fill: parent
    visible: !root.iconOnly
    bar: root.bar
    text: root.barText()
    labelVisible: false
    hasVisualContent: true
    fixedWidth: root.vertical
      ? -1
      : Math.ceil(Style.bar.iconCanvas + Style.space(5) + root.timerLabelSlotWidth + Style.spaceReal(16))
    fixedHeight: root.vertical ? Style.bar.iconSlot : -1
    tooltipText: root.barTooltip()
    active: (root.livePhase === Model.PHASES.WARNING && !root.isDeferred && !root.liveUserIdle) || root.inBreak
    activeColor: root.barActiveTone
    dimmed: (root.liveStandby && !root.inBreak) || root.isDeferred || root.liveUserIdle
    onPressed: function(mouseButton) { root.handleBarPress(mouseButton) }

    Row {
      id: timerContentRow
      anchors.centerIn: parent
      spacing: Style.space(5)
      scale: button.pressScale

      Item {
        width: Style.bar.iconCanvas
        height: Style.bar.iconCanvas
        anchors.verticalCenter: parent.verticalCenter

        PauseyMark {
          id: barTimerMark
          anchors.centerIn: parent
          iconSize: Style.bar.iconSize
          color: root.timerInkColor
          mood: root.markMood
          active: root.markActive
        }
      }

      Item {
        visible: !root.vertical
        width: root.timerLabelSlotWidth
        height: Math.max(Style.bar.iconCanvas, timerText.implicitHeight)
        anchors.verticalCenter: parent.verticalCenter

        PlainText {
          id: timerText
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          anchors.verticalCenterOffset: (timerFontMetrics.descent - timerFontMetrics.ascent + timerFontMetrics.tightBoundingRect("0").height) / 2
          text: root.barText()
          color: root.timerInkColor
          font.family: button.fontFamily
          font.pixelSize: button.fontSize
          font.features: ({ "tnum": 1 })
          renderType: Text.NativeRendering
          horizontalAlignment: Text.AlignRight
        }
      }
    }
  }

  BarIconButton {
    id: iconButton
    anchors.fill: parent
    visible: root.iconOnly
    bar: root.bar
    tooltipText: root.barTooltip()
    active: (root.livePhase === Model.PHASES.WARNING && !root.isDeferred && !root.liveUserIdle) || root.inBreak
    activeColor: root.barActiveTone
    dimmed: (root.liveStandby && !root.inBreak) || root.isDeferred || root.liveUserIdle
    onPressed: function(mouseButton) { root.handleBarPress(mouseButton) }
    iconComponent: Component {
      PauseyMark {
        iconSize: Style.bar.iconSize
        color: iconButton.active && iconButton.useActiveColor ? iconButton.activeColor : iconButton.foreground
        mood: root.markMood
        active: root.markActive
      }
    }
  }

  // Subtle 2px bottom accent progress bar (hidden while panel open so openPanelIndicator stays crisp).
  Rectangle {
    visible: !root.vertical && !root.opened && !(root.liveStandby && !root.inBreak) && root.progressFraction > 0.01
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
    anchors.bottomMargin: Style.space(2)
    width: Math.max(Style.space(12), (root.iconOnly ? iconButton.width : button.width) - Style.space(14))
    height: Style.space(2)
    radius: Style.cornerRadius > 0 ? height / 2 : 0
    color: Util.alpha(root.bar ? root.bar.barForeground : Commons.Color.foreground, 0.14)
    z: 2

    Rectangle {
      height: parent.height
      width: Math.max(height, Math.round(parent.width * root.progressFraction))
      radius: parent.radius
      color: root.isPausedBreak
        ? Commons.Color.urgent
        : ((root.isDeferred || root.liveUserIdle) ? Commons.Color.warning : root.barActiveTone)
      opacity: 0.85

      Behavior on width {
        NumberAnimation {
          duration: Style.duration(200)
          easing.type: Easing.OutCubic
        }
      }
    }
  }
}
