.pragma library
// Four different shapes. The photo cat and corgi already hold the realistic
// orange-cat slot, so these are not four more cats.
// cel: cream moon-rabbit. pixel: owl. voxel: a frog built from stacked discs.
// minimal: one crescent. Original drawings. Sprite stacking is the public
// offset-and-lift idea; no code is taken from danielwh2/sprite-stacking.

var PALETTES = {
  pixel: {
    K: "#2C261F",
    B: "#8A6A4A",
    L: "#C4A27A",
    W: "#F6E7D0",
    E: "#F2C14E",
    e: "#2C261F",
    D: "#E09A3A",
    M: "#3E8F6A",
    A: "#7EB0E8",
    C: "#E7D3B4"
  },
  cel: {
    ink: "#3A2E28",
    inkLight: "#5A463C",
    fur: "#F4E4D4",
    furLight: "#FBF4EA",
    furShadow: "#E3CDBA",
    furDeep: "#C9B09A",
    cream: "#F7F1E6",
    pink: "#F0B7B4",
    pinkDeep: "#D46B6E",
    nose: "#C45B62"
  }
}

var PIXEL_COMPACT = [
  "................",
  ".....KK..KK.....",
  "....KBBKKBBK....",
  "...KBBBBBBBBK...",
  "..KBWWWWWWWWBK..",
  "..KWWEEEEEEWWK..",
  "..KWEEEeEeEEWK..",
  "..KWWWWDDWWWWK..",
  "...KBBBBBBBBK...",
  "..KBBBBBBBBBBK..",
  ".KBBBWWWWWWBBBK.",
  "..KBBBBBBBBBBK..",
  "...KBBK..KBBK...",
  "...KKKK..KKKK...",
  "................",
  "................"
]

var PIXEL_IDLE_FRAMES = [
  PIXEL_COMPACT,
  [
    "................",
    ".....KK..KK.....",
    "....KBBKKBBK....",
    "...KBBBBBBBBK...",
    "..KBWWWWWWWWBK..",
    "..KWWWKKKKWWWK..",
    "..KWWWWWWWWWWK..",
    "..KWWWWDDWWWWK..",
    "...KBBBBBBBBK...",
    "..KBBBBBBBBBBK..",
    ".KBBBWWWWWWBBBK.",
    "..KBBBBBBBBBBK..",
    "...KBBK..KBBK...",
    "...KKKK..KKKK...",
    "................",
    "................"
  ],
  [
    "................",
    ".....KK..KK.....",
    "....KBBKKBBK....",
    "...KBBBBBBBBK...",
    "..KBWWWWWWWWBK..",
    "..KWWEEEEEEWWK..",
    "..KWEEEeEeEEWK..",
    "..KWWWWDDWWWWK..",
    "...KBBBBBBBBK...",
    ".KKBBBBBBBBBBKK.",
    "KBBBBWWWWWWBBBBK",
    ".KKBBBBBBBBBBKK.",
    "...KBBK..KBBK...",
    "...KKKK..KKKK...",
    "................",
    "................"
  ],
  [
    "................",
    "....KK....KK....",
    "....KBBKKBBK....",
    "...KBBBBBBBBK...",
    "..KBWWWWWWWWBK..",
    "..KWWEEEEEEWWK..",
    "..KWEEEeEeEEWK..",
    "..KWWWWDDWWWWK..",
    "...KBBBBBBBBK...",
    "..KBBBBBBBBBBK..",
    ".KBBBWWWWWWBBBK.",
    "..KBBBBBBBBBBK..",
    "..KKBBK..KBBKK..",
    "...KKK....KKK...",
    "................",
    "................"
  ]
]

