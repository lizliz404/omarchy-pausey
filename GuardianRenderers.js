.pragma library
// Procedural cat styles for Pausey. Original code-drawn art.
// Proportions were studied from CC0 references (Shepardskin cat sprites;
// limafresh "Cute Cat 32x32" on OpenGameArt) and were not copied.
// Orange Fat Cat (CC0, megupets / Stephen Challener) was reviewed and
// rejected as a pixel source because it is hand-drawn, not a pixel grid.
// Voxel depth extrudes our own side-view sprite: one bitmap per slice,
// nearest-neighbor, shaded by depth. The offset-and-lift idea is the
// public sprite-stacking approach; no code is taken from
// danielwh2/sprite-stacking (MIT).

var PALETTES = {
  pixel: {
    K: "#2A1C16",
    O: "#F19A3E",
    L: "#FFC779",
    D: "#CF6F27",
    W: "#F4E2C6",
    C: "#E0C6A4",
    P: "#F2A0B0",
    p: "#D2647F",
    E: "#3C7A50",
    e: "#1E3A2A",
    G: "#FFF6E4",
    A: "#7EB0E8",
    Y: "#F2C14E",
    y: "#C4922A"
  },
  cel: {
    ink: "#2A1C16",
    inkLight: "#4A342C",
    fur: "#F19A3E",
    furLight: "#FFC779",
    furShadow: "#C56A2C",
    furDeep: "#A4521C",
    cream: "#F4E2C6",
    creamShadow: "#E0C6A4",
    pink: "#F2A0B0",
    pinkDeep: "#D2647F",
    iris: "#3C7A50",
    pupil: "#1E3324",
    catch: "#FFF6E4",
    bell: "#F2C14E",
    bellShade: "#C4922A",
    blush: "rgba(210, 96, 120, 0.32)"
  }
}

