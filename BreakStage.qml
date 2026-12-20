import QtQuick
import QtQuick.Effects
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model

// Lock-screen-grade full-canvas break stage.
// Shared directly between Overlay.qml (live Wayland fullscreen) and standalone previews.
Item {
  id: stage

  property bool isPrimary: true
  property bool opened: true
  property string phase: Model.PHASES.BREAK_ACTIVE
  property string breakKind: Model.BREAK_KINDS.MICRO
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  property int microBreaksSinceLong: 0
  property int microsPerLong: 2
  property int promptIndex: 0
  property string pauseReason: ""
  property string petPreset: "minimal"
  property int tideOpacity: 25
  property string language: "auto"
  property string customPetPath: ""
  property var customGuardian: null
  property bool strictMode: false
  property bool postponeAvailable: false
  property int postponeSeconds: 120
  property int bypassesLeft: 2
  property int maxBypasses: 2
  property bool holdingShoo: false
  property real holdProgress: 0.0
  property bool escHintVisible: false
  property string feedbackText: ""
  property string backgroundPath: ""
  property bool enableWallpaperBlur: true
  property string clockOverride: ""
  property bool skipPetEntrance: false

  // Cohesive stage fade across ALL layers (wallpaper blur, veil, tide, pet).
  // Explicit, interruptible drive (not a Behavior on a binding): entrance arms on the
  // frame after mount so the lazy Loader triggers 0->1, and closing retargets from the
  // current opacity. Tokens stay inside Omarchy's <300ms plugin motion rule:
  // 280ms in, 200ms out, ease-out only; reduced motion collapses to a 90ms fade
  // with no scale (see primaryStage). Overlay's exitHideTimer mirrors 200ms / 90ms.
  property bool entranceArmed: skipPetEntrance
  readonly property bool stageVisibleTarget: stage.opened && stage.entranceArmed
  property real stageOpacity: 0.0
  opacity: stageOpacity

  NumberAnimation {
    id: stageFadeAnim
    target: stage
    property: "stageOpacity"
    easing.type: Easing.Bezier
    easing.bezierCurve: Style.easeOut
  }

  function driveStageFade() {
    // Read raw properties, not the stageVisibleTarget binding: inside a change handler
    // that binding may not have re-evaluated yet, which would freeze the fade at 0.
    var target = (stage.opened && stage.entranceArmed) ? 1.0 : 0.0
    stageFadeAnim.stop()
    if (Math.abs(stage.stageOpacity - target) < 0.001) {
      stage.stageOpacity = target
      return
    }
    var entering = target > stage.stageOpacity
    stageFadeAnim.to = target
    stageFadeAnim.duration = Style.reduceMotion ? 90 : (entering ? 280 : 200)
    stageFadeAnim.easing.type = entering && !Style.reduceMotion ? Easing.Bezier : Easing.OutCubic
    stageFadeAnim.restart()
  }

  onEntranceArmedChanged: stage.driveStageFade()

  // ---- One continuous clock for the whole break ----
  // Service publishes counted seconds once per tick (1s while in a break), which made
  // the ring jump in 5% steps and drifted away from the separate breath animation.
  // Anchor at each counted-second change, then advance with real elapsed milliseconds;
  // progress, countdown text and breath phase all derive from smoothElapsedSeconds, so
  // the three can never disagree. Pausing freezes the value; resuming re-anchors.
  property real smoothElapsedSeconds: 0.0
  property real clockAnchorCounted: 0.0
  property real clockAnchorEpochMs: 0.0
  property bool clockAnchored: false

  function reanchorClock() {
    stage.clockAnchorCounted = stage.breakCountedSeconds
    stage.clockAnchorEpochMs = Date.now()
    stage.clockAnchored = true
    stage.smoothElapsedSeconds = stage.clockAnchorCounted
  }

  function tickSmoothClock() {
    if (!stage.clockAnchored) {
      stage.reanchorClock()
      return
    }
    var elapsed = stage.clockAnchorCounted + Math.max(0, Date.now() - stage.clockAnchorEpochMs) / 1000
    if (elapsed > stage.breakDurationSeconds) elapsed = stage.breakDurationSeconds
    if (Math.abs(elapsed - stage.smoothElapsedSeconds) > 0.0005)
      stage.smoothElapsedSeconds = elapsed
  }

  onBreakCountedSecondsChanged: stage.reanchorClock()
  onIsPausedChanged: {
    if (stage.isPaused) {
      stage.clockAnchored = false
      // Freeze the breath exactly where it is; deriving from the frozen elapsed
      // alone is not enough if a counted-second re-anchor lands while paused.
      stage.frozenBreathPhase = 0.5 - 0.5 * Math.cos(2 * Math.PI * stage.smoothElapsedSeconds / 8)
    } else {
      stage.clockAnchorCounted = stage.smoothElapsedSeconds
      stage.clockAnchorEpochMs = Date.now()
      stage.clockAnchored = true
    }
  }
  onOpenedChanged: {
    stage.driveStageFade()
    if (stage.opened) stage.reanchorClock()
  }

  Timer {
    interval: 16
    repeat: true
    running: stage.opened && !stage.isPaused
    onTriggered: stage.tickSmoothClock()
  }

  signal postponeRequested()
  signal shooPressed()
  signal shooReleased()

  readonly property bool isLongBreak: breakKind === Model.BREAK_KINDS.LONG
  readonly property bool isPaused: phase === Model.PHASES.BREAK_PAUSED
  readonly property int remainingSeconds: Math.max(0, breakDurationSeconds - breakCountedSeconds)
  // Display-only seconds from the continuous clock (Service still owns the real finish).
  readonly property int displayRemainingSeconds: Math.max(0, Math.ceil(breakDurationSeconds - smoothElapsedSeconds))
  readonly property real progress: breakDurationSeconds > 0
    ? Math.max(0, Math.min(1, smoothElapsedSeconds / breakDurationSeconds))
    : 0
  readonly property color accentTone: isPaused ? Commons.Color.urgent : Commons.Color.accent
  readonly property bool isLightTheme: Commons.Color.background.hslLightness > 0.5
  readonly property real veilOpacity: isLightTheme ? (isLongBreak ? 0.90 : 0.86) : (isLongBreak ? 0.84 : 0.78)
  readonly property bool videoWallpaper: Util.isVideoPath(backgroundPath)

  // Breathing phase (4s inhale / 4s exhale) derived from the same continuous clock as
  // the progress ring — one clock, so breath and progress stay in step for the whole
  // break instead of drifting apart like two independent animations did. Under reduced
  // motion the phase rests mid-cycle and the halo stops pulsing (no loop at all).
  readonly property bool breathRunning: stage.isPrimary && stage.opened && !stage.isPaused && !Style.reduceMotion
  property real frozenBreathPhase: 0.5
  readonly property real breathPhase: Style.reduceMotion ? 0.5
    : (stage.isPaused ? stage.frozenBreathPhase
       : 0.5 - 0.5 * Math.cos(2 * Math.PI * stage.smoothElapsedSeconds / 8))
  readonly property bool breathRising: (stage.smoothElapsedSeconds % 8) < 4

  // Tide shader clock: a 30 Hz copy of the continuous clock (soft swells never need
  // 60 fps), frozen on pause, and fully still under reduced motion. Keeping the
  // shader uniforms off the 16 ms clock avoids re-rendering the stage every frame.
  property real tideTime: 0.0
  // tideOpacity 0..100: 25 is the quiet default, 50 the authored v3 water, 0 hides the shader and freezes
  // its uniform clock (no GPU work; the clock keeps ticking only for the breathing
  // circle). 100 doubles the wave energy; the shader keeps alpha bounded so the
  // countdown and prompt remain readable.
  readonly property real tideStrength: Math.max(0, Math.min(100, Number(stage.tideOpacity) || 0)) / 50
  readonly property bool tideRunning: stage.isPrimary && stage.opened && !stage.isPaused && !Style.reduceMotion
  readonly property real tideBreath: Style.reduceMotion ? 0.5
    : (stage.isPaused ? stage.frozenBreathPhase
       : 0.5 - 0.5 * Math.cos(2 * Math.PI * stage.tideTime / 8))
  readonly property real tideProgress: Style.reduceMotion ? 0.5
    : (stage.breakDurationSeconds > 0 ? Math.max(0, Math.min(1, stage.tideTime / stage.breakDurationSeconds)) : 0)
  readonly property real tideClock: Style.reduceMotion ? 0.0 : (stage.tideStrength <= 0 ? 0.0 : stage.tideTime)
  onTideRunningChanged: if (stage.tideRunning) stage.tideTime = stage.smoothElapsedSeconds

  Timer {
    interval: 33
    repeat: true
    running: stage.tideRunning
    onTriggered: stage.tideTime = stage.smoothElapsedSeconds
  }

  // Quiet live clock (updates once per 15s while open, zero cost when closed).
  property string currentTimeText: ""
  function updateClock() {
    if (stage.clockOverride.length > 0) {
      stage.currentTimeText = stage.clockOverride
      return
    }
    var loc = Qt.locale(Commons.I18n.formatLocale)
    stage.currentTimeText = new Date().toLocaleTimeString(loc, "HH:mm")
  }
  Component.onCompleted: {
    updateClock()
    stage.reanchorClock()
    if (stage.skipPetEntrance) {
      stage.entranceArmed = true
      stage.stageOpacity = (stage.opened && stage.entranceArmed) ? 1.0 : 0.0
    } else if (!stage.entranceArmed) {
      Qt.callLater(function() { stage.entranceArmed = true })
    } else {
      stage.driveStageFade()
    }
  }
  onClockOverrideChanged: updateClock()
  Timer {
    interval: 15000
    repeat: true
    running: stage.opened && stage.clockOverride.length === 0
    onTriggered: stage.updateClock()
  }

  PauseyI18n {
    id: strings
    localeOverride: stage.language
  }

  function restPromptText() {
    if (stage.holdingShoo) return strings.t("pet.shooing")
    if (stage.isPaused) {
      if (stage.pauseReason === Model.PAUSE_REASONS.DISPLAY_OFF) return strings.t("paused.display_off")
      if (stage.pauseReason === Model.PAUSE_REASONS.SESSION_LOCKED) return strings.t("paused.session_locked")
      if (stage.pauseReason === Model.PAUSE_REASONS.SYSTEM_SLEEPING) return strings.t("paused.system_sleeping")
      return strings.t("paused.generic")
    }
    // Model owns per-kind continuous rotation: promptIndex is already the active
    // kind's index into its pool, so the stage just wraps it into the pool range.
    var pool = stage.isLongBreak ? Model.LONG_PROMPT_COUNT : Model.MICRO_PROMPT_COUNT
    var idx = ((stage.promptIndex % pool) + pool) % pool
    return strings.t((stage.isLongBreak ? "prompt.long." : "prompt.micro.") + idx)
  }

  // ==================== LAYER 1: LOCK-SCREEN ATMOSPHERIC BACKDROP ====================
  Rectangle {
    anchors.fill: parent
    color: Commons.Color.background

    BackgroundMedia {
      id: wallpaper
      anchors.fill: parent
      path: ((stage.opened || stage.stageOpacity > 0.005) && stage.enableWallpaperBlur && !stage.videoWallpaper && stage.backgroundPath.length > 0)
        ? stage.backgroundPath : ""
      cached: true
      constrainDecode: true
      decodeSize: Qt.size(Math.max(1, Math.round(stage.width / 2)), Math.max(1, Math.round(stage.height / 2)))
    }

    MultiEffect {
      anchors.fill: wallpaper
      source: wallpaper
      autoPaddingEnabled: false
      blurEnabled: stage.enableWallpaperBlur && wallpaper.ready
      blur: 1.0
      blurMax: 128
      blurMultiplier: 1.25
      contrast: -0.08
    }

    // Velvety atmospheric theme veil so wallpaper ambiance feels calm, never busy
    Rectangle {
      anchors.fill: parent
      color: Util.alpha(Commons.Color.background, wallpaper.ready ? stage.veilOpacity : 0.97)
    }

    // Gentle radial ambient halo + edge vignette behind the centerpiece
    Canvas {
      anchors.fill: parent
      property color glowColor: stage.accentTone
      property color bgColor: Commons.Color.background
      onGlowColorChanged: requestPaint()
      onBgColorChanged: requestPaint()
      onWidthChanged: requestPaint()
      onHeightChanged: requestPaint()
      onPaint: {
        var ctx = getContext("2d")
        ctx.reset()
        var cx = width * 0.5
        var cy = height * 0.36
        var r = Math.max(width, height) * 0.58
        var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        grad.addColorStop(0.0, Qt.rgba(glowColor.r, glowColor.g, glowColor.b, 0.16))
        grad.addColorStop(0.42, Qt.rgba(glowColor.r, glowColor.g, glowColor.b, 0.04))
        grad.addColorStop(1.0, Qt.rgba(bgColor.r, bgColor.g, bgColor.b, 0.56))
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, width, height)
      }
    }
  }

  // ==================== LAYER 2: TOP BAR (LOCK-SCREEN CLOCK ONLY, TOP-RIGHT) ====================
  Item {
    id: topBar
    anchors.top: parent.top
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.topMargin: Style.space(28)
    anchors.leftMargin: Style.space(36)
    anchors.rightMargin: Style.space(36)
    height: Style.space(28)

    // Top-left stays empty on purpose: break kind and duration are already legible
    // from the ring countdown and the prompt. Only the quiet clock remains (top-right).

    PlainText {
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      text: stage.currentTimeText
      color: Util.alpha(Commons.Color.foreground, 0.68)
      font.pixelSize: Style.font.title
      font.bold: false
      font.features: ({ "tnum": 1 })
    }
  }

  // ==================== LAYER 3A: SECONDARY MONITOR CALM VIEW ====================
  Item {
    visible: !stage.isPrimary
    anchors.fill: parent

    HoverHandler {
      id: secondaryHover
    }

    Column {
      anchors.centerIn: parent
      spacing: Style.space(18)

      PlainText {
        anchors.horizontalCenter: parent.horizontalCenter
        text: Model.formatMMSS(stage.displayRemainingSeconds)
        color: Commons.Color.foreground
        font.pixelSize: Math.round(Style.font.displayLarge * 1.7)
        font.bold: true
        font.features: ({ "tnum": 1 })
      }

      GuardianPet {
        id: secondaryPet
        visible: secondaryPet.hasArtwork
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(Style.space(260), stage.width * 0.34)
        height: Style.space(150)
        petPreset: stage.petPreset
        customPetPath: stage.customPetPath
        customGuardian: stage.customGuardian
        active: stage.opened && !stage.isPrimary
        paused: stage.isPaused
        compact: true
      }

      PlainText {
        anchors.horizontalCenter: parent.horizontalCenter
        text: strings.t("stage.secondary_caption")
        color: Util.alpha(Commons.Color.foreground, 0.64)
        font.pixelSize: Style.font.subtitle
      }
    }

    // Quiet escape control on secondary displays when user hovers or presses Esc.
    ShooHoldPill {
      visible: stage.escHintVisible || secondaryHover.hovered || stage.holdingShoo
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Style.space(28)
      height: Style.space(32)
      horizontalPadding: Style.space(28)
    }
  }

  // ==================== LAYER 3B: PRIMARY MONITOR FULL-CANVAS COMPOSITION ====================
  Item {
    id: primaryStage
    visible: stage.isPrimary
    anchors.fill: parent

    // Smooth Omarchy entrance (scale 0.97 -> 1.0, disabled under reduceMotion)
    scale: Style.reduceMotion ? 1.0 : (stage.stageVisibleTarget ? 1.0 : 0.97)
    Behavior on scale {
      NumberAnimation {
        duration: Style.duration(stage.opened ? 280 : 200)
        easing.type: stage.opened ? Easing.Bezier : Easing.OutCubic
        easing.bezierCurve: Style.easeOut
      }
    }

    // Full-canvas ambient water behind the composition. Independent continuous
    // time only: multi-directional waves cross and overlap like a shallow beach.
    // It is not tied to breath or progress and never scales; the breathing circle
    // beside the countdown carries the breath. Opacity 0 hides the layer (no GPU work).
    BreakTide {
      id: tide
      visible: stage.tideStrength > 0
      anchors.fill: parent
      accentColor: stage.accentTone
      tintColor: Commons.Color.foreground
      lightTheme: stage.isLightTheme
      strength: stage.tideStrength
      tideTime: stage.tideClock
      reveal: stage.stageOpacity
    }

    // Center hero stack: dynamically centered in the canvas above the enlarged GuardianPet
    Column {
      id: heroStack
      readonly property real topClearance: topBar.y + topBar.height + Style.space(8)
      readonly property real bottomClearance: guardian.y - Style.space(16)
      anchors.horizontalCenter: parent.horizontalCenter
      // Minimal draws no mascot but keeps its compact box so the hero may sit lower
      // (0.72); taller pet boxes keep the centered 0.45 placement they were composed for.
      y: Math.round(topClearance + Math.max(0, (bottomClearance - topClearance - height)
        * (stage.petPreset === "minimal" ? 0.72 : 0.45)))
      width: Math.min(Style.space(620), stage.width - Style.space(72))
      spacing: stage.height < 560 ? Style.space(8) : Style.space(14)

      // Tabular countdown + breath word over the breathing tide (no ring, no arc)
      Item {
        id: breathCore
        anchors.horizontalCenter: parent.horizontalCenter
        // Short screens get a compact core so hero + guardian + bottom bar fit
        // without the prompt/dots overlapping the guardian (verified at 640x400).
        width: Math.min(Style.space(216), Math.round(stage.height * (stage.height < 560 ? 0.18 : 0.25)))
        height: width

        // Gentle breathing circle behind the countdown: gathers inward and brighter
        // on the inhale, opens outward and softer on the exhale. No arc, no track,
        // no progress — the countdown text stays the only exact time readout.
        Rectangle {
          id: breathHalo
          anchors.centerIn: parent
          width: breathCore.width
          height: breathCore.height
          radius: width / 2
          scale: Style.reduceMotion ? 0.92 : (0.84 + (1.0 - stage.tideBreath) * 0.16)
          color: Util.alpha(stage.accentTone, 0.035 + stage.tideBreath * 0.045)
          border.width: 1
          border.color: Util.alpha(stage.accentTone, 0.12 + stage.tideBreath * 0.14)
        }

        Column {
          anchors.centerIn: parent
          spacing: Style.space(4)

          PlainText {
            anchors.horizontalCenter: parent.horizontalCenter
            text: Model.formatMMSS(stage.displayRemainingSeconds)
            color: stage.isPaused ? Commons.Color.urgent : Commons.Color.foreground
            font.pixelSize: Math.max(Style.font.title, Math.min(Math.round(Style.font.displayLarge * 1.65), Math.round(breathCore.width * 0.23)))
            font.bold: true
            font.features: ({ "tnum": 1 })
          }

          PlainText {
            anchors.horizontalCenter: parent.horizontalCenter
            // Compact short-screen core has no room for the breath words; the tide
            // still shows the phase. Paused badge always stays.
            visible: stage.height >= 560 || stage.isPaused
            // Breath words follow the same continuous clock as the tide (both break
            // kinds); under reduced motion the label stays still instead of cycling.
            text: stage.isPaused
              ? strings.t("stage.paused_badge")
              : (Style.reduceMotion
                  ? strings.t("stage.rest_badge")
                  : (stage.breathRising ? strings.t("breath.inhale") : strings.t("breath.exhale")))
            color: stage.isPaused ? Commons.Color.urgent : Util.alpha(Commons.Color.foreground, 0.62)
            font.pixelSize: Style.font.bodySmall
            font.letterSpacing: 1.0
          }
        }
      }

      // Calm curated rest prompt (frosted glass pill when paused, pure typography when resting)
      Rectangle {
        visible: stage.isPaused
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width, pausedPromptText.implicitWidth + Style.space(28))
        height: pausedPromptText.implicitHeight + Style.space(14)
        radius: height / 2
        color: Util.alpha(Commons.Color.urgent, 0.16)
        border.width: 1
        border.color: Util.alpha(Commons.Color.urgent, 0.42)

        PlainText {
          id: pausedPromptText
          anchors.centerIn: parent
          width: Math.min(implicitWidth, heroStack.width - Style.space(28))
          horizontalAlignment: Text.AlignHCenter
          wrapMode: Text.WordWrap
          text: "󰏦  " + stage.restPromptText()
          color: Commons.Color.foreground
          font.pixelSize: Style.font.subtitle
        }
      }

      PlainText {
        visible: !stage.isPaused
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.WordWrap
        text: stage.restPromptText()
        color: Commons.Color.foreground
        font.pixelSize: Style.font.heading
        font.bold: false
      }

      // Quiet cycle rhythm dots (shows where this break sits in the micro -> long cycle)
      Row {
        visible: stage.microsPerLong > 0
        anchors.horizontalCenter: parent.horizontalCenter
        spacing: Style.space(8)

        Repeater {
          model: stage.microsPerLong + 1
          Rectangle {
            required property int index
            readonly property bool isLongSlot: index === stage.microsPerLong
            readonly property bool isCurrent: stage.isLongBreak ? isLongSlot : (index === stage.microBreaksSinceLong)
            readonly property bool isDone: !stage.isLongBreak && index < stage.microBreaksSinceLong

            width: isLongSlot ? Style.space(18) : Style.space(7)
            height: Style.space(7)
            radius: height / 2
            anchors.verticalCenter: parent.verticalCenter
            color: isCurrent
              ? stage.accentTone
              : (isDone ? Util.alpha(Commons.Color.foreground, 0.52) : Util.alpha(Commons.Color.foreground, 0.18))
          }
        }
      }
    }

    // Expressive Guardian claiming the lower canvas cleanly (bounded so heroStack never overlaps on compact screens)
    GuardianPet {
      id: guardian
      readonly property real availableGuardianHeight: Math.max(
        stage.height < 560 ? Style.space(96) : Style.space(120),
        stage.height - (topBar.y + topBar.height + heroStack.implicitHeight + bottomBar.height + Style.space(76))
      )
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: bottomBar.top
      anchors.bottomMargin: Style.space(18)
      width: stage.petPreset === "seal" ? stage.width * 0.9 : Math.min(Style.space(660), stage.width * 0.62)
      // Minimal renders no mascot, but its compact box keeps the hero stack centered
      // above the controls instead of stranding the prompt with a dead band below.
      height: stage.petPreset === "minimal"
        ? Math.min(Style.space(148), availableGuardianHeight)
        : Math.min(stage.petPreset === "seal" ? stage.height * 0.48 : Math.min(Style.space(320), stage.height * 0.38), availableGuardianHeight)
      petPreset: stage.petPreset
      customPetPath: stage.customPetPath
      customGuardian: stage.customGuardian
      active: stage.opened && stage.isPrimary
      paused: stage.isPaused
      holdProgress: stage.holdProgress
      entranceEnabled: stage.isPrimary
      skipEntrance: stage.skipPetEntrance
      stageWidth: stage.width
    }

    // Ultra-quiet subordinate bottom controls (effortless to obey, deliberate to override)
    Column {
      id: bottomBar
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Style.space(30)
      spacing: Style.space(10)

      PlainText {
        visible: stage.escHintVisible || stage.feedbackText.length > 0
        anchors.horizontalCenter: parent.horizontalCenter
        text: stage.feedbackText.length > 0
          ? stage.feedbackText
          : (stage.bypassesLeft > 0
              ? strings.t("stage.esc_hint").arg(Model.formatCompactDuration(stage.displayRemainingSeconds))
              : strings.t("bypass.exhausted"))
        color: stage.feedbackText.length > 0 ? Commons.Color.urgent : Util.alpha(Commons.Color.foreground, 0.72)
        font.pixelSize: Style.font.bodySmall
      }

      Row {
        anchors.horizontalCenter: parent.horizontalCenter
        spacing: Style.space(12)
        opacity: (stage.holdingShoo || actionHover.containsMouse) ? 1.0 : 0.85
        Behavior on opacity {
          NumberAnimation {
            duration: Style.duration(160)
            easing.type: Easing.OutCubic
          }
        }

        HoverHandler {
          id: actionHover
        }

        // Liquid Glass postpone pill (always smooth frosted capsule on the atmospheric break canvas)
        Rectangle {
          visible: stage.postponeAvailable
          width: postponeLabel.implicitWidth + Style.space(30)
          height: Style.space(36)
          radius: height / 2
          color: stage.isLightTheme
            ? Qt.rgba(1, 1, 1, postponeArea.containsMouse ? 0.64 : 0.48)
            : Qt.rgba(1, 1, 1, postponeArea.containsMouse ? 0.16 : 0.10)
          border.width: 1
          border.color: stage.isLightTheme
            ? Qt.rgba(1, 1, 1, postponeArea.containsMouse ? 0.90 : 0.72)
            : Util.alpha(Commons.Color.foreground, postponeArea.containsMouse ? 0.34 : 0.22)
          scale: Style.reduceMotion ? 1.0 : (postponeArea.pressed ? 0.96 : (postponeArea.containsMouse ? 1.02 : 1.0))
          Behavior on scale {
            NumberAnimation {
              duration: Style.duration(120)
              easing.type: Easing.OutCubic
            }
          }
          Behavior on color { ColorAnimation { duration: Style.duration(140) } }

          // Liquid glass top specular sheen
          Rectangle {
            anchors.fill: parent
            anchors.margins: 1
            radius: height / 2
            gradient: Gradient {
              GradientStop { position: 0.0; color: stage.isLightTheme ? Qt.rgba(1, 1, 1, 0.46) : Qt.rgba(1, 1, 1, 0.16) }
              GradientStop { position: 0.52; color: Qt.rgba(1, 1, 1, 0.02) }
              GradientStop { position: 1.0; color: stage.isLightTheme ? Qt.rgba(0, 0, 0, 0.04) : Qt.rgba(0, 0, 0, 0.12) }
            }
          }

          PlainText {
            id: postponeLabel
            anchors.centerIn: parent
            text: strings.t("action.postpone").arg(Model.formatCompactDuration(stage.postponeSeconds))
            color: Commons.Color.foreground
            font.pixelSize: Style.font.bodySmall
          }

          MouseArea {
            id: postponeArea
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: stage.postponeRequested()
          }
        }

        // Tactile Liquid Glass Hold-to-Shoo capsule (breaks autopilot skips, never traps user)
        ShooHoldPill {
          id: shooPill
          height: Style.space(36)
          horizontalPadding: Style.space(32)
        }
      }
    }
  }

  component ShooHoldPill: Rectangle {
    id: pillRoot
    property real horizontalPadding: Style.space(32)

    width: pillLabel.implicitWidth + horizontalPadding
    height: Style.space(36)
    radius: height / 2
    color: stage.isLightTheme
      ? Qt.rgba(1, 1, 1, stage.bypassesLeft > 0 ? (pillArea.containsMouse || stage.holdingShoo ? 0.64 : 0.48) : 0.28)
      : Qt.rgba(1, 1, 1, stage.bypassesLeft > 0 ? (pillArea.containsMouse || stage.holdingShoo ? 0.16 : 0.10) : 0.05)
    border.width: 1
    border.color: stage.holdingShoo
      ? Commons.Color.warning
      : (stage.isLightTheme
          ? Qt.rgba(1, 1, 1, stage.bypassesLeft > 0 ? 0.78 : 0.44)
          : Util.alpha(Commons.Color.foreground, stage.bypassesLeft > 0 ? (pillArea.containsMouse ? 0.34 : 0.22) : 0.14))
    clip: true
    scale: Style.reduceMotion ? 1.0 : (pillArea.pressed ? 0.96 : (pillArea.containsMouse && stage.bypassesLeft > 0 ? 1.02 : 1.0))
    Behavior on scale {
      NumberAnimation {
        duration: Style.duration(120)
        easing.type: Easing.OutCubic
      }
    }
    Behavior on color { ColorAnimation { duration: Style.duration(140) } }

    // Liquid glass top specular sheen
    Rectangle {
      anchors.fill: parent
      anchors.margins: 1
      radius: height / 2
      gradient: Gradient {
        GradientStop { position: 0.0; color: stage.isLightTheme ? Qt.rgba(1, 1, 1, 0.46) : Qt.rgba(1, 1, 1, 0.16) }
        GradientStop { position: 0.52; color: Qt.rgba(1, 1, 1, 0.02) }
        GradientStop { position: 1.0; color: stage.isLightTheme ? Qt.rgba(0, 0, 0, 0.04) : Qt.rgba(0, 0, 0, 0.12) }
      }
    }

    // Pill-masked 60fps GPU-scaled liquid hold progress sweep
    Item {
      visible: stage.holdProgress > 0.004
      anchors.fill: parent
      anchors.margins: 1
      clip: true
      Rectangle {
        anchors.fill: parent
        radius: height / 2
        color: Util.alpha(Commons.Color.warning, 0.38)
        transform: Scale {
          origin.x: 0
          origin.y: 0
          xScale: Math.max(0.001, Math.min(1.0, stage.holdProgress))
        }
      }
    }

    PlainText {
      id: pillLabel
      anchors.centerIn: parent
      text: stage.holdingShoo
        ? strings.t("action.holding_shoo")
        : (stage.bypassesLeft > 0
            ? strings.t("action.hold_shoo").arg(Commons.I18n.formatNumber(stage.bypassesLeft))
            : strings.t("action.shoo_exhausted"))
      color: stage.bypassesLeft > 0
        ? Commons.Color.foreground
        : Util.alpha(Commons.Color.foreground, 0.68)
      font.pixelSize: Style.font.bodySmall
    }

    MouseArea {
      id: pillArea
      anchors.fill: parent
      hoverEnabled: true
      cursorShape: stage.bypassesLeft > 0 ? Qt.PointingHandCursor : Qt.ForbiddenCursor
      onPressed: stage.shooPressed()
      onReleased: stage.shooReleased()
      onCanceled: stage.shooReleased()
    }
  }
}
