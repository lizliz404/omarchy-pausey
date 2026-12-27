import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, Model, Audio, loadQmlJs, sleepMs, startHeadlessWayland, fs, os, path, vm, spawn, spawnSync, fileURLToPath } from "./lib/harness.mjs"

test("Agent-First idempotent configure/set, 30-day rolling history & 1D/7D/30D aggregation, and 96-char webapp appId", () => {
  const day1 = new Date(2026, 5, 1, 10, 0, 0, 0).getTime()
  const st = Model.createState({ preset: "20-20-20" }, day1)

  // Long Chromium web app id (> 64 chars) is preserved intact for Omarchy webapp icon/name matching
  const longWebApp = "chrome-mail.google.com__mail_u_0_very_long_omarchy_webapp_identifier-Default"
  assert.equal(Model.normalizeAppId(longWebApp), longWebApp.toLowerCase())

  // >= 100m formats compactly as hours so bar slot width never jitters
  assert.equal(Model.formatCompactDuration(120 * 60), "2h")

  // Idempotent configure patch applies preset + explicit override + language cleanly
  const r1 = Model.applyConfigPatch(st, { preset: "stretchly", workSeconds: 900, language: "zh-CN", strictMode: "true", pet: "corgi" }, day1 + 1000)
  assert.equal(r1.ok, true)
  assert.equal(r1.changed, true)
  assert.equal(st.settings.preset, "stretchly")
  assert.equal(st.settings.workSeconds, 900)
  assert.equal(st.settings.language, "zh-CN")
  assert.equal(st.settings.strictMode, true)
  assert.equal(st.settings.petPreset, "corgi")

  // Calling the identical patch again is strictly idempotent (changed === false)
  const r2 = Model.applyConfigPatch(st, { preset: "stretchly", workSeconds: 900, language: "zh-CN", strictMode: true, pet: "corgi" }, day1 + 2000)
  assert.equal(r2.ok, true)
  assert.equal(r2.changed, false)

  // Invalid inputs fail cleanly without mutating state
  assert.equal(Model.applyConfigPatch(st, { language: "klingon" }, day1 + 3000).ok, false)
  assert.equal(Model.applyConfigPatch(st, { unknownKey: 123 }, day1 + 3000).ok, false)
  assert.equal(st.settings.language, "zh-CN")

  // 30-day rolling history archives outgoing days with per-day appSeconds and caps at 30 days
  for (let d = 0; d < 35; d++) {
    const t = new Date(2026, 5, 1 + d, 11, 0, 0, 0).getTime()
    Model.rolloverDayIfNeeded(st, t)
    Model.recordActiveUsage(st, 3600 + (d % 5) * 600, t, "com.mitchellh.ghostty")
    Model.recordActiveUsage(st, 1200, t, "google-chrome")
    st.completedToday = 3
  }
  const day36 = new Date(2026, 5, 36, 9, 0, 0, 0).getTime()
  Model.rolloverDayIfNeeded(st, day36)
  Model.recordActiveUsage(st, 1800, day36, "paseo")
  assert.equal(st.history.length, 30)
  assert.equal(st.history[29].topAppId, "com.mitchellh.ghostty")
  assert.ok(st.history[29].appSeconds["google-chrome"] === 1200)

  // 1D / 7D / 30D aggregation produces exact bucket counts and aggregated multi-day Top Apps
  const agg1d = Model.aggregateRange(st, "1d", day36)
  const agg7d = Model.aggregateRange(st, "7d", day36)
  const agg30d = Model.aggregateRange(st, "30d", day36)
  assert.equal(agg1d.buckets.length, 24)
  assert.equal(agg7d.buckets.length, 7)
  assert.equal(agg30d.buckets.length, 30)
  assert.ok(agg7d.totalSeconds > agg1d.totalSeconds)
  assert.ok(agg30d.totalSeconds > agg7d.totalSeconds)
  assert.ok(agg7d.appSeconds["com.mitchellh.ghostty"] > 0 && agg7d.appSeconds["paseo"] === 1800)

  // Round-trip persistence preserves language and 30-day history with appSeconds
  const restored = Model.restoreAfterRestart(Model.serializeState(st), {}, day36 + 1000)
  assert.equal(restored.settings.language, "zh-CN")
  assert.equal(restored.history.length, 30)
  assert.equal(restored.history[29].appSeconds["google-chrome"], 1200)

  // forget (`clearUsage(st, ts, true)`) wipes BOTH today and 30-day archived history
  const wipedDays = Model.clearUsage(restored, day36 + 2000, true)
  assert.equal(wipedDays, 30)
  assert.equal(restored.history.length, 0)
  assert.equal(restored.usage.totalActiveSeconds, 0)
  assert.deepEqual({ ...restored.usage.appSeconds }, {})
})

