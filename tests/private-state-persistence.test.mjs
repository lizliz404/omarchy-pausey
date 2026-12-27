import test from "node:test"
import assert from "node:assert/strict"
import { PLUGIN_DIR, fs, os, path, spawnSync } from "./lib/harness.mjs"

const HELPER = path.join(PLUGIN_DIR, "scripts/private-state.sh")

function runHelper(action, stateDir, statePath, { input = undefined, umaskStr = "0022" } = {}) {
  // Run inside a child shell ONLY to set an explicit permissive caller umask (0022)
  // before exec'ing sh scripts/private-state.sh with literal positional args.
  return spawnSync(
    "sh",
    ["-c", 'umask "$1"; shift; exec sh "$@"', "_", umaskStr, HELPER, action, stateDir, statePath],
    { encoding: "utf8", input }
  )
}

function makeTempRoot(prefix = "pausey-priv-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

test("Private state: fresh creation under permissive umask 0022 enforces 0700 dir and 0600 file from creation", () => {
  const root = makeTempRoot()
  try {
    const stateDir = path.join(root, ".local", "state", "omarchy-pausey")
    const statePath = path.join(stateDir, "state.json")

    // First load on fresh system creates 0700 stateDir and returns empty output
    const load1 = runHelper("load", stateDir, statePath, { umaskStr: "0022" })
    assert.equal(load1.status, 0, `load failed: ${load1.stderr}`)
    assert.equal(load1.stdout, "")
    assert.equal(fs.lstatSync(stateDir).mode & 0o7777, 0o700, "fresh stateDir must be 0700 under umask 0022")
    assert.equal(fs.existsSync(statePath), false, "load must not create an empty state.json")

    // First write creates state.json as 0600 atomically with zero temp leftovers
    const payload = JSON.stringify({ schemaVersion: 3, workedSeconds: 42, usage: { appSeconds: { ghostty: 120 } } }) + "\n"
    const write1 = runHelper("write", stateDir, statePath, { input: payload, umaskStr: "0022" })
    assert.equal(write1.status, 0, `write failed: ${write1.stderr}`)
    assert.equal(fs.lstatSync(stateDir).mode & 0o7777, 0o700)
    assert.equal(fs.lstatSync(statePath).mode & 0o7777, 0o600, "new state.json must be 0600 under umask 0022")
    assert.equal(fs.readFileSync(statePath, "utf8"), payload)
    assert.deepEqual(fs.readdirSync(stateDir), ["state.json"], "no leftover temp files in stateDir")

    // Subsequent load reads back exact payload
    const load2 = runHelper("load", stateDir, statePath, { umaskStr: "0022" })
    assert.equal(load2.status, 0, `second load failed: ${load2.stderr}`)
    assert.equal(load2.stdout, payload)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Private state: existing loose permissions (0755/2755 dir, 0644 file) are tightened to 0700/0600 before read/write", () => {
  const root = makeTempRoot()
  try {
    const stateDir = path.join(root, ".local", "state", "omarchy-pausey")
    const statePath = path.join(stateDir, "state.json")
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o755 })
    fs.chmodSync(stateDir, 0o2755)
    const initial = JSON.stringify({ schemaVersion: 3, workedSeconds: 15 }) + "\n"
    fs.writeFileSync(statePath, initial, { mode: 0o644 })
    fs.chmodSync(statePath, 0o644)

    const load = runHelper("load", stateDir, statePath, { umaskStr: "0022" })
    assert.equal(load.status, 0, `load failed: ${load.stderr}`)
    assert.equal(load.stdout, initial)
    assert.equal(fs.lstatSync(stateDir).mode & 0o7777, 0o700, "loose/setgid stateDir must be tightened to exact 0700")
    assert.equal(fs.lstatSync(statePath).mode & 0o7777, 0o600, "loose state.json must be tightened to exact 0600")
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Private state: repeated atomic replacements preserve 0600, valid JSON, new inode, and zero temp leftovers", () => {
  const root = makeTempRoot()
  try {
    const stateDir = path.join(root, ".local", "state", "omarchy-pausey")
    const statePath = path.join(stateDir, "state.json")

    let prevIno = -1
    for (let i = 1; i <= 5; i++) {
      const payload = JSON.stringify({ schemaVersion: 3, seq: i, topApp: "firefox" }) + "\n"
      const res = runHelper("write", stateDir, statePath, { input: payload, umaskStr: "0022" })
      assert.equal(res.status, 0, `replacement #${i} failed: ${res.stderr}`)
      const st = fs.lstatSync(statePath)
      assert.equal(st.mode & 0o7777, 0o600, `replacement #${i} must remain 0600`)
      assert.equal(st.nlink, 1)
      if (prevIno !== -1) {
        assert.notEqual(st.ino, prevIno, `replacement #${i} must atomically swap in a fresh temp file`)
      }
      prevIno = st.ino
      assert.deepEqual(JSON.parse(fs.readFileSync(statePath, "utf8")), { schemaVersion: 3, seq: i, topApp: "firefox" })
      assert.deepEqual(fs.readdirSync(stateDir), ["state.json"])
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Private state: fail-closed on symlinked dir/file, hardlink, non-regular file, unwritable parent, empty/oversized payload, and path traversal", () => {
  // 1. Symlinked stateDir (valid target + dangling)
  {
    const root = makeTempRoot()
    try {
      const victimDir = path.join(root, "victim")
      fs.mkdirSync(victimDir, { mode: 0o755 })
      const stateDir = path.join(root, "state-link")
      fs.symlinkSync(victimDir, stateDir)
      const statePath = path.join(stateDir, "state.json")

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /symlink_state_dir/)
      assert.equal(fs.lstatSync(victimDir).mode & 0o7777, 0o755, "symlink target dir must not be modified")

      const write = runHelper("write", stateDir, statePath, { input: '{"ok":true}\n' })
      assert.notEqual(write.status, 0)
      assert.match(write.stderr, /symlink_state_dir/)
      assert.equal(fs.existsSync(path.join(victimDir, "state.json")), false, "must not write through symlinked stateDir")

      // Dangling symlink stateDir
      const danglingDir = path.join(root, "dangling-dir")
      fs.symlinkSync(path.join(root, "nonexistent"), danglingDir)
      const danglingLoad = runHelper("load", danglingDir, path.join(danglingDir, "state.json"))
      assert.notEqual(danglingLoad.status, 0)
      assert.match(danglingLoad.stderr, /symlink_state_dir/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 2. Symlinked state.json (valid target + dangling)
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      fs.mkdirSync(stateDir, { mode: 0o700 })
      const victimFile = path.join(root, "victim.txt")
      fs.writeFileSync(victimFile, "KEEP_ME", { mode: 0o644 })
      const statePath = path.join(stateDir, "state.json")
      fs.symlinkSync(victimFile, statePath)

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /symlink_state_file/)
      assert.equal(fs.readFileSync(victimFile, "utf8"), "KEEP_ME")
      assert.equal(fs.lstatSync(victimFile).mode & 0o7777, 0o644)

      const write = runHelper("write", stateDir, statePath, { input: '{"overwrite":true}\n' })
      assert.notEqual(write.status, 0)
      assert.match(write.stderr, /symlink_state_file/)
      assert.equal(fs.readFileSync(victimFile, "utf8"), "KEEP_ME", "must not overwrite symlink target")

      // Dangling symlink state.json
      fs.unlinkSync(statePath)
      fs.symlinkSync(path.join(root, "nowhere.json"), statePath)
      const danglingWrite = runHelper("write", stateDir, statePath, { input: '{"x":1}\n' })
      assert.notEqual(danglingWrite.status, 0)
      assert.match(danglingWrite.stderr, /symlink_state_file/)
      assert.equal(fs.existsSync(path.join(root, "nowhere.json")), false)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 3. Hardlinked state.json
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      fs.mkdirSync(stateDir, { mode: 0o700 })
      const statePath = path.join(stateDir, "state.json")
      const leakLink = path.join(root, "leak.json")
      fs.writeFileSync(statePath, '{"secret":1}\n', { mode: 0o600 })
      fs.linkSync(statePath, leakLink)

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /state_file_hardlinked/)

      const write = runHelper("write", stateDir, statePath, { input: '{"secret":2}\n' })
      assert.notEqual(write.status, 0)
      assert.match(write.stderr, /state_file_hardlinked/)
      assert.equal(fs.readFileSync(leakLink, "utf8"), '{"secret":1}\n')
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 4. Non-regular state.json (directory)
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      const statePath = path.join(stateDir, "state.json")
      fs.mkdirSync(statePath, { recursive: true, mode: 0o700 })

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /state_file_not_regular/)

      const write = runHelper("write", stateDir, statePath, { input: '{"x":1}\n' })
      assert.notEqual(write.status, 0)
      assert.match(write.stderr, /state_file_not_regular/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 5. Read-only parent directory (unwritable)
  {
    const root = makeTempRoot()
    const roParent = path.join(root, "ro-parent")
    fs.mkdirSync(roParent, { mode: 0o555 })
    try {
      const stateDir = path.join(roParent, "omarchy-pausey")
      const statePath = path.join(stateDir, "state.json")

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /state_dir_mkdir_failed/)
      assert.equal(fs.existsSync(stateDir), false)

      const write = runHelper("write", stateDir, statePath, { input: '{"x":1}\n' })
      assert.notEqual(write.status, 0)
      assert.match(write.stderr, /state_dir_mkdir_failed/)
      assert.equal(fs.existsSync(stateDir), false)
    } finally {
      fs.chmodSync(roParent, 0o700)
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 6. Empty payload on write preserves existing state.json and cleans up temp file
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      const statePath = path.join(stateDir, "state.json")
      const orig = '{"keep":true}\n'
      assert.equal(runHelper("write", stateDir, statePath, { input: orig }).status, 0)

      const badWrite = runHelper("write", stateDir, statePath, { input: "" })
      assert.notEqual(badWrite.status, 0)
      assert.match(badWrite.stderr, /tmp_empty_payload/)
      assert.equal(fs.readFileSync(statePath, "utf8"), orig)
      assert.deepEqual(fs.readdirSync(stateDir), ["state.json"], "failed write must clean up temp file")
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 7. Oversized state.json rejected on load
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      const statePath = path.join(stateDir, "state.json")
      fs.mkdirSync(stateDir, { mode: 0o700 })
      fs.writeFileSync(statePath, "x".repeat(4 * 1024 * 1024 + 16), { mode: 0o600 })

      const load = runHelper("load", stateDir, statePath)
      assert.notEqual(load.status, 0)
      assert.match(load.stderr, /state_file_too_large/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }

  // 8. Path traversal / relative path rejected
  {
    const root = makeTempRoot()
    try {
      const stateDir = path.join(root, "state")
      const escaped = path.join(root, "outside.json")
      const res1 = runHelper("write", stateDir, escaped, { input: '{"x":1}\n' })
      assert.notEqual(res1.status, 0)
      assert.match(res1.stderr, /invalid_state_path/)
      assert.equal(fs.existsSync(escaped), false)

      const res2 = runHelper("load", "relative/dir", "relative/dir/state.json")
      assert.notEqual(res2.status, 0)
      assert.match(res2.stderr, /invalid_state_dir/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }
})

test("Private state: Service.qml & PrivateStateStore.qml gating, coalescing, and fail-closed contracts", () => {
  const serviceSrc = fs.readFileSync(path.join(PLUGIN_DIR, "Service.qml"), "utf8")
  const storeSrc = fs.readFileSync(path.join(PLUGIN_DIR, "PrivateStateStore.qml"), "utf8")

  // Service starts with no FileView for state.json and no post-hoc chmod timer
  assert.ok(!serviceSrc.includes("id: stateFile"), "Service must not use FileView for state.json")
  assert.ok(!serviceSrc.includes("stateFilePermTimer"), "Service must not use post-hoc chmod timer")
  assert.ok(serviceSrc.includes("stateStore.startLoad()"), "Service must trigger gated stateStore.startLoad() on startup")
  assert.ok(serviceSrc.includes("if (!root.stateReady || !root.persistenceReady) return"), "persistIfNeeded must block writes until persistenceReady")
  assert.ok(serviceSrc.includes('if (root.persistenceDisabled) warnings.push("state_persistence_disabled")'), "doctor() must surface state_persistence_disabled warning")

  // PrivateStateStore state machine invariants
  assert.ok(storeSrc.includes('property string status: "pending"'))
  assert.ok(storeSrc.includes('if (status !== "ready") return false'))
  assert.ok(storeSrc.includes("if (_saveInFlight) {"))
  assert.ok(storeSrc.includes("_queuedPayload = payload"))
  assert.ok(storeSrc.includes("store.disablePersistence("))
  assert.ok(storeSrc.includes('store.status = "disabled"'))
})
