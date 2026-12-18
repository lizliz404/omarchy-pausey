import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Single capsule rail with one sliding thumb (the native Omarchy form).
// One BorderSurface track, no gaps, no per-segment borders; the labels are
// equal cells of the same rail. All chrome comes from native Style tokens.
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
  // Retained for API compatibility. The rail is always one capsule with no gaps.
  property real spacing: Style.space(6)
  property bool compact: false
  property bool pill: false

  signal changed(string value)

  implicitHeight: segmentHeight
  height: implicitHeight

  readonly property int count: Array.isArray(options) ? options.length : 0
  readonly property int selectedIndex: {
    for (var i = 0; i < count; i++) {
      var option = options[i]
      if (option && String(option.value !== undefined ? option.value : "") === value) return i
    }
    return 0
  }
  readonly property real cellWidth: count > 0 ? width / count : 0
  readonly property real thumbInset: Math.max(1, Style.space(2))

  BorderSurface {
    id: track
    anchors.fill: parent
    radius: height / 2
    color: Style.normalFillFor(root.foreground, root.accent)
    borderSpec: Border.controlSpec("normal", root.foreground, root.accent)

    BorderSurface {
      id: thumb
      visible: root.count > 0
      y: root.thumbInset
      height: Math.max(0, track.height - root.thumbInset * 2)
      width: Math.max(0, root.cellWidth - root.thumbInset * 2)
      x: root.selectedIndex * root.cellWidth + root.thumbInset
      radius: height / 2
      color: Style.selectedFillFor(root.foreground, root.accent)
      borderSpec: Border.flat(Util.alpha(root.accent, 0.72), Style.normalBorderWidth)

      Behavior on x {
        enabled: !Style.reduceMotion
        NumberAnimation {
          duration: 180
          easing.type: Easing.OutCubic
        }
      }
    }

    Row {
      anchors.fill: parent

      Repeater {
        model: root.options

        delegate: Item {
          id: cell
          required property var modelData
          required property int index

          readonly property string optValue: String(modelData.value !== undefined ? modelData.value : "")
          readonly property string optLabel: String(modelData.label !== undefined ? modelData.label : "")
          readonly property string optSubtitle: modelData.subtitle ? String(modelData.subtitle) : ""
          readonly property string optIcon: modelData.icon ? String(modelData.icon) : ""
          readonly property bool isSelected: index === root.selectedIndex
          readonly property bool isHot: cellMouse.containsMouse || root.cursorIndex === index

          width: root.cellWidth
          height: track.height

          Rectangle {
            anchors.centerIn: parent
            visible: cell.isHot && !cell.isSelected
            width: Math.max(0, cell.width - root.thumbInset * 2)
            height: Math.max(0, cell.height - root.thumbInset * 2)
            radius: height / 2
            color: Style.hoverFillFor(root.foreground, root.accent)
          }

          Column {
            anchors.centerIn: parent
            width: Math.max(0, cell.width - Style.space(root.compact ? 6 : 10))
            spacing: Style.space(1)

            Row {
              anchors.horizontalCenter: parent.horizontalCenter
              spacing: Style.space(4)

              PlainText {
                visible: cell.optIcon !== ""
                anchors.verticalCenter: parent.verticalCenter
                text: cell.optIcon
                color: cell.isSelected
                  ? Style.selectedStateColor(root.foreground, root.accent)
                  : Util.alpha(root.foreground, 0.72)
                font.family: root.fontFamily
                font.pixelSize: root.fontSize
              }

              PlainText {
                anchors.verticalCenter: parent.verticalCenter
                text: cell.optLabel
                color: cell.isSelected
                  ? Style.selectedStateColor(root.foreground, root.accent)
                  : Util.alpha(root.foreground, 0.72)
                font.family: root.fontFamily
                font.pixelSize: root.fontSize
                font.bold: cell.isSelected
                elide: Text.ElideRight
              }
            }

            PlainText {
              visible: cell.optSubtitle !== ""
              width: parent.width
              horizontalAlignment: Text.AlignHCenter
              text: cell.optSubtitle
              color: cell.isSelected
                ? Util.alpha(Style.selectedStateColor(root.foreground, root.accent), 0.86)
                : Util.alpha(root.foreground, 0.72)
              font.family: root.fontFamily
              font.pixelSize: root.subtitleSize
              elide: Text.ElideRight
            }
          }

          MouseArea {
            id: cellMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: root.changed(cell.optValue)
          }
        }
      }
    }
  }
}
