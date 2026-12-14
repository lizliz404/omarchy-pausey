# Pausey

**A calm fullscreen break guardian for Omarchy — animated desktop companions, natural break rhythms, and rest that only counts when you actually take it.**

![Pausey preview](preview.png)

Pausey sits quietly in your bar until your eyes or back need a breather. When it is time, every monitor gently dims into a blurred full-screen rest stage with a breathing countdown ring and an animated cat or corgi resting on your screen until you actually take the break.

## Why Pausey

- **Two natural rhythms, zero setup**: Alternates short 20-second eye breaks with deeper 3–5 minute stretch breaks (`20-20-20`, `Balanced`, or `Deep 50`), preceded by a quiet heads-up so it never cuts you off mid-thought.
- **True fullscreen focus, never a jarring popup**: Covers every display with your blurred desktop wallpaper, live clock, breathing ring, and calm stretch cues tuned to your Omarchy theme.
- **Animated pet gatekeeper, never ransomware**: Pick an animated **Cat**, **Corgi**, **Minimal** silhouette, or your own pet image (`~/.config/omarchy/pausey-pet/`). Stepping away takes zero clicks; if something urgent comes up, press and hold **Hold to shoo** for a few seconds to step the pet aside (daily limit, never faked as a completed rest).
- **Honest breaks**: Turning off your monitor, locking the screen, or suspending your laptop pauses the break timer instead of silently giving away free credit — resuming smoothly when you return.
- **Smart Pause & zero distraction**: Automatically waits when you are on a call, in Do Not Disturb, playing/presenting fullscreen, or actively typing, while keeping near-zero idle CPU and memory footprint.
- **Live English & Chinese**: Follows Omarchy's language and theme settings immediately.

## Install

```bash
omarchy plugin add https://github.com/lizliz404/omarchy-pausey --enable
```

Or enable it manually on the bar:

```bash
omarchy plugin enable io.github.lizliz404.pausey
omarchy bar put io.github.lizliz404.pausey --section right
```

## Usage & Controls

- **Left-click** the bar widget to open the Pausey card (switch rhythm presets, guardian style, Gentle/Strict mode, Smart Pause, sound, or start a break now).
- **Right-click** the bar widget to pause/resume reminders during work.
- **Custom pet**: drop any `.webp`, `.png`, `.gif`, or `.jpg` into `~/.config/omarchy/pausey-pet/` and run `omarchy-shell io.github.lizliz404.pausey setPet custom`.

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

- **Requirements**: Omarchy 4.x, Quickshell, Hyprland. Optional: `pw-play` (PipeWire) for gentle chime/purr audio, `gdbus` (GLib) for break-time `logind` sleep/lock signals.
- **No privileges required**: No `sudo` or `pkexec` is required.
- **100% local & offline**: Zero telemetry, zero network requests. Local state is stored in `~/.local/state/omarchy-pausey/state.json`.

## Remove

```bash
omarchy plugin remove io.github.lizliz404.pausey
```

Or manually remove `~/.config/omarchy/plugins/io.github.lizliz404.pausey` and `~/.local/state/omarchy-pausey/`.

## License

[MIT](LICENSE)
