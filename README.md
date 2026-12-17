# Pausey

**Calm fullscreen break guardian for Omarchy — animated desktop companions, dual-tier break rhythms, and rest that only counts when you actually take it.**

![Pausey preview](preview.png)

Pausey sits quietly in your bar until your eyes or back need a breather. When it is time, every monitor dims into a blurred full-screen rest stage with a breathing countdown ring and an animated cat or corgi resting on your screen until you actually take the break.

## Highlights

- **Omarchy-native bar pill & keyboard panel**: Fixed-width timer pill (`Timer` or `Icon` mode via bar widget settings) with subtle progress accent, `Tab`/`Shift+Tab` panel morphing, `Esc` dismissal, and `j`/`k`/hotkey navigation.
- **Natural dual-tier rhythms**: Alternates short 20-second eye breaks with deeper 3–5 minute stretch breaks across **20-20-20**, **Balanced**, and **Deep 50** presets, preceded by a quiet non-stealing corner peek.
- **Animated desk companions**: Choose **Cat**, **Corgi**, **Minimal**, or **Custom** right inside the panel (drop any `.webp`, `.png`, `.gif`, or `.jpg` into `~/.config/omarchy/pausey-pet/` and click rescan).
- **Honest rest verification**: Turning off your monitor, locking the screen, or suspending your laptop pauses the break timer instead of giving away free credit — and stepping away (`>= 5m` idle) resets your cycle naturally when you return.
- **Smart Pause & emergency escape**: Automatically waits for active calls (PipeWire), Do Not Disturb, active-workspace fullscreen windows, and typing near break time. Hold **Hold to shoo** for a few seconds if something urgent comes up (daily budget, never faked as a completed break).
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

- **Left-click** the bar pill to open the Pausey `KeyboardPanel` (presets, **Cat / Corgi / Minimal / Custom** guardian picker, Strict mode, Smart Pause, Gentle chimes, and daily stats).
- **Right-click** the bar pill to pause or resume reminders during work.
- **Middle-click** the bar pill to start a break right now.
- **Bar display setting**: Choose `Timer` (pet + countdown) or `Icon` (guardian glyph only) in Omarchy Bar settings.

### IPC Commands

```bash
omarchy-shell io.github.lizliz404.pausey status
omarchy-shell io.github.lizliz404.pausey breakNow
omarchy-shell io.github.lizliz404.pausey microBreakNow
omarchy-shell io.github.lizliz404.pausey longBreakNow
omarchy-shell io.github.lizliz404.pausey postpone
omarchy-shell io.github.lizliz404.pausey setPreset stretchly   # 20-20-20 | stretchly | deep50
omarchy-shell io.github.lizliz404.pausey setPet corgi          # cat | corgi | minimal | custom
omarchy-shell io.github.lizliz404.pausey toggleStrict
omarchy-shell io.github.lizliz404.pausey toggleStandby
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
