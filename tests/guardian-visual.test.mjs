import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { fileURLToPath } from "node:url"

const PLUGIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function loadRenderers() {
  const src = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianRenderers.js"), "utf8")
  const clean = src.replace(/^\s*\.pragma\s+library\s*\n/, "")
  const box = { module: { exports: {} }, exports: {}, Math, Number, String, Array, Object, parseInt, isFinite }
  vm.runInNewContext(clean, box, { filename: "GuardianRenderers.js" })
  return box.module.exports
}

function assertNoPureBlackOrWhite(value, where) {
  const text = JSON.stringify(value)
  assert.equal(text.includes("#FFFFFF"), false, where + " uses pure white")
  assert.equal(text.includes("#000000"), false, where + " uses pure black")
  assert.equal(text.toLowerCase().includes("#ffffff"), false, where + " uses pure white")
  assert.equal(text.toLowerCase().includes("#000000"), false, where + " uses pure black")
}

test("guardian sprites stay on-model: uniform frames, a face, and no pure black or white", () => {
  const Ren = loadRenderers()
  assertNoPureBlackOrWhite(Ren.PALETTES, "palette")
  const frames = [Ren.PIXEL_COMPACT, ...Ren.PIXEL_IDLE_FRAMES, ...Ren.PIXEL_WALK_FRAMES]
  assert.ok(Ren.PIXEL_IDLE_FRAMES.length >= 2)
  assert.ok(Ren.PIXEL_WALK_FRAMES.length >= 4)
  assert.notEqual(Ren.PIXEL_IDLE_FRAMES[0].join(""), Ren.PIXEL_IDLE_FRAMES[1].join(""))
  assert.notEqual(Ren.PIXEL_WALK_FRAMES[0].join(""), Ren.PIXEL_WALK_FRAMES[3].join(""))
  for (const frame of frames) {
    assert.ok(frame.length >= 16)
    const width = frame[0].length
    for (const row of frame) assert.equal(row.length, width)
    assert.ok(frame.join("").includes("E") || frame.join("").includes("K"), "frame has a drawn face or outline")
  }
  assert.ok(Ren.PIXEL_COMPACT.join("").includes("E"), "compact sprite keeps eyes")
  const slices = Ren.buildVoxelCatSlices(0, false, "#60A5FA")
  assert.ok(slices.length >= 12)
  const blinked = Ren.buildVoxelCatSlices(0, true, "#60A5FA")
  assert.equal(blinked.length, slices.length)
  assert.notEqual(slices[slices.length - 1].join(""), blinked[blinked.length - 1].join(""))
  for (const slice of slices) {
    const width = slice[0].length
    let ink = 0
    for (const row of slice) {
      assert.equal(row.length, width)
      ink += row.replace(/\./g, "").length
    }
    assert.ok(ink > 40, "voxel slice is a solid silhouette, not a speck")
  }
})

test("minimal preset draws no moon: no crescent artwork, placeholder canvas, or Lucide license", () => {
  const renSrc = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianRenderers.js"), "utf8")
  const petSrc = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianPet.qml"), "utf8")
  assert.ok(!/paintMinimal|strokeArc|moon-star|20\.985|THIRD-PARTY-NOTICES/.test(renSrc), "moon renderer, path and Lucide notice are gone")
  assert.ok(!petSrc.includes("minimalMark"), "GuardianPet must not reserve a placeholder canvas for the moon")
  assert.ok(!petSrc.includes("GuardianRenderers.js"), "GuardianPet no longer depends on the renderer for the removed mark")
  assert.equal(fs.existsSync(path.join(PLUGIN_DIR, "THIRD-PARTY-NOTICES.md")), false, "Lucide/Feather moon-only license file is removed")

  const Ren = loadRenderers()
  const calls = []
  const ctx = new Proxy({}, {
    get(_target, prop) {
      if (prop === "createLinearGradient" || prop === "createRadialGradient") {
        return () => { calls.push(String(prop)); return { addColorStop() {} } }
      }
      return (...args) => { calls.push(String(prop)) }
    }
  })
  Ren.renderGuardian(ctx, 168, 108, { style: "minimal", accentColor: "#7EB0E8" })
  assert.deepEqual(calls, [], "minimal draws nothing and never falls through to another guardian")
  for (const style of ["cel", "pixel2d", "voxel3d"]) {
    calls.length = 0
    Ren.renderGuardian(ctx, 168, 108, { style, accentColor: "#7EB0E8", backgroundColor: "#101315", foregroundColor: "#cacccc" })
    assert.ok(calls.length > 0, style + " guardian still draws")
  }
  const panelSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Panel.qml"), "utf8")
  const barSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BarWidget.qml"), "utf8")
  const overlaySrc = fs.readFileSync(path.join(PLUGIN_DIR, "Overlay.qml"), "utf8")
  const stageSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BreakStage.qml"), "utf8")
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, "PauseyMark.qml")), "existing Pausey logo stays")
  assert.ok(panelSrc.includes("PauseyMark {") && barSrc.includes("PauseyMark {"), "panel and bar keep the existing logo")
  assert.ok(petSrc.includes("readonly property bool hasArtwork") && petSrc.includes("readonly property bool seal"), "other guardians keep artwork")
  assert.ok(panelSrc.includes("visible: heroPet.hasArtwork") && overlaySrc.includes("visible: peekPet.hasArtwork") && stageSrc.includes("visible: secondaryPet.hasArtwork"), "no empty pet placeholder box/space remains for minimal")
  assert.ok(stageSrc.includes("id: breathHalo") && stageSrc.includes("BreakTide {"), "timing breathing circle and water stay")
})