var PIXEL_WALK_FRAMES = [
  [
    "................",
    "................",
    ".....KKKK.......",
    "...KKBBBBKK.....",
    "..KBBBBBBBBK....",
    "..KBBEEEEBBK....",
    "..KBBeEKDBBK....",
    "...KBBBBBBBK....",
    "...KBBBBBBBK....",
    "..KBBWWWWBBK....",
    "...KBBBBBBK.....",
    "...KBBK.BBK.....",
    "...KKK...KK.....",
    "................",
    "................",
    "................"
  ],
  [
    "................",
    ".....KKKK.......",
    "...KKBBBBKK.....",
    "..KBBBBBBBBK....",
    "..KBBEEEEBBK....",
    "..KBBeEKDBBK....",
    "...KBBBBBBBK....",
    "...KBBBBBBBK....",
    "..KBBWWWWBBK....",
    "...KBBBBBBK.....",
    "....KBK.KBK.....",
    "....KK...KK.....",
    "................",
    "................",
    "................",
    "................"
  ],
  [
    "................",
    "................",
    ".....KKKK.......",
    "...KKBBBBKK.....",
    "..KBBBBBBBBK....",
    "..KBBEEEEBBK....",
    "..KBBeEKDBBK....",
    "...KBBBBBBBK....",
    "...KBBBBBBBK....",
    "..KBBWWWWBBK....",
    "...KBBBBBBK.....",
    "..KBBK...KBBK...",
    "..KKK.....KKK...",
    "................",
    "................",
    "................"
  ],
  [
    "................",
    "................",
    "................",
    ".....KKKK.......",
    "...KKBBBBKK.....",
    "..KBBBBBBBBK....",
    "..KBBEEEEBBK....",
    "..KBBeEKDBBK....",
    "...KBBBBBBBK....",
    "...KBBBBBBBK....",
    "..KBBWWWWBBK....",
    "...KBBBBBBK.....",
    "...KKK.KBBK.....",
    ".........KK.....",
    "................",
    "................"
  ]
]

function hexToRgb(color) {
  var text = colorToCss(color, "#888888")
  var hex = text.charAt(0) === "#" ? text : ""
  if (hex.length === 4) {
    hex = "#" + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2) + hex.charAt(3) + hex.charAt(3)
  }
  if (hex.length >= 7) {
    return {
      r: parseInt(hex.substr(1, 2), 16),
      g: parseInt(hex.substr(3, 2), 16),
      b: parseInt(hex.substr(5, 2), 16),
      a: hex.length >= 9 ? parseInt(hex.substr(7, 2), 16) / 255 : 1
    }
  }
  var m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(text)
  if (!m) return { r: 136, g: 136, b: 136, a: 1 }
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) }
}

function shadeHex(color, factor) {
  var rgb = hexToRgb(color)
  function ch(v) { return Math.max(0, Math.min(255, Math.round(v * factor))) }
  function h(v) { var s = ch(v).toString(16); return s.length < 2 ? "0" + s : s }
  return "#" + h(rgb.r) + h(rgb.g) + h(rgb.b)
}

function colorToCss(color, fallback) {
  if (!color) return fallback
  if (typeof color === "string") return color
  if (typeof color.r === "number" && typeof color.g === "number" && typeof color.b === "number") {
    var r = color.r <= 1 ? Math.round(color.r * 255) : Math.round(color.r)
    var g = color.g <= 1 ? Math.round(color.g * 255) : Math.round(color.g)
    var b = color.b <= 1 ? Math.round(color.b * 255) : Math.round(color.b)
    var a = typeof color.a === "number" ? color.a : 1
    if (a < 0.999) return "rgba(" + r + "," + g + "," + b + "," + a + ")"
    function h(v) { var s = Math.max(0, Math.min(255, v)).toString(16); return s.length < 2 ? "0" + s : s }
    return "#" + h(r) + h(g) + h(b)
  }
  return fallback
}

function isLightBg(color) {
  var rgb = hexToRgb(color || "#17181C")
  return (rgb.r * 0.2126 + rgb.g * 0.7152 + rgb.b * 0.0722) / 255 > 0.62
}

function isBlinking(t) {
  var phase = t % 4.8
  if (phase > 4.55) return (phase - 4.55) / 0.25
  return 0
}

function emptyGrid(cols, rows) {
  var grid = []
  var y, x, line
  for (y = 0; y < rows; y++) {
    line = ""
    for (x = 0; x < cols; x++) line += "."
    grid.push(line)
  }
  return grid
}

