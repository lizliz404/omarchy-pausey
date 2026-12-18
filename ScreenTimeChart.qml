import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model

// Magpie-inspired screen-time bar chart supporting 1D (24h), 7D (7 days), and 30D (30 days)
// with crisp horizontal reference gridlines, right-aligned Y-axis scale, exact bar-center X ticks,
// sharp/rounded Omarchy theme parity, and an inline hover popover above the active bar.
Item {
  id: root

  property string range: "1d" // "1d" | "7d" | "30d"
  property var buckets: []
  property int ceilingSeconds: 1800
  property color foreground: Commons.Color.popups.text
  property color accent: Commons.Color.accent
  property color muted: Util.alpha(Commons.Color.popups.text, 0.72)
  property color subtle: Util.alpha(Commons.Color.popups.text, 0.60)
  readonly property bool isLightTheme: Commons.Color.background.hslLightness > 0.5
  property string fontFamily: Style.font.family
  property var strings: null
  property int hoveredIndex: -1

  readonly property int bucketCount: Array.isArray(buckets) ? buckets.length : 0
  readonly property real yAxisWidth: Style.space(26)
  readonly property real plotHeight: Style.space(82)
  readonly property real axisHeight: Style.space(15)
  readonly property real topReserve: Style.space(18)

  implicitHeight: topReserve + plotHeight + Style.space(4) + axisHeight

  function bucketAt(idx) {
    if (!Array.isArray(buckets) || idx < 0 || idx >= buckets.length) return null
    return buckets[idx]
  }

  function formatCeilingLabel(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0))
    if (s >= 3600) {
      var h = s / 3600
      return (Math.abs(h - Math.round(h)) < 0.05 ? Math.round(h) : h.toFixed(1)) + "h"
    }
    return Math.round(s / 60) + "m"
  }

  function barCenterX(idx) {
    if (bucketCount <= 0 || plotArea.width <= 0) return 0
    var gap = range === "30d" ? Style.space(2) : (range === "7d" ? Style.space(8) : Style.space(2))
    var colW = (plotArea.width - gap * Math.max(0, bucketCount - 1)) / bucketCount
    return idx * (colW + gap) + colW / 2
  }

  function hoveredTooltipText() {
    var b = bucketAt(hoveredIndex)
    if (!b) return ""
    var txt = b.label + " · " + Model.formatDurationHuman(b.seconds)
    if (b.breaks > 0 && strings) {
      txt += " · " + strings.tn("usage.rested_count", b.breaks).arg(Commons.I18n.formatNumber(b.breaks))
    }
    return txt
  }

  onBucketsChanged: gridCanvas.requestPaint()
  onCeilingSecondsChanged: gridCanvas.requestPaint()
  onForegroundChanged: gridCanvas.requestPaint()
  onAccentChanged: gridCanvas.requestPaint()
  onIsLightThemeChanged: gridCanvas.requestPaint()
  onRangeChanged: {
    hoveredIndex = -1
    gridCanvas.requestPaint()
  }

  Connections {
    target: Style
    function onEffectiveSpacingScaleChanged() { gridCanvas.requestPaint() }
  }

  // Inline floating hover badge pinned directly over the hovered bar (clamped inside bounds).
  BorderSurface {
    id: hoverTip
    visible: root.hoveredIndex >= 0 && root.hoveredIndex < root.bucketCount
    z: 4
    y: 0
    x: {
      if (!visible) return 0
      var cx = plotArea.x + root.barCenterX(root.hoveredIndex)
      var raw = Math.round(cx - width / 2)
      return Math.max(0, Math.min(root.width - width, raw))
    }
    implicitWidth: tipText.implicitWidth + Style.space(12)
    implicitHeight: Style.space(17)
    radius: Style.cornerRadius > 0 ? Math.min(Style.cornerRadius, Style.space(4)) : 0
    color: Commons.Color.tooltip.background
    borderSpec: Border.localOrSurfaceSpec(
      "tooltip", "border", Util.alpha(root.accent, 0.55), Commons.Color.tooltip.border, 1
    )

    PlainText {
      id: tipText
      anchors.centerIn: parent
      text: root.hoveredTooltipText()
      color: Commons.Color.tooltip.text
      font.family: root.fontFamily
      font.pixelSize: Math.max(9, Style.font.caption - 1)
      font.bold: true
      font.features: ({ "tnum": 1 })
    }
  }

  // Main plot region (left of right-aligned Y-axis labels).
  Item {
    id: plotArea
    x: 0
    y: root.topReserve
    width: Math.max(Style.space(80), root.width - root.yAxisWidth - Style.space(4))
    height: root.plotHeight

    // Subtle dashed horizontal gridlines at 0%, 50%, 100% ceiling (Magpie / system-monitor style).
    Canvas {
      id: gridCanvas
      anchors.fill: parent
      renderStrategy: Canvas.Cooperative
      onWidthChanged: requestPaint()
      onHeightChanged: requestPaint()
      onPaint: {
        var ctx = getContext("2d")
        ctx.reset()
        if (width <= 0 || height <= 0) return
        var topY = Style.space(10)
        var botY = height - 1
        var midY = Math.round((topY + botY) / 2) + 0.5

        ctx.strokeStyle = Util.alpha(root.foreground, root.isLightTheme ? 0.16 : 0.12)
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        // Top 100% ceiling guide
        ctx.beginPath()
        ctx.moveTo(0, Math.round(topY) + 0.5)
        ctx.lineTo(width, Math.round(topY) + 0.5)
        // Mid 50% ceiling guide
        ctx.moveTo(0, midY)
        ctx.lineTo(width, midY)
        ctx.stroke()

        // Solid crisp baseline
        ctx.setLineDash([])
        ctx.strokeStyle = Util.alpha(root.foreground, root.isLightTheme ? 0.24 : 0.18)
        ctx.beginPath()
        ctx.moveTo(0, botY + 0.5)
        ctx.lineTo(width, botY + 0.5)
        ctx.stroke()
      }
    }

    Row {
      id: barsRow
      anchors.fill: parent
      spacing: root.range === "7d" ? Style.space(8) : Style.space(2)

      readonly property real colW: root.bucketCount > 0
        ? Math.max(2, (width - spacing * Math.max(0, root.bucketCount - 1)) / root.bucketCount)
        : 0
      readonly property real barMaxH: Math.max(Style.space(24), height - Style.space(11))

      Repeater {
        model: root.bucketCount

        delegate: Item {
          id: barCell
          required property int index
          readonly property var item: root.bucketAt(index)
          readonly property int sec: item ? Math.max(0, Number(item.seconds) || 0) : 0
          readonly property int brk: item ? Math.max(0, Number(item.breaks) || 0) : 0
          readonly property bool isCur: item ? item.isCurrent === true : false
          readonly property bool isHov: root.hoveredIndex === index
          readonly property real frac: root.ceilingSeconds > 0 ? Math.min(1, sec / root.ceilingSeconds) : 0
          readonly property real barH: sec > 0 ? Math.max(Style.space(3), Math.round(barsRow.barMaxH * frac)) : Style.space(2)
          readonly property real barRad: Style.cornerRadius > 0 ? Math.min(Style.space(2), Style.cornerRadius) : 0

          width: barsRow.colW
          height: barsRow.height

          // Faint vertical hover crosshair column
          Rectangle {
            visible: barCell.isHov
            anchors.fill: parent
            color: Util.alpha(root.accent, 0.10)
            radius: barCell.barRad
          }

          // Break completion marker above the bar (square on sharp themes, round on rounded themes)
          Rectangle {
            visible: barCell.brk > 0
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: barRect.top
            anchors.bottomMargin: Style.space(3)
            width: barCell.brk >= 2 ? Style.space(5) : Style.space(4)
            height: width
            radius: Style.cornerRadius > 0 ? width / 2 : 0
            color: barCell.isCur || barCell.isHov ? root.foreground : root.accent
          }

          Rectangle {
            id: barRect
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 1
            width: parent.width
            height: barCell.barH
            radius: barCell.barRad
            color: barCell.sec > 0
              ? (barCell.isHov
                  ? root.foreground
                  : (barCell.isCur ? root.accent : Util.alpha(root.accent, 0.62)))
              : Util.alpha(root.foreground, barCell.isCur ? 0.24 : 0.08)

            Behavior on height {
              NumberAnimation {
                duration: Style.duration(180)
                easing.type: Easing.OutCubic
              }
            }
          }
        }
      }
    }

    // Single continuous hover scrub surface so 2px gaps between bars never flicker the tooltip.
    MouseArea {
      anchors.fill: barsRow
      hoverEnabled: true
      function updateIndex(mx) {
        if (root.bucketCount <= 0 || barsRow.width <= 0) {
          root.hoveredIndex = -1
          return
        }
        var stride = barsRow.colW + barsRow.spacing
        var idx = stride > 0 ? Math.floor(Math.max(0, mx) / stride) : 0
        root.hoveredIndex = Math.max(0, Math.min(root.bucketCount - 1, idx))
      }
      onEntered: updateIndex(mouseX)
      onPositionChanged: function(mouse) { updateIndex(mouse.x) }
      onExited: root.hoveredIndex = -1
    }
  }

  // Right-aligned Y-axis scale labels (100% ceiling and 50% midpoint)
  Item {
    x: plotArea.x + plotArea.width + Style.space(4)
    y: root.topReserve
    width: root.yAxisWidth
    height: root.plotHeight

    PlainText {
      anchors.right: parent.right
      y: Style.space(3)
      text: root.formatCeilingLabel(root.ceilingSeconds)
      color: root.subtle
      font.family: root.fontFamily
      font.pixelSize: Math.max(9, Style.font.caption - 1)
    }

    PlainText {
      anchors.right: parent.right
      y: Math.round((Style.space(10) + parent.height) / 2) - Math.round(implicitHeight / 2)
      text: root.formatCeilingLabel(Math.round(root.ceilingSeconds / 2))
      color: root.subtle
      font.family: root.fontFamily
      font.pixelSize: Math.max(9, Style.font.caption - 1)
    }
  }

  // Exact bar-center aligned X-axis ticks (zero drift between labels and bar columns!)
  Item {
    id: xAxisRow
    x: plotArea.x
    y: root.topReserve + root.plotHeight + Style.space(4)
    width: plotArea.width
    height: root.axisHeight

    Repeater {
      model: {
        if (root.range === "1d") return [0, 6, 12, 18, 23]
        if (root.range === "7d") return [0, 1, 2, 3, 4, 5, 6]
        return [0, 9, 19, 29]
      }

      delegate: PlainText {
        required property int modelData
        readonly property var b: root.bucketAt(modelData)
        readonly property real cx: root.barCenterX(modelData)
        x: {
          if (root.range !== "7d") {
            if (modelData === 0) return 0
            if (modelData >= root.bucketCount - 1) return Math.max(0, xAxisRow.width - implicitWidth)
          }
          return Math.max(0, Math.min(xAxisRow.width - implicitWidth, Math.round(cx - implicitWidth / 2)))
        }
        anchors.verticalCenter: parent.verticalCenter
        text: b ? String(b.key || "") : ""
        color: (b && b.isCurrent) ? root.foreground : root.subtle
        font.family: root.fontFamily
        font.pixelSize: Math.max(9, Style.font.caption - 1)
        font.bold: !!(b && b.isCurrent)
      }
    }
  }
}
