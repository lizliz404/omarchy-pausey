# Pausey

**Calm fullscreen break guardian & privacy-first desktop screen time for Omarchy — living state-reactive bar mark, striding animated desk pets, 1D/7D/30D activity charts, honest local Top Apps, and a 10-command Agent-First JSON IPC.**

![Pausey preview](preview.png)

Pausey stays tiny and quiet in your bar until your eyes or back need a breather. Its monochrome eye mark adapts subtly to your rhythm (open focus, blinking 60s warning, sleeping rest, half-lidded smart pause, and quiet standby). Click the pill to see today's break status alongside a **1D / 7D / 30D** screen-time bar chart and local Top Apps with native Omarchy desktop, web-app, and TUI icons. When it is time to rest, every monitor fades smoothly into a blurred full-screen stage where an animated cat or corgi strides in from the right edge until you finish the break.

## Highlights

- **Living 5-mood brand mark**: Pure vector `PauseyMark` adapts cleanly across focus, 60-second warning, active rest, smart-pause deferral, and standby in both `Timer` and `Icon` bar modes with zero width jitter.
- **Magpie-grade `1D | 7D | 30D` Screen Time & honest Top Apps**: 30-day local rolling history with dashed Y-axis reference gridlines, exact bar-center ticks, inline hover popovers, and native HiDPI icons (zero window titles or URLs ever read or saved).
- **Omarchy theme-native craft**: Adapts automatically to dark & light Omarchy themes, sharp (`cornerRadius == 0`) or rounded corners, and translucent popups with equal-width symmetric segmented controls and live `Auto | English | 中文` switching.
- **Minimal 10-command Agent-First IPC (zero extra CLI)**: Built directly on Omarchy's native `omarchy-shell` socket (`describe`, `summary`, `doctor`, idempotent `set` / `configure`, `open` / `close` / `toggle`, `rest`, `postpone`).
- **Low-overhead & honest rest verification**: `BreakStage` wallpaper blur & canvases mount lazily only during breaks (0 MB idle VRAM); pauses break credit when your screen blanks, locks, or sleeps; automatically defers for calls (PipeWire), Do Not Disturb, active-workspace fullscreen windows, and typing.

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

### Agent-First IPC (10 Commands)

Zero extra binary required — any script or AI agent discovers the full schema in one call:

```bash
omarchy-shell io.github.lizliz404.pausey describe
omarchy-shell io.github.lizliz404.pausey summary
omarchy-shell io.github.lizliz404.pausey doctor
omarchy-shell io.github.lizliz404.pausey open
omarchy-shell io.github.lizliz404.pausey close
omarchy-shell io.github.lizliz404.pausey toggle
omarchy-shell io.github.lizliz404.pausey set language zh-CN
omarchy-shell io.github.lizliz404.pausey configure '{"preset":"20-20-20","strictMode":false,"pet":"cat"}'
omarchy-shell io.github.lizliz404.pausey rest micro   # next | micro | long | show | reset
omarchy-shell io.github.lizliz404.pausey postpone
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
