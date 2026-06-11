# Pausey PRD — Earned Rest Desktop App

## Core Judgment

Pausey is not a cute timer. Pausey is a trust protocol for rest.

The product has one hard promise:

> A break only counts when the user actually has a visible, awake, unlocked chance to rest away from work.

Everything else — pet, overlay, dashboard, copy, animation, pricing — exists to support that promise.

If Pausey becomes charming but easy to wait out, it fails. If it becomes strict but malware-like, it also fails. The interesting product lives in the narrow middle: firm, visible, reversible, honest.

## Product Promise

Pausey helps people who cannot trust soft reminders take real breaks from their computer.

Public one-liner:

> A desktop break buddy that only counts the break when you actually take it.

Sharper internal promise:

> No fake rest. No OS hostage-taking. Just a visible, persistent, auditable pause you have to consciously deal with.

## Target User

Pausey is for people who already know they need breaks but routinely negotiate with themselves:

- programmers, writers, designers, gamers, students;
- people with eye strain, wrist pain, posture issues, or burnout loops;
- users who prefer playful friction over sterile productivity nags;
- users who want external structure without handing an app dangerous control over their machine.

Pausey is not for:

- enterprise compliance teams yet;
- parents monitoring children;
- surveillance/productivity scoring;
- people who want an impossible-to-bypass system lock;
- mobile-first habit tracking.

## The Enemy

The enemy is not “forgetting to take breaks.”

The enemy is bargainable interruption.

Common loopholes:

- “I’ll just finish this one thing.”
- “I’ll lock the screen and count that.”
- “I’ll turn the display off and wait.”
- “I’ll hide the window.”
- “I’ll restart/kill the app.”
- “I’ll click skip because skip is easier than stopping.”

Pausey should treat these as normal human behavior, not edge cases. Design for the gremlin, not the ideal user. 😶🌫️

## Product Constitution

### 1. Earned Rest Over Timer Completion

A timer reaching zero is not evidence of rest.

A counted break second requires:

- break is required or active;
- overlay is visible;
- display is on;
- user session is unlocked;
- system is awake;
- app state survives restart attempts;
- invalid conditions are logged or reflected in state.

If any condition is unverified on a platform, the UI and docs must say so.

### 2. Firm Without Being Creepy

Pausey must be hard to ignore, not impossible to escape.

Allowed:

- topmost borderless overlay;
- multi-monitor coverage;
- restart recovery;
- counted-break pause on invalid conditions;
- logged emergency bypass;
- fail-safe release if invalid conditions persist.

Forbidden for MVP:

- OS lock screen replacement;
- keyboard/mouse blocking;
- process injection;
- root/admin escalation;
- anti-Task-Manager tricks;
- deception about what the app can enforce.

Pausey should feel like a stubborn pet, not ransomware with whiskers.

### 3. The Pet Is Pressure, Not Decoration

The pet is not a mascot pasted onto a timer. It should make the intervention emotionally harder to dismiss while keeping the app safe and reversible.

Pet behavior should communicate:

- “I am waiting.”
- “You are trying to cheat.”
- “This break is not done yet.”
- “Okay, you actually rested.”

Avoid collectible-pet complexity until enforcement works on real machines.

### 4. Debug Is Not Product

Debug controls are useful during development and dangerous in normal UX.

Normal users should see:

- current work/break status;
- next break timing;
- enforced break overlay;
- emergency bypass with reason;
- plain explanation of what counts and what does not.

Debug/dev surfaces may include:

- simulated display/session/system toggles;
- show/hide overlay commands;
- adapter confidence details;
- monitor/window snapshots.

But those must be clearly framed as preview/development controls.

### 5. Honesty Beats Omnipotence

Pausey must never imply it can enforce what it has not verified.

Good:

- “Windows display-off detection: unverified.”
- “Browser preview uses a mocked API.”
- “Lock-screen time will not count once native signals are wired.”

Bad:

