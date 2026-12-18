.pragma library

// Pure-code HiDPI Canvas guardian renderers for Pausey v1.5:
//   1) "cel"     - Cel-shaded anime cat with bold ink outlines & 4-leg stride
//   2) "pixel2d" - Integer-snapped 2D pixel sprite cat (walk & idle frames)
//   3) "voxel3d" - Fake-3D sprite-stacking voxel cat with turntable & trot

var PALETTES = {
  cel: {
    ink: "#1E1B24",
    fur: "#F59E42",
    furShadow: "#D47122",
    furHighlight: "#FFD38E",
    cream: "#FFF6E8",
    creamShadow: "#E8D5BC",
    pink: "#F48FB1",
    pinkDeep: "#DC6A94",
    eyeIris: "#3B8258",
    eyePupil: "#1E1B24",
    bell: "#FACC15",
    bellShadow: "#CA8A04"
  },
  pixel: {
    K: "#1D1926",
    O: "#F39237",
    D: "#C9651E",
    L: "#FFC478",
    W: "#FFF5E2",
    S: "#E4CFAF",
    P: "#F28BA8",
    E: "#1D1926",
    I: "#3E8B5F",
    G: "#FFFFFF",
    Y: "#FACC15"
  }
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v)
}

function hexToRgb(colorStr) {
  var raw = String(colorStr || "#F39237").trim()
  if (raw.indexOf("rgb") === 0) {
    var m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
    if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) }
  }
  var s = raw.replace("#", "")
  if (s.length === 3) {
    s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2)
  }
  var n = parseInt(s.slice(0, 6), 16)
  if (!isFinite(n)) return { r: 243, g: 146, b: 55 }
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function shadeHex(hex, factor) {
  var rgb = hexToRgb(hex)
  var r = Math.max(0, Math.min(255, Math.round(rgb.r * factor)))
  var g = Math.max(0, Math.min(255, Math.round(rgb.g * factor)))
  var b = Math.max(0, Math.min(255, Math.round(rgb.b * factor)))
  return "rgb(" + r + "," + g + "," + b + ")"
}

function colorToCss(c, fallback) {
  if (!c) return fallback || "#60A5FA"
  if (typeof c === "string") return c
  if (typeof c.r === "number" && typeof c.g === "number" && typeof c.b === "number") {
    var r = Math.max(0, Math.min(255, Math.round(c.r * 255)))
    var g = Math.max(0, Math.min(255, Math.round(c.g * 255)))
    var b = Math.max(0, Math.min(255, Math.round(c.b * 255)))
    var a = typeof c.a === "number" ? clamp01(c.a) : 1
    return "rgba(" + r + "," + g + "," + b + "," + a.toFixed(3) + ")"
  }
  return fallback || "#60A5FA"
}

function addRoundRect(ctx, x, y, w, h, r) {
  var rad = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5))
  if (typeof ctx.roundedRect === "function") {
    ctx.roundedRect(x, y, w, h, rad, rad)
    return
  }
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rad)
    return
  }
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

function isBlinking(timeSec) {
  var cycle = timeSec % 3.6
  if (cycle > 3.36 && cycle < 3.54) {
    var u = (cycle - 3.36) / 0.18
    return Math.sin(u * Math.PI)
  }
  return 0
}

// ============================================================================
// 1. CEL-SHADED ANIME CAT
// ============================================================================

function drawCelEar(ctx, bx, by, tipX, tipY, rx, ry, innerTipX, innerTipY, p, inkW) {
  // Outer ear
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  ctx.moveTo(bx, by)
  ctx.quadraticCurveTo((bx + tipX) * 0.5 - 2, (by + tipY) * 0.5, tipX, tipY)
  ctx.quadraticCurveTo((rx + tipX) * 0.5 + 2, (ry + tipY) * 0.5, rx, ry)
  ctx.closePath()
  ctx.fill()

  // Subtle cel shadow on outer rim
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.moveTo(tipX, tipY)
  ctx.quadraticCurveTo((rx + tipX) * 0.5 + 2, (ry + tipY) * 0.5, rx, ry)
  ctx.lineTo((bx + rx) * 0.55, (by + ry) * 0.55)
  ctx.closePath()
  ctx.fill()

  // Pink inner triangle
  ctx.fillStyle = p.pink
  ctx.beginPath()
  ctx.moveTo(bx * 0.65 + rx * 0.35, by * 0.65 + ry * 0.35)
  ctx.lineTo(innerTipX, innerTipY)
  ctx.lineTo(bx * 0.25 + rx * 0.75, by * 0.25 + ry * 0.75)
  ctx.closePath()
  ctx.fill()

  // Crisp ink outline
  ctx.beginPath()
  ctx.moveTo(bx, by)
  ctx.quadraticCurveTo((bx + tipX) * 0.5 - 2, (by + tipY) * 0.5, tipX, tipY)
  ctx.quadraticCurveTo((rx + tipX) * 0.5 + 2, (ry + tipY) * 0.5, rx, ry)
  ctx.stroke()
}

