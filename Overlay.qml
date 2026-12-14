import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model

// Multi-monitor Wayland LayerShell overlay host.
// Mode "peek": subtle non-focus-stealing corner notice before a break.
// Mode "break": true lock-screen-grade fullscreen takeover across every real screen.
Item {
  id: root

  property var shell: null
  property var manifest: null

  readonly property string pluginId: "io.github.lizliz404.pausey"
  readonly property var service: root.shell ? root.shell.serviceFor(root.pluginId) : null

  property bool opened: false
  property string mode: "break" // "peek" | "break"
  property bool escHintVisible: false
  property string feedbackText: ""
  property bool holdingShoo: false
  property real holdProgress: 0.0

  // Direct preview fallbacks when opened standalone without Service.
  property string previewPhase: Model.PHASES.BREAK_ACTIVE
  property string previewBreakKind: Model.BREAK_KINDS.MICRO
  property string previewPetPreset: "cat"
  property int previewBreakCountedSeconds: 4
  property int previewBreakDurationSeconds: 20

  readonly property string phase: service ? service.phase : previewPhase
  readonly property string breakKind: service ? service.breakKind : previewBreakKind
  readonly property string upcomingKind: service ? service.upcomingKind : previewBreakKind
  readonly property string petPreset: service ? service.petPreset : previewPetPreset
  readonly property string customPetPath: service ? service.customPetPath : ""
  readonly property int breakCountedSeconds: service ? service.breakCountedSeconds : previewBreakCountedSeconds
  readonly property int breakDurationSeconds: service ? service.breakDurationSeconds : previewBreakDurationSeconds
  readonly property int microBreaksSinceLong: service ? service.microBreaksSinceLong : 0
  readonly property int microsPerLong: service ? service.microsPerLong : 2
  readonly property int promptIndex: service ? service.promptIndex : 0
  readonly property int workRemainingSeconds: service ? service.workRemainingSeconds : 10
  readonly property string pauseReason: service ? service.pauseReason : ""
  readonly property bool strictMode: service ? service.strictMode : false
  readonly property bool postponeAvailable: service ? service.postponeAvailable : true
  readonly property int postponeSeconds: service ? service.postponeSeconds : 120
  readonly property int holdDurationMs: service ? service.holdDurationMs : 2500
  readonly property int bypassesToday: service ? service.bypassesToday : 0
  readonly property int maxBypasses: service ? service.maxBypasses : 2
  readonly property int bypassesLeft: Math.max(0, maxBypasses - bypassesToday)
  readonly property string wallpaperPath: service ? service.wallpaperLinkPath : (Quickshell.env("HOME") + "/.local/state/omarchy/current/background")

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  function realScreensCount() {
    var screens = Quickshell.screens || []
    var count = 0
    for (var i = 0; i < screens.length; i++) {
      var s = screens[i]
      if (s && s.name && s.name !== "FALLBACK" && s.width > 0 && s.height > 0) count += 1
    }
    return Math.max(1, count)
  }

  function reportCoverage() {
    if (!root.service) return
    var total = realScreensCount()
    root.service.reportOverlayState(root.opened, root.opened ? total : 0, total, root.mode)
  }

  function open(payloadJson) {
    var payload = {}
    try { payload = JSON.parse(payloadJson || "{}") } catch (e) { payload = {} }
    root.mode = payload.mode === "peek" ? "peek" : "break"
    root.opened = true
    root.escHintVisible = false
    root.feedbackText = ""
    root.holdingShoo = false
    root.holdProgress = 0.0
    reportCoverage()
  }

  function close() {
    if (!root.opened) return
    root.opened = false
    root.holdingShoo = false
    root.holdProgress = 0.0
    root.escHintVisible = false
    root.feedbackText = ""
    reportCoverage()
    if (root.shell) root.shell.hide(root.pluginId)
  }

  function beginHoldShoo() {
    if (root.bypassesLeft <= 0) {
      root.feedbackText = strings.t("bypass.exhausted")
      return
    }
    root.feedbackText = ""
    root.holdProgress = 0.0
    root.holdingShoo = true
  }

  function cancelHoldShoo() {
    root.holdingShoo = false
    root.holdProgress = 0.0
  }

  function completeHoldShoo() {
    root.holdingShoo = false
    root.holdProgress = 0.0
    if (!root.service) {
      root.close()
      return
    }
    var res = root.service.submitEmergencyBypass(strings.t("bypass.audit_shoo"))
    if (res && res.ok) {
      root.close()
    } else if (res && res.error === "limit_reached") {
      root.feedbackText = strings.t("bypass.exhausted")
    }
  }

  Timer {
    id: holdTimer
    interval: 40
    repeat: true
    running: root.holdingShoo && root.bypassesLeft > 0
    onTriggered: {
      var step = 40 / Math.max(1000, root.holdDurationMs)
      root.holdProgress = Math.min(1.0, root.holdProgress + step)
      if (root.holdProgress >= 1.0) {
        holdTimer.stop()
        root.completeHoldShoo()
      }
    }
  }

  Connections {
    target: Quickshell
    function onScreensChanged() {
      if (root.opened) root.reportCoverage()
    }
  }

  Variants {
    model: Quickshell.screens

    PanelWindow {
      id: panel
      required property var modelData
      readonly property bool realScreen: !!modelData && !!modelData.name && modelData.name !== "FALLBACK" && modelData.width > 0 && modelData.height > 0
      readonly property bool primary: modelData === Quickshell.screens[0]
      readonly property bool showThisScreen: root.opened && realScreen && (root.mode === "break" || panel.primary)

      screen: modelData
      visible: showThisScreen
      anchors {
        top: root.mode === "break"
        bottom: true
        left: root.mode === "break"
        right: true
      }
      implicitWidth: root.mode === "peek" ? Style.space(310) : 0
      implicitHeight: root.mode === "peek" ? Style.space(92) : 0
      margins.right: root.mode === "peek" ? Style.space(22) : 0
      margins.bottom: root.mode === "peek" ? Style.space(18) : 0
      color: "transparent"
      WlrLayershell.namespace: root.mode === "peek" ? "omarchy-pausey-peek" : "omarchy-pausey-break"
      WlrLayershell.layer: WlrLayer.Overlay
      // True lock-screen-grade focus capture during breaks; zero focus theft during peek!
      WlrLayershell.keyboardFocus: (root.mode === "break" && panel.primary && panel.visible)
        ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
      exclusionMode: ExclusionMode.Ignore

      function claimFocus() {
        if (visible && panel.primary && root.mode === "break") {
          Qt.callLater(function() { keyCatcher.forceActiveFocus() })
        }
      }
      onVisibleChanged: claimFocus()
      onPrimaryChanged: claimFocus()
      Component.onCompleted: claimFocus()

      // Report exclusive focus drop during active breaks so Service can check WlSessionLock.
      readonly property bool windowActive: Window.active
      onWindowActiveChanged: {
        if (panel.primary && root.opened && root.mode === "break" && root.service) {
          root.service.reportOverlayFocusChanged(windowActive)
        }
      }

      // ==================== MODE 1: GENTLE PRE-BREAK PEEK ====================
      Item {
        visible: root.mode === "peek" && panel.primary
        anchors.fill: parent

        BorderSurface {
          id: peekCard
          anchors.fill: parent
          color: Util.alpha(Commons.Color.popups.background, 0.94)
          borderSpec: Border.localOrSurfaceSpec(
            "popups", "border", Commons.Color.popups.border, Commons.Color.popups.border, Math.max(1, Style.space(1))
          )
          radius: Style.cornerRadius

          opacity: root.opened && root.mode === "peek" ? 1.0 : 0.0
          scale: root.opened && root.mode === "peek" ? 1.0 : 0.96
          Behavior on opacity {
            NumberAnimation {
              duration: Style.duration(180)
              easing.type: Easing.OutCubic
            }
          }
          Behavior on scale {
            NumberAnimation {
              duration: Style.duration(180)
              easing.type: Easing.Bezier
              easing.bezierCurve: Style.easeOut
            }
          }

          Row {
            anchors.fill: parent
            anchors.margins: Style.space(12)
            spacing: Style.space(12)

            GuardianPet {
              width: Style.space(62)
              height: Style.space(52)
              anchors.verticalCenter: parent.verticalCenter
              petPreset: root.petPreset
              customPetPath: root.customPetPath
              active: root.opened && root.mode === "peek"
              compact: true
            }

            Column {
              width: parent.width - Style.space(74)
              anchors.verticalCenter: parent.verticalCenter
              spacing: Style.space(6)

              PlainText {
                width: parent.width
                elide: Text.ElideRight
                text: (root.upcomingKind === Model.BREAK_KINDS.LONG
                  ? strings.t("peek.long_title")
                  : strings.t("peek.micro_title")).arg(Model.formatCompactDuration(root.workRemainingSeconds))
                color: Commons.Color.popups.text
                font.pixelSize: Style.font.body
                font.bold: true
              }

              Row {
                spacing: Style.space(8)

                PlainText {
                  anchors.verticalCenter: parent.verticalCenter
                  text: strings.t("peek.subtitle")
                  color: Commons.Color.muted
                  font.pixelSize: Style.font.bodySmall
                }

                Button {
                  visible: root.postponeAvailable
                  bordered: true
                  fontSize: Style.font.caption
                  text: strings.t("action.postpone_short").arg(Model.formatCompactDuration(root.postponeSeconds))
                  onClicked: if (root.service) root.service.postponeNow(0)
                }
              }
            }
          }
        }
      }

      // ==================== MODE 2: LOCK-SCREEN-GRADE FULLSCREEN BREAK ====================
      Item {
        visible: root.mode === "break"
        anchors.fill: parent

        // Swallow pointer input across every monitor during break.
        MouseArea {
          anchors.fill: parent
        }

        // Capture keyboard focus on primary monitor so Esc doesn't dismiss or leak through.
        Item {
          id: keyCatcher
          anchors.fill: parent
          focus: true

          Keys.onPressed: function(event) {
            if (event.key === Qt.Key_Escape) {
              root.escHintVisible = true
              event.accepted = true
            } else {
              event.accepted = true
            }
          }
        }

        BreakStage {
          anchors.fill: parent
          isPrimary: panel.primary
          opened: root.opened && root.mode === "break"
          phase: root.phase
          breakKind: root.breakKind
          breakCountedSeconds: root.breakCountedSeconds
          breakDurationSeconds: root.breakDurationSeconds
          microBreaksSinceLong: root.microBreaksSinceLong
          microsPerLong: root.microsPerLong
          promptIndex: root.promptIndex
          pauseReason: root.pauseReason
          petPreset: root.petPreset
          customPetPath: root.customPetPath
          strictMode: root.strictMode
          postponeAvailable: root.postponeAvailable
          postponeSeconds: root.postponeSeconds
          bypassesLeft: root.bypassesLeft
          maxBypasses: root.maxBypasses
          holdingShoo: root.holdingShoo
          holdProgress: root.holdProgress
          escHintVisible: root.escHintVisible
          feedbackText: root.feedbackText
          backgroundPath: root.wallpaperPath
          onPostponeRequested: if (root.service) root.service.postponeNow(0)
          onShooPressed: root.beginHoldShoo()
          onShooReleased: root.cancelHoldShoo()
        }
      }
    }
  }
}
