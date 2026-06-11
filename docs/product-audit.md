# Pausey Product Audit — Forced Break Foundation

## Scope

Audited current repo through product-quality, anti-echo, and behavior-change lenses.

Reviewed:

- `PRD.md`
- `docs/windows-handoff.md`
- `src/main.tsx`
- `src-tauri/src/core.rs`
- `src-tauri/src/lib.rs`
- `src-tauri/src/platform.rs`

## Core judgment

Pausey has the right product thesis and a solid Rust state-machine foundation, but the biggest risk is **progress-feeling without enforcement reality**.

The product is not “cat overlay.” The product is **earned break completion**. Anything that lets display-off, lock-screen, app restart, hidden overlay, or frontend timer stalls count as a break directly attacks the product promise.

## Findings

### Critical — OS anti-cheat signals are still adapter stubs

`src-tauri/src/platform.rs` currently returns optimistic defaults for `display_on`, `session_unlocked`, and `system_awake`.

Impact: the state machine can reject invalid rest, but real platform signals are not wired yet. Linux cloud validation cannot prove Windows/macOS behavior.

Required next platform work:

- Windows: session lock/unlock, display power, suspend/resume.
- macOS: lock/unlock, display sleep/wake, app sleep/wake, Spaces/fullscreen behavior.
- Linux desktop: X11/Wayland/session-specific handling if Linux becomes a target.

### Critical — Overlay visibility must be verified, not trusted

A backend boolean `overlay_visible=true` is not enough. Break time must only count when expected overlay windows still exist and are visible.

Required product rule:

- expected overlay count equals monitor count;
- each `overlay-*` window exists;
- each is visible;
- each is not minimized;
- failures pause countdown and log/audit.

### High — Scheduler should live in backend

React `setInterval` is not an enforcement engine. If the dashboard window stalls, closes, throttles, or fails to mount, forced breaks degrade into reminder theater.

Required product rule:

- Rust/Tauri backend owns the tick loop;
- frontend only renders state and sends user actions.

### High — Debug controls should not be normal product controls

Controls like `Hide overlay (debug)` and simulation toggles are useful for development but harmful as default UX. They teach the user where the loopholes are.

Required product rule:

- debug controls only in dev/debug mode;
- normal UI exposes settings, status, and force-break test only.

### High — Emergency bypass needs friction and audit meaning

Bypass is necessary for safety, but if it is one click, it becomes the main product interaction.

Required product rule:

- require a reason;
- show daily bypass count;
- keep bypass logged and rate-limited;
- consider cooldown/typed confirmation later.

### Medium — Product copy must mark platform signal confidence

Until real Windows/macOS signals are wired, UI/docs should say enforcement signal confidence is stub/unverified. Do not claim platform behavior that has not been tested.

## Immediate fixes applied after this audit

Planned in the same pass:

1. Add backend scheduler loop.
2. Add overlay health reconciliation before break time counts.
3. Hide debug controls unless dev/debug mode.
4. Require a bypass reason in UI.
5. Update UI copy to show enforcement signal confidence.

## Remaining hard blocker

Real Windows/macOS signal wiring and desktop behavior validation must happen on real machines. The Linux cloud server cannot validate topmost/fullscreen/lock/display-off behavior for those platforms.
