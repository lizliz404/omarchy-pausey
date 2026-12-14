import QtQuick
import qs.Commons

// Safe plain-text wrapper: never interprets markup or loads external resources.
Text {
  textFormat: Text.PlainText
  font.family: Style.font.family
  font.pixelSize: Style.font.body
}
