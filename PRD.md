# Pausey PRD — Pet-Driven Forced Break Desktop App

## One-line product

Pausey is a desktop-native forced break app that makes users actually stop using the computer by showing a safe, reversible, hard-to-ignore full-screen overlay.

The pet is the delivery mechanism. The real product is behavior change.

## Problem

Existing break reminder apps are easy to negotiate with or bypass. Stretchly is useful, but it treats display-off / screen sleep as if the user completed a break. That creates the exact loophole the product should close: the user can avoid the intervention without actually resting.

Users do not reliably do the healthy thing. They postpone, ignore, bargain, lock the screen, turn off the display, kill the app, or wait out timers. Pausey must design around that reality.

## Target user

People who already know they need breaks but cannot trust lightweight reminders:

- programmers, writers, creators, gamers, students
- people with RSI / eye strain / posture issues
- users who like playful friction more than sterile productivity nagging

## Product principles

1. Forced breaks over reminder theater.
2. Display-off, sleep, lock, app quit, or hidden overlay must not count as completed rest.
3. Safe and reversible: no OS lock, no malware-like input blocking, no process injection.
4. Strong psychological interruption: topmost visual overlay, escalation, character pressure.
5. Honest boundaries: user-mode desktop apps can resist common bypasses; they cannot be impossible to bypass.
6. Minimal features until core enforcement works.

## Core requirements

### Scheduling

- User can configure work interval and break duration.
- App tracks working time in Rust backend as the source of truth.
- When work interval elapses, app enters break-required state.
- State persists locally so unfinished breaks resume after app restart.

### Break enforcement

- Break starts by showing a borderless topmost overlay window.
- Overlay should cover every monitor where possible.
- Break countdown only advances when all are true:
  - break is active
  - overlay is visible
  - display is on
  - user session is unlocked
  - system is awake
- If display turns off, system sleeps, session locks, or app exits, countdown pauses and resumes later.

### Overlay behavior

- Minimal Mode: calm background, quote, breathing prompt.
- Pet Mode: animated pet, acknowledge button, countdown.
- Escalation Mode: if user ignores the break, the pet/overlay becomes more visually dominant.
- Emergency bypass exists but is limited and logged.

### Anti-cheating

- Screen off does not complete break.
- Lock screen does not complete break.
- App kill during required break does not complete break.
- Restart after unfinished break immediately resumes break.
- Emergency bypass is explicit, logged, and rate-limited.

## Non-goals for MVP

- No OS-level lock screen.
- No keyboard/mouse blocking.
- No global input hooks.
- No enterprise reporting.
- No marketplace of pets.
- No mobile app.
- No polished animation library beyond one working pet interaction.

## Architecture

### Frontend

React + TypeScript UI:

- settings panel
- status dashboard
- overlay route/view
- pet presentation and escalation rendering

Frontend is not trusted for break completion; it only renders backend state and sends user actions.

### Backend

Rust/Tauri backend:

- authoritative break state machine
- scheduler tick loop
- persistence to local JSON
- overlay window creation and management
- platform environment detection hooks
- audit events

### State machine

States:

- `Working`
- `Warning`
- `BreakRequired`
- `BreakActive`
- `BreakPaused`
- `BreakCompleted`
- `EmergencyBypassed`

Break time accumulates only in `BreakActive` under valid environment conditions.

## Cross-platform feasibility

### macOS

Feasible for normal desktop apps using borderless topmost windows. Needs native tuning for all Spaces / fullscreen auxiliary behavior. Cannot cover lock screen, system UI, Force Quit, Mission Control, or every fullscreen case.

Needed later:

- NSWindow level / collection behavior tuning
- screen sleep/wake notifications
- lock/unlock notifications

### Windows

Feasible for normal desktop apps using topmost borderless windows. Cannot cover UAC secure desktop, Ctrl+Alt+Del, lock screen, Task Manager always-on-top, or true exclusive fullscreen games.

Needed later:

- Win32 `HWND_TOPMOST` / `SetWindowPos` reinforcement
- power setting notifications
- WTS session lock/unlock notifications

## MVP scope: 2–4 weeks

### Week 1 foundation

- Tauri app scaffold
- Rust state machine with tests
- local persistence
- settings UI
- overlay UI
- manual trigger / reset controls
- countdown pauses on simulated display/lock/sleep events

### Week 2 desktop enforcement

- create/position overlay windows
- always-on-top behavior
- multi-monitor handling
- restart unfinished break on launch
- audit log view
- emergency bypass

### Week 3 platform hardening

- macOS native window behavior
- Windows native topmost/session/power behavior
- real machine verification matrix
- packaged builds

### Week 4 polish / distribution test

- pet mode animation improvements
- onboarding copy
- pricing page / landing page
- private beta with real usage feedback

## Monetization

- Free: basic forced break timer + minimal mode.
- Paid personal: pet mode, customization, escalation modes, audit history, strict mode.
- Team/enterprise later: policy lock, compliance reports, managed settings.

## Differentiation

Pausey is not a browser gatekeeper. It is a desktop-native forced break system.

Differentiators:

- break enforcement state machine
- display-off loophole prevention
- app-kill recovery
- cross-app desktop overlay
- playful pet pressure without pretending to be a system lock

## Success metric

The core question:

> Did the user actually stop using the computer and take the break?

Useful signals:

- completed enforced breaks
- failed/bypassed breaks
- screen-off/lock/app-kill attempts during breaks
- user retention after strict mode
- self-reported reduction in skipped breaks

## Kill criteria

Pausey is not worth expanding if users like the pet but still skip breaks, or if the overlay cannot reliably interrupt normal desktop use on macOS/Windows after native hardening.
