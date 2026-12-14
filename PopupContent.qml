import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model

// Clean, jargon-free popup body shared between BarWidget.qml (live PopupCard) and visual QA.
Column {
  id: content

  property string phase: Model.PHASES.WORKING
  property bool standby: false
  property string breakKind: Model.BREAK_KINDS.MICRO
  property string upcomingKind: Model.BREAK_KINDS.MICRO
  property int microBreaksSinceLong: 0
  property int microsPerLong: 2
  property int workedSeconds: 240
  property int workSeconds: 20 * 60
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  property string deferReason: ""
  property string preset: "20-20-20"
  property bool strictMode: false
  property bool smartPauseEnabled: true
  property bool soundEnabled: true
  property string petPreset: "cat"
  property int completedToday: 0
  property int bypassesToday: 0
  property int maxBypasses: 2
  property bool holdingShoo: false
  property real holdProgress: 0.0
  property string feedbackText: ""

  signal takeBreakRequested()
  signal returnBreakRequested()
  signal toggleStandbyRequested()
  signal resetWorkRequested()
  signal presetSelected(string presetId)
  signal petSelected(string petId)
  signal toggleStrictRequested()
  signal toggleSmartPauseRequested()
  signal toggleSoundRequested()
  signal shooPressed()
  signal shooReleased()

  readonly property bool inBreak: Model.isBreakPhase(phase)
  readonly property bool isDeferred: !inBreak && !standby && deferReason !== ""
  readonly property int workRemainingSeconds: Math.max(0, workSeconds - workedSeconds)
  readonly property int breakRemainingSeconds: Math.max(0, breakDurationSeconds - breakCountedSeconds)
  readonly property int bypassesLeft: Math.max(0, maxBypasses - bypassesToday)
  readonly property string guardianGlyph: petPreset === "corgi" ? "󰏩" : (petPreset === "minimal" ? "󰔟" : "󰄛")
  readonly property real progressFraction: inBreak
    ? (breakDurationSeconds > 0 ? Math.min(1, breakCountedSeconds / breakDurationSeconds) : 0)
    : (workSeconds > 0 ? Math.min(1, workedSeconds / workSeconds) : 0)

  spacing: Style.space(10)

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

  function statusHeadline() {
    if (standby && !inBreak) return strings.t("popup.standby_title")
    if (phase === Model.PHASES.BREAK_PAUSED) return strings.t("popup.break_paused_title")
    if (inBreak) {
      return (breakKind === Model.BREAK_KINDS.LONG
        ? strings.t("popup.resting_long")
        : strings.t("popup.resting_micro")).arg(Model.formatMMSS(breakRemainingSeconds))
    }
    if (isDeferred) return strings.t("popup.deferred_title").arg(deferLabel(deferReason))
    return (upcomingKind === Model.BREAK_KINDS.LONG
      ? strings.t("popup.next_long")
      : strings.t("popup.next_micro")).arg(Model.formatCompactDuration(workRemainingSeconds))
  }

  function companionLine() {
    if (standby && !inBreak) return strings.t("pet.standby")
    if (phase === Model.PHASES.BREAK_PAUSED) return strings.t("paused.generic")
    if (inBreak) return strings.t("pet.resting")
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

  function ledgerLine() {
    var base = strings.tn("ledger.rested", completedToday).arg(Commons.I18n.formatNumber(completedToday))
    if (bypassesToday > 0) {
      return base + "  ·  " + strings.tn("ledger.shooed", bypassesToday).arg(Commons.I18n.formatNumber(bypassesToday))
    }
    return base
  }

  // Top header: title + cycle rhythm dots
  Item {
    width: parent.width
    height: Style.space(22)

    Row {
      anchors.left: parent.left
      anchors.verticalCenter: parent.verticalCenter
      spacing: Style.space(8)

      PlainText {
        text: content.inBreak ? "󰏦" : content.guardianGlyph
        color: content.phase === Model.PHASES.BREAK_PAUSED
          ? Commons.Color.urgent
          : (content.inBreak || content.phase === Model.PHASES.WARNING ? Commons.Color.accent : Commons.Color.popups.text)
        font.pixelSize: Style.font.title
        anchors.verticalCenter: parent.verticalCenter
      }

      PlainText {
        text: strings.t("app.name")
        color: Commons.Color.popups.text
        font.pixelSize: Style.font.subtitle
        font.bold: true
        anchors.verticalCenter: parent.verticalCenter
      }
    }

    Row {
      visible: content.microsPerLong > 0
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      spacing: Style.space(5)

      Repeater {
        model: content.microsPerLong + 1
        Rectangle {
          required property int index
          readonly property bool isLongSlot: index === content.microsPerLong
          readonly property bool isNext: content.upcomingKind === Model.BREAK_KINDS.LONG
            ? isLongSlot : (index === content.microBreaksSinceLong)
          readonly property bool isDone: content.upcomingKind !== Model.BREAK_KINDS.LONG && index < content.microBreaksSinceLong

          width: isLongSlot ? Style.space(14) : Style.space(6)
          height: Style.space(6)
          radius: height / 2
          anchors.verticalCenter: parent.verticalCenter
          color: isNext
            ? Commons.Color.accent
            : (isDone ? Util.alpha(Commons.Color.popups.text, 0.45) : Util.alpha(Commons.Color.popups.text, 0.16))
        }
      }
    }
  }

  // Main status headline + smooth progress bar + companion line
  Column {
    width: parent.width
    spacing: Style.space(6)

    PlainText {
      width: parent.width
      text: content.statusHeadline()
      color: content.phase === Model.PHASES.BREAK_PAUSED ? Commons.Color.urgent : Commons.Color.popups.text
      font.pixelSize: Style.font.title
      font.bold: true
    }

    Rectangle {
      width: parent.width
      height: Style.space(4)
      radius: height / 2
      color: Util.alpha(Commons.Color.foreground, 0.12)

      Rectangle {
        height: parent.height
        width: Math.round(parent.width * content.progressFraction)
        radius: parent.radius
        color: content.phase === Model.PHASES.BREAK_PAUSED
          ? Commons.Color.urgent
          : (content.inBreak || content.phase === Model.PHASES.WARNING ? Commons.Color.accent : Commons.Color.foreground)
        Behavior on width {
          NumberAnimation {
            duration: Style.duration(160)
            easing.type: Easing.OutCubic
          }
        }
      }
    }

    PlainText {
      width: parent.width
      wrapMode: Text.WordWrap
      text: content.companionLine()
      color: content.phase === Model.PHASES.BREAK_PAUSED ? Commons.Color.urgent : Commons.Color.muted
      font.pixelSize: Style.font.bodySmall
    }
  }

  // Primary actions (work vs break)
  Row {
    visible: !content.inBreak
    width: parent.width
    spacing: Style.space(6)

    Button {
      bordered: true
      selected: true
      text: strings.t("action.take_break")
      onClicked: content.takeBreakRequested()
    }

    Button {
      bordered: true
      text: content.standby ? strings.t("action.resume") : strings.t("action.pause")
      onClicked: content.toggleStandbyRequested()
    }

    Button {
      bordered: true
      text: strings.t("action.reset")
      onClicked: content.resetWorkRequested()
    }
  }

  Row {
    visible: content.inBreak
    width: parent.width
    spacing: Style.space(8)

    Button {
      id: returnBreakBtn
      bordered: true
      selected: true
      text: strings.t("action.return_break")
      onClicked: content.returnBreakRequested()
    }

    Rectangle {
      width: shooBtnLabel.implicitWidth + Style.space(22)
      height: returnBreakBtn.implicitHeight
      radius: Style.cornerRadius
      color: Util.alpha(Commons.Color.foreground, content.bypassesLeft > 0 ? 0.08 : 0.04)
      border.width: 1
      border.color: content.holdingShoo ? Commons.Color.warning : Util.alpha(Commons.Color.foreground, 0.22)
      clip: true

      Rectangle {
        visible: content.holdProgress > 0.01
        anchors.left: parent.left
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        anchors.margins: 1
        width: Math.max(height, Math.round((parent.width - 2) * content.holdProgress))
        radius: Math.max(0, Style.cornerRadius - 1)
        color: Util.alpha(Commons.Color.warning, 0.35)
      }

      PlainText {
        id: shooBtnLabel
        anchors.centerIn: parent
        text: content.holdingShoo
          ? strings.t("action.holding_shoo")
          : strings.t("action.hold_shoo").arg(Commons.I18n.formatNumber(content.bypassesLeft))
        color: content.bypassesLeft > 0 ? Commons.Color.popups.text : Commons.Color.muted
        font.pixelSize: Style.font.bodySmall
      }

      MouseArea {
        anchors.fill: parent
        cursorShape: content.bypassesLeft > 0 ? Qt.PointingHandCursor : Qt.ForbiddenCursor
        onPressed: content.shooPressed()
        onReleased: content.shooReleased()
        onCanceled: content.shooReleased()
      }
    }
  }

  PlainText {
    visible: content.feedbackText !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    text: content.feedbackText
    color: Commons.Color.urgent
    font.pixelSize: Style.font.bodySmall
  }

  Rectangle {
    width: parent.width
    height: 1
    color: Util.alpha(Commons.Color.foreground, 0.10)
  }

  // Rhythm presets
  Column {
    width: parent.width
    spacing: Style.space(4)

    PlainText {
      text: strings.t("section.rhythm")
      color: Commons.Color.muted
      font.pixelSize: Style.font.caption
    }

    Row {
      width: parent.width
      spacing: Style.space(6)

      Button {
        bordered: true
        selected: content.preset === "20-20-20"
        fontSize: Style.font.bodySmall
        text: strings.t("preset.20_20_20")
        onClicked: content.presetSelected("20-20-20")
      }

      Button {
        bordered: true
        selected: content.preset === "stretchly"
        fontSize: Style.font.bodySmall
        text: strings.t("preset.stretchly")
        onClicked: content.presetSelected("stretchly")
      }

      Button {
        bordered: true
        selected: content.preset === "deep50"
        fontSize: Style.font.bodySmall
        text: strings.t("preset.deep50")
        onClicked: content.presetSelected("deep50")
      }
    }
  }

  // Guardian choice
  Column {
    width: parent.width
    spacing: Style.space(4)

    PlainText {
      text: strings.t("section.guardian")
      color: Commons.Color.muted
      font.pixelSize: Style.font.caption
    }

    Row {
      width: parent.width
      spacing: Style.space(6)

      Button {
        bordered: true
        selected: content.petPreset === "cat"
        fontSize: Style.font.bodySmall
        text: "󰄛 " + strings.t("pet.cat")
        onClicked: content.petSelected("cat")
      }

      Button {
        bordered: true
        selected: content.petPreset === "corgi"
        fontSize: Style.font.bodySmall
        text: "󰏩 " + strings.t("pet.corgi")
        onClicked: content.petSelected("corgi")
      }

      Button {
        bordered: true
        selected: content.petPreset === "minimal"
        fontSize: Style.font.bodySmall
        text: "󰔟 " + strings.t("pet.minimal")
        onClicked: content.petSelected("minimal")
      }
    }
  }

  // Quiet comfort switches
  Row {
    width: parent.width
    spacing: Style.space(6)

    Button {
      bordered: true
      selected: content.strictMode
      fontSize: Style.font.bodySmall
      text: content.strictMode ? strings.t("toggle.strict_on") : strings.t("toggle.gentle")
      onClicked: content.toggleStrictRequested()
    }

    Button {
      bordered: true
      selected: content.smartPauseEnabled
      fontSize: Style.font.bodySmall
      text: strings.t("toggle.smart_pause")
      onClicked: content.toggleSmartPauseRequested()
    }

    Button {
      bordered: true
      selected: content.soundEnabled
      fontSize: Style.font.bodySmall
      text: content.soundEnabled ? "󰕾" : "󰖁"
      onClicked: content.toggleSoundRequested()
    }
  }

  // Quiet today rhythm ledger
  PlainText {
    width: parent.width
    text: content.ledgerLine()
    color: Commons.Color.muted
    font.pixelSize: Style.font.caption
  }
}
