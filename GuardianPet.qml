import QtQuick
import qs.Commons
import qs.Commons as Commons

// Expressive break companion: Cat, Corgi, Custom image, or sleek Minimal vector emblem.
// Lives gently with GPU-only breathing and reacts softly when the user holds to shoo.
Item {
  id: root

  property string petPreset: "cat"
  property string customPetPath: ""
  property bool active: true
  property bool paused: false
  property real holdProgress: 0.0
  property bool compact: false

  readonly property bool useMinimal: petPreset === "minimal"
    || (petPreset === "custom" && (customPetPath === "" || petImage.status === Image.Error))
  readonly property url imageUrl: {
    if (!active || petPreset === "minimal") return ""
    if (petPreset === "custom") {
      return customPetPath !== "" ? Util.fileUrl(customPetPath) : ""
    }
    if (petPreset === "corgi") return Qt.resolvedUrl("assets/pet-corgi.webp")
    return Qt.resolvedUrl("assets/pet-cat.webp")
  }

  // Gentle fade & dip as user holds to shoo (Cat Gatekeeper emotional cue without guilt-tripping).
  readonly property real shooOpacity: Math.max(0.36, 1.0 - holdProgress * 0.64)
  readonly property real shooOffsetY: holdProgress * Style.space(8)

  opacity: shooOpacity
  Behavior on opacity {
    NumberAnimation {
      duration: Style.duration(120)
      easing.type: Easing.OutCubic
    }
  }

  transform: Translate {
    y: root.shooOffsetY
    Behavior on y {
      NumberAnimation {
        duration: Style.duration(120)
        easing.type: Easing.OutCubic
      }
    }
  }

  // Soft ambient floor shadow beneath raster pets.
  Rectangle {
    visible: !root.useMinimal && petImage.status === Image.Ready
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
    anchors.bottomMargin: root.compact ? Style.space(2) : Style.space(4)
    width: Math.min(root.width * 0.88, Math.max(Style.space(28), petImage.paintedWidth * 0.78))
    height: root.compact ? Math.max(Style.space(6), Math.round(root.height * 0.14)) : Style.space(26)
    radius: height / 2
    color: Util.alpha(Commons.Color.background, 0.42)
  }

  AnimatedImage {
    id: petImage
    visible: !root.useMinimal
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
    width: parent.width
    height: parent.height
    source: root.imageUrl
    playing: root.active && !root.paused && !Style.reduceMotion
    fillMode: Image.PreserveAspectFit
    asynchronous: false
    cache: false
    smooth: true

    property real breathScale: 1.0
    transform: Scale {
      origin.x: petImage.width / 2
      origin.y: petImage.height
      xScale: 1.0 + (petImage.breathScale - 1.0) * 0.42
      yScale: petImage.breathScale
    }

    SequentialAnimation on breathScale {
      running: root.active && !root.useMinimal && !root.paused && !Style.reduceMotion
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

  // Minimalist geometric sleeping-cat / crescent emblem for pure typographic Omarchy setups.
  Canvas {
    id: minimalMark
    visible: root.useMinimal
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
      var w = width
      var h = height
      var cx = w * 0.5
      var cy = h * 0.56
      var rx = w * 0.34
      var ry = h * 0.28

      // Soft pillow base line
      ctx.strokeStyle = subtleColor
      ctx.lineWidth = Math.max(1.5, w * 0.012)
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.moveTo(cx - rx * 1.18, cy + ry * 0.92)
      ctx.lineTo(cx + rx * 1.18, cy + ry * 0.92)
      ctx.stroke()

      // Curled minimalist cat silhouette arc
      ctx.strokeStyle = strokeColor
      ctx.lineWidth = Math.max(2, w * 0.018)
      ctx.beginPath()
      ctx.ellipse(cx - rx * 0.85, cy - ry * 0.65, rx * 1.7, ry * 1.55)
      ctx.stroke()

      // Left & right cat ears (clean minimalist geometry)
      var headX = cx - rx * 0.36
      var headY = cy - ry * 0.56
      var earW = w * 0.075
      var earH = h * 0.17
      ctx.beginPath()
      ctx.moveTo(headX - earW * 1.1, headY + earH * 0.2)
      ctx.lineTo(headX - earW * 0.75, headY - earH)
      ctx.lineTo(headX - earW * 0.1, headY - earH * 0.15)
      ctx.moveTo(headX + earW * 0.35, headY - earH * 0.15)
      ctx.lineTo(headX + earW * 1.0, headY - earH)
      ctx.lineTo(headX + earW * 1.35, headY + earH * 0.2)
      ctx.stroke()

      // Two peaceful closed-eye arcs
      var eyeY = cy + ry * 0.05
      var eyeR = w * 0.032
      ctx.beginPath()
      ctx.arc(headX - eyeR * 1.2, eyeY, eyeR, 0.15 * Math.PI, 0.85 * Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(headX + eyeR * 1.6, eyeY, eyeR, 0.15 * Math.PI, 0.85 * Math.PI)
      ctx.stroke()

      // Curled tail flourish
      ctx.beginPath()
      ctx.arc(cx + rx * 0.52, cy + ry * 0.32, rx * 0.28, -0.25 * Math.PI, 0.65 * Math.PI)
      ctx.stroke()
    }
  }
}
