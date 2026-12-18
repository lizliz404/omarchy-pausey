#!/usr/bin/env node
// Renders a before-you-ship contact sheet of the procedural guardians.
// Usage: node scripts/render-guardian-sheet.mjs [out.png]
import fs from "fs"
import os from "os"
import path from "path"
import { spawnSync } from "child_process"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), "guardian-after-contact.png"))
const src = fs.readFileSync(path.join(root, "GuardianRenderers.js"), "utf8")
  .replace(/^\s*\.pragma\s+library\s*\n/, "")
const W = 1500
const H = 1240
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#111}</style>
<canvas id="c" width="${W}" height="${H}"></canvas><script>
var module = { exports: {} };
try {
${src}
const Ren = module.exports
if (!Ren || !Ren.renderGuardian) throw new Error("renderer missing")
const c = document.getElementById("c")
const ctx = c.getContext("2d")
ctx.fillStyle = "#111418"
ctx.fillRect(0, 0, ${W}, ${H})
ctx.font = "15px sans-serif"
function cell(x, y, w, h, label, bg, opts) {
  ctx.fillStyle = bg
  ctx.fillRect(x, y, w, h)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h - 22)
  ctx.clip()
  ctx.translate(x, y)
  Ren.renderGuardian(ctx, w, h - 22, opts)
  ctx.restore()
  ctx.fillStyle = bg === "#F3EEE4" ? "#3A2A22" : "#E7E1D6"
  ctx.fillText(label, x + 8, y + h - 6)
}
const dark = "#17181C"
const light = "#F3EEE4"
const accent = "#7EB0E8"
const stage = { w: 360, h: 196 }
const specs = [
  ["cel idle", dark, { style: "cel", state: "idle", timeSec: 0.8, accentColor: accent, backgroundColor: dark }],
  ["cel walk", dark, { style: "cel", state: "walkIn", timeSec: 0.45, accentColor: accent, backgroundColor: dark }],
  ["cel paused", dark, { style: "cel", state: "idle", paused: true, timeSec: 1, accentColor: accent, backgroundColor: dark }],
  ["pixel idle", dark, { style: "pixel2d", state: "idle", timeSec: 0.2, accentColor: accent, backgroundColor: dark }],
  ["pixel walk", dark, { style: "pixel2d", state: "walkIn", timeSec: 0.2, accentColor: accent, backgroundColor: dark }],
  ["pixel paused", dark, { style: "pixel2d", state: "idle", paused: true, timeSec: 1, accentColor: accent, backgroundColor: dark }],
  ["voxel idle", dark, { style: "voxel3d", state: "idle", timeSec: 0.8, accentColor: accent, backgroundColor: dark }],
  ["voxel walk", dark, { style: "voxel3d", state: "walkIn", timeSec: 0.45, accentColor: accent, backgroundColor: dark }],
  ["minimal", dark, { style: "minimal", accentColor: "#E0A15A", foregroundColor: "rgba(231,225,214,0.35)", backgroundColor: dark }]
]
specs.forEach((s, i) => {
  const col = i % 3
  const row = Math.floor(i / 3)
  cell(16 + col * (stage.w + 12), 16 + row * (stage.h + 12), stage.w, stage.h, s[0], s[1], s[2])
})
const lightSpecs = [
  ["cel light", light, { style: "cel", state: "idle", timeSec: 0.8, accentColor: "#3D7CC9", backgroundColor: light }],
  ["pixel light", light, { style: "pixel2d", state: "idle", timeSec: 0.2, accentColor: "#3D7CC9", backgroundColor: light }],
  ["minimal light", light, { style: "minimal", accentColor: "#C9853A", foregroundColor: "rgba(42,28,22,0.28)", backgroundColor: light }]
]
lightSpecs.forEach((s, i) => {
  cell(16 + i * (stage.w + 12), 16 + 3 * (stage.h + 12), stage.w, stage.h, s[0], s[1], s[2])
})
function badge(x, y, label, opts, bg) {
  const s = 44
  const z = 4
  ctx.fillStyle = bg
  ctx.fillRect(x, y, s * z, s * z + 22)
  const off = document.createElement("canvas")
  off.width = s
  off.height = s
  const o = off.getContext("2d")
  o.fillStyle = bg
  o.fillRect(0, 0, s, s)
  Ren.renderGuardian(o, s, s, Object.assign({ compact: true, backgroundColor: bg }, opts))
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(off, x, y, s * z, s * z)
  ctx.fillStyle = "#E7E1D6"
  ctx.fillText(label, x, y + s * z + 16)
}
const by = 16 + 4 * (stage.h + 12)
badge(16, by, "cel 44", { style: "cel", accentColor: accent }, dark)
badge(220, by, "pixel 44", { style: "pixel2d", accentColor: accent }, dark)
badge(424, by, "voxel 44", { style: "voxel3d", accentColor: accent }, dark)
badge(628, by, "minimal 44", { style: "minimal", accentColor: "#E0A15A", foregroundColor: "rgba(231,225,214,0.35)" }, dark)
} catch (err) {
  const c = document.getElementById("c")
  const ctx = c.getContext("2d")
  ctx.fillStyle = "#3a1010"
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = "#ffd0d0"
  ctx.font = "18px sans-serif"
  ctx.fillText(String(err && err.stack || err), 20, 40)
}
</script>`
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guardian-sheet-"))
const file = path.join(dir, "sheet.html")
fs.writeFileSync(file, html)
const shot = spawnSync("chromium", [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
  "--virtual-time-budget=2000",
  "--window-size=" + W + "," + H,
  "--screenshot=" + out,
  "file://" + file
], { encoding: "utf8" })
if (shot.status !== 0) {
  console.error(shot.stderr || shot.stdout)
  process.exit(shot.status || 1)
}
console.log(out)
