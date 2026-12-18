import QtQuick
import qs.Commons
import qs.Commons as Commons
import "GuardianRenderers.js" as Renderers

// Pure-code HiDPI Canvas renderer for built-in "cel", "pixel2d", and "voxel3d" guardians.
// Zero offscreen timers when compact, hidden, paused in idle, or under Style.reduceMotion.
Item {
  id: root

  property string petStyle: "cel" // "cel" | "pixel2d" | "voxel3d"
  property string poseState: "idle" // "walkIn" | "idle" | "walkOut"
  property bool active: true
  property bool paused: false
  property bool compact: false
  property real timeSec: 0.0

  readonly property real dpr: Math.max(1, Screen.devicePixelRatio || 1)
  readonly property bool animRunning: root.active
    && root.visible
    && !root.compact
    && !Style.reduceMotion
    && (!root.paused || root.poseState !== "idle")

  // Reactive theme bindings so live Omarchy theme switches always repaint the Canvas.
  property color themeAccent: Commons.Color.accent
  property color themeForeground: Commons.Color.foreground
  property color themeBackground: Commons.Color.background
  property color themeUrgent: Commons.Color.urgent

  function repaint() {
    if (canvas.visible && canvas.width > 0 && canvas.height > 0) {
      canvas.requestPaint()
    }
  }

  onPetStyleChanged: repaint()
  onPoseStateChanged: repaint()
  onPausedChanged: repaint()
  onCompactChanged: repaint()
  onTimeSecChanged: repaint()
  onThemeAccentChanged: repaint()
  onThemeForegroundChanged: repaint()
  onThemeBackgroundChanged: repaint()
  onThemeUrgentChanged: repaint()

  Connections {
    target: Style
    function onReduceMotionChanged() {
      if (Style.reduceMotion) root.timeSec = 0.0
      root.repaint()
    }
  }

  Timer {
    id: animTimer
    interval: root.petStyle === "voxel3d" ? 42 : 68
    repeat: true
    running: root.animRunning
    onTriggered: root.timeSec += interval / 1000.0
  }

  Canvas {
    id: canvas
    anchors.fill: parent
    visible: root.visible
    antialiasing: root.petStyle !== "pixel2d"
    renderStrategy: Canvas.Cooperative
    canvasSize: Qt.size(Math.max(1, Math.round(width * root.dpr)), Math.max(1, Math.round(height * root.dpr)))
    canvasWindow: Qt.rect(0, 0, canvasSize.width, canvasSize.height)

    onWidthChanged: root.repaint()
    onHeightChanged: root.repaint()
    onVisibleChanged: if (visible) root.repaint()

    onPaint: {
      var ctx = getContext("2d")
      ctx.reset()
      if (width <= 0 || height <= 0) return
      ctx.save()
      ctx.scale(root.dpr, root.dpr)
      Renderers.renderGuardian(ctx, width, height, {
        style: root.petStyle,
        state: root.poseState,
        compact: root.compact,
        paused: root.paused,
        timeSec: Style.reduceMotion ? 0.0 : root.timeSec,
        accentColor: root.themeAccent,
        foregroundColor: root.themeForeground,
        backgroundColor: root.themeBackground
      })
      ctx.restore()
    }
  }
}
