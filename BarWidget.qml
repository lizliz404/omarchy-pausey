import QtQuick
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

  // Top-level reactive properties (synced live from Service, or set via `omarchy agent look plugin --set`).
  property string phase: Model.PHASES.WORKING
  property bool standby: false
  property bool userIdle: false
  property string breakKind: Model.BREAK_KINDS.MICRO
  property string upcomingKind: Model.BREAK_KINDS.MICRO
  property int microBreaksSinceLong: 0
  property int microsPerLong: 2
  property int workedSeconds: 240
  property int workSeconds: 20 * 60
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  property string pauseReason: ""
  property string deferReason: ""
  property string preset: "20-20-20"
  property bool strictMode: false
  property bool smartPauseEnabled: true
  property bool soundEnabled: true
  property string petPreset: "cat"
  property int completedToday: 0
  property int bypassesToday: 0
  property int maxBypasses: 2

  readonly property bool inBreak: Model.isBreakPhase(root.phase)
  readonly property bool isPausedBreak: root.phase === Model.PHASES.BREAK_PAUSED
  readonly property bool isDeferred: !root.inBreak && !root.standby && !root.userIdle && root.deferReason !== ""
  readonly property int workRemainingSeconds: Math.max(0, root.workSeconds - root.workedSeconds)
  readonly property int breakRemainingSeconds: Math.max(0, root.breakDurationSeconds - root.breakCountedSeconds)
  readonly property real progressFraction: root.inBreak
    ? (root.breakDurationSeconds > 0 ? Math.min(1, root.breakCountedSeconds / root.breakDurationSeconds) : 0)
    : (root.workSeconds > 0 ? Math.min(1, root.workedSeconds / root.workSeconds) : 0)

  // ---- Panel forwarding contract (matching omarchy.clock / omaplug) ----
  property var panelItem: null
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
    injectPanel()
    if (panelItem) panelItem.open()
  }
  function close() { if (panelItem) panelItem.close() }
  function togglePanel() {
    ensureService()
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

  onBarChanged: injectPanel()
  onSettingsChanged: injectPanel()
  onIconOnlyChanged: injectPanel()
  onServiceChanged: {
    injectPanel()
    syncFromService()
  }

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  function deferLabel(code) {
    if (code === Model.DEFER_REASONS.IN_CALL || code === Model.DEFER_REASONS.POST_CALL_GRACE) return strings.t("defer.call")
    if (code === Model.DEFER_REASONS.DND) return strings.t("defer.dnd")
    if (code === Model.DEFER_REASONS.FULLSCREEN) return strings.t("defer.fullscreen")
    if (code === Model.DEFER_REASONS.TYPING_GRACE) return strings.t("defer.typing")
    return ""
  }

  function barText() {
    if (root.vertical) return ""
    if (root.standby && !root.inBreak) return "󰏤"
    if (root.inBreak) return Model.formatMMSS(root.breakRemainingSeconds)
    return Model.formatCompactDuration(root.workRemainingSeconds)
  }

  readonly property color timerInkColor: {
    var baseFg = root.bar ? root.bar.barForeground : Commons.Color.foreground
    var actFg = root.isPausedBreak ? (root.bar ? root.bar.urgent : Commons.Color.urgent) : Commons.Color.accent
    var activeOn = (root.phase === Model.PHASES.WARNING && !root.isDeferred && !root.userIdle) || root.inBreak
    return activeOn ? actFg : baseFg
  }

  readonly property string markMood: root.inBreak
    ? "break"
    : (root.standby
        ? "standby"
        : ((root.isDeferred || root.userIdle)
            ? "deferred"
            : (root.phase === Model.PHASES.WARNING ? "warning" : "working")))

  function barTooltip() {
    var raw = ""
    if (root.standby && !root.inBreak) raw = strings.t("tooltip.standby")
    else if (root.isPausedBreak) raw = strings.t("tooltip.break_paused")
    else if (root.inBreak) raw = strings.t("tooltip.break_active").arg(Model.formatMMSS(root.breakRemainingSeconds))
    else if (root.userIdle) raw = strings.t("tooltip.idle").arg(Model.formatCompactDuration(root.workRemainingSeconds))
    else if (root.isDeferred) raw = strings.t("tooltip.deferred_time").arg(deferLabel(root.deferReason)).arg(Model.formatCompactDuration(root.workRemainingSeconds))
    else {
      raw = (root.upcomingKind === Model.BREAK_KINDS.LONG
        ? strings.t("tooltip.next_long")
        : strings.t("tooltip.next_micro")).arg(Model.formatCompactDuration(root.workRemainingSeconds))
    }
    return Model.sanitizeText(raw, 180)
  }

  function syncFromService() {
    if (root.isPreview || !root.service || !root.service.modelState) return
    var obj = root.service.modelState
    root.phase = String(obj.phase || Model.PHASES.WORKING)
    root.standby = obj.standby === true
    root.userIdle = obj.environment ? obj.environment.userIdle === true : false
    root.breakKind = obj.breakKind === Model.BREAK_KINDS.LONG ? Model.BREAK_KINDS.LONG : Model.BREAK_KINDS.MICRO
    if (obj.settings) {
      root.preset = Model.normalizePreset(obj.settings.preset)
      root.workSeconds = Model.clampInt(obj.settings.workSeconds, 60, 4 * 3600, 20 * 60)
      root.microsPerLong = Model.clampInt(obj.settings.microsPerLong, 0, 8, 2)
      root.strictMode = obj.settings.strictMode === true
      root.smartPauseEnabled = obj.settings.smartPauseEnabled !== false
      root.soundEnabled = obj.settings.soundEnabled !== false
      root.petPreset = Model.normalizePetPreset(obj.settings.petPreset)
      root.maxBypasses = Model.clampInt(obj.settings.maxBypassesPerDay, 0, 10, 2)
      var microSec = Model.clampInt(obj.settings.microBreakSeconds, 10, 5 * 60, 20)
      var longSec = Model.clampInt(obj.settings.longBreakSeconds, 30, 30 * 60, 180)
      root.breakDurationSeconds = root.breakKind === Model.BREAK_KINDS.LONG ? longSec : microSec
    }
    root.microBreaksSinceLong = Model.clampInt(obj.microBreaksSinceLong, 0, Math.max(0, root.microsPerLong), 0)
    root.upcomingKind = root.microsPerLong <= 0 || root.microBreaksSinceLong >= root.microsPerLong
      ? Model.BREAK_KINDS.LONG : Model.BREAK_KINDS.MICRO
    root.workedSeconds = Model.clampInt(obj.workedSeconds, 0, root.workSeconds, 0)
    root.breakCountedSeconds = Model.clampInt(obj.breakCountedSeconds, 0, root.breakDurationSeconds, 0)
    root.pauseReason = Model.sanitizeText(obj.pauseReason || "", 32)
    root.deferReason = obj.smartPause ? Model.sanitizeText(obj.smartPause.deferReason || "", 32) : ""
    root.completedToday = Model.clampInt(obj.completedToday, 0, 500, 0)
    root.bypassesToday = Model.clampInt(obj.bypassesToday, 0, 50, 0)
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
    active: !root.isPreview
    asynchronous: true
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      Qt.callLater(root.injectPanel)
    }
  }

  Connections {
    target: root.service
    function onRevisionChanged() { root.syncFromService() }
    function onDismissBarPanels() {
      if (root.opened) root.close()
    }
  }

  Timer {
    id: serviceRetryTimer
    interval: 500
    repeat: true
    running: !root.isPreview && !root.service
    onTriggered: {
      if (root.ensureService()) {
        root.injectPanel()
        root.syncFromService()
      }
    }
  }

  Component.onCompleted: {
    if (!root.isPreview) {
      root.ensureService()
      if (root.service) root.syncFromService()
    }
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
      : Math.ceil(Style.space(15) + Style.space(6) + root.timerLabelSlotWidth + Style.spaceReal(17))
    fixedHeight: root.vertical ? Style.bar.iconSlot : -1
    tooltipText: root.barTooltip()
    active: (root.phase === Model.PHASES.WARNING && !root.isDeferred && !root.userIdle) || root.inBreak
    activeColor: root.isPausedBreak ? (root.bar ? root.bar.urgent : Commons.Color.urgent) : Commons.Color.accent
    dimmed: (root.standby && !root.inBreak) || root.isDeferred || root.userIdle
    onPressed: function(mouseButton) { root.handleBarPress(mouseButton) }

    Row {
      id: timerContentRow
      anchors.centerIn: parent
      spacing: Style.space(6)
      scale: button.pressScale

      PauseyMark {
        id: barTimerMark
        anchors.verticalCenter: parent.verticalCenter
        iconSize: Style.space(15)
        color: root.timerInkColor
        mood: root.markMood
      }

      Item {
        visible: !root.vertical
        width: root.timerLabelSlotWidth
        height: Math.max(barTimerMark.height, timerText.implicitHeight)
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
    active: (root.phase === Model.PHASES.WARNING && !root.isDeferred && !root.userIdle) || root.inBreak
    activeColor: root.isPausedBreak ? (root.bar ? root.bar.urgent : Commons.Color.urgent) : Commons.Color.accent
    dimmed: (root.standby && !root.inBreak) || root.isDeferred || root.userIdle
    onPressed: function(mouseButton) { root.handleBarPress(mouseButton) }
    iconComponent: Component {
      PauseyMark {
        iconSize: Style.space(15)
        color: iconButton.active && iconButton.useActiveColor ? iconButton.activeColor : iconButton.foreground
        mood: root.markMood
      }
    }
  }

  // Subtle 2px bottom accent progress bar (hidden while panel open so openPanelIndicator stays crisp).
  Rectangle {
    visible: !root.vertical && !root.opened && !(root.standby && !root.inBreak) && root.progressFraction > 0.01
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
    anchors.bottomMargin: Style.space(2)
    width: Math.max(Style.space(12), (root.iconOnly ? iconButton.width : button.width) - Style.space(14))
    height: Style.space(2)
    radius: height / 2
    color: Util.alpha(root.bar ? root.bar.barForeground : Commons.Color.foreground, 0.14)
    z: 2

    Rectangle {
      height: parent.height
      width: Math.max(height, Math.round(parent.width * root.progressFraction))
      radius: parent.radius
      color: root.isPausedBreak
        ? (root.bar ? root.bar.urgent : Commons.Color.urgent)
        : ((root.isDeferred || root.userIdle) ? Commons.Color.warning : Commons.Color.accent)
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
