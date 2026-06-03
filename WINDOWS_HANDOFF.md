# Pausey Windows Agent Handoff

## Goal

Validate Pausey's desktop enforcement behavior on a real Windows desktop session. The Linux cloud build proves the Rust state machine and frontend compile; it does **not** prove topmost/fullscreen behavior, display-off behavior, lock-screen behavior, or multi-monitor behavior.

## Repo

```powershell
git clone https://github.com/lizliz404/pausey.git
cd pausey
```

If the repo is private, use Liz's local GitHub credential flow. Do not paste tokens into logs.

## Required tools

- Windows 10/11 desktop session, not WSL-only
- Node.js LTS or current stable
- pnpm
- Rust stable via rustup
- Microsoft C++ Build Tools if Tauri requires them

Suggested checks:

```powershell
node --version
pnpm --version
rustc --version
cargo --version
```

## Install and run

```powershell
pnpm install
pnpm build
cd src-tauri
cargo test
cd ..
pnpm tauri dev
```

## What to test

### 1. Basic overlay creation

1. Open Pausey dashboard.
2. Click `Show overlay`.
3. Expected:
   - one overlay window per monitor;
   - each overlay covers its monitor;
   - no title bar or border;
   - overlay is above normal app windows;
   - dashboard adapter card shows monitor count and `overlay-*` window labels.

Record:

```text
Windows version:
Monitor count:
DPI/scaling per monitor:
Overlay covers all monitors: yes/no
Overlay above normal windows: yes/no
```

### 2. Forced break state machine

1. Click `Force break now`.
2. Overlay should appear automatically within about one tick.
3. Wait with overlay visible.
4. Expected: `Valid break counted` increases.
5. Use `Hide overlay (debug)`.
6. Expected: break becomes paused or invalid rest seconds increase; hidden overlay must not count as rest.

### 3. Display-off cheating check

This is the important one.

1. Force a break.
2. While break is active, turn display off or let display sleep.
3. Turn display back on before the break duration would have elapsed.
4. Expected product behavior for Pausey:
   - break should **not** be completed merely because the display was off;
   - counted break time should only advance when overlay was visible and the session/environment was valid.

Current code has a Windows environment adapter stub, so this test is expected to expose missing OS signal wiring. If the countdown completes during display-off, file it as the next implementation target, not as a surprise.

### 4. Lock-screen cheating check

1. Force a break.
2. Press `Win + L` to lock.
3. Wait longer than break duration.
4. Unlock.
5. Expected final product behavior:
   - break should still be required/paused;
   - locked time should not count.

Current adapter is stubbed; this is the test that should drive the Windows native signal implementation.

### 5. Topmost resistance check

While overlay is visible, try:

- Alt+Tab to another app
- Win+D
- virtual desktop switch
- open Task Manager
- focus browser/editor windows

Expected for MVP:

- overlay should remain a strong visual interruption above ordinary windows;
- we are **not** trying to defeat secure desktops, admin prompts, or Task Manager with malware-like hooks.

Log anything that defeats ordinary topmost/fullscreen behavior.

### 6. Multi-monitor and DPI

Try if available:

- one monitor
- two monitors
- mixed scaling, e.g. 100% + 150%
- monitor plugged/unplugged while app runs

Expected:

- `show_overlay` reconciles overlay windows against current monitors;
- stale `overlay-*` windows should be destroyed when monitor count shrinks.

## Current implementation boundaries

- `src-tauri/src/core.rs`: authoritative state machine. Do not move enforcement logic into React.
- `src-tauri/src/platform.rs`: platform environment adapter skeleton. Windows signal work belongs here or in a Windows-specific module called from here.
- `src-tauri/src/lib.rs`: Tauri commands, persistence, multi-monitor overlay window manager.
- `src/main.tsx`: dashboard and overlay UI only.

## Likely next Windows implementation tasks

1. Replace Windows adapter stub with real signals:
   - session lock/unlock;
   - display power state;
   - suspend/resume.
2. Feed adapter values into `Environment` automatically instead of only dashboard simulation toggles.
3. Add an audit event when OS signals pause break countdown.
4. Add a Windows-only topmost tuning pass if vanilla Tauri `always_on_top + fullscreen` is insufficient.

## What not to do

- Do not add global keyboard/mouse hooks in the first Windows pass unless normal overlay behavior is proven insufficient.
- Do not use OS lock or secure desktop mechanisms.
- Do not move break-completion rules into frontend code.
- Do not claim macOS support from Windows results.

## Mac plan without Mac hardware

For now: keep macOS adapter boundary compile-ready and unverified. When hardware is available, run the same matrix against:

- Spaces / Mission Control;
- fullscreen apps;
- lock/unlock;
- display sleep/wake;
- multiple monitors;
- `visible_on_all_workspaces` / native topmost tuning if needed.

Until then, mark macOS as implementation-ready but not behavior-verified.
