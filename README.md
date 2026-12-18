# Pausey

**Calm fullscreen break guardian & privacy-first desktop screen time for Omarchy — living state-reactive bar mark, multi-style animated guardians (`Cat`, `Corgi`, `Cel`, `2D Pixel`, `3D Voxel` + pluggable `guardian.json` packs), `1D | 7D | 30D` activity charts, honest local Top Apps, and a razor-sharp 7-command Agent-First JSON IPC.**

![Pausey preview](preview.png)

Pausey stays tiny and quiet in your bar until your eyes or back need a breather. Its monochrome eye mark adapts subtly to your rhythm (open focus, blinking 60s warning, sleeping rest, half-lidded smart pause, and quiet standby). Click the pill to see today's break status alongside a **1D / 7D / 30D** screen-time bar chart and local Top Apps with native Omarchy desktop, web-app, and TUI icons. When it is time to rest, every monitor fades smoothly into a blurred full-screen stage where your chosen guardian strides in from the right edge until you finish the break.

## Highlights

- **Living 5-mood brand mark**: Pure vector `PauseyMark` adapts cleanly across focus, 60-second warning, active rest, smart-pause deferral, and standby in both `Timer` and `Icon` bar modes with zero width jitter.
- **Multi-style Guardians + pluggable `guardian.json` packs**: Choose from **Cat**, **Corgi**, **Cel** (flat shaded cat), **Pixel** (integer-scaled pixel cat), **3D** (a thick side-view pixel cat), **Minimal** (one-line sitting cat), or drop custom multi-state packs into `~/.config/omarchy/pausey-pet/<id>/guardian.json` (with `scaling: "nearest" | "smooth"` and animated `walkIn` / `idle` / `walkOut` states). The drawn styles are original; pixel proportions were studied from CC0 sprites and not copied.
- **Magpie-grade `1D | 7D | 30D` Screen Time & honest Top Apps**: 30-day local rolling history with dashed Y-axis reference gridlines, exact bar-center ticks, continuous hover scrub, and native HiDPI icons (zero window titles or URLs ever read or saved).
- **Omarchy theme-native craft**: Reacts live to dark & light Omarchy themes, sharp (`cornerRadius == 0`) or rounded corners, borderless or bordered themes, and translucent popups with equal-width symmetric segmented controls and live `Auto | English | 中文` switching.
- **Minimal 7-command Agent-First IPC (zero extra CLI)**: Built directly on Omarchy's native `omarchy-shell` socket (`describe`, `summary`, `doctor`, `panel`, `set`, `rest`, `forget`) with exact arity metadata, runnable examples, error catalog, and privacy controls.
- **Low-overhead & honest rest verification**: `BreakStage` wallpaper blur & canvases mount lazily only during breaks (0 MB idle VRAM); pauses work & screen time on system sleep or long idle via native `IdleMonitor`; pauses earned-rest counting on display-off, lock, or sleep during breaks; and defers automatically for active calls (PipeWire capture links), Do Not Disturb, active-workspace fullscreen windows, and typing.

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

- **Left-click** the bar pill to open the `KeyboardPanel` (`Today` / `Settings` views; `S` toggles Settings, `R` starts rest, `P` pauses, `1`–`3` switches preset in Settings, arrow keys navigate controls, `Tab` morphs panels, `Esc` closes).
- **Right-click** the bar pill to pause or resume reminders during work.
- **Middle-click** the bar pill to start a break right now.
- **During a fullscreen break**: Press `P` to postpone (when `strictMode` is `false`), `Esc` to see remaining time / bypass hint, or hold **Hold to shoo** for an urgent override.
- **Bar display setting**: Choose `Timer` (living state-reactive mark + fixed-width countdown) or `Icon` (living mark only) in Omarchy Bar settings.

### Agent-First IPC (7 Commands)

Zero extra binary required — Quickshell `ShellIpc` enforces exact argument counts, and `describe` returns the complete machine contract (arity, enums, wire formats, runnable examples, error codes, and discovered custom guardians):

```bash
omarchy-shell io.github.lizliz404.pausey describe
omarchy-shell io.github.lizliz404.pausey summary
omarchy-shell io.github.lizliz404.pausey doctor
omarchy-shell io.github.lizliz404.pausey panel toggle        # open | close | toggle
omarchy-shell io.github.lizliz404.pausey set pet voxel3d     # single key (boolean: true|false|1|0|on|off)
omarchy-shell io.github.lizliz404.pausey set json '{"preset":"20-20-20","strictMode":false,"language":"zh-CN"}'
omarchy-shell io.github.lizliz404.pausey rest micro          # next | micro | long | show | reset | postpone
omarchy-shell io.github.lizliz404.pausey forget              # wipe today + 30-day local screen-time history
```

Settable keys (all documented in `describe`): `preset`, `pet` (`cat|corgi|cel|pixel2d|voxel3d|minimal|custom|custom:<id>`), `language` (`auto|en|zh-CN`), `strictMode`, `smartPauseEnabled`, `soundEnabled`, `standby` (pauses break reminders), `usageTrackingEnabled`, `workSeconds`, `microBreakSeconds`, `longBreakSeconds`, `idlePauseSeconds`.

### Custom Guardian Packs (`guardian.json`)

Create a folder under `~/.config/omarchy/pausey-pet/<id>/` with a `guardian.json` manifest (or drop a single `.webp`/`.gif`/`.png` directly into `~/.config/omarchy/pausey-pet/`):

```json
{
  "schemaVersion": 1,
  "id": "pixel-cat",
  "name": "Pixel Cat",
  "style": "pixel-2d",
  "scaling": "nearest",
  "states": {
    "walkIn":  { "src": "walk-in.webp" },
    "idle":    { "src": "idle.webp" },
    "walkOut": { "src": "walk-out.webp" }
  },
  "thumbnail": "thumb.png"
}
```

Select it in **Settings → Guardian → Custom** or via `omarchy-shell io.github.lizliz404.pausey set pet custom:pixel-cat`.

## Dependencies & Privacy

- **Requirements**: Omarchy 4.x, Quickshell, Hyprland. Optional: `pw-play` (PipeWire) for gentle chimes, `gdbus` (GLib) for break-time `logind` lock/sleep signals.
- **No privileges required**: No `sudo` or `pkexec` is needed.
- **100% local & offline**: Zero telemetry, zero network requests. Local state lives in `~/.local/state/omarchy-pausey/state.json`. Disable screen-time tracking anytime via `set usageTrackingEnabled false`, or wipe all local history via `forget`.

## Remove

```bash
omarchy plugin remove io.github.lizliz404.pausey
```

Or remove `~/.config/omarchy/plugins/io.github.lizliz404.pausey` and `~/.local/state/omarchy-pausey/`.

## License

[MIT](LICENSE)