function drawCelAnimeEye(ctx, cx, cy, rX, rY, blinkAmt, lookOffsetX, happySquint, p, inkW) {
  if (happySquint || blinkAmt > 0.72) {
    ctx.strokeStyle = p.ink
    ctx.lineWidth = Math.max(2.0, inkW * 0.95)
    ctx.beginPath()
    if (happySquint) {
      ctx.arc(cx, cy + rY * 0.25, rX * 0.95, Math.PI * 1.15, Math.PI * 1.85)
    } else {
      ctx.moveTo(cx - rX * 0.95, cy + rY * 0.15)
      ctx.quadraticCurveTo(cx, cy + rY * 0.5, cx + rX * 0.95, cy + rY * 0.15)
    }
    ctx.stroke()
    return
  }

  var openScale = 1.0 - blinkAmt * 0.85
  var h = rY * openScale

  // Eye white base
  ctx.fillStyle = "#FFFFFF"
  ctx.beginPath()
  ctx.ellipse(cx, cy, rX, h, 0, 0, Math.PI * 2)
  ctx.fill()

  // Emerald anime iris
  ctx.fillStyle = p.eyeIris
  ctx.beginPath()
  ctx.ellipse(cx + lookOffsetX, cy + h * 0.05, rX * 0.78, h * 0.86, 0, 0, Math.PI * 2)
  ctx.fill()

  // Upper dark pupil / cel shadow band inside eye
  ctx.fillStyle = p.eyePupil
  ctx.beginPath()
  ctx.ellipse(cx + lookOffsetX, cy - h * 0.1, rX * 0.52, h * 0.58, 0, 0, Math.PI * 2)
  ctx.fill()

  // Main glossy catchlight
  ctx.fillStyle = "#FFFFFF"
  ctx.beginPath()
  ctx.arc(cx + lookOffsetX - rX * 0.3, cy - h * 0.3, Math.max(1.4, rX * 0.28), 0, Math.PI * 2)
  ctx.fill()

  // Tiny lower sparkle
  ctx.beginPath()
  ctx.arc(cx + lookOffsetX + rX * 0.28, cy + h * 0.34, Math.max(0.9, rX * 0.14), 0, Math.PI * 2)
  ctx.fill()

  // Bold upper anime lash outline
  ctx.strokeStyle = p.ink
  ctx.lineWidth = Math.max(2.0, inkW * 0.95)
  ctx.beginPath()
  ctx.ellipse(cx, cy, rX, h, 0, Math.PI * 1.02, Math.PI * 1.98)
  ctx.stroke()
}

