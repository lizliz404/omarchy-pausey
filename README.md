# Pausey

**Calm fullscreen break guardian & privacy-first desktop screen time for Omarchy — living state-reactive bar mark, striding animated desk pets, dual-tier break rhythms, 24-hour activity chart, and local Top Apps.**

![Pausey preview](preview.png)

Pausey sits quietly in your bar until your eyes or back need a breather. Its monochrome eye mark adapts subtly to your rhythm (open focus, blinking 60s warning, sleeping rest, half-lidded smart pause, and quiet standby). Click the pill to see today's break status alongside a hoverable 24-hour screen-time chart and local Top Apps with native icons. When it is time to rest, every monitor fades smoothly into a blurred full-screen stage where an animated cat or corgi strides in from the right edge until you finish the break.

## Highlights

- **Living 5-mood brand mark**: Pure vector `PauseyMark` adapts cleanly across focus, 60-second warning, active rest, smart-pause deferral, and standby in both `Timer` and `Icon` bar modes with zero width jitter.
- **Calm `Today` view + clean `Settings` toggle**: Opens to what matters right now — next break countdown, a **hoverable 24-hour screen time chart** with break milestone dots, and **Top Apps** with native HiDPI desktop icons — with rhythm, guardian, and behavior settings tucked behind `Settings` (`S`).
- **Privacy-first Digital Wellbeing (0 forks, 0% overhead)**: Tracks active non-idle screen time in-process via Quickshell's `ToplevelManager` + `DesktopEntries`. Only sanitized `appId` totals are kept locally in `~/.local/state/omarchy-pausey/state.json` — **window titles and URLs are never read or saved**.
- **Natural dual-tier rhythms**: Alternates short 20-second eye breaks with deeper 3–5 minute stretch breaks across **20-20-20**, **Balanced**, and **Deep 50** presets, preceded by a top-right bar-anchored non-stealing peek with **Rest now** and **+2m**.
- **Striding desk companions**: Choose **Cat**, **Corgi**, **Minimal**, or **Custom** (drop any `.webp`, `.png`, `.gif`, or `.jpg` into `~/.config/omarchy/pausey-pet/`).
- **Honest rest verification & Smart Pause**: Pauses break credit when your screen blanks, locks, or sleeps; resets your cycle when you step away (`>= 5m` idle); and automatically defers for calls (PipeWire), Do Not Disturb, active-workspace fullscreen windows, and typing. Hold **Hold to shoo** for urgent overrides (daily limit, never faked as a completed rest).
- **Live English & Chinese**: Follows Omarchy's language and theme settings immediately.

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

### IPC Commands

```bash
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
