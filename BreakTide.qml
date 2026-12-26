import QtQuick
import qs.Commons
import qs.Commons as Commons

// BreakTide — ambient full-screen water behind a break.
// Six long/medium/short directional waves travel from off-screen at different
// angles and overlap, pass through and wax/wane locally like a shallow beach
// surface. No center origin, no geometric grid, no single sweep, no zoom or
// breath-driven scaling: time only advances the wave phases, while the separate
// breathing circle lives beside the countdown in BreakStage. A very subtle hue
// drift follows the surface slope for pixel-level chroma.
// Multi-directional wave model adapted from CaffeineViking/osgw "gerstner.glsl"
// (MIT, Copyright (c) 2018 Erik Sven Vasconcelos Jansson), itself based on Mark
// Finch's GPU Gems 1 Ch.1 water model; full attribution and license live in
// BreakTide.frag.
// All clocks come from BreakStage, so pausing freezes the surface and reduced
// motion renders one still frame (see BreakStage.qml). strength multiplies the
// water energy: 1.0 is the authored look (tideOpacity 50), default 25 is quieter, 0 hides the shader.
//
// Shader source: BreakTide.frag (GLSL 440 fragment shader).
// Reproducible build provenance (verified byte-for-byte):
//   Compiler:   /usr/lib/qt6/bin/qsb (qsb 6.12.1, package qt6-shadertools 6.12.1-1)
//   Command:    /usr/lib/qt6/bin/qsb --qt6 -o BreakTide.frag.qsb BreakTide.frag
//   Container:  QSB_VERSION 9, Fragment stage, 6 shaders
//               (SPIR-V 100, GLSL 100 es, GLSL 120, GLSL 150, HLSL 50, MSL 12)
//   Input  SHA-256 (BreakTide.frag):     3381792e9f68012188ad60b154ac9a20bee8cf7acaca7189fc38c878a355f9ac
//   Output SHA-256 (BreakTide.frag.qsb): 658fc3b5672120dbb3f88778885711cb868cc6e783a3f992f83c9905ea770f13
// On a software Qt Quick backend (no GPU shaders) Qt skips the ShaderEffect and
// this layer draws nothing; the countdown, pet, prompt and controls stay usable.
// Everything is driven from BreakStage, so no timer or loop runs while idle.
Item {
  id: root

  property color accentColor: Commons.Color.accent
  property color tintColor: Commons.Color.foreground
  property bool lightTheme: false
  property real tideTime: 0.0
  property real reveal: 1.0
  property real strength: 1.0

  // Swells are wide gradients, so rendering the shader into a capped-size layer
  // (<= 1120px long edge) and upscaling looks identical while bounding GPU cost
  // on 4K displays. The layer is a single cheap FBO, only alive while open.
  readonly property real renderScale: Math.min(1.0, 1120 / Math.max(1, Math.max(root.width, root.height)))

  ShaderEffect {
    id: shader
    width: Math.max(1, Math.round(root.width * root.renderScale))
    height: Math.max(1, Math.round(root.height * root.renderScale))
    visible: root.strength > 0
    transformOrigin: Item.TopLeft
    transform: Scale {
      origin.x: 0
      origin.y: 0
      xScale: root.width / Math.max(1, shader.width)
      yScale: root.height / Math.max(1, shader.height)
    }
    layer.enabled: true
    layer.smooth: true
    fragmentShader: "BreakTide.frag.qsb"

    // Uniform order must mirror the buffer layout in BreakTide.frag.
    property real aspect: root.width / Math.max(1, root.height)
    property real time: root.tideTime
    property real reveal: root.reveal
    property real strength: root.strength
    property real px: 1.0 / Math.max(1, root.height)
    property real accentR: root.accentColor.r
    property real accentG: root.accentColor.g
    property real accentB: root.accentColor.b
    property real tintR: root.tintColor.r
    property real tintG: root.tintColor.g
    property real tintB: root.tintColor.b
    property real lightMode: root.lightTheme ? 1.0 : 0.0
  }
}