function drawCelHead(ctx, hx, hy, scale, blinkAmt, lookX, paused, earTwitch, accentCss, p, inkW) {
  ctx.save()
  ctx.translate(hx, hy)
  ctx.scale(scale, scale)

  // Ears behind head
  drawCelEar(ctx, -36, -12, -45, -52 + earTwitch * 2.5, -12, -31, -39, -43 + earTwitch * 2, p, inkW)
  drawCelEar(ctx, 12, -31, 45, -52 - earTwitch * 1.5, 36, -12, 39, -43 - earTwitch * 1.2, p, inkW)

  // Head silhouette (chubby anime cheek contour)
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.moveTo(0, -35)
  ctx.bezierCurveTo(28, -35, 43, -18, 43, 4)
  ctx.bezierCurveTo(45, 22, 27, 34, 0, 34)
  ctx.bezierCurveTo(-27, 34, -45, 22, -43, 4)
  ctx.bezierCurveTo(-43, -18, -28, -35, 0, -35)
  ctx.closePath()
  ctx.fill()

  // Soft cel shadow crescent along lower-right cheek
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.moveTo(15, -31)
  ctx.bezierCurveTo(36, -24, 43, -6, 42, 8)
  ctx.bezierCurveTo(40, 23, 24, 33, 0, 33)
  ctx.bezierCurveTo(18, 25, 29, 13, 29, -4)
  ctx.bezierCurveTo(29, -16, 23, -26, 15, -31)
  ctx.closePath()
  ctx.fill()

  // Warm forehead highlight crescent
  ctx.fillStyle = p.furHighlight
  ctx.beginPath()
  ctx.ellipse(-13, -22, 13, 5.5, -0.25, 0, Math.PI * 2)
  ctx.fill()

  // Cream muzzle/chin patch
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(0, 17, 25, 14, 0, 0, Math.PI * 2)
  ctx.fill()

  // Tabby stripes on forehead & cheeks
  ctx.fillStyle = p.furShadow
  for (var i = -1; i <= 1; i++) {
    ctx.beginPath()
    addRoundRect(ctx, i * 8 - 2.2, -33, 4.4, i === 0 ? 11 : 8, 2.2)
    ctx.fill()
  }
  ctx.beginPath()
  addRoundRect(ctx, -39, 3, 9, 3.6, 1.8)
  addRoundRect(ctx, -37, 10, 8, 3.4, 1.7)
  addRoundRect(ctx, 30, 3, 9, 3.6, 1.8)
  addRoundRect(ctx, 29, 10, 8, 3.4, 1.7)
  ctx.fill()

  // Head ink outline
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  ctx.moveTo(0, -35)
  ctx.bezierCurveTo(28, -35, 43, -18, 43, 4)
  ctx.bezierCurveTo(45, 22, 27, 34, 0, 34)
  ctx.bezierCurveTo(-27, 34, -45, 22, -43, 4)
  ctx.bezierCurveTo(-43, -18, -28, -35, 0, -35)
  ctx.stroke()

  // Rosy anime blush
  ctx.fillStyle = "rgba(244, 143, 177, 0.45)"
  ctx.beginPath()
  ctx.ellipse(-24, 12, 7.5, 4.2, 0, 0, Math.PI * 2)
  ctx.ellipse(24, 12, 7.5, 4.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Expressive anime eyes
  drawCelAnimeEye(ctx, -16, 1, 7.8, 9.2, blinkAmt, lookX, paused, p, inkW)
  drawCelAnimeEye(ctx, 16, 1, 7.8, 9.2, blinkAmt, lookX, paused, p, inkW)

  // Cute pink triangle nose
  ctx.fillStyle = p.pinkDeep
  ctx.beginPath()
  ctx.moveTo(-3.6, 10.5)
  ctx.lineTo(3.6, 10.5)
  ctx.lineTo(0, 14.8)
  ctx.closePath()
  ctx.fill()

  // ":3" kitty mouth
  ctx.strokeStyle = p.ink
  ctx.lineWidth = Math.max(1.7, inkW * 0.72)
  ctx.beginPath()
  ctx.moveTo(0, 14.5)
  ctx.lineTo(0, 16.5)
  ctx.arc(-4.2, 16.8, 4.2, 0, Math.PI * 0.85)
  ctx.moveTo(0, 16.5)
  ctx.arc(4.2, 16.8, 4.2, Math.PI * 0.15, Math.PI)
  ctx.stroke()

  // Delicate whiskers
  ctx.strokeStyle = p.ink
  ctx.lineWidth = Math.max(1.3, inkW * 0.52)
  ctx.beginPath()
  ctx.moveTo(-31, 8); ctx.lineTo(-49, 5)
  ctx.moveTo(-32, 14); ctx.lineTo(-50, 15)
  ctx.moveTo(31, 8); ctx.lineTo(49, 5)
  ctx.moveTo(32, 14); ctx.lineTo(50, 15)
  ctx.stroke()

  ctx.restore()
}

function drawCelLeg(ctx, hipX, hipY, angle, length, thickness, isShadowed, p, inkW) {
  ctx.save()
  ctx.translate(hipX, hipY)
  ctx.rotate(angle)

  var pawY = length
  var halfW = thickness * 0.5

  // Main upper leg
  ctx.fillStyle = isShadowed ? p.furShadow : p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  addRoundRect(ctx, -halfW, -halfW * 0.5, thickness, pawY + halfW * 0.6, halfW)
  ctx.fill()
  ctx.stroke()

  // Cream paw sock
  ctx.fillStyle = isShadowed ? p.creamShadow : p.cream
  ctx.beginPath()
  ctx.ellipse(-1.5, pawY, halfW * 1.15, halfW * 0.9, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.restore()
}

function drawCelCat(ctx, w, h, opts) {
  var p = PALETTES.cel
  var state = opts.state || "idle"
  var compact = opts.compact === true
  var paused = opts.paused === true
  var t = opts.timeSec || 0
  var accentCss = colorToCss(opts.accentColor, "#60A5FA")

  ctx.save()
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  if (compact) {
    // Bust/loaf hero icon tuned cleanly for 44x44 panel badge & 62x52 peek card.
    var s = Math.min(w / 128, h / 118)
    ctx.translate(w * 0.5, h * 0.56)
    ctx.scale(s, s)
    var inkC = 3.2

    // Curled tail peeking at right
    ctx.fillStyle = p.fur
    ctx.strokeStyle = p.ink
    ctx.lineWidth = inkC
    ctx.beginPath()
    ctx.moveTo(24, 34)
    ctx.bezierCurveTo(54, 32, 56, 2, 40, -6)
    ctx.bezierCurveTo(31, -10, 29, 4, 36, 12)
    ctx.bezierCurveTo(40, 18, 34, 24, 20, 24)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Compact rounded body shoulders
    ctx.fillStyle = p.fur
    ctx.beginPath()
    ctx.ellipse(0, 26, 36, 22, 0, Math.PI, Math.PI * 2)
    ctx.lineTo(36, 38)
    ctx.quadraticCurveTo(0, 44, -36, 38)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Cream chest & peeking paws
    ctx.fillStyle = p.cream
    ctx.beginPath()
    ctx.ellipse(0, 26, 18, 15, 0, 0, Math.PI * 2)
    ctx.fill()

    // Collar + bell
    ctx.fillStyle = accentCss
    ctx.beginPath()
    addRoundRect(ctx, -20, 16, 40, 7, 3.5)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = p.bell
    ctx.beginPath()
    ctx.arc(0, 23, 5.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Paws
    ctx.fillStyle = p.cream
    ctx.beginPath()
    ctx.ellipse(-15, 39, 9.5, 6.2, 0, 0, Math.PI * 2)
    ctx.ellipse(15, 39, 9.5, 6.2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    drawCelHead(ctx, 0, -10, 0.96, 0, 0, paused, 0, accentCss, p, inkC)
    ctx.restore()
    return
  }

  var designW = 240
  var designH = 164
  var sc = Math.min(w / designW, h / designH)
  ctx.translate(w * 0.5, h - designH * sc * 0.5)
  ctx.scale(sc, sc)

  var inkW = 2.6

  if (state === "walkIn" || state === "walkOut") {
    if (state === "walkOut") {
      ctx.scale(-1, 1)
    }
    // Walk-in / Walk-out real 4-leg animated trot facing LEFT (mirrored for walkOut)
    var cycle = (t * 2.3) * Math.PI * 2
    var strideA = Math.sin(cycle) * 0.48
    var strideB = Math.sin(cycle + Math.PI) * 0.48
    var bodyBounce = -Math.abs(Math.sin(cycle)) * 3.8
    var tailWave = Math.sin(cycle) * 7.5

    ctx.translate(0, bodyBounce)

    // Far-side legs (darker cel shade for clear depth separation)
    drawCelLeg(ctx, 35, 34, strideB, 28, 12.5, true, p, inkW)
    drawCelLeg(ctx, -18, 34, strideA, 28, 12.5, true, p, inkW)

    // Fluffy swishing tail behind right flank
    ctx.fillStyle = p.fur
    ctx.strokeStyle = p.ink
    ctx.lineWidth = inkW
    ctx.beginPath()
    ctx.moveTo(42, 8)
    ctx.bezierCurveTo(68, 4 + tailWave * 0.4, 82, -26 + tailWave, 66, -34 + tailWave)
    ctx.bezierCurveTo(54, -39 + tailWave, 54, -18 + tailWave * 0.5, 40, -6)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Cream tail tip
    ctx.fillStyle = p.cream
    ctx.beginPath()
    ctx.ellipse(65, -29 + tailWave, 7.5, 6.2, -0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Trotting body
    ctx.fillStyle = p.fur
    ctx.beginPath()
    addRoundRect(ctx, -40, -5, 86, 45, 22)
    ctx.fill()

    // Cel shadow underside
    ctx.fillStyle = p.furShadow
    ctx.beginPath()
    addRoundRect(ctx, -36, 22, 78, 17, 10)
    ctx.fill()

    // Warm back highlight
    ctx.fillStyle = p.furHighlight
    ctx.beginPath()
    ctx.ellipse(8, 0, 22, 4, 0, 0, Math.PI * 2)
    ctx.fill()

    // Cream chest bib
    ctx.fillStyle = p.cream
    ctx.beginPath()
    ctx.ellipse(-28, 18, 12, 15, 0.2, 0, Math.PI * 2)
    ctx.fill()

    // Body ink outline
    ctx.strokeStyle = p.ink
    ctx.lineWidth = inkW
    ctx.beginPath()
    addRoundRect(ctx, -40, -5, 86, 45, 22)
    ctx.stroke()

    // Near-side legs
    drawCelLeg(ctx, 27, 35, strideA, 29, 13.5, false, p, inkW)
    drawCelLeg(ctx, -27, 35, strideB, 29, 13.5, false, p, inkW)

    // Collar + bell tucked cleanly at neck
    ctx.fillStyle = accentCss
    ctx.strokeStyle = p.ink
    ctx.lineWidth = inkW
    ctx.beginPath()
    addRoundRect(ctx, -39, 1, 24, 6.5, 3.2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = p.bell
    ctx.beginPath()
    ctx.arc(-32, 10, 4.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Head facing forward-left
    drawCelHead(ctx, -32, -23, 0.96, 0, -2.2, false, Math.sin(cycle) * 0.6, accentCss, p, inkW)
    ctx.restore()
    return
  }

  // Idle cozy loafing cat
  var breath = paused ? 0 : Math.sin(t * 2.2) * 1.5
  var tailSwish = paused ? 0 : Math.sin(t * 1.8) * 6.5
  var blink = paused ? 1 : isBlinking(t)
  var earTwitch = (!paused && (t % 5.2) > 4.95) ? Math.sin(((t % 5.2) - 4.95) / 0.25 * Math.PI) : 0

  // Curled tail on the right side
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  ctx.moveTo(42, 48)
  ctx.bezierCurveTo(84, 50, 92, 10 + tailSwish, 74, -2 + tailSwish)
  ctx.bezierCurveTo(62, -10 + tailSwish, 56, 8 + tailSwish * 0.5, 64, 18 + tailSwish * 0.4)
  ctx.bezierCurveTo(70, 28, 60, 36, 36, 36)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Cream tail tip
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(72, 2 + tailSwish, 7.5, 6, 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Loaf body
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.moveTo(-54, 54)
  ctx.bezierCurveTo(-60, 22, -40, -6 - breath, 0, -6 - breath)
  ctx.bezierCurveTo(44, -6 - breath, 60, 24, 54, 54)
  ctx.quadraticCurveTo(0, 62, -54, 54)
  ctx.closePath()
  ctx.fill()

  // Cel shadow block along right/bottom body
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.moveTo(14, -4 - breath)
  ctx.bezierCurveTo(44, 0, 58, 25, 53, 53)
  ctx.quadraticCurveTo(22, 59, -8, 57)
  ctx.bezierCurveTo(18, 49, 34, 34, 34, 16)
  ctx.bezierCurveTo(34, 4, 24, -2, 14, -4 - breath)
  ctx.closePath()
  ctx.fill()

  // Back highlight crescent
  ctx.fillStyle = "rgba(255, 211, 142, 0.65)"
  ctx.beginPath()
  ctx.ellipse(18, 8 - breath, 15, 4.2, 0.35, 0, Math.PI * 2)
  ctx.fill()

  // Body ink outline
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  ctx.moveTo(-54, 54)
  ctx.bezierCurveTo(-60, 22, -40, -6 - breath, 0, -6 - breath)
  ctx.bezierCurveTo(44, -6 - breath, 60, 24, 54, 54)
  ctx.quadraticCurveTo(0, 62, -54, 54)
  ctx.stroke()

  // Cream chest bib (soft crescent under bell)
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-12, 36 - breath * 0.5, 16, 15, 0, 0, Math.PI * 2)
  ctx.fill()

  // Collar + golden bell
  ctx.fillStyle = accentCss
  ctx.strokeStyle = p.ink
  ctx.lineWidth = inkW
  ctx.beginPath()
  addRoundRect(ctx, -34, 14 - breath * 0.6, 44, 8, 4)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = p.bell
  ctx.beginPath()
  ctx.arc(-12, 24 - breath * 0.6, 5.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Two tucked cream front paws
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-28, 54, 13, 8, 0, 0, Math.PI * 2)
  ctx.ellipse(4, 54, 13, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Subtle paw toe lines
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(-31, 52); ctx.lineTo(-31, 59)
  ctx.moveTo(-25, 52); ctx.lineTo(-25, 59)
  ctx.moveTo(1, 52); ctx.lineTo(1, 59)
  ctx.moveTo(7, 52); ctx.lineTo(7, 59)
  ctx.stroke()

  drawCelHead(ctx, -12, -16 - breath, 1.0, blink, 0, paused, earTwitch, accentCss, p, inkW)

  ctx.restore()
}

// ============================================================================
// 2. CRISP 2D PIXEL CAT (INTEGER-SNAPPED PIXEL MATRICES)
// ============================================================================

// 18x16 crisp compact badge sprite (renders at 2x = 36x32 inside 44x44 badge)
var PIXEL_COMPACT = [
  "..KK........KK....",
  ".KPKK......KKPK...",
  ".KPOKKKKKKKKOPK...",
  ".KOOOOOOOOOOOOK...",
  ".KOODDOOOODDOOK...",
  ".KOEOOOOOOOOEOK...",
  ".KOGOOOOOOOOOGK...",
  ".KOOOWWPPWWOOOK...",
  "..KKWWWWWWWWKK....",
  "...KCCCCCCCCK.....",
  "..KOOOOYYOOOOK....",
  ".KOOOOOWWOOOOOK...",
  ".KOOOOOWWOOOOOK...",
  ".KWWKOOOOOOKWWK...",
  "..KK.KKKKKK.KK....",
  ".................."
]

// 26x18 full-stage idle sprites (4 distinct frames)
var PIXEL_IDLE_FRAMES = [
  // Frame 0: alert cozy loaf, symmetric shiny eyes, tail curled right
  [
    "....KK........KK..........",
    "...KPKK......KKPK.........",
    "...KPOKKKKKKKKOPK.........",
    "...KOOOOOOOOOOOOK.........",
    "...KOODDOOOODDOOK.........",
    "...KOEOOOOOOOOEOK.........",
    "...KOGOOOOOOOOOGK.........",
    "...KOOOWWPPWWOOOK.........",
    "....KKWWWWWWWWKK..........",
    ".....KCCCCCCCCK.....KKK...",
    "....KOOOOYYOOOOK...KLLOK..",
    "...KOOOOOWWOOOOOK.KOOOK...",
    "..KOOOOOOWWOOOOOOKOOOK....",
    "..KOOOOOOWWOOOOOOOOOK.....",
    "..KOOODDDDDDDDDDOOOK......",
    "..KWWWK..KWWWK..KKK.......",
    "...KKK....KKK.............",
    ".........................."
  ],
  // Frame 1: subtle ear twitch + tail sway middle
  [
    "..............KK..........",
    "...KKK.......KKPK.........",
    "...KPKKKKKKKKKOPK.........",
    "...KOOOOOOOOOOOOK.........",
    "...KOODDOOOODDOOK.........",
    "...KOEOOOOOOOOEOK.........",
    "...KOGOOOOOOOOOGK.........",
    "...KOOOWWPPWWOOOK.........",
    "....KKWWWWWWWWKK....KKK...",
    ".....KCCCCCCCCK....KLLOK..",
    "....KOOOOYYOOOOK...KOOOK..",
    "...KOOOOOWWOOOOOK..KOOOK..",
    "..KOOOOOOWWOOOOOOKKOOOK...",
    "..KOOOOOOWWOOOOOOOOOOK....",
    "..KOOODDDDDDDDDDOOOK......",
    "..KWWWK..KWWWK..KKKK......",
    "...KKK....KKK.............",
    ".........................."
  ],
  // Frame 2: happy blink + tail curled high
  [
    "....KK........KK..........",
    "...KPKK......KKPK.........",
    "...KPOKKKKKKKKOPK.........",
    "...KOOOOOOOOOOOOK.........",
    "...KOODDOOOODDOOK.........",
    "...KOOOOOOOOOOOOK.........",
    "...KOKKOOOOOOKKOK.........",
    "...KOOOWWPPWWOOOK.........",
    "....KKWWWWWWWWKK...KKK....",
    ".....KCCCCCCCCK...KLLOK...",
    "....KOOOOYYOOOOK..KOOOK...",
    "...KOOOOOWWOOOOOKKOOOK....",
    "..KOOOOOOWWOOOOOOOOK......",
    "..KOOOOOOWWOOOOOOOK.......",
    "..KOOODDDDDDDDDDK.........",
    "..KWWWK..KWWWK..K.........",
    "...KKK....KKK.............",
    ".........................."
  ],
  // Frame 3: gentle breathing lift + tail sway low
  [
    "....KK........KK..........",
    "...KPKK......KKPK.........",
    "...KPOKKKKKKKKOPK.........",
    "...KOOOOOOOOOOOOK.........",
    "...KOODDOOOODDOOK.........",
    "...KOEOOOOOOOOEOK.........",
    "...KOGOOOOOOOOOGK.........",
    "...KOOOWWPPWWOOOK.........",
    "....KKWWWWWWWWKK..........",
    ".....KCCCCCCCCK...........",
    "....KOOOOYYOOOOK....KKK...",
    "...KOOOOOWWOOOOOK..KLLOK..",
    "..KOOOOOOWWOOOOOOKKOOOK...",
    "..KOOOOOOWWOOOOOOOOOOK....",
    "..KOOODDDDDDDDDDOOOK......",
    "..KWWWK..KWWWK..KKKK......",
    "...KKK....KKK.............",
    ".........................."
  ]
]

// 26x18 4-frame walk cycle (facing LEFT; mirrored for walkOut)
var PIXEL_WALK_FRAMES = [
  // Frame 0: extended stride (FL forward, BL back)
  [
    "...KK.....KK..............",
    "..KPKK...KKPK.............",
    "..KPOKKKKKOPK.............",
    "..KOOOOOOOOOK.............",
    "..KOODDOODDOK........KKK..",
    "..KOEOOOOOEOK.......KLLOK.",
    "..KOGOOOOOGOK.......KOOOK.",
    "..KOWWPPWWOK........KOOOK.",
    "...KKWWWWKKKKKKK...KOOOK..",
    "...KCCCCCCCOOOOOK.KOOOK...",
    "..KOOYYOOOOOOOOOOKOOOK....",
    "..KOOOOOOOOOOOOOOOOOK.....",
    "..KODDDDDDDDDDDDDDOK......",
    "...KOOK.KOOK..KOOK.KOOK...",
    "..KWWK...KWWKKWWK...KWWK..",
    "...KK.....KK..KK.....KK...",
    "..........................",
    ".........................."
  ],
  // Frame 1: passing high (body 1px up, legs gathered)
  [
    "...KK.....KK..............",
    "..KPKK...KKPK.......KKK...",
    "..KPOKKKKKOPK......KLLOK..",
    "..KOOOOOOOOOK......KOOOK..",
    "..KOODDOODDOK......KOOOK..",
    "..KOEOOOOOEOK......KOOOK..",
    "..KOGOOOOOGOK.....KOOOK...",
    "..KOWWPPWWOKKKKKKKOOOK....",
    "...KKWWWWKKOOOOOOOOOK.....",
    "...KCCCCCCCOOOOOOOOK......",
    "..KOOYYOOOOOOOOOOOK.......",
    "..KODDDDDDDDDDDDOK........",
    "....KOOK.KOOKKOOK.........",
    "....KOOK.KOOKKOOK.........",
    "....KWWK.KWWKKWWK.........",
    ".....KK...KK..KK..........",
    "..........................",
    ".........................."
  ],
  // Frame 2: opposite stride (FR forward, BR back)
  [
    "...KK.....KK..............",
    "..KPKK...KKPK.............",
    "..KPOKKKKKOPK.............",
    "..KOOOOOOOOOK........KKK..",
    "..KOODDOODDOK.......KLLOK.",
    "..KOEOOOOOEOK.......KOOOK.",
    "..KOGOOOOOGOK.......KOOOK.",
    "..KOWWPPWWOK........KOOOK.",
    "...KKWWWWKKKKKKK....KOOOK.",
    "...KCCCCCCCOOOOOK..KOOOK..",
    "..KOOYYOOOOOOOOOOKKOOOK...",
    "..KOOOOOOOOOOOOOOOOOK.....",
    "..KODDDDDDDDDDDDDDOK......",
    "....KOOKKOOK..KOOKKOOK....",
    "...KWWK.KWWK..KWWK.KWWK...",
    "....KK...KK....KK...KK....",
    "..........................",
    ".........................."
  ],
  // Frame 3: passing opposite (body 1px up)
  [
    "...KK.....KK..............",
    "..KPKK...KKPK.............",
    "..KPOKKKKKOPK.............",
    "..KOOOOOOOOOK........KKK..",
    "..KOODDOODDOK.......KLLOK.",
    "..KOEOOOOOEOK.......KOOOK.",
    "..KOGOOOOOGOK......KOOOK..",
    "..KOWWPPWWOKKKKKKKKOOOK...",
    "...KKWWWWKKOOOOOOOOOK.....",
    "...KCCCCCCCOOOOOOOOK......",
    "..KOOYYOOOOOOOOOOOK.......",
    "..KODDDDDDDDDDDDOK........",
    "....KOOKKOOK.KOOK.........",
    "....KOOKKOOK.KOOK.........",
    "....KWWK.KWWKKWWK.........",
    ".....KK...KK..KK..........",
    "..........................",
    ".........................."
  ]
]

function drawPixelMatrix(ctx, grid, ox, oy, px, flipX, accentCss) {
  var pal = PALETTES.pixel
  var rows = grid.length
  var cols = rows > 0 ? grid[0].length : 0
  for (var y = 0; y < rows; y++) {
    var row = grid[y]
    for (var x = 0; x < cols; x++) {
      var ch = row.charAt(flipX ? (cols - 1 - x) : x)
      if (ch === "." || !ch) continue
      ctx.fillStyle = (ch === "C") ? accentCss : (pal[ch] || pal.O)
      ctx.fillRect(ox + x * px, oy + y * px, px, px)
    }
  }
}

function drawPixelZzz(ctx, ox, oy, px, tick, accentCss) {
  var zSprite = [
    "ZZZZ",
    "..Z.",
    ".Z..",
    "ZZZZ"
  ]
  var step = tick % 6
  var dx = ox + 17 * px
  var dy = oy - (1 + (step % 3)) * px
  ctx.fillStyle = accentCss
  for (var y = 0; y < zSprite.length; y++) {
    for (var x = 0; x < 4; x++) {
      if (zSprite[y].charAt(x) === "Z") {
        ctx.fillRect(dx + x * px, dy + y * px, px, px)
      }
    }
  }
}

function drawPixel2dCat(ctx, w, h, opts) {
  var state = opts.state || "idle"
  var compact = opts.compact === true
  var paused = opts.paused === true
  var t = opts.timeSec || 0
  var accentCss = colorToCss(opts.accentColor, "#60A5FA")

  var grid
  var flipX = false
  if (compact) {
    grid = PIXEL_COMPACT
  } else if (state === "walkIn" || state === "walkOut") {
    var wf = Math.floor(t * 8) % PIXEL_WALK_FRAMES.length
    grid = PIXEL_WALK_FRAMES[wf]
    flipX = (state === "walkOut")
  } else {
    if (paused) {
      grid = PIXEL_IDLE_FRAMES[2]
    } else {
      var seq = [0, 0, 0, 1, 0, 0, 2, 0, 3, 0]
      grid = PIXEL_IDLE_FRAMES[seq[Math.floor(t * 3.2) % seq.length]]
    }
  }

  var gridH = grid.length
  var gridW = grid[0].length
  var px = Math.max(1, Math.floor(Math.min(w / gridW, h / gridH)))
  var ox = Math.floor((w - gridW * px) / 2)
  var oy = compact
    ? Math.floor((h - gridH * px) / 2)
    : Math.max(0, Math.floor(h - gridH * px))

  drawPixelMatrix(ctx, grid, ox, oy, px, flipX, accentCss)

  if (!compact && state === "idle") {
    var idleTick = Math.floor(t * 2)
    if (paused || (idleTick % 8 >= 5)) {
      drawPixelZzz(ctx, ox, oy + px * 2, Math.max(1, Math.floor(px * 0.75)), idleTick, accentCss)
    }
  }
}

// ============================================================================
// 3. FAKE-3D SPRITE-STACKING VOXEL CAT (010-sprite-stacking)
// ============================================================================

// 13x18 voxel footprint per slice (y=0 back/tail -> y=17 front/snout)
function buildVoxelCatSlices(pawPhase, blink, accentCss) {
  function blank() {
    var rows = []
    for (var i = 0; i < 18; i++) rows.push(".............")
    return rows
  }
  function paint(grid, x, y, ch) {
    if (y < 0 || y >= grid.length || x < 0 || x >= 13) return
    var r = grid[y]
    grid[y] = r.slice(0, x) + ch + r.slice(x + 1)
  }
  function fillRect(grid, x0, y0, x1, y1, ch) {
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        paint(grid, x, y, ch)
      }
    }
  }

  var slices = []
  var z0 = blank()
  var z1 = blank()
  if (pawPhase === 0) {
    // Idle tucked paws + back haunches
    fillRect(z0, 4, 4, 5, 6, "D")
    fillRect(z0, 7, 4, 8, 6, "D")
    fillRect(z0, 4, 11, 5, 13, "W")
    fillRect(z0, 7, 11, 8, 13, "W")
    fillRect(z1, 4, 4, 8, 12, "O")
    fillRect(z1, 5, 11, 7, 13, "W")
  } else if (pawPhase === 1) {
    // Walk stride A: left-front & right-back forward
    fillRect(z0, 4, 12, 5, 14, "W")
    fillRect(z0, 7, 9, 8, 11, "W")
    fillRect(z0, 4, 3, 5, 4, "D")
    fillRect(z0, 7, 6, 8, 7, "D")
    fillRect(z1, 4, 4, 8, 12, "O")
    paint(z1, 4, 13, "W"); paint(z1, 8, 11, "O")
  } else {
    // Walk stride B: right-front & left-back forward
    fillRect(z0, 4, 9, 5, 11, "W")
    fillRect(z0, 7, 12, 8, 14, "W")
    fillRect(z0, 4, 6, 5, 7, "D")
    fillRect(z0, 7, 3, 8, 4, "D")
    fillRect(z1, 4, 4, 8, 12, "O")
    paint(z1, 8, 13, "W"); paint(z1, 4, 11, "O")
  }
  // Tail base extending behind torso
  paint(z0, 6, 2, "O")
  paint(z1, 6, 1, "O"); paint(z1, 6, 2, "O"); paint(z1, 7, 2, "O")
  slices.push(z0, z1)

  // z = 2, 3, 4: longer plump torso + cream chest + rising curled tail
  for (var z = 2; z <= 4; z++) {
    var g = blank()
    fillRect(g, 3, 4, 9, 12, "O")
    fillRect(g, 4, 3, 8, 13, "O")
    fillRect(g, 5, 4, 7, 6, "D")
    fillRect(g, 5, 12, 7, 13, "W")
    if (z === 2) { paint(g, 8, 1, "O"); paint(g, 9, 2, "O") }
    if (z === 3) { paint(g, 9, 1, "O"); paint(g, 9, 2, "O") }
    if (z === 4) { paint(g, 9, 1, "L"); paint(g, 10, 1, "W") }
    slices.push(g)
  }

  // z = 5: shoulders + collar + golden bell + white tail tip
  var z5 = blank()
  fillRect(z5, 4, 4, 8, 12, "O")
  fillRect(z5, 5, 4, 7, 6, "D")
  fillRect(z5, 4, 12, 8, 13, "C")
  paint(z5, 6, 14, "Y")
  paint(z5, 10, 1, "W")
  slices.push(z5)

  // z = 6: lower head / cream muzzle & chin (offset forward onto y=9..15)
  var z6 = blank()
  fillRect(z6, 3, 9, 9, 14, "O")
  fillRect(z6, 4, 14, 8, 15, "W")
  paint(z6, 6, 16, "W")
  fillRect(z6, 5, 9, 7, 10, "D")
  slices.push(z6)

  // z = 7: mid head + pink nose + blush cheeks
  var z7 = blank()
  fillRect(z7, 3, 9, 9, 15, "O")
  fillRect(z7, 4, 15, 8, 15, "W")
  paint(z7, 6, 16, "P")
  paint(z7, 3, 14, "P"); paint(z7, 9, 14, "P")
  paint(z7, 6, 9, "D")
  slices.push(z7)

  // z = 8, 9: symmetric eyes & upper cheeks
  for (var ez = 8; ez <= 9; ez++) {
    var eg = blank()
    fillRect(eg, 3, 9, 9, 15, "O")
    fillRect(eg, 4, 9, 8, 10, "D")
    if (blink) {
      paint(eg, 4, 15, ez === 8 ? "K" : "O")
      paint(eg, 8, 15, ez === 8 ? "K" : "O")
    } else {
      // Symmetric glossy eyes on both left and right
      paint(eg, 4, 15, ez === 8 ? "E" : "G")
      paint(eg, 8, 15, ez === 8 ? "E" : "G")
    }
    slices.push(eg)
  }

  // z = 10: forehead crown with tabby stripes
  var z10 = blank()
  fillRect(z10, 3, 9, 9, 14, "O")
  fillRect(z10, 4, 14, 8, 14, "L")
  paint(z10, 5, 12, "D"); paint(z10, 6, 12, "D"); paint(z10, 7, 12, "D")
  paint(z10, 6, 13, "D")
  slices.push(z10)

  // z = 11: ear bases (pink inner ear facing forward)
  var z11 = blank()
  fillRect(z11, 3, 10, 5, 12, "O"); paint(z11, 4, 13, "P")
  fillRect(z11, 7, 10, 9, 12, "O"); paint(z11, 8, 13, "P")
  slices.push(z11)

  // z = 12: mid ears
  var z12 = blank()
  paint(z12, 3, 11, "O"); paint(z12, 4, 11, "O"); paint(z12, 4, 12, "P")
  paint(z12, 8, 11, "O"); paint(z12, 9, 11, "O"); paint(z12, 8, 12, "P")
  slices.push(z12)

  // z = 13: ear tips
  var z13 = blank()
  paint(z13, 3, 11, "D")
  paint(z13, 9, 11, "D")
  slices.push(z13)

  return slices
}

function drawVoxel3dCat(ctx, w, h, opts) {
  var pal = PALETTES.pixel
  var state = opts.state || "idle"
  var compact = opts.compact === true
  var paused = opts.paused === true
  var t = opts.timeSec || 0
  var accentCss = colorToCss(opts.accentColor, "#60A5FA")

  var theta = -0.34
  var pawPhase = 0
  var hop = 0
  var blink = paused || (isBlinking(t) > 0.65)

  if (!compact) {
    if (state === "walkIn") {
      theta = -Math.PI * 0.34 + Math.sin(t * 9) * 0.05
      pawPhase = (Math.floor(t * 8) % 2) === 0 ? 1 : 2
      hop = Math.abs(Math.sin(t * 12)) * 0.04
      blink = false
    } else if (state === "walkOut") {
      theta = Math.PI * 0.34 + Math.sin(t * 9) * 0.05
      pawPhase = (Math.floor(t * 8) % 2) === 0 ? 1 : 2
      hop = Math.abs(Math.sin(t * 12)) * 0.04
      blink = false
    } else {
      theta = paused ? -0.24 : Math.sin(t * 1.15) * 0.38
      hop = paused ? 0 : Math.sin(t * 2.2) * 0.014
    }
  } else {
    blink = paused
  }

  var slices = buildVoxelCatSlices(pawPhase, blink, accentCss)
  var numSlices = slices.length
  var gridD = 18
  var gridW = 13

  var unit = compact ? Math.min(w, h) * 0.062 : Math.min(w / 24, h / 17)
  var voxelSize = unit
  var pitch = 0.56
  var layerStep = unit * 0.64

  var cx = (gridW - 1) * 0.5
  var cy = (gridD - 1) * 0.5
  var cosT = Math.cos(theta)
  var sinT = Math.sin(theta)

  var centerX = w * 0.5
  var baseY = compact
    ? (h * 0.72)
    : (h * 0.85 - hop * h)

  // Soft voxel floor shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.22)"
  ctx.beginPath()
  ctx.ellipse(centerX, baseY + voxelSize * 1.2, voxelSize * 4.6, voxelSize * 1.6, 0, 0, Math.PI * 2)
  ctx.fill()

  // Exact back-to-front painter traversal order for grid rotated by theta
  var xStart = sinT >= 0 ? 0 : gridW - 1
  var xEnd = sinT >= 0 ? gridW : -1
  var xStep = sinT >= 0 ? 1 : -1

  var yStart = cosT >= 0 ? 0 : gridD - 1
  var yEnd = cosT >= 0 ? gridD : -1
  var yStep = cosT >= 0 ? 1 : -1

  var drawW = Math.max(1.5, voxelSize * 1.32)
  var drawTopH = Math.max(1.2, voxelSize * pitch * 1.32)
  var extrudeH = Math.max(1.2, layerStep * 1.22)

  for (var z = 0; z < numSlices; z++) {
    var slice = slices[z]
    var depthShade = 0.88 + 0.12 * (z / Math.max(1, numSlices - 1))
    var sideShade = depthShade * 0.86
    var zOffset = z * layerStep

    for (var gy = yStart; gy !== yEnd; gy += yStep) {
      var row = slice[gy]
      var dy = gy - cy
      for (var gx = xStart; gx !== xEnd; gx += xStep) {
        var ch = row.charAt(gx)
        if (ch === ".") continue

        var dx = gx - cx
        var rx = dx * cosT - dy * sinT
        var ry = dx * sinT + dy * cosT

        var sx = centerX + rx * voxelSize - drawW * 0.5
        var sy = baseY + ry * voxelSize * pitch - zOffset - drawTopH * 0.5

        var baseHex = (ch === "C") ? accentCss : (pal[ch] || pal.O)
        // Front/side extruded voxel skirt
        ctx.fillStyle = shadeHex(baseHex, sideShade)
        ctx.fillRect(sx, sy + drawTopH * 0.45, drawW, extrudeH)
        // Top voxel cap
        ctx.fillStyle = shadeHex(baseHex, depthShade)
        ctx.fillRect(sx, sy, drawW, drawTopH)
      }
    }
  }
}

function renderGuardian(ctx, w, h, opts) {
  if (!ctx || w <= 0 || h <= 0) return
  var style = String((opts && opts.style) || "cel").toLowerCase()
  if (style === "pixel2d") {
    drawPixel2dCat(ctx, w, h, opts || {})
  } else if (style === "voxel3d") {
    drawVoxel3dCat(ctx, w, h, opts || {})
  } else {
    drawCelCat(ctx, w, h, opts || {})
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PALETTES: PALETTES,
    PIXEL_COMPACT: PIXEL_COMPACT,
    PIXEL_IDLE_FRAMES: PIXEL_IDLE_FRAMES,
    PIXEL_WALK_FRAMES: PIXEL_WALK_FRAMES,
    buildVoxelCatSlices: buildVoxelCatSlices,
    renderGuardian: renderGuardian
  }
}
