import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model
import "PauseyStore.js" as Store

// Multi-monitor Wayland LayerShell overlay host.
// Mode "peek": subtle non-focus-stealing corner notice before a break.
// Mode "break": true lock-screen-grade fullscreen takeover across every real screen.
Item {
  id: root

  property var shell: null
  property var manifest: null

  readonly property string pluginId: "io.github.lizliz404.pausey"
  // Writable so shell.qml's panelLoader (`item.service = shell.serviceFor(...)`) can inject it cleanly.
  property var service: (root.shell ? root.shell.serviceFor(root.pluginId) : null) || Store.get()

  property bool opened: false
  property string mode: "break" // "peek" | "break"
  property bool escHintVisible: false
  property string feedbackText: ""
  property bool holdingShoo: false
  property real holdProgress: 0.0

  // Direct preview fallbacks when opened standalone without Service.
  property string previewPhase: Model.PHASES.BREAK_ACTIVE
  property string previewBreakKind: Model.BREAK_KINDS.MICRO
  property string previewPetPreset: "minimal"
  property int previewTideOpacity: 25
  property int previewBreakCountedSeconds: 4
  property int previewBreakDurationSeconds: 20

  readonly property string phase: service ? service.phase : previewPhase
  readonly property bool serviceInBreak: service ? service.inBreak : true
  readonly property bool sessionLocked: service ? !service.sessionUnlocked : false
  readonly property string breakKind: service ? service.breakKind : previewBreakKind
  readonly property string upcomingKind: service ? service.upcomingKind : previewBreakKind
  readonly property string petPreset: service ? service.petPreset : previewPetPreset
  readonly property int tideOpacity: service && typeof service.tideOpacity === "number" ? Math.max(0, Math.min(100, Math.round(service.tideOpacity))) : previewTideOpacity
  readonly property string language: service ? service.language : "auto"
  readonly property string customPetPath: service ? service.customPetPath : ""
  readonly property var customGuardian: service ? service.activeCustomGuardian : null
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
  readonly property var shellBar: root.shell && root.shell.bar ? root.shell.bar : null
  readonly property string barPos: shellBar && shellBar.position ? String(shellBar.position) : "top"
  readonly property bool barHidden: !!(shellBar && shellBar.barHidden)
  readonly property string barFontFamily: shellBar && shellBar.fontFamily ? String(shellBar.fontFamily) : Style.font.family

  function barThicknessForScreen(screenName) {
    if (root.barHidden) return 0
    if (!root.shellBar) return Style.bar.sizeHorizontal
    var sz = typeof root.shellBar.barSizeFor === "function"
      ? Number(root.shellBar.barSizeFor(screenName))
      : Number(root.shellBar.barSize)
    if (!isFinite(sz) || sz <= 0) sz = Number(root.shellBar.barSize) || Style.bar.sizeHorizontal
    return Math.max(0, sz)
  }

  PauseyI18n {
    id: strings
    localeOverride: root.language
  }

  readonly property string focusedScreenName: {
    try {
      return Hyprland.focusedMonitor ? String(Hyprland.focusedMonitor.name || "") : ""
    } catch (e) {
      return ""
    }
  }
  readonly property string primaryScreenName: {
    var screens = Quickshell.screens || []
    var fallback = ""
    for (var i = 0; i < screens.length; i++) {
      var s = screens[i]
      if (!isRealScreen(s)) continue
      if (fallback === "") fallback = String(s.name)
      if (focusedScreenName !== "" && String(s.name) === focusedScreenName) return focusedScreenName
    }
    return fallback
  }

  onServiceInBreakChanged: {
    if (root.opened && root.mode === "break" && root.service && !root.serviceInBreak) {
      root.close()
    }
  }

  function isRealScreen(s) {
    return !!s && !!s.name && s.name !== "FALLBACK" && s.width > 0 && s.height > 0
  }

  function realScreensCount() {
    var screens = Quickshell.screens || []
    var count = 0
    for (var i = 0; i < screens.length; i++) {
      if (isRealScreen(screens[i])) count += 1
    }
    return count
  }

  function reportCoverage() {
    if (!root.service) return
    var total = realScreensCount()
    var active = root.opened && total > 0
    root.service.reportOverlayState(active, active ? total : 0, Math.max(1, total), root.mode)
  }

  Timer {
    id: escHintTimer
    interval: 4000
    repeat: false
    onTriggered: root.escHintVisible = false
  }

  // Exit lifecycle: shell.hide() must wait until the stage exit fade has played.
  // Hiding immediately used to cut the fade short (the panel id was gone before the
  // fade-out could run). Reopening cancels the pending hide. Durations mirror the
  // stage fades exactly (BreakStage exits in 200ms; peek card 120ms), including
  // reduced motion (BreakStage fades 90ms then, so the hide waits 90ms too).
  Timer {
    id: exitHideTimer
    interval: Style.reduceMotion ? 90 : (root.mode === "peek" ? 120 : 200)
    repeat: false
    onTriggered: {
      if (!root.opened && root.shell) root.shell.hide(root.pluginId)
    }
  }

  function open(payloadJson) {
    if (!root.service) {
      var fallbackSvc = (root.shell ? root.shell.serviceFor(root.pluginId) : null) || Store.get()
      if (fallbackSvc) root.service = fallbackSvc
    }
    var payload = {}
    try { payload = JSON.parse(payloadJson || "{}") } catch (e) { payload = {} }
    var nextMode = payload.mode === "peek" ? "peek" : "break"
    var liveInBreak = root.service
      ? (root.service.inBreak || (root.service.modelState && Model.isBreakPhase(root.service.modelState.phase)))
      : true
    if (nextMode === "break" && root.service && !liveInBreak) {
      root.close()
      Qt.callLater(function() { if (root.shell) root.shell.hide(root.pluginId) })
      return
    }
    root.mode = nextMode
    exitHideTimer.stop()
    root.opened = true
    root.escHintVisible = false
    root.feedbackText = ""
    fillHoldAnim.stop()
    retractHoldAnim.stop()
    root.holdingShoo = false
    root.holdProgress = 0.0
    reportCoverage()
  }

  function close() {
    var wasOpen = root.opened
    escHintTimer.stop()
    fillHoldAnim.stop()
    retractHoldAnim.stop()
    root.opened = false
    root.holdingShoo = false
    root.holdProgress = 0.0
    root.escHintVisible = false
    root.feedbackText = ""
    if (wasOpen) {
      reportCoverage()
      exitHideTimer.restart()
    }
  }

  function beginHoldShoo() {
    if (root.bypassesLeft <= 0) {
      root.feedbackText = strings.t("bypass.exhausted")
      return
    }
    root.feedbackText = ""
    retractHoldAnim.stop()
    root.holdingShoo = true
    fillHoldAnim.from = root.holdProgress
    fillHoldAnim.to = 1.0
    fillHoldAnim.duration = Math.max(150, Math.round(Math.max(1000, root.holdDurationMs) * Math.max(0.05, 1.0 - root.holdProgress)))
    fillHoldAnim.restart()
  }

  function cancelHoldShoo() {
    fillHoldAnim.stop()
    root.holdingShoo = false
    if (Style.reduceMotion || root.holdProgress <= 0.001) {
      retractHoldAnim.stop()
      root.holdProgress = 0.0
      return
    }
    retractHoldAnim.from = root.holdProgress
    retractHoldAnim.to = 0.0
    retractHoldAnim.restart()
  }

  function completeHoldShoo() {
    fillHoldAnim.stop()
    retractHoldAnim.stop()
    root.holdingShoo = false
    root.holdProgress = 0.0
    if (!root.service) {
      root.close()
      return
    }
    var res = root.service.submitEmergencyBypass(strings.t("bypass.audit_shoo"))
    if (res && (res.ok || res.error === "not_in_break")) {
      root.close()
    } else if (res && res.error === "limit_reached") {
      root.feedbackText = strings.t("bypass.exhausted")
    }
  }

  NumberAnimation {
    id: fillHoldAnim
    target: root
    property: "holdProgress"
    easing.type: Easing.Linear
    onFinished: {
      if (root.holdingShoo && root.holdProgress >= 0.999) {
        root.completeHoldShoo()
      }
    }
  }

  NumberAnimation {
    id: retractHoldAnim
    target: root
    property: "holdProgress"
    duration: 200
    easing.type: Easing.OutCubic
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
      readonly property bool realScreen: root.isRealScreen(modelData)
      readonly property bool primary: realScreen && String(modelData.name) === root.primaryScreenName
      readonly property bool breakPaused: root.phase === Model.PHASES.BREAK_PAUSED
      readonly property bool breakFocusAllowed: root.mode === "break" && !breakPaused && !root.sessionLocked
      readonly property bool showThisScreen: root.opened && realScreen && (root.mode === "break" ? !root.sessionLocked : panel.primary)
      readonly property real barThickness: root.barThicknessForScreen(modelData ? modelData.name : "")
      readonly property bool peekAlive: root.mode === "peek" && panel.primary && peekCard.opacity > 0.005
      readonly property bool breakAlive: root.mode === "break" && !root.sessionLocked && !!breakStageLoader.item && breakStageLoader.item.stageOpacity > 0.005
      readonly property bool breakStageMounted: realScreen && root.mode === "break" && !root.sessionLocked && (root.opened || breakAlive)

      screen: modelData
      visible: showThisScreen || (realScreen && (peekAlive || breakAlive))
      anchors {
        top: root.mode === "break" || root.barPos !== "bottom"
        bottom: root.mode === "break" || root.barPos === "bottom"
        left: root.mode === "break"
        right: true
      }
      implicitWidth: root.mode === "peek" ? Style.space(356) : 0
      implicitHeight: root.mode === "peek" ? Math.max(Style.space(102), peekContentRow.implicitHeight + Style.space(24)) : 0
      margins.top: root.mode === "peek" && root.barPos !== "bottom"
        ? (root.barPos === "top" ? panel.barThickness : 0) + Style.gapsOut : 0
      margins.bottom: root.mode === "peek" && root.barPos === "bottom"
        ? panel.barThickness + Style.gapsOut : 0
      margins.right: root.mode === "peek"
        ? (root.barPos === "right" ? panel.barThickness : 0) + Style.gapsOut : 0
      color: "transparent"
      WlrLayershell.namespace: root.mode === "peek" ? "omarchy-pausey-peek" : "omarchy-pausey-break"
      WlrLayershell.layer: WlrLayer.Overlay
      // True lock-screen-grade focus capture during active breaks; drop immediately when !root.opened or paused/locked.
      WlrLayershell.keyboardFocus: (root.opened && panel.visible && panel.primary && panel.breakFocusAllowed)
        ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
      exclusionMode: ExclusionMode.Ignore

      function claimFocus() {
        if (visible && panel.primary && panel.breakFocusAllowed) {
          Qt.callLater(function() { keyCatcher.forceActiveFocus() })
        }
      }
      onVisibleChanged: claimFocus()
      onPrimaryChanged: claimFocus()
      onBreakFocusAllowedChanged: claimFocus()
      Component.onCompleted: claimFocus()

      // ==================== MODE 1: TOP-RIGHT BAR-ANCHORED PRE-BREAK PEEK ====================
      Item {
        visible: root.mode === "peek" && panel.primary
        anchors.fill: parent

        BorderSurface {
          id: peekCard
          readonly property bool peekShown: root.opened && root.mode === "peek"
          anchors.fill: parent
          color: Commons.Color.popups.background
          borderSpec: Border.localOrSurfaceSpec(
            "popups", "border", Commons.Color.popups.border, Commons.Color.popups.border, Math.max(1, Style.space(1))
          )
          radius: Style.cornerRadius

          opacity: peekShown ? 1.0 : 0.0
          scale: Style.reduceMotion ? 1.0 : (peekShown ? 1.0 : 0.96)
          transform: Translate {
            y: Style.reduceMotion ? 0 : (peekCard.peekShown ? 0 : (root.barPos === "bottom" ? Style.space(8) : -Style.space(8)))
            Behavior on y {
              NumberAnimation {
                duration: Style.duration(peekCard.peekShown ? 180 : 120)
                easing.type: peekCard.peekShown ? Easing.Bezier : Easing.OutCubic
                easing.bezierCurve: Style.easeOut
              }
            }
          }
          Behavior on opacity {
            NumberAnimation {
              duration: Style.reduceMotion ? 90 : (peekCard.peekShown ? 180 : 120)
              easing.type: peekCard.peekShown && !Style.reduceMotion ? Easing.Bezier : Easing.OutCubic
              easing.bezierCurve: Style.easeOut
            }
          }
          Behavior on scale {
            NumberAnimation {
              duration: Style.duration(peekCard.peekShown ? 180 : 120)
              easing.type: peekCard.peekShown ? Easing.Bezier : Easing.OutCubic
              easing.bezierCurve: Style.easeOut
            }
          }

          Row {
            id: peekContentRow
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            anchors.margins: Style.space(12)
            spacing: Style.space(12)

            GuardianPet {
              id: peekPet
              visible: peekPet.hasArtwork
              width: Style.space(62)
              height: Style.space(52)
              anchors.verticalCenter: parent.verticalCenter
              petPreset: root.petPreset
              customPetPath: root.customPetPath
              customGuardian: root.customGuardian
              active: root.opened && root.mode === "peek"
              compact: true
            }

            Column {
              width: parent.width - (peekPet.visible ? Style.space(74) : 0)
              anchors.verticalCenter: parent.verticalCenter
              spacing: Style.space(6)

              Item {
                width: parent.width
                implicitHeight: Math.max(peekTitleText.implicitHeight, peekDismissBtn.height)

                PlainText {
                  id: peekTitleText
                  anchors.left: parent.left
                  anchors.right: peekDismissBtn.left
                  anchors.rightMargin: Style.space(6)
                  anchors.verticalCenter: parent.verticalCenter
                  elide: Text.ElideRight
                  text: (root.upcomingKind === Model.BREAK_KINDS.LONG
                    ? strings.t("peek.long_title")
                    : strings.t("peek.micro_title")).arg(Model.formatCompactDuration(root.workRemainingSeconds))
                  color: Commons.Color.popups.text
                  font.family: root.barFontFamily
                  font.pixelSize: Style.font.body
                  font.bold: true
                }

                PanelActionButton {
                  id: peekDismissBtn
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter
                  size: Style.space(22)
                  iconText: "󰅖"
                  foreground: Util.alpha(Commons.Color.popups.text, 0.72)
                  hoverColor: Commons.Color.accent
                  fontFamily: root.barFontFamily
                  onClicked: root.close()
                }
              }

              PlainText {
                width: parent.width
                elide: Text.ElideRight
                text: strings.t("peek.subtitle")
                color: Util.alpha(Commons.Color.popups.text, 0.72)
                font.family: root.barFontFamily
                font.pixelSize: Style.font.bodySmall
              }

              Row {
                spacing: Style.space(8)

                Button {
                  bordered: true
                  selected: true
                  fontSize: Style.font.caption
                  fontFamily: root.barFontFamily
                  foreground: Commons.Color.popups.text
                  accent: Commons.Color.accent
                  text: strings.t("action.next_now")
                  onClicked: if (root.service) root.service.triggerBreakNow("")
                }

                Button {
                  visible: root.postponeAvailable
                  bordered: true
                  fontSize: Style.font.caption
                  fontFamily: root.barFontFamily
                  foreground: Commons.Color.popups.text
                  accent: Commons.Color.accent
                  text: strings.t("action.postpone_short").arg(Model.formatCompactDuration(root.postponeSeconds))
                  tooltipText: strings.t("action.postpone").arg(Model.formatCompactDuration(root.postponeSeconds))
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

        // Swallow pointer input across every monitor during an active break (disabled during exit fade).
        MouseArea {
          anchors.fill: parent
          enabled: root.opened && root.mode === "break"
        }

        // Capture keyboard focus on whichever real monitor receives focus so Esc doesn't dismiss or leak through.
        Item {
          id: keyCatcher
          anchors.fill: parent
          focus: true

          // Attached to Item (not PanelWindow) to satisfy QtQuick Window.window scene invariant.
          readonly property bool windowActive: Window.active
          onWindowActiveChanged: {
            if (panel.primary && root.opened && root.mode === "break" && root.service) {
              root.service.reportOverlayFocusChanged(windowActive)
            }
          }

          Keys.onPressed: function(event) {
            if (event.key === Qt.Key_Escape) {
              root.escHintVisible = true
              escHintTimer.restart()
              event.accepted = true

            } else {
              event.accepted = true
            }
          }
        }

        // Mount BreakStage lazily only while a break is open or fading out — 0 MB idle VRAM/RAM per monitor.
        Loader {
          id: breakStageLoader
          anchors.fill: parent
          active: panel.breakStageMounted
          sourceComponent: Component {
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
              tideOpacity: root.tideOpacity
              language: root.language
              customPetPath: root.customPetPath
              customGuardian: root.customGuardian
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
  }
}
