import QtQuick
import qs.Commons
import qs.Commons as Commons

// Living monochrome Pausey brand mark drawn on a cooperative QML Canvas.
// Adapts silhouette to the current break rhythm ("working", "warning", "break",
// "deferred", "standby") without shader dependencies so Wayland and offscreen
// captures render identically.
Item {
  id: root

  property real iconSize: Style.space(15)
  property color color: Commons.Color.foreground
  // Supported moods: "working" | "warning" | "break" | "deferred" | "standby"
  property string mood: "working"
  // Gate background animations when hosted inside a hidden panel window.
  property bool active: true

  // Internal animation phases (active only during "warning" or "break").
  property real blinkPhase: 0.0
  property real breathPhase: 0.0

  width: iconSize
  height: iconSize
  implicitWidth: iconSize
  implicitHeight: iconSize

  onColorChanged: canvas.requestPaint()
  onMoodChanged: {
    blinkPhase = (mood === "warning" && Style.reduceMotion) ? 0.42 : 0.0
    breathPhase = 0.0
    canvas.requestPaint()
  }
  onBlinkPhaseChanged: canvas.requestPaint()
  onBreathPhaseChanged: canvas.requestPaint()
  onWidthChanged: canvas.requestPaint()
  onHeightChanged: canvas.requestPaint()

  // Invisible bounds box so Omarchy's IconContentBounds measures exact icon footprint.
  Rectangle {
    anchors.fill: parent
    color: "transparent"
  }

  // Calm eye-blink pulse during final 60s warning (paused when hidden, inactive, or reduceMotion).
  SequentialAnimation {
    running: root.active && root.visible && root.mood === "warning" && !Style.reduceMotion
    loops: Animation.Infinite

    PauseAnimation { duration: 1950 }
    NumberAnimation {
      target: root
      property: "blinkPhase"
      from: 0.0
      to: 0.92
      duration: 115
      easing.type: Easing.InCubic
    }
    NumberAnimation {
      target: root
      property: "blinkPhase"
      from: 0.92
      to: 0.0
      duration: 165
      easing.type: Easing.OutCubic
    }
  }

  // Subtle sleeping-eyelid breathing during an active break.
  SequentialAnimation {
    running: root.active && root.visible && root.mood === "break" && !Style.reduceMotion
    loops: Animation.Infinite

    NumberAnimation {
      target: root
      property: "breathPhase"
      from: 0.0
      to: 1.0
      duration: 1600
      easing.type: Easing.InOutSine
    }
    NumberAnimation {
      target: root
      property: "breathPhase"
      from: 1.0
      to: 0.0
      duration: 1600
      easing.type: Easing.InOutSine
    }
  }

  Canvas {
    id: canvas
    anchors.fill: parent
    antialiasing: true
    renderStrategy: Canvas.Cooperative

    onPaint: {
      var ctx = getContext("2d")
      ctx.reset()
      var side = Math.min(width, height)
      if (side <= 0) return

      var s = side / 24.0
      var ox = (width - 24.0 * s) / 2.0
      var oy = (height - 24.0 * s) / 2.0
      ctx.translate(ox, oy)
      ctx.scale(s, s)

      ctx.strokeStyle = root.color
      ctx.fillStyle = root.color
      ctx.lineWidth = 2.1
      ctx.lineCap = "round"
      ctx.lineJoin = "round"

      var m = String(root.mood || "working")

      if (m === "break") {
        // Serene closed sleeping eye with delicate resting lashes + gentle breath lift.
        var lift = root.breathPhase * 0.65
        ctx.beginPath()
        ctx.moveTo(3.5, 11.1 - lift * 0.4)
        ctx.bezierCurveTo(6.5, 16.0 - lift, 9.6, 17.0 - lift, 12.0, 17.0 - lift)
        ctx.bezierCurveTo(14.4, 17.0 - lift, 17.5, 16.0 - lift, 20.5, 11.1 - lift * 0.4)
        ctx.stroke()

        // Three crisp downward resting lashes
        ctx.lineWidth = 1.9
        ctx.beginPath()
        ctx.moveTo(8.1, 16.4 - lift)
        ctx.lineTo(7.1, 18.8 - lift)
        ctx.moveTo(12.0, 17.2 - lift)
        ctx.lineTo(12.0, 19.7 - lift)
        ctx.moveTo(15.9, 16.4 - lift)
        ctx.lineTo(16.9, 18.8 - lift)
        ctx.stroke()
        return
      }

      if (m === "standby") {
        // Quiet closed sleeping lid echoing "break" with two subtle side lashes and a soft z-dot.
        ctx.beginPath()
        ctx.moveTo(3.8, 12.2)
        ctx.bezierCurveTo(6.8, 16.4, 9.7, 17.4, 12.0, 17.4)
        ctx.bezierCurveTo(14.3, 17.4, 17.2, 16.4, 20.2, 12.2)
        ctx.stroke()

        // Delicate outer rest lashes (distinguishes closed eyelid from a smile)
        ctx.lineWidth = 1.75
        ctx.beginPath()
        ctx.moveTo(7.4, 16.1)
        ctx.lineTo(6.3, 18.2)
        ctx.moveTo(16.6, 16.1)
        ctx.lineTo(17.7, 18.2)
        ctx.stroke()

        // Tiny floating sleep dot at top-right
        ctx.beginPath()
        ctx.arc(17.6, 6.8, 1.35, 0, Math.PI * 2)
        ctx.fill()
        return
      }

      if (m === "deferred") {
        // Calm half-lidded eye with a quiet single horizontal holding dash.
        ctx.beginPath()
        ctx.moveTo(3.5, 11.5)
        ctx.bezierCurveTo(6.2, 7.6, 9.1, 6.2, 12.0, 6.2)
        ctx.bezierCurveTo(14.9, 6.2, 17.8, 7.6, 20.5, 11.5)
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(6.0, 15.6)
        ctx.bezierCurveTo(7.8, 17.7, 9.8, 18.7, 12.0, 18.7)
        ctx.bezierCurveTo(14.2, 18.7, 16.2, 17.7, 18.0, 15.6)
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(8.8, 12.2)
        ctx.lineTo(15.2, 12.2)
        ctx.stroke()
        return
      }

      // "working" or "warning" (with optional blink interpolation).
      var b = m === "warning" ? Math.max(0, Math.min(1, root.blinkPhase)) : 0.0
      var topY1 = 11.25 + b * 1.15
      var topCtrlY = 6.75 + b * 7.25
      var topMidY = 5.0 + b * 9.8

      // Upper eyelid arc
      ctx.beginPath()
      ctx.moveTo(3.5, topY1)
      ctx.bezierCurveTo(6.1, topCtrlY, 9.1, topMidY, 12.0, topMidY)
      ctx.bezierCurveTo(14.9, topMidY, 17.9, topCtrlY, 20.5, topY1)
      ctx.stroke()

      // Lower eyelid arc (softens gently during blink)
      var lowAlpha = 1.0 - b * 0.45
      ctx.save()
      ctx.globalAlpha = lowAlpha
      ctx.beginPath()
      ctx.moveTo(5.75, 15.35)
      ctx.bezierCurveTo(7.65, 17.8, 9.75, 19.0, 12.0, 19.0)
      ctx.bezierCurveTo(14.25, 19.0, 16.35, 17.8, 18.25, 15.35)
      ctx.stroke()
      ctx.restore()

      // Twin vertical pause bars (tuck under lid as eye blinks)
      if (b < 0.72) {
        var barTop = 9.5 + b * 3.1
        var barBot = 14.5 - b * 0.7
        if (barBot > barTop + 0.3) {
          ctx.save()
          ctx.globalAlpha = 1.0 - b * 1.1
          ctx.beginPath()
          ctx.moveTo(9.75, barTop)
          ctx.lineTo(9.75, barBot)
          ctx.moveTo(14.25, barTop)
          ctx.lineTo(14.25, barBot)
          ctx.stroke()
          ctx.restore()
        }
      }
    }
  }
}