- “Guaranteed forced breaks everywhere.”
- “Impossible to bypass.”
- “Works on macOS/Windows” before real machine tests.

The trust asset is honesty. Don’t spend it for marketing copy.

## Current Product State

What exists now:

- React + TypeScript dashboard and overlay UI;
- Tauri/Rust backend foundation;
- backend `BreakEngine` state machine;
- local state concepts for work, warning, required break, active break, paused break, bypass, safety release;
- environment model: overlay visible, display on, session unlocked, system awake;
- browser demo/mock API;
- tests for core break accounting behavior;
- public landing copy that is more user-facing than earlier developer-preview language;
- generated gatekeeper video assets;
- Windows handoff matrix for real-machine validation.

The key caveat:

> The state machine supports earned rest, but real OS signal adapters and platform behavior still require real Windows/macOS validation.

That distinction must remain explicit until proven otherwise.

## Required Product Model

### State Phases

Pausey may expose friendly language, but internally the backend owns these concepts:

```text
Working
Warning
BreakRequired
BreakActive
BreakPaused
BreakCompleted
EmergencyBypassed
SafetyReleased
```

Frontend must render state. Frontend must not be trusted to complete breaks.

### Counted Break Rule

A second counts only when:

```text
overlay_visible
AND display_on
AND session_unlocked
AND system_awake
```

If a platform adapter cannot verify one of these, its confidence must be surfaced.

### Invalid Rest Rule

Invalid conditions do not complete the break. They accumulate ignored/invalid seconds and keep the product honest.

Examples:

- display off: pause countdown;
- session locked: pause countdown;
- system sleeping: pause countdown;
- overlay hidden/missing: pause countdown;
- app restarted mid-break: resume required break later.

### Safety Release Rule

A user-mode app must not trap a user forever.

If invalid conditions persist past the fail-safe window, Pausey can release control and log the safety release. That is not a completed break. It is a safety boundary.

This distinction matters.

## Overlay Requirements

### Normal Behavior

- Create overlay when break is required.
- Cover every monitor where possible.
- Stay above ordinary app windows.
- Show a calm but unignorable break surface.
- Count only when overlay health and environment are valid.

### Overlay Health Contract

A boolean is not enough.

Before counting break time, the backend should eventually reconcile:

- expected monitor count;
- expected `overlay-*` window labels;
- each overlay exists;
- each overlay is visible;
- each overlay is not minimized;
- stale overlays are destroyed;
- monitor hotplug/shrink is handled.

Current status may be partial; the PRD requirement is the durable target.

## Emergency Bypass

Emergency bypass is safety, not convenience.

Requirements:

- require a reason;
- show daily bypass count;
- limit bypasses per day;
- log the event;
- avoid making bypass the most visually dominant action;
- never label a bypass as a completed break.

A bypass reason does not need to be judged. It just needs to introduce enough friction that “skip” stops being the default reflex.

## Landing Page / Copy Direction

The landing page should speak to the person trying not to self-sabotage, not to the developer inspecting a Tauri preview.

Good copy themes:

- “Breaks only count when you can actually rest.”
- “Turning off the screen is not a break.”
- “A gentle pet with a firm boundary.”
- “Strict enough to interrupt you, safe enough to trust.”
- “Designed for people who negotiate with timers.”

Avoid user-facing copy like:

- “mocked API”;
- “React/Tauri preview”;
- “state machine demo”;
- “overlay adapter confidence”;
- “platform environment simulation.”

Those belong in a debug panel or docs, not the first product impression.

## Architecture Contract

### Frontend

`src/main.tsx` and related TypeScript should own:

- dashboard rendering;
- landing/demo language;
- overlay presentation;
- settings form;
- user actions sent to backend;
- clearly labeled demo/debug states.

Frontend must not own:

- authoritative break completion;
- enforcement timing;
- real environment truth;
- restart recovery decisions.

### Backend

Rust/Tauri should own:

- break state machine;
- scheduler tick loop;
- local persistence;
- overlay window creation and reconciliation;
- platform environment adapters;
- audit events;
- emergency bypass and safety release rules.