function stamp(grid, x, y, ch) {
  if (y < 0 || x < 0 || y >= grid.length || x >= grid[0].length) return
  var row = grid[y]
  grid[y] = row.substring(0, x) + ch + row.substring(x + 1)
}

function fillEllipse(grid, cx, cy, rx, ry, fill, edge) {
  var y, x, nx, ny, d
  for (y = 0; y < grid.length; y++) {
    for (x = 0; x < grid[0].length; x++) {
      nx = (x + 0.5 - cx) / rx
      ny = (y + 0.5 - cy) / ry
      d = nx * nx + ny * ny
      if (d <= 1) stamp(grid, x, y, d > 0.72 ? edge : fill)
    }
  }
}

function buildVoxelCatSlices(pawPhase, blink) {
  var cols = 28
  var rows = 12
  var slices = []
  var z, grid, foot
  var bodyRx = [8, 10, 12, 12, 12, 11, 10, 9, 8, 7, 6, 6, 5, 4]
  for (z = 0; z < 14; z++) {
    grid = emptyGrid(cols, rows)
    if (z === 0) {
      foot = pawPhase === 2 ? 2 : (pawPhase === 1 ? -2 : 0)
      fillEllipse(grid, 9 + foot, 7, 4.2, 3.2, "M", "M")
      fillEllipse(grid, 18 - foot, 7, 4.2, 3.2, "M", "M")
    } else if (z < 12) {
      fillEllipse(grid, 14, 6, bodyRx[z], z < 8 ? 4.6 : 3.6, "M", "M")
      if (z >= 3 && z <= 7) fillEllipse(grid, 14, 7.4, bodyRx[z] * 0.42, 1.8, "W", "W")
    } else if (!blink) {
      fillEllipse(grid, 8, 6, 4.2, 4.0, "E", "M")
      fillEllipse(grid, 20, 6, 4.2, 4.0, "E", "M")
      fillEllipse(grid, 8, 6, 1.6, 1.8, "e", "e")
      fillEllipse(grid, 20, 6, 1.6, 1.8, "e", "e")
      stamp(grid, 7, 5, "W")
      stamp(grid, 19, 5, "W")
    } else {
      fillEllipse(grid, 8, 6.5, 4.2, 1.6, "M", "M")
      fillEllipse(grid, 20, 6.5, 4.2, 1.6, "M", "M")
    }
    slices.push(grid)
  }
  return slices
}

function drawPixelMatrix(ctx, grid, ox, oy, px, accent, shade) {
  var pal = PALETTES.pixel
  var y, x, row, ch, x2, fill
  for (y = 0; y < grid.length; y++) {
    row = grid[y]
    x = 0
    while (x < row.length) {
      ch = row.charAt(x)
      if (ch === "." || !pal[ch]) { x++; continue }
      x2 = x + 1
      while (x2 < row.length && row.charAt(x2) === ch) x2++
      fill = ch === "A" ? accent : pal[ch]
      if (shade && shade !== 1) fill = shadeHex(fill, shade)
      ctx.fillStyle = fill
      ctx.fillRect(ox + x * px, oy + y * px, (x2 - x) * px, px)
      x = x2
    }
  }
}

function drawPixel2d(ctx, w, h, opts) {
  var state = opts.state || "idle"
  var t = opts.timeSec || 0
  var compact = opts.compact === true
  var paused = opts.paused === true
  var accent = colorToCss(opts.accentColor, PALETTES.pixel.A)
  var grid
  var flip = false
  if (compact) grid = PIXEL_COMPACT
  else if (state === "walkIn" || state === "walkOut") {
    grid = PIXEL_WALK_FRAMES[Math.floor(t * 8) % PIXEL_WALK_FRAMES.length]
    flip = state === "walkOut"
  } else if (paused) grid = PIXEL_IDLE_FRAMES[1]
  else {
    var cycle = [0, 0, 0, 2, 0, 3]
    var index = isBlinking(t) > 0.55 ? 1 : cycle[Math.floor(t * 1.6) % cycle.length]
    grid = PIXEL_IDLE_FRAMES[index]
  }
  var cols = grid[0].length
  var rows = grid.length
  var targetH = compact ? h * 0.9 : h * 0.72
  var px = Math.floor(Math.min((w * 0.86) / cols, targetH / rows))
  if (px < 1) px = 1
  if (px > (compact ? 4 : 9)) px = compact ? 4 : 9
  var dw = cols * px
  var dh = rows * px
  var ox = Math.floor((w - dw) / 2)
  var oy = compact ? Math.floor((h - dh) / 2) : Math.floor(h - dh - Math.max(2, h * 0.06))
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (flip) {
    ctx.translate(ox + dw, oy)
    ctx.scale(-1, 1)
    drawPixelMatrix(ctx, grid, 0, 0, px, accent)
  } else {
    drawPixelMatrix(ctx, grid, ox, oy, px, accent)
  }
  ctx.restore()
}

