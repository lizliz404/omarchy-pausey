# Pausey

**Calm fullscreen break guardian & privacy-first desktop screen time for Omarchy — living state-reactive bar mark, striding animated desk pets, dual-tier break rhythms, 24-hour activity chart, local Top Apps, and an Agent-First JSON control plane.**

![Pausey preview](preview.png)

Pausey stays tiny and quiet in your bar until your eyes or back need a breather. Its monochrome eye mark adapts subtly to your rhythm (open focus, blinking 60s warning, sleeping rest, half-lidded smart pause, and quiet standby). Click the pill to see today's break status alongside a hoverable 24-hour screen-time chart, 7-day average, and local Top Apps with native Omarchy desktop/web-app/TUI icons. When it is time to rest, every monitor fades smoothly into a blurred full-screen stage where an animated cat or corgi strides in from the right edge until you finish the break.

## Highlights

- **Living 5-mood brand mark**: Pure vector `PauseyMark` adapts cleanly across focus, 60-second warning, active rest, smart-pause deferral, and standby in both `Timer` and `Icon` bar modes with zero width jitter.
- **Calm `Today` view + clean `Settings` toggle**: Opens to what matters right now — next break countdown, a **hoverable 24-hour screen time chart** with break milestone dots & 7-day average, and **Top Apps** with native HiDPI desktop icons — with rhythm, guardian, **live language (`Auto` / `English` / `中文`)**, and behavior settings tucked behind `Settings` (`S`).
- **Cross-machine Omarchy Digital Wellbeing (0 forks, 0% overhead)**: Tracks active non-idle screen time in-process via `ToplevelManager` + Hyprland XWayland fallback + Omarchy's `DesktopEntries` / web-app / TUI launcher rules. Only sanitized `appId` totals and a 7-day rolling summary are kept locally in `~/.local/state/omarchy-pausey/state.json` — **window titles and URLs are never read or saved**.
- **Aggressively Agent-First (zero extra CLI binary)**: Built directly on Omarchy's native `omarchy-shell` IPC with self-describing `describe`, structured `summary`, cross-machine `doctor`, and idempotent `set` / `configure` JSON endpoints.
- **Natural dual-tier rhythms & striding desk companions**: Alternates 20s eye breaks with 3–5m stretch breaks across **20-20-20**, **Balanced**, and **Deep 50** presets, with a top-right bar-anchored peek and **Cat**, **Corgi**, **Minimal**, or **Custom** (`~/.config/omarchy/pausey-pet/`) companions.
- **Honest rest verification & Smart Pause**: Pauses break credit when your screen blanks, locks, or sleeps; resets your cycle when you step away (`>= 5m` idle); and automatically defers for calls (PipeWire), Do Not Disturb, active-workspace fullscreen windows, and typing. Hold **Hold to shoo** for urgent overrides.

## Install

```bash
omarchy plugin add https://github.com/lizliz404/omarchy-pausey --enable
```

Or enable and place it manually:

```bash
omarchy plugin enable io.github.lizliz404.pausey
omarchy bar put io.github.lizliz404.pausey --section right
```

## Usage & Controls

- **Left-click** the bar pill to open the `KeyboardPanel` (`Today` / `Settings` views; `S` toggles Settings, `R` starts rest, `P` pauses, `1`–`3` switches preset, arrow keys navigate controls, `Tab` morphs panels, `Esc` closes).
- **Right-click** the bar pill to pause or resume reminders during work.
- **Middle-click** the bar pill to start a break right now.
- **During a fullscreen break**: Press `P` to postpone (when Gentle mode allows), `Esc` to see remaining time / bypass hint, or hold **Hold to shoo** for an urgent override.
- **Bar display setting**: Choose `Timer` (living state-reactive mark + fixed-width countdown) or `Icon` (living mark only) in Omarchy Bar settings.

### Agent-First & IPC Control

Zero extra binary required — any script or AI agent discovers the full schema in one call:

```bash
omarchy-shell io.github.lizliz404.pausey describe
omarchy-shell io.github.lizliz404.pausey summary
omarchy-shell io.github.lizliz404.pausey doctor
omarchy-shell io.github.lizliz404.pausey set language zh-CN
omarchy-shell io.github.lizliz404.pausey configure '{"preset":"20-20-20","strictMode":false,"pet":"cat"}'
```

All `ShellIpc` commands:

```bash
omarchy-shell io.github.lizliz404.pausey open
omarchy-shell io.github.lizliz404.pausey close
omarchy-shell io.github.lizliz404.pausey toggle
omarchy-shell io.github.lizliz404.pausey status
omarchy-shell io.github.lizliz404.pausey breakNow
omarchy-shell io.github.lizliz404.pausey microBreakNow
omarchy-shell io.github.lizliz404.pausey longBreakNow
omarchy-shell io.github.lizliz404.pausey showOverlay
omarchy-shell io.github.lizliz404.pausey postpone
omarchy-shell io.github.lizliz404.pausey bypass "urgent deploy"
omarchy-shell io.github.lizliz404.pausey resetWork
omarchy-shell io.github.lizliz404.pausey setPreset stretchly   # 20-20-20 | stretchly | deep50
omarchy-shell io.github.lizliz404.pausey setPet corgi          # cat | corgi | minimal | custom
omarchy-shell io.github.lizliz404.pausey setLanguage auto      # auto | en | zh-CN
omarchy-shell io.github.lizliz404.pausey toggleStrict
omarchy-shell io.github.lizliz404.pausey toggleStandby
omarchy-shell io.github.lizliz404.pausey toggleSmartPause
omarchy-shell io.github.lizliz404.pausey toggleSound
omarchy-shell io.github.lizliz404.pausey toggleUsageTracking
omarchy-shell io.github.lizliz404.pausey clearUsage
```

## Dependencies & Privacy

- **Requirements**: Omarchy 4.x, Quickshell, Hyprland. Optional: `pw-play` (PipeWire) for gentle chimes, `gdbus` (GLib) for break-time `logind` lock/sleep signals.
- **No privileges required**: No `sudo` or `pkexec` is needed.
- **100% local & offline**: Zero telemetry, zero network requests. Local state lives in `~/.local/state/omarchy-pausey/state.json`.

## Remove

```bash
omarchy plugin remove io.github.lizliz404.pausey
```

Or remove `~/.config/omarchy/plugins/io.github.lizliz404.pausey` and `~/.local/state/omarchy-pausey/`.

## License

[MIT](LICENSE)
