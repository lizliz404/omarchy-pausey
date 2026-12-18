import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import vm from "node:vm"
import { spawn, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = path.resolve(__dirname, "..", "..")

function loadQmlJs(entryFile, cache = new Map()) {
  const filename = path.resolve(entryFile)
  if (cache.has(filename)) return cache.get(filename)
  let src = fs.readFileSync(filename, "utf8")
  src = src
    .replace(/^\s*\.pragma\s+library\s*$/gm, "")
    .replace(/^\s*\.import\s+"([^"]+)"\s+as\s+([A-Za-z_$][\w$]*)\s*$/gm, (_, spec, alias) => {
      return `var ${alias} = __require(${JSON.stringify(spec)})`
    })
  const sandbox = {
    module: { exports: {} },
    exports: {},
    __require: (spec) => loadQmlJs(path.join(path.dirname(filename), spec), cache),
    Date, Math, Number, String, Array, Object, JSON, isFinite, parseInt
  }
  vm.runInNewContext(src, sandbox, { filename })
  cache.set(filename, sandbox.module.exports)
  return sandbox.module.exports
}

const Model = loadQmlJs(path.join(PLUGIN_DIR, "PauseyModel.js"))
const Audio = loadQmlJs(path.join(PLUGIN_DIR, "PauseyAudio.js"))

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

// Start an isolated headless Wayland compositor so tests can instantiate the real
// Omarchy Ui/KeyboardPanel.qml (a PanelWindow needs a Wayland backend) without touching
// the user's live session.
function startHeadlessWayland() {
  if (spawnSync("which", ["sway"], { encoding: "utf8" }).status !== 0) return null
  if (spawnSync("which", ["quickshell"], { encoding: "utf8" }).status !== 0) return null
  const runtimeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pausey-wl-"))
  const config = path.join(runtimeDir, "sway.conf")
  fs.writeFileSync(config, "output HEADLESS-1 mode 1280x800\n")
  const proc = spawn("sway", ["--config", config], {
    env: {
      ...process.env,
      XDG_RUNTIME_DIR: runtimeDir,
      WLR_BACKENDS: "headless",
      WLR_RENDERER: "pixman",
      WLR_LIBINPUT_NO_DEVICES: "1"
    },
    stdio: "ignore"
  })
  let display = ""
  for (let i = 0; i < 120; i++) {
    sleepMs(50)
    const sock = fs.readdirSync(runtimeDir).find((f) => f.startsWith("wayland-") && !f.endsWith(".lock"))
    if (sock) { display = sock; break }
    if (proc.exitCode !== null) break
  }
  if (!display) {
    try { proc.kill("SIGKILL") } catch {}
    fs.rmSync(runtimeDir, { recursive: true, force: true })
    return null
  }
  // Reuse the live user's PipeWire socket inside the isolated runtime dir so
  // Quickshell's PipeWire service initializes cleanly without its own daemon.
  const realRuntime = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`
  const realPipewire = path.join(realRuntime, "pipewire-0")
  if (fs.existsSync(realPipewire)) {
    try { fs.symlinkSync(realPipewire, path.join(runtimeDir, "pipewire-0")) } catch {}
  }
  return {
    runtimeDir,
    env(extra = {}) {
      const env = {
        ...process.env,
        ...extra,
        XDG_RUNTIME_DIR: runtimeDir,
        WAYLAND_DISPLAY: display,
        QT_QPA_PLATFORM: "wayland"
      }
      return env
    },
    stop() {
      try { proc.kill("SIGTERM") } catch {}
      for (let i = 0; i < 40; i++) {
        if (proc.exitCode !== null) break
        sleepMs(25)
      }
      try { proc.kill("SIGKILL") } catch {}
      fs.rmSync(runtimeDir, { recursive: true, force: true })
    }
  }
}


export { PLUGIN_DIR, Model, Audio, loadQmlJs, sleepMs, startHeadlessWayland }
export { fs, os, path, vm, spawn, spawnSync, fileURLToPath }