function celInk(opts) {
  return isLightBg(opts.backgroundColor) ? PALETTES.cel.inkLight : PALETTES.cel.ink
}

function paintRabbitEar(ctx, p, ink, lean, length) {
  ctx.save()
  ctx.rotate(lean)
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.lineJoin = "round"
  ctx.beginPath()
  ctx.moveTo(-6, 2)
  ctx.quadraticCurveTo(-8, -length * 0.62, -2, -length)
  ctx.quadraticCurveTo(5, -length * 0.78, 6, -6)
  ctx.quadraticCurveTo(2, 2, -6, 2)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.pink
  ctx.beginPath()
  ctx.moveTo(-2.2, -8)
  ctx.quadraticCurveTo(-3, -length * 0.58, 0, -length * 0.78)
  ctx.quadraticCurveTo(2.4, -length * 0.5, 2.2, -10)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function paintRabbitHead(ctx, x, y, scale, blink, earLean, p, ink, eye) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.save()
  ctx.translate(-9, -6)
  paintRabbitEar(ctx, p, ink, -0.22 + earLean, 48)
  ctx.restore()
  ctx.save()
  ctx.translate(8, -4)
  paintRabbitEar(ctx, p, ink, 0.2 + earLean, 44)
  ctx.restore()
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(0, 6, 20, 17, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.furLight
  ctx.beginPath()
  ctx.ellipse(-4, -2, 8, 4, -0.4, 0, Math.PI * 2)
  ctx.fill()
  if (blink > 0.55) {
    ctx.strokeStyle = p.ink
    ctx.lineWidth = Math.max(1.6, ink * 0.7)
    ctx.beginPath()
    ctx.moveTo(-11, 4)
    ctx.quadraticCurveTo(-7, 7, -3, 4)
    ctx.moveTo(3, 4)
    ctx.quadraticCurveTo(7, 7, 11, 4)
    ctx.stroke()
  } else {
    ctx.fillStyle = p.ink
    ctx.beginPath()
    ctx.ellipse(-7, 4, eye, eye * 1.15, 0, 0, Math.PI * 2)
    ctx.ellipse(7, 4, eye, eye * 1.15, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = p.cream
    ctx.beginPath()
    ctx.arc(-8.1, 2.6, Math.max(0.8, eye * 0.28), 0, Math.PI * 2)
    ctx.arc(5.9, 2.6, Math.max(0.8, eye * 0.28), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = p.nose
  ctx.beginPath()
  ctx.ellipse(0, 11, 2.3, 1.6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function paintCelIdle(ctx, w, h, p, accent, paused, t) {
  var sc = Math.min(w / 230, h / 160)
  var blink = paused ? 1 : isBlinking(t)
  var breath = paused ? 0 : Math.sin(t * 1.6) * 1.2
  var ear = (!paused && (t % 6.2) > 5.85) ? 0.08 : 0
  var ink = 2.4
  ctx.translate(w * 0.5, h - Math.max(8, h * 0.05))
  ctx.scale(sc, sc)
  ctx.translate(0, breath)
  ctx.fillStyle = "rgba(58,46,40,0.16)"
  ctx.beginPath()
  ctx.ellipse(0, -2, 70, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(46, -36, 16, 12, 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(56, -40, 7, 6, 0.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(-58, -18)
  ctx.bezierCurveTo(-78, -18, -72, -58, -20, -56)
  ctx.bezierCurveTo(20, -54, 62, -48, 70, -28)
  ctx.bezierCurveTo(76, -14, 40, -4, -10, -8)
  ctx.quadraticCurveTo(-40, -2, -58, -18)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.moveTo(-10, -28)
  ctx.bezierCurveTo(30, -26, 64, -22, 66, -16)
  ctx.bezierCurveTo(40, -6, -8, -8, -10, -28)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-24, -22, 16, 10, 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(-58, -18)
  ctx.bezierCurveTo(-78, -18, -72, -58, -20, -56)
  ctx.bezierCurveTo(20, -54, 62, -48, 70, -28)
  ctx.bezierCurveTo(76, -14, 40, -4, -10, -8)
  ctx.quadraticCurveTo(-40, -2, -58, -18)
  ctx.closePath()
  ctx.stroke()
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(-46, -8, 10, 5, 0, 0, Math.PI * 2)
  ctx.ellipse(-24, -6, 10, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.ellipse(-28, -34, 16, 4.5, -0.2, 0, Math.PI * 2)
  ctx.fill()
  paintRabbitHead(ctx, -40, -50, 1, blink, ear, p, ink, 3.4)
}

function paintCelWalk(ctx, w, h, p, accent, state, t) {
  var sc = Math.min(w / 240, h / 160)
  var phase = t * 2.8
  var s = Math.sin(phase)
  var bob = -Math.abs(Math.sin(phase)) * 6
  var ink = 2.4
  ctx.translate(w * 0.52, h - Math.max(8, h * 0.05))
  ctx.scale(sc, sc)
  if (state === "walkOut") ctx.scale(-1, 1)
  ctx.translate(0, bob)
  ctx.fillStyle = "rgba(58,46,40,0.16)"
  ctx.beginPath()
  ctx.ellipse(0, 0, 58, 7, 0, 0, Math.PI * 2)
  ctx.fill()
  function leg(x, swing, far) {
    ctx.save()
    ctx.translate(x, -16)
    ctx.rotate(swing)
    ctx.fillStyle = far ? p.furShadow : p.fur
    ctx.strokeStyle = p.ink
    ctx.lineWidth = ink
    ctx.beginPath()
    ctx.moveTo(-7, 0)
    ctx.quadraticCurveTo(-8, 8, -6, 16)
    ctx.lineTo(8, 16)
    ctx.quadraticCurveTo(9, 8, 7, 0)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = p.furDeep
    ctx.beginPath()
    ctx.ellipse(1, 18, 7, 3.2, swing * 0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  leg(18, -s * 0.45, true)
  leg(-16, s * 0.45, true)
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(36, -34, 14, 10, 0.5 + s * 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(44, -38, 6, 5, 0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(4, -32, 46, 20, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.ellipse(10, -24, 28, 10, 0, 0, Math.PI)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.beginPath()
  ctx.ellipse(4, -32, 46, 20, 0, 0, Math.PI * 2)
  ctx.stroke()
  leg(16, s * 0.5, false)
  leg(-22, -s * 0.5, false)
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.ellipse(-24, -30, 10, 3.5, -0.3, 0, Math.PI * 2)
  ctx.fill()
  paintRabbitHead(ctx, -52, -46, 0.92, 0, s * 0.06, p, ink, 3.2)
}

function paintCelCompact(ctx, w, h, p, accent, paused) {
  var sc = Math.min(w / 64, h / 72)
  var ink = 2.6
  ctx.translate(w / 2, h * 0.58)
  ctx.scale(sc, sc)
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(0, 16, 18, 8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.ellipse(0, 10, 8, 2.4, 0, 0, Math.PI * 2)
  ctx.fill()
  paintRabbitHead(ctx, 0, 0, 0.92, paused ? 1 : 0, 0, p, ink, 4.2)
}

function paintCel(ctx, w, h, opts) {
  var p = {
    ink: celInk(opts),
    fur: PALETTES.cel.fur,
    furLight: PALETTES.cel.furLight,
    furShadow: PALETTES.cel.furShadow,
    furDeep: PALETTES.cel.furDeep,
    cream: PALETTES.cel.cream,
    pink: PALETTES.cel.pink,
    pinkDeep: PALETTES.cel.pinkDeep,
    nose: PALETTES.cel.nose
  }
  var accent = colorToCss(opts.accentColor, "#7EB0E8")
  var state = opts.state || "idle"
  ctx.save()
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  if (opts.compact === true) paintCelCompact(ctx, w, h, p, accent, opts.paused === true)
  else if (state === "walkIn" || state === "walkOut") paintCelWalk(ctx, w, h, p, accent, state, opts.timeSec || 0)
  else paintCelIdle(ctx, w, h, p, accent, opts.paused === true, opts.timeSec || 0)
  ctx.restore()
}

function drawVoxel(ctx, w, h, opts) {
  var state = opts.state || "idle"
  var t = opts.timeSec || 0
  var compact = opts.compact === true
  var paused = opts.paused === true
  var accent = colorToCss(opts.accentColor, PALETTES.pixel.A)
  var moving = !compact && !paused && (state === "walkIn" || state === "walkOut")
  var paw = moving ? ((Math.floor(t * 6) % 2) === 0 ? 1 : 2) : 0
  var blink = paused || isBlinking(t) > 0.65
  var slices = buildVoxelCatSlices(paw, blink, accent)
  var depth = slices.length
  var gridRows = slices[0].length
  var cols = slices[0][0].length
  var px = Math.floor(Math.min((w * 0.7) / cols, (compact ? h * 0.62 : h * 0.46) / (gridRows + depth * 0.7)))
  if (px < 1) px = 1
  if (px > (compact ? 3 : 6)) px = compact ? 3 : 6
  var step = Math.max(1, Math.round(px * 0.95))
  var dw = cols * px
  var stackH = gridRows * px + (depth - 1) * step
  var ox = Math.floor((w - dw) / 2 - depth * px * 0.08)
  var oy = Math.floor((compact ? (h - stackH) / 2 : h - stackH - Math.max(6, h * 0.06)) + (depth - 1) * step)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = isLightBg(opts.backgroundColor) ? "rgba(42,28,22,0.12)" : "rgba(20,16,14,0.28)"
  ctx.beginPath()
  ctx.ellipse(ox + dw * 0.5, oy + gridRows * px * 0.72, dw * 0.32, Math.max(3, px * 1.4), 0, 0, Math.PI * 2)
  ctx.fill()
  var z, shade
  for (z = 0; z < depth; z++) {
    shade = 0.78 + 0.22 * (z / (depth - 1))
    drawPixelMatrix(ctx, slices[z], Math.round(ox + z * px * 0.18), Math.round(oy - z * step), px, accent, shade)
  }
  ctx.restore()
}

function paintMinimal(ctx, w, h, opts) {
  var accent = colorToCss(opts.accentColor, "#E0A15A")
  var sc = Math.min(w / 120, h / 120)
  ctx.save()
  ctx.translate(w / 2, h / 2 + sc * 2)
  ctx.rotate(-0.35)
  ctx.scale(sc, sc)
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(-4, 2, 34, 0.75, 5.55, false)
  ctx.arc(14, -4, 26, 5.35, 0.95, true)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function renderGuardian(ctx, w, h, opts) {
  if (!ctx || w <= 0 || h <= 0) return
  opts = opts || {}
  var style = String(opts.style || "cel").toLowerCase()
  if (style === "pixel2d") drawPixel2d(ctx, w, h, opts)
  else if (style === "voxel3d") drawVoxel(ctx, w, h, opts)
  else if (style === "minimal") paintMinimal(ctx, w, h, opts)
  else paintCel(ctx, w, h, opts)
}

var drawVoxelFacing = drawVoxel
drawVoxel = function (ctx, w, h, opts) {
  if (opts && opts.state === "walkOut" && opts.compact !== true) {
    ctx.save()
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    drawVoxelFacing(ctx, w, h, opts)
    ctx.restore()
    return
  }
  drawVoxelFacing(ctx, w, h, opts)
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