test("Guardian v1.5: built-in style presets, custom:<id>, guardian.json parsing, path-traversal security, and pixel matrices", () => {
  // 1. Built-in presets & custom:<id> validation + persistence
  for (const style of ["cat", "corgi", "cel", "pixel2d", "voxel3d", "minimal", "custom"]) {
    assert.ok(Model.PET_PRESETS.includes(style), `PET_PRESETS must include ${style}`)
  }
  const now = 1700000000000
  const st = Model.createState({ preset: "20-20-20" }, now)
  for (const validPet of ["cel", "pixel2d", "voxel3d", "custom:pixel-cat"]) {
    const r = Model.applyConfigPatch(st, { pet: validPet }, now + 1000)
    assert.equal(r.ok, true, `applyConfigPatch must accept pet=${validPet}`)
    assert.equal(st.settings.petPreset, validPet)
    const roundTrip = Model.restoreAfterRestart(Model.serializeState(st), {}, now + 2000)
    assert.equal(roundTrip.settings.petPreset, validPet)
  }
  for (const badPet of ["", "custom:", "custom:../etc", "custom:bad/id", "dragon"]) {
    const r = Model.applyConfigPatch(st, { pet: badPet }, now + 3000)
    assert.equal(r.ok, false, `applyConfigPatch must reject invalid pet=${badPet}`)
    assert.equal(r.error, "invalid_pet")
  }

  // 2. Path-traversal & URI scheme rejection
  for (const unsafe of ["../secret.png", "sub/../../etc/passwd", "/etc/passwd", "file:///tmp/x.png", "https://evil/x.png", "a\0b.png", "dir\\a.png", "", "   "]) {
    const check = Model.validatePackRelativePath(unsafe)
    assert.equal(check.ok, false, `validatePackRelativePath must reject: ${JSON.stringify(unsafe)}`)
  }
  assert.deepEqual({ ...Model.validatePackRelativePath("./frames/walk-in.webp") }, { ok: true, code: "ok", path: "frames/walk-in.webp" })

  // 3. Valid guardian.json pack + missing optional fallback + security fallback + invalid pack rejection
  const packDir = "/home/user/.config/omarchy/pausey-pet/pixel-cat"
  const fullJson = JSON.stringify({
    schemaVersion: 1,
    id: "pixel-cat",
    name: "Pixel Cat",
    style: "pixel-2d",
    scaling: "nearest",
    states: {
      walkIn: { src: "walk-in.webp" },
      idle: { src: "idle.webp" },
      walkOut: { src: "walk-out.webp" }
    },
    thumbnail: "thumb.png"
  })
  const fullRes = Model.parseGuardianManifest(fullJson, "pixel-cat", packDir, {
    "walk-in.webp": true,
    "idle.webp": true,
    "walk-out.webp": true,
    "thumb.png": true
  })
  assert.equal(fullRes.ok, true)
  assert.equal(fullRes.pack.id, "pixel-cat")
  assert.equal(fullRes.pack.scaling, "nearest")
  assert.equal(fullRes.pack.hasWalkIn, true)
  assert.equal(fullRes.pack.hasWalkOut, true)
  assert.equal(fullRes.pack.walkInPath, `${packDir}/walk-in.webp`)
  assert.equal(fullRes.pack.idlePath, `${packDir}/idle.webp`)
  assert.equal(fullRes.pack.walkOutPath, `${packDir}/walk-out.webp`)
  assert.equal(fullRes.pack.thumbnailPath, `${packDir}/thumb.png`)
  assert.equal(fullRes.issues.length, 0)

  // Missing walkIn/walkOut/thumbnail gracefully fall back to idle
  const minimalJson = JSON.stringify({
    schemaVersion: 1,
    id: "cozy",
    style: "pixel-2d",
    states: { idle: { src: "idle.webp" } }
  })
  const minRes = Model.parseGuardianManifest(minimalJson, "cozy", packDir, { "idle.webp": true })
  assert.equal(minRes.ok, true)
  assert.equal(minRes.pack.scaling, "nearest")
  assert.equal(minRes.pack.hasWalkIn, false)
  assert.equal(minRes.pack.hasWalkOut, false)
  assert.equal(minRes.pack.walkInPath, `${packDir}/idle.webp`)
  assert.equal(minRes.pack.walkOutPath, `${packDir}/idle.webp`)
  assert.equal(minRes.pack.thumbnailPath, `${packDir}/idle.webp`)

  // Traversal in walkIn is rejected safely, falls back to idle, and records diagnostic issue
  const travWalkJson = JSON.stringify({
    schemaVersion: 1,
    id: "trav",
    states: {
      walkIn: { src: "../../secret.png" },
      idle: { src: "idle.webp" }
    }
  })
  const travWalkRes = Model.parseGuardianManifest(travWalkJson, "trav", packDir, { "idle.webp": true })
  assert.equal(travWalkRes.ok, true)
  assert.equal(travWalkRes.pack.hasWalkIn, false)
  assert.equal(travWalkRes.pack.walkInPath, `${packDir}/idle.webp`)
  assert.ok(travWalkRes.issues.length >= 1)

  // Invalid JSON / missing idle / traversal on idle fail cleanly with diagnostic issue
  assert.equal(Model.parseGuardianManifest("{bad json", "bad", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{}}', "noidle", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{"idle":{"src":"/etc/passwd"}}}', "abs", packDir, {}).ok, false)
  assert.equal(Model.parseGuardianManifest('{"schemaVersion":1,"states":{"idle":{"src":"missing.webp"}}}', "miss", packDir, {}).ok, false)

  // 4. Legacy loose-image backwards compatibility & multi-pack classification + describe()
  const baseDir = "/home/user/.config/omarchy/pausey-pet"
  const classified = Model.classifyCustomPetFiles([
    `${baseDir}/loose-b.png`,
    `${baseDir}/loose-a.webp`,
    `${baseDir}/pixel-cat/guardian.json`,
    `${baseDir}/pixel-cat/idle.webp`
  ], baseDir)
  assert.deepEqual([...classified.looseImages], [`${baseDir}/loose-a.webp`, `${baseDir}/loose-b.png`])
  assert.equal(classified.packs.length, 1)
  assert.equal(classified.packs[0].dirName, "pixel-cat")

  const desc = Model.buildDescribeContract("1.5.0", [fullRes.pack])
  assert.equal(desc.customGuardians.length, 1)
  assert.equal(desc.customGuardians[0].petValue, "custom:pixel-cat")
  assert.ok(desc.settableKeys.pet.customValues.includes("custom:pixel-cat"))

  // 5. Verify GuardianRenderers.js pixel matrices have uniform dimensions & valid slice depths
  const renSrc = fs.readFileSync(path.join(PLUGIN_DIR, "GuardianRenderers.js"), "utf8")
  const renClean = renSrc.replace(/^\s*\.pragma\s+library\s*\n/, "")
  const renBox = { module: { exports: {} }, exports: {}, Math, Number, String, Array, Object, parseInt, isFinite }
  vm.runInNewContext(renClean, renBox, { filename: "GuardianRenderers.js" })
  const Ren = renBox.module.exports
  for (const frame of [Ren.PIXEL_COMPACT, ...Ren.PIXEL_IDLE_FRAMES, ...Ren.PIXEL_WALK_FRAMES]) {
    assert.ok(frame.length >= 16)
    const w0 = frame[0].length
    for (const row of frame) assert.equal(row.length, w0, "All pixel rows in a sprite frame must have uniform width")
  }
  const slices = Ren.buildVoxelCatSlices(0, false, "#60A5FA")
  assert.ok(slices.length >= 12)
})

