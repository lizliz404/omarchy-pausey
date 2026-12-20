import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Single Settings chip for the break tide: one pill with an inline progress bar.
// Tap toggles 0 <-> last non-zero; horizontal drag sets 0..100; wheel steps by 5.
// The owning panel persists `committed(value)` through the existing settings path.
Item {
  id: root

  property int value: 50
  property int lastNonZero: 50
  property string label: ""
  property string offLabel: ""
  property color foreground: Commons.Color.popups.text
  property color accent: Commons.Color.accent
  property color mutedColor: Util.alpha(foreground, 0.72)
  property color trackColor: Util.alpha(foreground, 0.14)
  property string fontFamily: Style.font.family
  property bool hasCursor: false
  property bool dragging: false
  property real liveValue: value
  property bool _dragMoved: false
  property real _pressX: 0

  readonly property real shown: dragging ? liveValue : value
  readonly property real progress: Math.max(0, Math.min(1, shown / 100))
  readonly property real dragThreshold: Math.max(4, Style.space(4))
  signal committed(int value)

  implicitHeight: Style.space(42)

  onValueChanged: if (!dragging) liveValue = value

  function valueFromX(x) {
    var margin = Style.space(12)
    var w = Math.max(1, width - margin * 2)
    var frac = Math.max(0, Math.min(1, (x - margin) / w))
    return Math.round(frac * 100)
  }
  function restoreValue() { return root.lastNonZero > 0 ? root.lastNonZero : 50 }
  function activateClick() { root.committed(root.value > 0 ? 0 : root.restoreValue()) }
  function stepBy(delta) {
    var next = Math.max(0, Math.min(100, Math.round(root.shown + delta)))
    root.committed(next)
  }
  function beginDrag(x) {
    root.dragging = true
    root._dragMoved = false
    root._pressX = x
    root.liveValue = root.value
  }
  function dragTo(x) {
    if (!root.dragging) return root.liveValue
    if (!root._dragMoved && Math.abs(x - root._pressX) < root.dragThreshold) return root.liveValue
    root._dragMoved = true
    root.liveValue = root.valueFromX(x)
    return root.liveValue
  }
  function finishDrag() {
    if (!root.dragging) return
    root.dragging = false
    if (root._dragMoved) root.committed(Math.max(0, Math.min(100, Math.round(root.liveValue))))
    else root.activateClick()
    root.liveValue = root.value
  }

  BorderSurface {
    anchors.fill: parent
    radius: Style.cornerRadius
    color: mouseArea.pressed
      ? Style.pressedFillFor(root.foreground, root.accent)
      : ((mouseArea.containsMouse || root.hasCursor)
          ? Style.hoverFillFor(root.foreground, root.accent)
          : Style.normalFillFor(root.foreground, root.accent))
    borderSpec: Border.controlSpec((mouseArea.containsMouse || root.hasCursor) ? "hover-cursor" : "normal", root.foreground, root.accent)
  }

  Item {
    anchors.fill: parent
    anchors.leftMargin: Style.space(12)
    anchors.rightMargin: Style.space(12)

    PlainText {
      id: chipLabel
      anchors.left: parent.left
      anchors.right: chipValue.left
      anchors.rightMargin: Style.space(8)
      anchors.top: parent.top
      anchors.topMargin: Style.space(7)
      text: root.label
      color: root.hasCursor ? root.accent : root.foreground
      font.family: root.fontFamily
      font.pixelSize: Style.font.bodySmall
      elide: Text.ElideRight
    }

    PlainText {
      id: chipValue
      anchors.right: parent.right
      anchors.top: parent.top
      anchors.topMargin: Style.space(7)
      text: root.shown > 0 ? Commons.I18n.formatNumber(Math.round(root.shown)) + "%" : root.offLabel
      color: root.shown > 0 ? root.foreground : root.mutedColor
      font.family: root.fontFamily
      font.pixelSize: Style.font.caption
      font.features: ({ "tnum": 1 })
    }

    Rectangle {
      id: barTrack
      anchors.left: parent.left
      anchors.right: parent.right
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Style.space(7)
      height: Style.space(3)
      radius: height / 2
      color: root.trackColor

      Rectangle {
        height: parent.height
        radius: parent.radius
        color: root.accent
        width: Math.round(parent.width * root.progress)
      }
    }
  }

  MouseArea {
    id: mouseArea
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    acceptedButtons: Qt.LeftButton
    onPressed: function(mouse) {
      if (mouse.button === Qt.LeftButton) root.beginDrag(mouse.x)
    }
    onPositionChanged: function(mouse) {
      if (root.dragging) root.dragTo(mouse.x)
    }
    onReleased: function(mouse) {
      if (mouse.button === Qt.LeftButton) root.finishDrag()
    }
    onCanceled: {
      root.dragging = false
      root.liveValue = root.value
      root._dragMoved = false
    }
    onWheel: function(wheel) {
      if (wheel.angleDelta.y !== 0) root.stepBy(wheel.angleDelta.y > 0 ? 5 : -5)
    }
  }
}