var PIXEL_COMPACT = [
  "................",
  "..KK......KK....",
  ".KPKK....KKPK...",
  ".KOOKKKKKKKOK...",
  ".KOOOOOOOOOOK...",
  ".KOODDOOODDOOK..",
  ".KOOGEEOEEGOK...",
  ".KOOeeeOeeeOK...",
  ".KOOOWWPPWWOOK..",
  "..KKOWWWWWWKK...",
  "...KOAAAAAAOK...",
  "..KOOOOYYOOOOK..",
  ".KOOOOWWWOOOOK..",
  ".KWWKOOKKOOKWWK.",
  "..KK.KKKKKK.KK..",
  "................"
]
var PIXEL_IDLE_FRAMES = [
[
  ".........K............K...........",
  "........KOK..........KOK..........",
  ".......KOOOK........KOOOK.........",
  ".......KOPOOKKKKKKKKOOPOK.........",
  ".......KOPPOOOOOOOOOOPPOK.........",
  "......KOOPPOODOODOODOOPOOK........",
  "......KOPOOLLDLODOODOOOOOK........",
  "......KOOOLLLDLLDOODOOOOOK........",
  ".......KOOOOOOOOOOOOOOOOOK........",
  "......KOOOOOOOOOOOOOOOOOOOK.......",
  "......KOOOOKKKOOOOOKKKOOOOK.......",
  "......KOOOKGEEKOOOKGEEKOOOK.......",
  "......KOOOKEeEKOOOKEeEKOOOK.......",
  ".....KOOOOKEeEKWOWKEeEKOOOOKK.....",
  ".....KOOOOOKKKWPPPWKKKOODOOKOK....",
  "......KOOOOWWWWWpWWWWWODDOWWWOK...",
  ".......KKOOOWWWKKKWWWODDDWWWWOOK..",
  ".........KKOOOKOWOKODDDDWWWWWOOOK.",
  "..........KAAAAYYYAAAAKOOOWKOOOOOK",
  ".........KKOOOOYyYOOOOKKOKK.KOOOK.",
  "........KOOOLLLWWWOOOOOOK..KDDDOOK",
  "........KOOOLWWWWWWWOOODK...KOOOOO",
  ".......KOOOOOWWWWWWWOOOODK...KOOOK",
  ".......KOOOOWWWWWWWWWOOODK..KDDDK.",
  ".......KOOOOWWWWWWWWWOOODDKKOOOOOK",
  ".......KOOOOWWWWWWWWWOOODDKOOOOOK.",
  "......KOOOWWWWWWWWWWWWOODDOOOOOK..",
  ".......KOWCWCWWWWWWCWCWWDOOOOOK...",
  "........KWWWWWWWWWWWWWWWDOOKOK....",
  ".........KKWWOWWWWWOWWDKKOK.K....."
],
[
  ".........K............K...........",
  "........KOK..........KOK..........",
  ".......KOOOK........KOOOK.........",
  ".......KOPOOKKKKKKKKOOPOK.........",
  ".......KOPPOOOOOOOOOOPPOK.........",
  "......KOOPPOODOODOODOOPOOK........",
  "......KOPOOLLDLODOODOOOOOK........",
  "......KOOOLLLDLLDOODOOOOOK........",
  ".......KOOOOOOOOOOOOOOOOOK........",
  "......KOOOOOOOOOOOOOOOOOOOK.......",
  "......KOOOOOOOOOOOOOOOOOOOK.......",
  "......KOOOKOOOKOOOKOOOKOOOK.......",
  "......KOOOOKKKOOOOOKKKOOOOK.......",
  ".....KOOOOOOWWWWOWWWWOOOOOOKK.....",
  ".....KOOOOOOWWWPPPWWWOOODOOKOK....",
  "......KOOOOWWWWWpWWWWWODDOWWWOK...",
  ".......KKOOOWWWKKKWWWODDDWWWWOOK..",
  ".........KKOOOKOWOKODDDDWWWWWOOOK.",
  "..........KAAAAYYYAAAAKOOOWKOOOOOK",
  ".........KKOOOOYyYOOOOKKOKK.KOOOK.",
  "........KOOOLLLWWWOOOOOOK..KDDDOOK",
  "........KOOOLWWWWWWWOOODK...KOOOOO",
  ".......KOOOOOWWWWWWWOOOODK...KOOOK",
  ".......KOOOOWWWWWWWWWOOODK..KDDDK.",
  ".......KOOOOWWWWWWWWWOOODDKKOOOOOK",
  ".......KOOOOWWWWWWWWWOOODDKOOOOOK.",
  "......KOOOWWWWWWWWWWWWOODDOOOOOK..",
  ".......KOWCWCWWWWWWCWCWWDOOOOOK...",
  "........KWWWWWWWWWWWWWWWDOOKOK....",
  ".........KKWWOWWWWWOWWDKKOK.K....."
],
[
  ".........K............K...........",
  "........KOK..........KOK..........",
  ".......KOOOK........KOOOK.........",
  ".......KOPOOKKKKKKKKOOPOK.........",
  ".......KOPPOOOOOOOOOOPPOK.........",
  "......KOOPPOODOODOODOOPOOK........",
  "......KOPOOLLDLODOODOOOOOK........",
  "......KOOOLLLDLLDOODOOOOOK........",
  ".......KOOOOOOOOOOOOOOOOOK........",
  "......KOOOOOOOOOOOOOOOOOOOK.......",
  "......KOOOOKKKOOOOOKKKOOOOK.......",
  "......KOOOKGEEKOOOKGEEKOOOK.......",
  "......KOOOKEeEKOOOKEeEKOOOK.......",
  ".....KOOOOKEeEKWOWKEeEKOOOOK......",
  ".....KOOOOOKKKWPPPWKKKOODOOKK.....",
  "......KOOOOWWWWWpWWWWWODDOWKOKK...",
  ".......KKOOOWWWKKKWWWODDDWWWWOOK..",
  ".........KKOOOKOWOKODDDDWWWWWOOOK.",
  "..........KAAAAYYYAAAAOOWWWWWOOOOK",
  ".........KKOOOOYyYOOOOKOOOWKOOOOK.",
  "........KOOOLLLWWWOOOOOOOKKKDDDOOK",
  "........KOOOLWWWWWWWOOODK...KOOOOO",
  ".......KOOOOOWWWWWWWOOOODK...KOOOK",
  ".......KOOOOWWWWWWWWWOOODK..KDDDK.",
  ".......KOOOOWWWWWWWWWOOODDKKOOOOOK",
  ".......KOOOOWWWWWWWWWOOODDKOOOOOK.",
  "......KOOOWWWWWWWWWWWWOODDOOOOOK..",
  ".......KOWCWCWWWWWWCWCWWDOOOOOK...",
  "........KWWWWWWWWWWWWWWWDOOKOK....",
  ".........KKWWOWWWWWOWWDKKOK.K....."
],
[
  "..................................",
  ".........K............K...........",
  "........KOK..........KOK..........",
  "........KOOK........KOOK..........",
  ".......KOPOOKKKKKKKKOOPOK.........",
  ".......KOPPOOOOOOOOOOPPOK.........",
  ".......KOPPOODOODOODOOPOK.........",
  "......KOPOOLLDLODOODOOOOOK........",
  "......KOOOLLLDLLDOODOOOOOK........",
  ".......KOOOOOOOOOOOOOOOOOK........",
  "......KOOOOOOOOOOOOOOOOOOOK.......",
  "......KOOOOKKKOOOOOKKKOOOOK.......",
  "......KOOOKGEEKOOOKGEEKOOOK.......",
  "......KOOOKEeEKOOOKEeEKOOOK.K.....",
  ".....KOOOOKEeEKWOWKEeEKOOOOKOK....",
  ".....KOOOOOKKKWPPPWKKKOODOOWWOK...",
  "......KOOOOWWWWWpWWWWWODDOWWWOOK..",
  ".......KKOOOWWWKKKWWWODDDWWWWOOOK.",
  ".........KKOOOKOOOKODDDDOOWKOOOOOK",
  ".........KKAAAAYYYAAAAKKOKK.KOOOK.",
  "........KOOOLLLYyYOOOOOOK..KDDDOOK",
  "........KOOOLWWWWWWWOOODK...KOOOOO",
  ".......KOOOOOWWWWWWWOOOODK...KOOOK",
  ".......KOOOOWWWWWWWWWOOODK..KDDDK.",
  ".......KOOOOWWWWWWWWWOOODDKKOOOOOK",
  ".......KOOOOWWWWWWWWWOOODDKOOOOOK.",
  "......KOOOWWWWWWWWWWWWOODDOOOOOK..",
  ".......KOWCWCWWWWWWCWCWWDOOOOOK...",
  "........KWWWWWWWWWWWWWWWDOOKOK....",
  ".........KKWWOWWWWWOWWDKKOK.K....."
]
]
var PIXEL_WALK_FRAMES = [
[
  ".......K................................",
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..............................",
  ".....KOPOOK.................KKKKK.......",
  "....KOOPPOOKK..............KWWWOOK......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK......KWWWOOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKK.KKKKOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOK...KDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KWOOWWDDDDDOODKDDOOK.......",
  "..............KOOKKDDKKKOOKKDDKK........",
  "..............KWWWKCCCKKWWWKCCCK........",
  "..............KWWWKCCCKKWWWKCCCK........",
  "...............KKK.KKK..KKK.KKK.........",
  "........................................",
  "........................................"
],
[
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..............................",
  ".....KOPOOK.............................",
  "....KOOPPOOKK...............KKKKK.......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK......KWWWOOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKKKWWWOOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOKKKKKDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KWOOODDDDDOOODKDDDOK.......",
  "..............KKOODDOKKOOKK.KDDDK.......",
  "................KCCCKKWWWK...KCCCK......",
  "................KCCCKKWWWK...KCCCK......",
  ".................KKK..KKK.....KKK.......",
  "........................................",
  "........................................",
  "........................................"
],
[
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..............................",
  ".....KOPOOK.............................",
  "....KOOPPOOKK...............KKKKK.......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK......KWWWOOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKKKWWWOOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOKKKKKDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KWOOODDDDDOOODKDDDOK.......",
  "..............KKOODDOKKOOKK.KDDDK.......",
  "................KCCCKKWWWK...KCCCK......",
  "................KCCCKKWWWK...KCCCK......",
  ".................KKK..KKK.....KKK.......",
  "........................................",
  "........................................",
  "........................................"
],
[
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..............................",
  ".....KOPOOK.................KKKKK.......",
  "....KOOPPOOKK..............KWWWOOK......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK......KWWWOOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKK.KKKKOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOK...KDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KWOOWWDDDDDOODKDDOOK.......",
  "..............KOOKKDDKKKOOKKDDKK........",
  "..............KWWWKCCCKKWWWKCCCK........",
  "..............KWWWKCCCKKWWWKCCCK........",
  "...............KKK.KKK..KKK.KKK.........",
  "........................................",
  "........................................",
  "........................................"
],
[
  ".......K................................",
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..................KKKKK.......",
  ".....KOPOOK................KWWWOOK......",
  "....KOOPPOOKK..............KWWWOOK......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK.......KKKKOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKK....KOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOK...KDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KOOOWWDDDDDOOODDDOOK.......",
  ".............KOOKKKKDDDKKOODDKKK........",
  "............KWWWK...KCCCKKCCCK..........",
  "............KWWWK...KCCCKKCCCK..........",
  ".............KKK.....KKK..KKK...........",
  "........................................",
  "........................................"
],
[
  ".......K................................",
  "......KOK...............................",
  "......KOK...............................",
  ".....KOPOK..................KKKKK.......",
  ".....KOPOOK................KWWWOOK......",
  "....KOOPPOOKK..............KWWWOOK......",
  "....KOOOOOOOOK.............KWWWOOKK.....",
  "...KOOOOOOOOOK..KKKKK.......KKKKOOOK....",
  "...KOKGOOOOOOOKKOOOOOKKKKKK....KOOOK....",
  "..KOOKEKOOOOOOOOOOOOOOOOOOOK...KDOOK....",
  "...KOOKWWWOOOOLOOOOOOOOOOOOOK..KOOOK....",
  "...KOPpWWWOOOOWWWWWOOOOOOODOOKKOODOK....",
  "....KOWKKWOOOAAWWWWWOOOOOODDDOKOOOK.....",
  ".....KOOOOOKYWWOOWWDDOOOOODDDDOOOOK.....",
  "......KKKKK.KWWOOWWDDDDDOODDDDOOKK......",
  ".............KOOOWWDDDDDOOODDDOOK.......",
  ".............KOOKKKKDDDKKOODDKKK........",
  "............KWWWK...KCCCKKCCCK..........",
  "............KWWWK...KCCCKKCCCK..........",
  ".............KKK.....KKK..KKK...........",
  "........................................",
  "........................................"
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

function addRoundRect(ctx, x, y, w, h, r) {
  if (ctx.roundedRect) {
    ctx.roundedRect(x, y, w, h, r, r)
    return
  }
  var rr = Math.min(r, w / 2, h / 2)
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function isBlinking(t) {
  var phase = t % 4.8
  if (phase > 4.55) return (phase - 4.55) / 0.25
  return 0
}

function cloneRows(rows) {
  var out = []
  var i
  for (i = 0; i < rows.length; i++) out.push(rows[i])
  return out
}

function blinkRows(rows) {
  var out = []
  var i
  for (i = 0; i < rows.length; i++) out.push(rows[i].replace(/[GEe]/g, "O"))
  return out
}

function buildVoxelCatSlices(pawPhase, blink, accentCss) {
  var pose = PIXEL_WALK_FRAMES[1]
  if (pawPhase === 1) pose = PIXEL_WALK_FRAMES[0]
  else if (pawPhase === 2) pose = PIXEL_WALK_FRAMES[3]
  var src = blink ? blinkRows(pose) : pose
  var slices = []
  var z
  for (z = 0; z < 14; z++) slices.push(cloneRows(src))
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

function drawPixel2dCat(ctx, w, h, opts) {
  var state = opts.state || "idle"
  var t = opts.timeSec || 0
  var compact = opts.compact === true
  var paused = opts.paused === true
  var accent = colorToCss(opts.accentColor, PALETTES.pixel.A)
  var grid
  var flip = false
  if (compact) {
    grid = PIXEL_COMPACT
  } else if (state === "walkIn" || state === "walkOut") {
    grid = PIXEL_WALK_FRAMES[Math.floor(t * 8) % PIXEL_WALK_FRAMES.length]
    flip = state === "walkOut"
  } else if (paused || isBlinking(t) > 0.55) {
    grid = PIXEL_IDLE_FRAMES[1]
  } else {
    var cycle = [0, 0, 2, 0, 3, 0]
    grid = PIXEL_IDLE_FRAMES[cycle[Math.floor(t * 1.6) % cycle.length]]
  }
  var cols = grid[0].length
  var rows = grid.length
  var targetH = compact ? h * 0.88 : h * 0.74
  var px = Math.floor(Math.min((w * 0.92) / cols, targetH / rows))
  if (px < 1) px = 1
  if (px > (compact ? 4 : 8)) px = compact ? 4 : 8
  var dw = cols * px
  var dh = rows * px
  var ox = Math.floor((w - dw) / 2)
  var oy = compact ? Math.floor((h - dh) / 2) : Math.floor(h - dh - Math.max(2, h * 0.04))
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

function paintCelEye(ctx, cx, cy, rx, ry, blink, p, ink) {
  ctx.save()
  if (blink > 0.55) {
    ctx.strokeStyle = p.ink
    ctx.lineWidth = ink * 0.7
    ctx.beginPath()
    ctx.arc(cx, cy + ry * 0.15, rx * 0.82, Math.PI * 1.12, Math.PI * 1.88)
    ctx.stroke()
    ctx.restore()
    return
  }
  var open = 1 - blink * 0.35
  ctx.fillStyle = p.catch
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx, ry * open, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.iris
  ctx.beginPath()
  ctx.ellipse(cx, cy + ry * 0.06, rx * 0.68, ry * open * 0.74, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.pupil
  ctx.beginPath()
  ctx.ellipse(cx, cy + ry * 0.1, rx * 0.34, ry * open * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.catch
  ctx.beginPath()
  ctx.arc(cx - rx * 0.26, cy - ry * open * 0.18, Math.max(1.2, rx * 0.2), 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink * 0.72
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx, ry * open, 0, Math.PI * 1.02, Math.PI * 1.98)
  ctx.stroke()
  ctx.restore()
}

function paintCelEar(ctx, p, ink, x1, y1, x2, y2, x3, y3) {
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.lineTo(x3, y3)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.pink
  ctx.beginPath()
  ctx.moveTo(x1 + (x2 - x1) * 0.35, y1 + (y2 - y1) * 0.35)
  ctx.lineTo(x2, y2 + (y1 - y2) * 0.08)
  ctx.lineTo(x3 + (x2 - x3) * 0.28, y3 + (y2 - y3) * 0.35)
  ctx.closePath()
  ctx.fill()
}

function paintCelHead(ctx, x, y, scale, blink, earTilt, p, ink) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(0, 4, 32, 28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.ellipse(12, 10, 16, 16, 0.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(-2, 2, 28, 24, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furLight
  ctx.beginPath()
  ctx.ellipse(-10, -12, 11, 5, -0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furDeep
  ctx.beginPath()
  addRoundRect(ctx, -3, -24, 3.2, 8, 1.4)
  ctx.fill()
  ctx.beginPath()
  addRoundRect(ctx, -12, -22, 3, 6, 1.2)
  ctx.fill()
  ctx.beginPath()
  addRoundRect(ctx, 6, -22, 3, 6, 1.2)
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(0, 14, 14, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(0, 4, 32, 28, 0, 0, Math.PI * 2)
  ctx.stroke()
  paintCelEar(ctx, p, ink, -22, -16, -30 - earTilt, -40, -8, -18)
  paintCelEar(ctx, p, ink, 16, -18, 26 + earTilt, -40, 24, -12)
  paintCelEye(ctx, -12, 2, 7.5, 8.2, blink, p, ink)
  paintCelEye(ctx, 12, 2, 7.5, 8.2, blink, p, ink)
  ctx.fillStyle = p.pinkDeep
  ctx.beginPath()
  ctx.moveTo(-3.2, 12)
  ctx.lineTo(3.2, 12)
  ctx.lineTo(0, 15.6)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = Math.max(1.6, ink * 0.55)
  ctx.beginPath()
  ctx.moveTo(0, 15.6)
  ctx.quadraticCurveTo(-4.5, 20, -7.5, 17.5)
  ctx.moveTo(0, 15.6)
  ctx.quadraticCurveTo(4.5, 20, 7.5, 17.5)
  ctx.stroke()
  ctx.fillStyle = p.blush
  ctx.beginPath()
  ctx.ellipse(-18, 12, 4.5, 2.2, 0, 0, Math.PI * 2)
  ctx.ellipse(18, 12, 4.5, 2.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function paintCelCollar(ctx, x, y, w, accent, p, ink) {
  ctx.fillStyle = accent
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink * 0.7
  ctx.beginPath()
  addRoundRect(ctx, x, y, w, 8, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.bell
  ctx.beginPath()
  ctx.arc(x + w / 2, y + 8, 5.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.bellShade
  ctx.beginPath()
  ctx.arc(x + w / 2, y + 9.2, 2, 0, Math.PI * 2)
  ctx.fill()
}

function paintCelLimb(ctx, hipX, hipY, swing, p, far, ink) {
  ctx.save()
  ctx.translate(hipX, hipY)
  ctx.rotate(swing * 0.5)
  ctx.fillStyle = far ? p.furShadow : p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  addRoundRect(ctx, -6.5, 0, 13, 18, 6)
  ctx.fill()
  ctx.stroke()
  ctx.translate(swing * 2, 16)
  ctx.rotate(-swing * 0.28)
  ctx.beginPath()
  addRoundRect(ctx, -6, 0, 12, 16, 5)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = far ? p.creamShadow : p.cream
  ctx.beginPath()
  ctx.ellipse(swing > 0 ? 3 : -1, 15, 8, 4.6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

function paintCelIdle(ctx, w, h, p, accent, paused, t) {
  var sc = Math.min(w / 250, h / 168)
  var blink = paused ? 1 : isBlinking(t)
  var breath = paused ? 0 : Math.sin(t * 1.7) * 1.4
  var tail = paused ? 0 : Math.sin(t * 1.35) * 5
  var ear = (!paused && (t % 5.6) > 5.3) ? 2.5 : 0
  var ink = 2.5
  ctx.translate(w * 0.48, h - Math.max(6, h * 0.03))
  ctx.scale(sc, sc)
  ctx.translate(0, breath)
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(34, -16)
  ctx.bezierCurveTo(78, -6, 98, -48 + tail, 72, -66 + tail)
  ctx.bezierCurveTo(54, -78 + tail, 46, -42 + tail, 62, -30)
  ctx.bezierCurveTo(72, -20, 56, -14, 38, -18)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(74, -60 + tail, 8, 6, -0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.moveTo(-78, -6)
  ctx.bezierCurveTo(-88, -50, -28, -64, 10, -58)
  ctx.bezierCurveTo(54, -52, 80, -32, 70, -4)
  ctx.quadraticCurveTo(4, 12, -78, -6)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.moveTo(6, -54)
  ctx.bezierCurveTo(50, -46, 74, -26, 64, -6)
  ctx.quadraticCurveTo(28, 8, 2, 2)
  ctx.bezierCurveTo(30, -6, 34, -28, 6, -54)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = p.furLight
  ctx.beginPath()
  ctx.ellipse(-8, -48, 20, 7, -0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(-78, -6)
  ctx.bezierCurveTo(-88, -50, -28, -64, 10, -58)
  ctx.bezierCurveTo(54, -52, 80, -32, 70, -4)
  ctx.quadraticCurveTo(4, 12, -78, -6)
  ctx.stroke()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-14, -20, 22, 16, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.creamShadow
  ctx.beginPath()
  ctx.ellipse(-14, -10, 16, 6, 0, 0, Math.PI)
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.strokeStyle = p.ink
  ctx.beginPath()
  ctx.ellipse(-42, -2, 14, 7.5, 0, 0, Math.PI * 2)
  ctx.ellipse(-8, 0, 14, 7.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  paintCelCollar(ctx, -36, -38, 42, accent, p, ink)
  paintCelHead(ctx, -16, -56, 1, blink, ear, p, ink)
}

function paintCelWalk(ctx, w, h, p, accent, state, t) {
  var sc = Math.min(w / 250, h / 155)
  var phase = t * 2.6
  var s = Math.sin(phase)
  var bob = -Math.abs(Math.sin(phase)) * 3.5
  var ink = 2.4
  ctx.translate(w * 0.52, h - Math.max(6, h * 0.03))
  ctx.scale(sc, sc)
  if (state === "walkOut") ctx.scale(-1, 1)
  ctx.translate(0, bob)
  paintCelLimb(ctx, 22, -32, -s, p, true, ink)
  paintCelLimb(ctx, -20, -32, s, p, true, ink)
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.moveTo(48, -22)
  ctx.bezierCurveTo(78, -10 + s * 4, 92, -36 + s * 6, 70, -52 + s * 6)
  ctx.bezierCurveTo(56, -62 + s * 5, 50, -34, 62, -26)
  ctx.quadraticCurveTo(54, -18, 44, -22)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(72, -48 + s * 5, 7, 5.5, -0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.fur
  ctx.beginPath()
  ctx.ellipse(8, -34, 46, 22, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furShadow
  ctx.beginPath()
  ctx.ellipse(16, -28, 28, 14, 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.furLight
  ctx.beginPath()
  ctx.ellipse(-4, -46, 22, 6, -0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-24, -30, 14, 12, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(8, -34, 46, 22, 0, 0, Math.PI * 2)
  ctx.stroke()
  paintCelLimb(ctx, 18, -26, s, p, false, ink)
  paintCelLimb(ctx, -24, -26, -s, p, false, ink)
  paintCelCollar(ctx, -38, -26, 16, accent, p, ink)
  paintCelHead(ctx, -52, -50, 0.86, 0, s * 1.4, p, ink)
}

function paintCelCompact(ctx, w, h, p, accent, paused) {
  var sc = Math.min(w / 86, h / 80)
  var ink = 3.1
  ctx.translate(w / 2, h / 2 + sc * 6)
  ctx.scale(sc, sc)
  ctx.fillStyle = p.fur
  ctx.strokeStyle = p.ink
  ctx.lineWidth = ink
  ctx.beginPath()
  ctx.ellipse(0, 20, 28, 14, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.cream
  ctx.beginPath()
  ctx.ellipse(-10, 24, 8, 5, 0, 0, Math.PI * 2)
  ctx.ellipse(10, 24, 8, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  paintCelCollar(ctx, -16, 6, 32, accent, p, ink)
  paintCelHead(ctx, 0, -8, 1.05, paused ? 1 : 0, 0, p, ink)
}

function paintCel(ctx, w, h, opts) {
  var p = {
    ink: celInk(opts),
    fur: PALETTES.cel.fur,
    furLight: PALETTES.cel.furLight,
    furShadow: PALETTES.cel.furShadow,
    furDeep: PALETTES.cel.furDeep,
    cream: PALETTES.cel.cream,
    creamShadow: PALETTES.cel.creamShadow,
    pink: PALETTES.cel.pink,
    pinkDeep: PALETTES.cel.pinkDeep,
    iris: PALETTES.cel.iris,
    pupil: PALETTES.cel.pupil,
    catch: PALETTES.cel.catch,
    bell: PALETTES.cel.bell,
    bellShade: PALETTES.cel.bellShade,
    blush: PALETTES.cel.blush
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

function drawVoxel3dCat(ctx, w, h, opts) {
  var state = opts.state || "idle"
  var t = opts.timeSec || 0
  var compact = opts.compact === true
  var paused = opts.paused === true
  var accent = colorToCss(opts.accentColor, PALETTES.pixel.A)
  var moving = !compact && !paused && (state === "walkIn" || state === "walkOut")
  var paw = 0
  var sway = 0
  if (moving) {
    paw = (Math.floor(t * 6) % 2) === 0 ? 1 : 2
    sway = Math.sin(t * 2.2) * 0.08
  } else if (!compact && !paused) {
    sway = Math.sin(t * 0.7) * 0.16
  }
  var blink = paused || isBlinking(t) > 0.65
  var slices = buildVoxelCatSlices(paw, blink, accent)
  var depth = slices.length
  var rows = slices[0].length
  var cols = slices[0][0].length
  var targetH = compact ? h * 0.82 : h * 0.7
  var px = Math.floor(Math.min((w * 0.78) / (cols + depth * 0.36), targetH / rows))
  if (px < 1) px = 1
  if (px > (compact ? 3 : 8)) px = compact ? 3 : 8
  var dw = cols * px
  var dh = rows * px
  var ox = Math.floor((w - dw) / 2 + depth * px * 0.12)
  var oy = compact ? Math.floor((h - dh) / 2) : Math.floor(h - dh - Math.max(4, h * 0.05))
  var light = isLightBg(opts.backgroundColor)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = light ? "rgba(42,28,22,0.12)" : "rgba(0,0,0,0.28)"
  ctx.beginPath()
  ctx.ellipse(ox + dw * 0.45, oy + dh - px * 0.2, dw * 0.36, Math.max(3, px * 1.1), 0, 0, Math.PI * 2)
  ctx.fill()
  var z, back, shade, dx, dy, skew
  for (z = 0; z < depth; z++) {
    back = depth - 1 - z
    shade = 0.58 + 0.42 * (z / (depth - 1))
    dx = back * px * 0.34
    dy = back * px * 0.18
    skew = sway * back * px
    drawPixelMatrix(ctx, slices[z], Math.round(ox - dx + skew), Math.round(oy - dy), px, accent, shade)
  }
  ctx.restore()
}

function paintMinimal(ctx, w, h, opts) {
  var accent = colorToCss(opts.accentColor, "#C9853A")
  var fg = colorToCss(opts.foregroundColor, "rgba(42,28,22,0.35)")
  var sc = Math.min(w / 120, h / 78)
  ctx.save()
  ctx.translate((w - 120 * sc) / 2, (h - 78 * sc) / 2)
  ctx.scale(sc, sc)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.strokeStyle = fg
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(16, 72)
  ctx.lineTo(104, 72)
  ctx.stroke()
  ctx.strokeStyle = accent
  ctx.lineWidth = 2.8
  ctx.beginPath()
  ctx.moveTo(28, 64)
  ctx.quadraticCurveTo(20, 48, 40, 46)
  ctx.quadraticCurveTo(78, 44, 90, 54)
  ctx.quadraticCurveTo(100, 66, 72, 70)
  ctx.quadraticCurveTo(46, 74, 28, 64)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(40, 30, 15, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(28, 20)
  ctx.lineTo(26, 4)
  ctx.lineTo(38, 18)
  ctx.moveTo(44, 16)
  ctx.lineTo(56, 4)
  ctx.lineTo(54, 22)
  ctx.stroke()
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.arc(34, 31, 3.2, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(46, 31, 3.2, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(38, 36)
  ctx.lineTo(42, 36)
  ctx.lineTo(40, 39)
  ctx.closePath()
  ctx.stroke()
  ctx.lineWidth = 2.8
  ctx.beginPath()
  ctx.moveTo(86, 58)
  ctx.bezierCurveTo(114, 60, 112, 36, 92, 42)
  ctx.stroke()
  ctx.restore()
}

function renderGuardian(ctx, w, h, opts) {
  if (!ctx || w <= 0 || h <= 0) return
  opts = opts || {}
  var style = String(opts.style || "cel").toLowerCase()
  if (style === "pixel2d") drawPixel2dCat(ctx, w, h, opts)
  else if (style === "voxel3d") drawVoxel3dCat(ctx, w, h, opts)
  else if (style === "minimal") paintMinimal(ctx, w, h, opts)
  else paintCel(ctx, w, h, opts)
}

// walkOut mirror for the voxel stack. Applied here so the side sprite
// does not need a second set of matrices.
var drawVoxel3dCatFacing = drawVoxel3dCat
drawVoxel3dCat = function (ctx, w, h, opts) {
  if (opts && opts.state === "walkOut" && opts.compact !== true) {
    ctx.save()
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
    drawVoxel3dCatFacing(ctx, w, h, opts)
    ctx.restore()
    return
  }
  drawVoxel3dCatFacing(ctx, w, h, opts)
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