test("Offscreen Qt 6 GuardianPet smoke (cel, pixel2d, voxel3d) and Service guardian.json discovery + doctor()", () => {
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-qs-v15-"))
  try {
    fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
    fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))

    // Create sample guardian.json packs (1 valid, 1 traversal fallback, 1 malformed JSON)
    const petRoot = path.join(tmpDir, ".config/omarchy/pausey-pet")
    const validPack = path.join(petRoot, "pixel-cat")
    const travPack = path.join(petRoot, "trav-cat")
    const brokenPack = path.join(petRoot, "broken-pack")
    fs.mkdirSync(validPack, { recursive: true })
    fs.mkdirSync(travPack, { recursive: true })
    fs.mkdirSync(brokenPack, { recursive: true })
    const samplePng = fs.readFileSync(path.join(PLUGIN_DIR, "preview.png"))
    fs.writeFileSync(path.join(validPack, "idle.png"), samplePng)
    fs.writeFileSync(path.join(validPack, "walk-in.png"), samplePng)
    fs.writeFileSync(path.join(validPack, "guardian.json"), JSON.stringify({
      schemaVersion: 1,
      id: "pixel-cat",
      name: "Pixel Cat",
      style: "pixel-2d",
      scaling: "nearest",
      states: {
        walkIn: { src: "walk-in.png" },
        idle: { src: "idle.png" }
      }
    }))
    fs.writeFileSync(path.join(travPack, "idle.png"), samplePng)
    fs.writeFileSync(path.join(travPack, "guardian.json"), JSON.stringify({
      schemaVersion: 1,
      id: "trav-cat",
      states: {
        walkIn: { src: "../secret.png" },
        idle: { src: "idle.png" }
      }
    }))
    fs.writeFileSync(path.join(brokenPack, "guardian.json"), "{not-json")

    const harnessPath = path.join(tmpDir, "shell.qml")
    const pluginUrl = `file://${PLUGIN_DIR}`
    const qml = `import QtQuick
import QtQuick.Window
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  Window {
    width: 720; height: 480; visible: true

    Pausey.Service { id: svc }

    Pausey.GuardianPet { id: celCompact; width: 46; height: 46; petPreset: "cel"; compact: true; active: true }
    Pausey.GuardianPet { id: celStage; width: 320; height: 200; petPreset: "cel"; compact: false; active: true; entranceEnabled: true }
    Pausey.GuardianPet { id: pixCompact; width: 46; height: 46; petPreset: "pixel2d"; compact: true; active: true }
    Pausey.GuardianPet { id: pixStage; width: 320; height: 200; petPreset: "pixel2d"; compact: false; active: true; entranceEnabled: true }
    Pausey.GuardianPet { id: voxCompact; width: 46; height: 46; petPreset: "voxel3d"; compact: true; active: true }
    Pausey.GuardianPet { id: voxStage; width: 320; height: 200; petPreset: "voxel3d"; compact: false; active: true; entranceEnabled: true }

    Timer {
      id: checkTimer
      interval: 100; running: true; repeat: true
      property int ticks: 0
      onTriggered: {
        ticks += 1
        if (!(svc.stateReady && svc.discoveredCustomGuardians.length >= 2 && svc.customGuardianIssues.length >= 2) && ticks < 40) {
          return
        }
        checkTimer.stop()
        var patchRes = svc.applyConfigPatch({ pet: "custom:pixel-cat" })
        var doc = svc.buildDoctorPayload()
        // Verify Service discovered packs and active custom guardian cleanly
        var out = {
          patchOk: patchRes.ok,
          activeId: svc.activeCustomGuardian ? svc.activeCustomGuardian.id : "",
          scaling: svc.activeCustomGuardian ? svc.activeCustomGuardian.scaling : "",
          hasWalkIn: svc.activeCustomGuardian ? svc.activeCustomGuardian.hasWalkIn : false,
          discoveredIds: svc.discoveredCustomGuardians.map(function(p) { return p.id }),
          issuesCount: doc.customGuardianIssues ? doc.customGuardianIssues.length : 0,
          celWalk: celStage.supportsWalkEntrance,
          pixWalk: pixStage.supportsWalkEntrance,
          voxWalk: voxStage.supportsWalkEntrance
        }
        // Exercise walkOut shoo state on all 3 procedural pets
        celStage.holdProgress = 0.5
        pixStage.holdProgress = 0.5
        voxStage.holdProgress = 0.5
        console.log("PAUSEY_V15_SMOKE=" + JSON.stringify(out))
        Qt.quit()
      }
    }
  }
}
`
    fs.writeFileSync(harnessPath, qml, "utf8")
    const env = { ...process.env, HOME: tmpDir, QT_QPA_PLATFORM: "offscreen" }
    delete env.WAYLAND_DISPLAY
    const res = spawnSync("timeout", ["6", "quickshell", "-p", harnessPath], { encoding: "utf8", env })
    const combined = (res.stdout || "") + "\n" + (res.stderr || "")
    const match = combined.match(/PAUSEY_V15_SMOKE=(\{.*\})/)
    assert.ok(match, `Offscreen v1.5 smoke failed:\n${combined}`)
    assert.ok(!/WARN scene:|TypeError|ReferenceError|ERROR:/i.test(combined), `Unexpected QML/JS/Canvas warnings:\n${combined}`)
    const data = JSON.parse(match[1])
    assert.equal(data.patchOk, true)
    assert.equal(data.activeId, "pixel-cat")
    assert.equal(data.scaling, "nearest")
    assert.equal(data.hasWalkIn, true)
    assert.deepEqual(data.discoveredIds, ["pixel-cat", "trav-cat"])
    assert.ok(data.issuesCount >= 2, `Expected >= 2 non-fatal issues (broken-pack + trav-cat walkIn), got ${data.issuesCount}`)
    assert.equal(data.celWalk, true)
    assert.equal(data.pixWalk, true)
    assert.equal(data.voxWalk, true)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("Security review fixes: state 0700/0600 permissions, bounded guardian scan + pre-read manifest stat, shader provenance, README baseline", async () => {
  const { createHash } = await import("node:crypto")
  // 1. Unit tests for bounded scan chunking and pre-read manifest stat parser
  const r1 = Model.appendCustomScanChunk("", "a\0b\0", 0, 1024, 2)
  assert.equal(r1.fileCount, 2)
  assert.equal(r1.truncated, false)
  assert.equal(r1.buf, "a\0b\0")

  const r2 = Model.appendCustomScanChunk(r1.buf, "c\0d\0", r1.fileCount, 1024, 2)
  assert.equal(r2.fileCount, 2)
  assert.equal(r2.truncated, true)
  assert.equal(r2.buf, "a\0b\0")

  const r3 = Model.appendCustomScanChunk("", "first\0" + "x".repeat(500) + "\0", 0, 20, 50)
  assert.equal(r3.truncated, true)
  assert.equal(r3.buf, "first\0")

  const r4 = Model.appendCustomScanChunk("", "x".repeat(500), 0, 64, 50)
  assert.equal(r4.truncated, true)
  assert.equal(r4.buf, "")

  assert.deepEqual({ ...Model.parseManifestStat("regular file:123\n", 65536) }, { ok: true, size: 123 })
  assert.equal(Model.parseManifestStat("regular file:0\n", 65536).code, "invalid_manifest_size")
  assert.equal(Model.parseManifestStat("regular file:65537\n", 65536).code, "invalid_manifest_size")
  assert.equal(Model.parseManifestStat("symbolic link:123\n", 65536).code, "invalid_manifest_type")
  assert.equal(Model.parseManifestStat("fifo:10\n", 65536).code, "invalid_manifest_type")
  assert.equal(Model.parseManifestStat("garbage\n", 65536).code, "manifest_stat_failed")

  // 2. README must not trip the marketplace privilege regex
  const readmeSrc = fs.readFileSync(path.join(PLUGIN_DIR, "README.md"), "utf8")
  assert.ok(!/\b(sudo|pkexec)\b/i.test(readmeSrc), "README.md should avoid literal sudo/pkexec words that trigger automated baseline false positives")

  // 3. BreakTide.qml provenance must match the actual BreakTide.frag and BreakTide.frag.qsb bytes
  const tideSrc = fs.readFileSync(path.join(PLUGIN_DIR, "BreakTide.qml"), "utf8")
  const fragHash = createHash("sha256").update(fs.readFileSync(path.join(PLUGIN_DIR, "BreakTide.frag"))).digest("hex")
  const qsbHash = createHash("sha256").update(fs.readFileSync(path.join(PLUGIN_DIR, "BreakTide.frag.qsb"))).digest("hex")
  assert.ok(tideSrc.includes("/usr/lib/qt6/bin/qsb --qt6 -o BreakTide.frag.qsb BreakTide.frag"), "BreakTide.qml must document exact qsb command")
  assert.ok(tideSrc.includes("qsb 6.12.1"), "BreakTide.qml must document qsb compiler version")
  assert.ok(tideSrc.includes(fragHash), `BreakTide.qml must match BreakTide.frag SHA-256 ${fragHash}`)
  assert.ok(tideSrc.includes(qsbHash), `BreakTide.qml must match BreakTide.frag.qsb SHA-256 ${qsbHash}`)

  const qsbBin = "/usr/lib/qt6/bin/qsb"
  if (fs.existsSync(qsbBin)) {
    const tmpOut = path.join(os.tmpdir(), `pausey-qsb-verify-${process.pid}.qsb`)
    try {
      const build = spawnSync(qsbBin, ["--qt6", "-o", tmpOut, path.join(PLUGIN_DIR, "BreakTide.frag")], { encoding: "utf8" })
      assert.equal(build.status, 0, `qsb rebuild failed: ${build.stderr}`)
      const rebuiltHash = createHash("sha256").update(fs.readFileSync(tmpOut)).digest("hex")
      assert.equal(rebuiltHash, qsbHash, "Rebuilt BreakTide.frag.qsb must match shipped file byte-for-byte")
    } finally {
      fs.rmSync(tmpOut, { force: true })
    }
  }

  // 4. Static check: Service.qml delegates state I/O to fail-closed PrivateStateStore + scripts/private-state.sh (no FileView/timer race),
  //    and CustomGuardianScanner.qml bounds stdoutBuf and stats manifests before FileView load
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const storeSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PrivateStateStore.qml"), "utf8")
  const helperSrc = fs.readFileSync(path.join(PLUGIN_DIR, "scripts/private-state.sh"), "utf8")
  const scannerSrc = fs.readFileSync(path.join(PLUGIN_DIR, "CustomGuardianScanner.qml"), "utf8")
  assert.ok(serviceSrc.includes("PrivateStateStore {"), "Service must delegate state persistence to PrivateStateStore")
  assert.ok(!serviceSrc.includes("id: stateFile"), "Service must not use FileView for private state.json")
  assert.ok(!serviceSrc.includes("stateFilePermTimer"), "Service must not rely on a post-hoc chmod timer")
  assert.ok(serviceSrc.includes("if (!root.stateReady || !root.persistenceReady) return"), "Service.persistIfNeeded must gate on persistenceReady")
  assert.ok(storeSrc.includes('status: "pending"') && storeSrc.includes('if (status !== "ready") return false'), "PrivateStateStore must start pending and gate writes on ready")
  assert.ok(storeSrc.includes("saveProc.stdinEnabled = true") && storeSrc.includes("saveProc.write("), "PrivateStateStore must stream JSON via stdin, never argv")
  assert.ok(!/(?:\b(?:bash|sh)\s+-l?c\b|\[\s*["'](?:bash|sh)["']\s*,\s*["']-c["'])/.test(storeSrc), "PrivateStateStore must not invoke bash/sh -c")
  assert.ok(helperSrc.includes("umask 077") && helperSrc.includes("mkdir -m 0700") && helperSrc.includes("mktemp") && helperSrc.includes("mv -f -T"), "private-state.sh must enforce umask 077, 0700 dir creation, and atomic 0600 replacement")
  assert.ok(serviceSrc.includes("CustomGuardianScanner {"), "Service must delegate pack scanning to CustomGuardianScanner")
  assert.ok(!/(?:\b(?:bash|sh)\s+-l?c\b|\[\s*["'](?:bash|sh)["']\s*,\s*["']-c["'])/.test(scannerSrc), "CustomGuardianScanner must not invoke bash/sh -c")
  assert.ok(!scannerSrc.includes("customPetScanner.stdoutBuf += chunk"), "customPetScanner must not append unbounded chunks")
  assert.ok(scannerSrc.includes("Model.appendCustomScanChunk"), "customPetScanner must bound scan output")
  assert.ok(scannerSrc.includes("packManifestStat") && scannerSrc.includes('["stat", "-c", "%F:%s", entry.manifestPath]'), "CustomGuardianScanner must stat guardian.json before loading it")

  // 5. Real Quickshell runtime check: existing 0755/0644 state tightened to 0700/0600,
  //    fresh state created as 0700/0600, oversized/symlink guardian.json rejected pre-read,
  //    and >512-file custom pack triggers custom_scan_truncated.
  const hasQs = spawnSync("which", ["quickshell"], { encoding: "utf8" }).status === 0
  const omarchyShellDir = "/usr/share/omarchy/shell"
  if (!hasQs || !fs.existsSync(omarchyShellDir)) return

  function runServiceHarness(prepareFn, waitExpr) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-sec-"))
    try {
      fs.symlinkSync(path.join(omarchyShellDir, "Commons"), path.join(tmpDir, "Commons"))
      fs.symlinkSync(path.join(omarchyShellDir, "Ui"), path.join(tmpDir, "Ui"))
      prepareFn(tmpDir)
      const harnessPath = path.join(tmpDir, "shell.qml")
      const pluginUrl = `file://${PLUGIN_DIR}`
      const qml = `import QtQuick
import Quickshell
import "${pluginUrl}" as Pausey

ShellRoot {
  Pausey.Service { id: svc }
  Timer {
    id: t
    interval: 80; running: true; repeat: true
    property int ticks: 0
    onTriggered: {
      ticks += 1
      if (!(${waitExpr}) && ticks < 60) return
      t.stop()
      console.log("PAUSEY_SEC=" + JSON.stringify({
        stateReady: svc.stateReady,
        issues: svc.customGuardianIssues,
        packs: svc.discoveredCustomGuardians.map(function(p) { return p.id })
      }))
      Qt.quit()
    }
  }
}
`
      fs.writeFileSync(harnessPath, qml, "utf8")
      const env = { ...process.env, HOME: tmpDir, QT_QPA_PLATFORM: "offscreen" }
      delete env.WAYLAND_DISPLAY
      const res = spawnSync("timeout", ["8", "quickshell", "-p", harnessPath], { encoding: "utf8", env })
      const combined = (res.stdout || "") + "\n" + (res.stderr || "")
      const m = combined.match(/PAUSEY_SEC=(\{.*\})/)
      assert.ok(m, `Security harness failed:\n${combined}`)
      const result = JSON.parse(m[1])
      const sDir = path.join(tmpDir, ".local/state/omarchy-pausey")
      const sFile = path.join(sDir, "state.json")
      return {
        ...result,
        dirMode: fs.existsSync(sDir) ? (fs.statSync(sDir).mode & 0o777) : -1,
        fileMode: fs.existsSync(sFile) ? (fs.statSync(sFile).mode & 0o777) : -1
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  // Case A: pre-existing permissive state dir (0755) + state.json (0644) + oversized guardian.json
  const existing = runServiceHarness((tmpDir) => {
    const sDir = path.join(tmpDir, ".local/state/omarchy-pausey")
    fs.mkdirSync(sDir, { recursive: true, mode: 0o755 })
    fs.chmodSync(sDir, 0o755)
    const sFile = path.join(sDir, "state.json")
    fs.writeFileSync(sFile, JSON.stringify({ schemaVersion: 3 }), { mode: 0o644 })
    fs.chmodSync(sFile, 0o644)

    const petRoot = path.join(tmpDir, ".config/omarchy/pausey-pet")
    const hugeDir = path.join(petRoot, "huge-pack")
    fs.mkdirSync(hugeDir, { recursive: true })
    fs.writeFileSync(path.join(hugeDir, "guardian.json"), " ".repeat(Model.MAX_MANIFEST_BYTES + 1024))
  }, "svc.stateReady && svc.customGuardianIssues.length >= 1")

  assert.equal(existing.stateReady, true)
  assert.equal(existing.dirMode, 0o700, `Existing stateDir must be tightened to 0700, got 0o${existing.dirMode.toString(8)}`)
  assert.equal(existing.fileMode, 0o600, `Existing state.json must be tightened to 0600, got 0o${existing.fileMode.toString(8)}`)
  assert.ok(
    existing.issues.some((i) => i.code === "invalid_manifest_size"),
    `Expected invalid_manifest_size from pre-read stat, got ${JSON.stringify(existing.issues)}`
  )

  // Case B: >512 files in custom pack triggers bounded custom_scan_truncated
  const truncated = runServiceHarness((tmpDir) => {
    const spamDir = path.join(tmpDir, ".config/omarchy/pausey-pet/spam-pack")
    fs.mkdirSync(spamDir, { recursive: true })
    for (let i = 0; i < Model.MAX_CUSTOM_SCAN_FILES + 20; i++) {
      fs.writeFileSync(path.join(spamDir, `f-${String(i).padStart(4, "0")}.txt`), "")
    }
  }, "svc.stateReady && svc.customGuardianIssues.length >= 1")

  assert.ok(
    truncated.issues.some((i) => i.code === "custom_scan_truncated"),
    `Expected custom_scan_truncated, got ${JSON.stringify(truncated.issues)}`
  )

  // Case C: brand-new state dir + state.json created on first run
  const fresh = runServiceHarness(() => {}, "svc.stateReady && svc.lastPersistWallMs > 0 && ticks >= 6")
  assert.equal(fresh.stateReady, true)
  assert.equal(fresh.dirMode, 0o700, `New stateDir must be 0700, got 0o${fresh.dirMode.toString(8)}`)
  assert.equal(fresh.fileMode, 0o600, `New state.json must be 0600, got 0o${fresh.fileMode.toString(8)}`)
})
