import QtQuick
import QtQuick.Effects
import Quickshell
import qs.Commons
import qs.Commons as Commons

// Bespoke monochrome Pausey brand mark tinted dynamically via MultiEffect.
Item {
  id: root

  property real iconSize: Style.space(15)
  property color color: Commons.Color.foreground

  width: iconSize
  height: iconSize
  implicitWidth: iconSize
  implicitHeight: iconSize

  // Invisible bounds box so Omarchy's IconContentBounds measures exact icon footprint.
  Rectangle {
    anchors.fill: parent
    color: "transparent"
  }

  Image {
    id: markImage
    anchors.fill: parent
    source: Qt.resolvedUrl("assets/pausey-mark.svg")
    sourceSize: Qt.size(
      Math.max(16, Math.round(root.width * (Screen.devicePixelRatio || 1))),
      Math.max(16, Math.round(root.height * (Screen.devicePixelRatio || 1)))
    )
    fillMode: Image.PreserveAspectFit
    smooth: true
    mipmap: true
    visible: false
  }

  MultiEffect {
    anchors.fill: markImage
    source: markImage
    colorization: 1.0
    colorizationColor: root.color
  }
}
