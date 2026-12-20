#version 440
// BreakTide: ambient full-screen water behind a break.
//
// Multi-directional traveling-wave surface: NVIDIA GPU Gems 1, Chapter 1,
// "Effective Water Simulation from Physical Models" (Mark Finch) — Sum of Sines
// directional-wave model (wavelength, amplitude, speed, direction):
//   https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models
// Per-pixel wave terms follow the MIT-licensed GLSL adaptation in
// CaffeineViking/osgw "gerstner.glsl":
//   https://github.com/CaffeineViking/osgw/blob/master/share/shaders/gerstner.glsl
//   Copyright (c) 2018 Erik Sven Vasconcelos Jansson
//
// Per wave: psi = dot(position, direction) * frequency + time * speed;
// height += amplitude * sin(psi); normal/slope accumulates steepness *
// amplitude * frequency * cos(psi).
// Adapted for Pausey: the wave sum is evaluated per pixel as a translucent water
// surface; six long/medium/short waves travel in different directions from
// beyond the screen edges, with slow local swell envelopes so crests naturally
// cross, pass through and wax/wane. No center origin, no zoom/breath scaling, no
// mesh grid; time only advances the phase. A very subtle hue drift follows the
// surface slope for pixel-level chroma.
//
// MIT License text (as required by the upstream license):
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the above copyright notice and this permission
// notice being included in all copies or substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//
// Rebuild the baked shader after editing this file:
//   /usr/lib/qt6/bin/qsb --qt6 -o BreakTide.frag.qsb BreakTide.frag
layout(location=0) in vec2 qt_TexCoord0;
layout(location=0) out vec4 fragColor;

layout(std140, binding=0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float aspect;
    float time;
    float reveal;
    float strength;
    float px;
    float accentR;
    float accentG;
    float accentB;
    float tintR;
    float tintG;
    float tintB;
    float lightMode;
};

const float TAU = 6.28318530718;

// One directional wave from the osgw/GPU Gems model. Position is in screen-height
// units (y down); amplitude, steepness and local swell envelope shape the crest.
void addWave(vec2 pos, float t, vec2 dir, float amplitude, float steepness,
             float wavelength, float speed, float phase0, float envelope,
             inout float height, inout vec2 slope)
{
    float k = TAU / wavelength;
    float psi = dot(pos, dir) * k + t * speed + phase0;
    float s = sin(psi);
    float c = cos(psi);
    float a = amplitude * envelope;
    height += a * s;
    // gradient of the height field (used for the soft surface light)
    slope += dir * (a * k * c * steepness * 4.0);
}

void main() {
    vec2 uv = qt_TexCoord0;
    float t = time;
    // screen-height units: square pixels in both axes, but no center/origin term
    vec2 pos = vec2(uv.x * aspect, uv.y);

    // slow domain warp keeps the interference organic instead of a regular lattice
    pos += vec2(0.040 * sin(dot(pos, vec2(0.90, 0.45)) * 1.30 + t * 0.030),
                0.032 * sin(dot(pos, vec2(-0.55, 0.85)) * 1.62 - t * 0.024));

    // slow local swell envelopes: patches drift across the canvas so wave groups
    // grow and fade instead of repeating everywhere at once (long, non-looping beats)
    float envA = 0.62 + 0.38 * sin(dot(pos, vec2(-0.42, 0.91)) * 1.05 + t * 0.034 + 1.7);
    float envB = 0.60 + 0.40 * sin(dot(pos, vec2(0.74, 0.67)) * 1.41 - t * 0.027 + 0.4);

    float height = 0.0;
    vec2 slope = vec2(0.0);

    // Six directional waves entering from off-screen at different angles:
    // two long swells, two medium cross waves, two fine shore ripples.
    addWave(pos, t, vec2(0.9703, 0.2419), 0.38, 0.42, 1.35, 0.34, 0.6, envA, height, slope);
    addWave(pos, t, vec2(0.9455, -0.3256), 0.31, 0.40, 0.94, 0.43, 2.1, envA * 0.7 + envB * 0.3, height, slope);
    addWave(pos, t, vec2(0.8290, 0.5592), 0.29, 0.38, 0.50, 0.86, 4.0, envB, height, slope);
    addWave(pos, t, vec2(0.7986, -0.6018), 0.25, 0.36, 0.36, 1.10, 1.3, envB, height, slope);
    addWave(pos, t, vec2(-0.4695, 0.8829), 0.21, 0.30, 0.26, 1.42, 5.2, envA * 0.5 + envB * 0.5, height, slope);
    addWave(pos, t, vec2(0.5299, -0.8480), 0.14, 0.28, 0.16, 1.76, 3.3, envB * 0.6 + envA * 0.4, height, slope);

    // Soft translucent crest ribbons: wide, airy troughs, no hard lines.
    float crest = clamp(0.5 + 0.5 * height * 1.55, 0.0, 1.0);
    float band = pow(crest, 2.0);

    // Soft directional surface light from upper-left (gradient dot light).
    vec2 lightDir = normalize(vec2(-0.58, 0.81));
    float lit = clamp(dot(slope, lightDir), -1.0, 1.0);
    float shade = 0.86 + 0.14 * lit;
    float glint = smoothstep(0.55, 0.98, lit);

    // Breath only lives in the countdown's own circle (BreakStage); this water
    // clock is independent and only fades in/out (never zooms or scales).
    float bloom = smoothstep(0.0, 1.0, reveal);

    vec3 accent = vec3(accentR, accentG, accentB);
    vec3 tint = vec3(tintR, tintG, tintB);
    vec3 base = mix(accent, tint, 0.22);

    // subtle pixel chroma: tiny warm/cool hue drift along the surface slope
    float fr = clamp(lit * 0.65, -1.0, 1.0) * 0.16;
    vec3 hue = vec3(1.0 - fr, 1.0, 1.0 + fr);

    // strength 1.0 = the authored v3 look (tideOpacity 50); 0..2 scales the water
    // premultiplied alpha/rgb together. Even at 2.0 alpha stays <= ~0.36, so the
    // countdown and prompt keep strong contrast on dark and light themes.
    float waveAmp = mix(0.175, 0.14, lightMode) * clamp(strength, 0.0, 2.0);
    float waveA = band * shade * waveAmp * bloom;
    vec3 glintCol = mix(accent, tint, 0.60);
    vec3 rgb = base * hue * waveA + glintCol * glint * 0.07 * waveAmp * bloom;

    float alpha = clamp(waveA + glint * 0.03 * waveAmp * bloom, 0.0, 1.0);
    fragColor = vec4(rgb, alpha) * qt_Opacity;
}
