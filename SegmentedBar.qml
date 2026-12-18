import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Pixel-symmetric equal-width segmented control built purely on Omarchy's native
// flat design tokens (transparent unselected surface for zero double-alpha on
// translucent popups, exact Style.cornerRadius adherence, unified selection chrome).
Item {
  id: root

  // Each option: { value, label, subtitle?, icon? }
  property var options: []
  property string value: ""
  property int cursorIndex: -1
  property color foreground: Commons.Color.popups.text
  property color accent: Commons.Color.accent
  property string fontFamily: Style.font.family
  property real fontSize: Style.font.bodySmall
  property real subtitleSize: Style.font.caption
  property real segmentHeight: Style.space(30)
  property real spacing: Style.space(6)
  property bool compact: false

  signal changed(string value)

  implicitHeight: segmentHeight
  height: implicitHeight

  readonly property int count: Array.isArray(options) ? options.length : 0
  readonly property int baseWidth: count > 0
    ? Math.max(Style.space(28), Math.floor((width - spacing * Math.max(0, count - 1)) / count))
    : 0

  Row {
    id: row
    anchors.fill: parent
    spacing: root.spacing

    Repeater {
      model: root.options

      delegate: BorderSurface {
        id: seg
        required property var modelData
        required property int index

        readonly property string optValue: String(modelData.value !== undefined ? modelData.value : "")
        readonly property string optLabel: String(modelData.label !== undefined ? modelData.label : "")
        readonly property string optSubtitle: modelData.subtitle ? String(modelData.subtitle) : ""
        readonly property string optIcon: modelData.icon ? String(modelData.icon) : ""
        readonly property bool isSelected: optValue === root.value
        readonly property bool isHot: segMouse.containsMouse || root.cursorIndex === index

        width: index === root.count - 1
          ? Math.max(0, root.width - root.baseWidth * (root.count - 1) - root.spacing * Math.max(0, root.count - 1))
          : root.baseWidth
        height: root.segmentHeight
        radius: Style.cornerRadius

        color: segMouse.pressed
          ? Style.pressedFillFor(root.foreground, root.accent)
          : (isSelected
              ? Style.selectedFillFor(root.foreground, root.accent)
              : (isHot ? Style.hoverFillFor(root.foreground, root.accent) : "transparent"))
        borderSpec: isSelected
          ? Border.flat(Util.alpha(root.accent, 0.72), Style.normalBorderWidth)
          : Border.controlSpec(isHot ? "hover-cursor" : "normal", root.foreground, root.accent)

        Behavior on color { ColorAnimation { duration: Style.duration(100) } }
        scale: (Style.reduceMotion || !segMouse.pressed) ? 1.0 : 0.97
        Behavior on scale {
          NumberAnimation {
            duration: Style.duration(90)
            easing.type: Easing.OutCubic
          }
        }

        Column {
          anchors.centerIn: parent
          width: Math.max(0, parent.width - Style.space(root.compact ? 6 : 10))
          spacing: Style.space(1)

          Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: Style.space(4)

            PlainText {
              visible: seg.optIcon !== ""
              anchors.verticalCenter: parent.verticalCenter
              text: seg.optIcon
              color: seg.isSelected ? Style.selectedStateColor(root.foreground, root.accent) : Util.alpha(root.foreground, 0.72)
              font.family: root.fontFamily
              font.pixelSize: root.fontSize
            }

            PlainText {
              anchors.verticalCenter: parent.verticalCenter
              text: seg.optLabel
              color: seg.isSelected ? Style.selectedStateColor(root.foreground, root.accent) : root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize
              font.bold: seg.isSelected
              elide: Text.ElideRight
            }
          }

          PlainText {
            visible: seg.optSubtitle !== ""
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: seg.optSubtitle
            color: seg.isSelected
              ? Util.alpha(Style.selectedStateColor(root.foreground, root.accent), 0.86)
              : Util.alpha(root.foreground, 0.72)
            font.family: root.fontFamily
            font.pixelSize: root.subtitleSize
            elide: Text.ElideRight
          }
        }

        MouseArea {
          id: segMouse
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: root.changed(seg.optValue)
        }
      }
    }
  }
}
