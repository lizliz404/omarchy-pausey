# Pausey

**A calm, zero-overhead break guardian for Omarchy — Stretchly rhythms, lock-screen-grade fullscreen takeover, and honest earned-rest verification.**

![Pausey preview](preview.png)

Pausey sits quietly in the Omarchy bar as a native Quickshell plugin (no Electron, no background subprocess polling). When your eyes or back need a breather, it takes over every monitor with a theme-matched blurred backdrop, a breathing countdown ring, and a stubborn little guardian resting on your screen until you actually take the break.

## What makes Pausey different

- **Stretchly-inspired dual-tier rhythm**: Alternates short eye-rest **Microbreaks** (20s) with full **Long Breaks** (3–5m) across three presets (`20-20-20`, `Stretchly`, `Deep 50`), with a gentle non-focus-stealing pre-break peek.
- **Lock-screen-grade fullscreen takeover**: Covers every connected display on `WlrLayer.Overlay` with `WlrKeyboardFocus.Exclusive`, blurred desktop wallpaper (`BackgroundMedia` + `MultiEffect`), live locale-aware clock, breathing ring, and native Omarchy theme/motion compliance.
- **Playful friction, never ransomware**: Choose between **Cat**, **Corgi**, **Minimal**, or your own pet photo (`~/.config/omarchy/pausey-pet/`). Obeying takes zero clicks; overriding requires holding **Hold to shoo** for 2.5–3s (with a daily budget), breaking autopilot skips without ever trapping you.
- **Honest Earned Rest**: A break second only counts while the overlay is visible, the display is on, the session is unlocked, and the machine is awake. Turning off the monitor, locking the screen, or suspending the laptop pauses the break clock quietly and resumes when you return — with an automatic safety release boundary.
- **Zero-overhead native architecture**: Zero subprocess forks during work. Uses Quickshell's in-process `Hyprland`, `Pipewire`, `IdleMonitor`, and `FileView` APIs to respect calls, Do Not Disturb, fullscreen windows, and typing flow.
- **Live bilingual i18n**: Follows Omarchy's language setting (`en`, `zh-CN`) and theme changes live without restarting the shell.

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
