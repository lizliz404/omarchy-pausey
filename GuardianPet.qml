import QtQuick
import qs.Commons
import qs.Commons as Commons
import "PauseyModel.js" as Model
import "GuardianRenderers.js" as Renderers

// Expressive break companion: Cat, Corgi, Cel, Pixel2D, Voxel3D, Custom pack/image, or Minimal emblem.
// Supports the 3-phase Gatekeeper choreography (walkIn -> settle/idle -> walkOut)
// while honoring Style.reduceMotion and nearest-neighbor pixel scaling.
Item {
  id: root

  property string petPreset: "minimal"
  property string customPetPath: ""
  property var customGuardian: null
  property bool active: true
  property bool paused: false
  property real holdProgress: 0.0
  property bool compact: false
  property bool entranceEnabled: false
  property bool skipEntrance: false
  property real stageWidth: 1200

  readonly property alias proceduralSpriteItem: proceduralSprite

  // Internal choreography state (Phase 1 stride -> Phase 2 settle).
  property bool walkingIn: false
  property bool walkingPose: false
  property real strideX: 0.0
  property real stepY: 0.0
  property real strideTilt: 0.0
  property real walkOpacity: 0.0
  property real restOpacity: 1.0
  property real settleScaleX: 1.0
  property real settleScaleY: 1.0

  readonly property bool isProcedural: Model.isProceduralPet(petPreset)
  readonly property bool isCustom: Model.isCustomPetPreset(petPreset)
  readonly property string effectiveCustomIdlePath: (customGuardian && customGuardian.idlePath)
    ? String(customGuardian.idlePath) : customPetPath
  readonly property string effectiveCustomWalkInPath: (customGuardian && customGuardian.hasWalkIn && customGuardian.walkInPath)
    ? String(customGuardian.walkInPath) : ""
  readonly property string effectiveCustomWalkOutPath: (customGuardian && customGuardian.hasWalkOut && customGuardian.walkOutPath)
    ? String(customGuardian.walkOutPath) : ""
  readonly property string effectiveCustomThumbPath: (customGuardian && customGuardian.thumbnailPath)
    ? String(customGuardian.thumbnailPath) : effectiveCustomIdlePath
  readonly property bool nearestScaling: isCustom && !!customGuardian && customGuardian.scaling === "nearest"
  readonly property bool hasCustomWalkIn: isCustom && effectiveCustomWalkInPath !== ""
  readonly property bool hasCustomWalkOut: isCustom && effectiveCustomWalkOutPath !== ""
  readonly property bool isShooingOut: !compact && active && holdProgress > 0.02

  readonly property bool seal: petPreset === "seal"
  // Missing image files (e.g. private pets not shipped publicly) fall back
  // to the minimal mark instead of depending on bundled assets.
  readonly property bool useMinimal: seal || petPreset === "minimal"
    || (isCustom && effectiveCustomIdlePath === "")
    || (imageUrl !== "" && petImage.status === Image.Error)
  readonly property bool supportsWalkEntrance: !compact
    && entranceEnabled
    && !skipEntrance
    && !Style.reduceMotion
    && (isProcedural || hasCustomWalkIn)

  readonly property url imageUrl: {
    if (!active || petPreset === "minimal" || isProcedural) return ""
    if (isCustom) {
      var p = compact ? effectiveCustomThumbPath : effectiveCustomIdlePath
      return p !== "" ? Util.fileUrl(p) : ""
    }
    if (petPreset === "corgi") return Qt.resolvedUrl("assets/pet-corgi.webp")
    return Qt.resolvedUrl("assets/pet-cat.webp")
  }

  readonly property url walkImageUrl: {
    if (!active || petPreset === "minimal" || isProcedural) return ""
    if (isShooingOut && hasCustomWalkOut) return Util.fileUrl(effectiveCustomWalkOutPath)
    if (isCustom) return effectiveCustomWalkInPath !== "" ? Util.fileUrl(effectiveCustomWalkInPath) : ""
    if (petPreset === "corgi") return Qt.resolvedUrl("assets/pet-corgi-walk.webp")
    if (petPreset === "cat") return Qt.resolvedUrl("assets/pet-cat-walk.webp")
    return ""
  }

  // Phase 3: Hold-to-Shoo scoots the pet back toward the right edge ("exit the way it entered").
  readonly property real shooOpacity: Math.max(0.28, 1.0 - holdProgress * 0.72)
  readonly property real shooOffsetX: Style.reduceMotion ? 0 : holdProgress * Style.space(120)
  readonly property real shooOffsetY: Style.reduceMotion ? 0 : holdProgress * Style.space(8)

  function resetPose() {
    entranceAnim.stop()
    root.walkingIn = false
    root.walkingPose = false
    root.strideX = 0.0
    root.stepY = 0.0
    root.strideTilt = 0.0
    root.walkOpacity = 0.0
    root.restOpacity = 1.0
    root.settleScaleX = 1.0
    root.settleScaleY = 1.0
  }

  function startEntrance() {
    if (!root.active || !root.supportsWalkEntrance) {
      resetPose()
      return
    }
    entranceAnim.stop()
    root.walkingIn = true
    root.walkingPose = true
    root.strideX = root.isCustom ? (root.stageWidth + root.width) / 2 : Math.max(420, root.stageWidth * 0.56)
    root.stepY = 0.0
    root.strideTilt = 0.0
    root.walkOpacity = 1.0
    root.restOpacity = 0.0
    root.settleScaleX = 1.0
    root.settleScaleY = 1.0
    entranceAnim.restart()
  }

  onActiveChanged: {
    if (active) startEntrance()
    else resetPose()
  }

  onSupportsWalkEntranceChanged: {
    if (!supportsWalkEntrance) resetPose()
  }

  Component.onCompleted: {
    if (active && supportsWalkEntrance) startEntrance()
  }

  SequentialAnimation {
    id: entranceAnim

    PauseAnimation {
      duration: 80
    }

    // Phase 1: Stride in smoothly from the right edge (780ms, lively 3-step bob + subtle tilt).
    ParallelAnimation {
      NumberAnimation {
        target: root
        property: "strideX"
        to: 0.0
        duration: root.isCustom ? 2496 : 780
        easing.type: root.isCustom ? Easing.Linear : Easing.OutCubic
      }

      SequentialAnimation {
        NumberAnimation { target: root; property: "stepY"; from: 0; to: -14; duration: 130; easing.type: Easing.OutQuad }
        NumberAnimation { target: root; property: "stepY"; from: -14; to: 0; duration: 130; easing.type: Easing.InQuad }
        NumberAnimation { target: root; property: "stepY"; from: 0; to: -12; duration: 130; easing.type: Easing.OutQuad }
        NumberAnimation { target: root; property: "stepY"; from: -12; to: 0; duration: 130; easing.type: Easing.InQuad }
        NumberAnimation { target: root; property: "stepY"; from: 0; to: -9; duration: 130; easing.type: Easing.OutQuad }
        NumberAnimation { target: root; property: "stepY"; from: -9; to: 0; duration: 130; easing.type: Easing.InQuad }
      }

      SequentialAnimation {
        NumberAnimation { target: root; property: "strideTilt"; from: 0; to: -2.5; duration: 130; easing.type: Easing.InOutSine }
        NumberAnimation { target: root; property: "strideTilt"; from: -2.5; to: 2.0; duration: 180; easing.type: Easing.InOutSine }
        NumberAnimation { target: root; property: "strideTilt"; from: 2.0; to: -1.8; duration: 180; easing.type: Easing.InOutSine }
        NumberAnimation { target: root; property: "strideTilt"; from: -1.8; to: 1.2; duration: 150; easing.type: Easing.InOutSine }
        NumberAnimation { target: root; property: "strideTilt"; from: 1.2; to: 0.0; duration: 140; easing.type: Easing.OutCubic }
      }
    }

    ScriptAction {
      script: root.walkingPose = false
    }

    // Phase 2: Flop & claim the screen (140ms crossfade + soft squash-and-stretch settle).
    ParallelAnimation {
      NumberAnimation {
        target: root
        property: "walkOpacity"
        to: 0.0
        duration: 140
        easing.type: Easing.OutCubic
      }
      NumberAnimation {
        target: root
        property: "restOpacity"
        to: 1.0
        duration: 140
        easing.type: Easing.OutCubic
      }
      NumberAnimation {
        target: root
        property: "settleScaleX"
        from: 1.06
        to: 1.0
        duration: 220
        easing.type: Easing.OutBack
      }
      NumberAnimation {
        target: root
        property: "settleScaleY"
        from: 0.91
        to: 1.0
        duration: 220
        easing.type: Easing.OutBack
      }
    }

    ScriptAction {
      script: root.walkingIn = false
    }
  }

  opacity: shooOpacity
  Behavior on opacity {
    NumberAnimation {
      duration: Style.reduceMotion ? 90 : 120
      easing.type: Easing.OutCubic
    }
  }

  // Keep horizontal glide on the root container; apply vertical bounce and stride tilt
  // only to spriteStage so the floor shadow stays planted on the ground.
  transform: Translate {
    x: root.strideX + root.shooOffsetX
    Behavior on x {
      enabled: !root.walkingIn
      NumberAnimation {
        duration: Style.duration(140)
        easing.type: Easing.OutCubic
      }
    }
  }

  // Soft feathered radial floor shadow (natural on both light and dark Omarchy themes).
  Canvas {
    visible: !root.compact && !root.useMinimal && root.petPreset !== "voxel3d"
      && (root.isProcedural || petImage.status === Image.Ready || walkImage.status === Image.Ready)
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
    anchors.bottomMargin: Style.space(2)
    width: Math.max(
      Style.space(148),
      root.isProcedural
        ? Math.min(parent.width * 0.45, Style.space(240))
        : Math.max(petImage.paintedWidth, walkImage.paintedWidth * 0.72) * 0.82
    )
    height: Style.space(28)
    renderStrategy: Canvas.Cooperative
    property bool isLight: Commons.Color.background.hslLightness > 0.5
    onIsLightChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()
    onVisibleChanged: if (visible) requestPaint()
    onPaint: {
      var ctx = getContext("2d")
      ctx.reset()
      if (width <= 0 || height <= 0) return
      ctx.save()
      ctx.translate(width / 2, height / 2)
      ctx.scale(width / 2, height / 2)
      var grad = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1.0)
      grad.addColorStop(0.0, isLight ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.34)")
      grad.addColorStop(0.6, isLight ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.14)")
      grad.addColorStop(1.0, "rgba(0,0,0,0)")
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  Item {
    id: spriteStage
    anchors.fill: parent
    transform: [
      Translate {
        y: (root.isCustom ? 0 : root.stepY) + root.shooOffsetY
        Behavior on y {
          enabled: !root.walkingIn
          NumberAnimation {
            duration: Style.duration(120)
            easing.type: Easing.OutCubic
          }
        }
      },
      Rotation {
        origin.x: spriteStage.width / 2
        origin.y: spriteStage.height
        angle: (root.petPreset === "pixel2d" || root.isCustom) ? 0 : root.strideTilt
      }
    ]

    // Pure-code procedural guardian ("cel", "pixel2d", "voxel3d") — compact & full stage.
    ProceduralGuardian {
      id: proceduralSprite
      visible: !root.useMinimal && root.isProcedural && root.active
      anchors.horizontalCenter: parent.horizontalCenter
      y: root.compact ? Math.round((parent.height - height) / 2) : (parent.height - height)
      width: parent.width
      height: parent.height
      petStyle: root.petPreset
      poseState: root.compact ? "idle" : (root.isShooingOut ? "walkOut" : (root.walkingPose ? "walkIn" : "idle"))
      active: root.active
      paused: root.paused
      compact: root.compact
      transform: Scale {
        origin.x: proceduralSprite.width / 2
        origin.y: proceduralSprite.height
        xScale: (root.compact || root.petPreset === "pixel2d") ? 1.0 : root.settleScaleX
        yScale: (root.compact || root.petPreset === "pixel2d") ? 1.0 : root.settleScaleY
      }
    }

    // Phase 1 walking / Phase 3 shoo-out animated sprite.
    AnimatedImage {
      id: walkImage
      visible: !root.compact && root.isCustom && !Style.reduceMotion && root.walkImageUrl !== ""
        && (root.walkOpacity > 0.005 || (root.isShooingOut && root.hasCustomWalkOut))
      opacity: (root.isShooingOut && root.hasCustomWalkOut) ? 1.0 : root.walkOpacity
      anchors.horizontalCenter: parent.horizontalCenter
      y: parent.height - height
      width: parent.width
      height: parent.height
      source: visible ? root.walkImageUrl : ""
      playing: visible && root.active && !root.paused && !Style.reduceMotion
      sourceSize: Qt.size(0, Math.max(64, Math.round(parent.height * (Screen.devicePixelRatio || 1))))
      fillMode: Image.PreserveAspectFit
      asynchronous: true
      smooth: !root.nearestScaling
    }

    // Compact badge thumbnail (static downscaled single frame — avoids multi-frame AnimatedImage RAM in Panel/Peek).
    Image {
      id: compactThumb
      visible: root.compact && !root.useMinimal && !root.isProcedural && root.imageUrl !== ""
      anchors.horizontalCenter: parent.horizontalCenter
      y: Math.round((parent.height - height) / 2)
      width: parent.width
      height: parent.height
      source: visible ? root.imageUrl : ""
      sourceSize: Qt.size(0, Math.max(64, Math.round(parent.height * (Screen.devicePixelRatio || 1))))
      fillMode: Image.PreserveAspectFit
      asynchronous: true
      smooth: !root.nearestScaling
      mipmap: !root.nearestScaling
    }

    // Phase 2 settled animated sprite (full break stage only; unmounted in compact badges).
    AnimatedImage {
      id: petImage
      visible: !root.compact && !root.useMinimal && !root.isProcedural
        && !(root.isShooingOut && root.hasCustomWalkOut) && root.restOpacity > 0.005
      opacity: root.restOpacity
      anchors.horizontalCenter: parent.horizontalCenter
      y: parent.height - height
      width: parent.width
      height: parent.height
      source: (!root.compact && !root.useMinimal && !root.isProcedural) ? root.imageUrl : ""
      playing: !root.compact && root.active && !root.paused && !Style.reduceMotion
      sourceSize: Qt.size(0, Math.max(64, Math.round(parent.height * (Screen.devicePixelRatio || 1))))
      fillMode: Image.PreserveAspectFit
      asynchronous: true
      smooth: !root.nearestScaling

      property real breathScale: 1.0
      transform: Scale {
        origin.x: petImage.width / 2
        origin.y: petImage.height
        xScale: root.isCustom ? 1.0 : root.settleScaleX * (1.0 + (petImage.breathScale - 1.0) * 0.42)
        yScale: root.isCustom ? 1.0 : root.settleScaleY * petImage.breathScale
      }

      SequentialAnimation on breathScale {
        running: !root.compact && root.active && !root.useMinimal && !root.isProcedural
          && !root.nearestScaling && !root.paused && !root.walkingIn && !Style.reduceMotion
        loops: Animation.Infinite
        NumberAnimation {
          from: 1.0
          to: 1.022
          duration: Style.duration(2200)
          easing.type: Easing.InOutSine
        }
        NumberAnimation {
          from: 1.022
          to: 1.0
          duration: Style.duration(2400)
          easing.type: Easing.InOutSine
        }
      }
    }
  }

  Seal {
    anchors.fill: parent
    visible: root.seal
    active: root.seal && root.active
    compact: root.compact
    enter: root.entranceEnabled && !root.skipEntrance && !root.paused
    stageWidth: root.stageWidth
  }

  Canvas {
    id: minimalMark
    visible: root.useMinimal && !root.seal
    anchors.centerIn: parent
    width: Math.min(parent.width, Style.space(root.compact ? 112 : 168))
    height: Math.min(parent.height, Style.space(root.compact ? 72 : 108))

    property color strokeColor: root.paused ? Commons.Color.urgent : Commons.Color.accent
    property color subtleColor: Util.alpha(Commons.Color.foreground, 0.28)
    onStrokeColorChanged: requestPaint()
    onSubtleColorChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
      var ctx = getContext("2d")
      ctx.reset()
      Renderers.renderGuardian(ctx, width, height, {
        style: "minimal",
        compact: root.compact,
        paused: root.paused,
        accentColor: strokeColor,
        foregroundColor: subtleColor,
        backgroundColor: Commons.Color.background
      })
    }
  }
}