### Platform Adapters

Adapters should report both values and confidence.

Required signal classes:

- display power state;
- session lock/unlock;
- sleep/wake;
- overlay/window visibility;
- monitor inventory.

A stub adapter is acceptable during development only if the product surface marks it as stub/unverified.

## Platform Validation Matrix

Linux cloud checks cannot prove desktop enforcement. Real-machine testing is part of the product, not polish.

### Windows

Must validate:

- overlay above ordinary windows;
- multi-monitor coverage;
- mixed DPI/scaling behavior;
- display-off behavior;
- `Win + L` lock behavior;
- sleep/resume behavior;
- app restart during required break;
- ordinary fullscreen apps;
- Task Manager / secure desktop boundaries documented honestly.

### macOS

Must validate:

- topmost/fullscreen behavior;
- Spaces/Mission Control interaction;
- display sleep/wake;
- lock/unlock;
- multi-monitor behavior;
- app restart during required break.

### Browser Preview

Browser preview is for explaining the product and testing UI language. It is not enforcement evidence.

## MVP Scope

### Must Ship

- backend-owned break timing;
- break countdown gated by environment;
- overlay visible state connected to backend;
- emergency bypass with reason + daily count;
- restart recovery for unfinished breaks;
- clear user-facing landing page;
- explicit platform confidence messaging;
- Windows validation matrix in docs;
- automated frontend and backend tests for state rules.

### Should Ship

- overlay health reconciliation beyond a boolean;
- monitor snapshot display in debug mode;
- audit log view understandable to non-developers;
- better pet states: waiting, concerned, satisfied, boundary-enforcing;
- simple first-run onboarding that explains what counts and what does not.

### Should Not Ship Yet

- subscription/pricing flow;
- pet marketplace;
- enterprise controls;
- cloud sync;
- usage analytics beyond local audit history;
- anti-cheat escalation beyond normal user-mode windows;
- global keyboard/mouse hooks;
- OS-level lock or admin-required enforcement.

## Success Metrics

The core metric is not “break reminders shown.”

Better metrics:

- counted breaks completed under valid conditions;
- invalid rest attempts detected;
- emergency bypass frequency;
- app restart during required break;
- return usage after strict mode;
- user-reported reduction in skipped breaks;
- number of users who keep the app installed after the first annoying break.

The last one matters. If Pausey never annoys users, it is probably not working. If it annoys them without earning trust, it will be deleted.

## Failure Signals

Kill or radically simplify if:

- users love the pet but still skip breaks;
- display-off or lock-screen loopholes remain invisible;
- platform behavior cannot be made reliable without creepy permissions;
- users cannot explain what counts as a break;
- bypass becomes the main flow;
- the landing page sells confidence the app has not earned;
- real-machine tests contradict the state-machine assumptions.

## Folder / Documentation Policy

Keep the repo boring and navigable.

- `PRD.md`: product contract and decision boundaries.
- `docs/product-audit.md`: implementation audit and known gaps.
- `docs/windows-handoff.md`: real-machine Windows validation matrix.
- `docs/visual-prompts.md`: image/video prompt direction.
- `assets/icon-explorations/`: preserved identity exploration source assets.
- `public/`: app-consumed runtime assets.
- `dist/`, `node_modules/`, `src-tauri/target/`: generated local artifacts, ignored.

Do not add new root-level handoff/progress docs unless they are true entry points.

## Next Checkpoint

The next meaningful checkpoint is not prettier copy.

It is a real Windows desktop validation pass that records:

- overlay behavior;
- display-off result;
- lock-screen result;
- multi-monitor result;
- app restart result;
- which OS signals are real vs stubbed.

Then implement the smallest platform adapter work that closes the largest fake-rest loophole.

Confidence: medium.

The product thesis is strong and the backend foundation points in the right direction. The unresolved risk is not imagination; it is physical desktop reality. Pausey must earn trust on real machines or stay a clever demo.
