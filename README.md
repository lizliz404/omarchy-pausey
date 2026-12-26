# Pausey

Pausey tracks active desktop time on Omarchy and covers the screen when it is time to rest. It grew out of a simple problem. A reminder in the corner is easy to ignore, but losing the screen halfway through dictation makes a break tool hard to keep enabled.

## What counts as use

Pausey estimates time at an unlocked desktop with a display on. It counts recent input, active microphone capture and passive use reported by the desktop. Wayland lets any application keep a session active during a presentation, remote session or silent video. Pausey also accepts a visible video surface with matching playback activity. No application list, window titles, camera or process scan is needed.

A lit screen, an open process, fullscreen mode or background audio alone cannot establish attention. Reading a static page for longer than the idle timeout can be missed. A forgotten presentation, automatic playback or a system-wide idle inhibitor can overcount. Apps that only use a separate D-Bus screensaver lock can be missed. Visibility and playback are estimates when windows overlap or share a process. Pausey cannot tell whether you walked away.

![Pausey timer in the Omarchy bar](preview.png)

Agents: `omarchy-shell io.github.lizliz404.pausey describe` prints the full machine contract (commands, arity, keys, examples).

The goal is a break interruption that is hard to sleep through, in a plain visual style. The built-in break screen is minimal by default; any artwork beyond it is a custom pack you supply yourself (see Custom Guardian Packs). The overlay is a visual interruption. It cannot secure your session or tell where you are looking.

```mermaid
flowchart LR
  A[Active desktop] --> B[Local app totals]
  A --> C[Break due]
  C --> D{Busy?}
  D -->|Yes| E[Wait and explain]
  E --> D
  D -->|No| F[Visible break]
  F --> A
```

## Rhythm: automatic by default, coarse by hand

Smart deferral is on by default: a due break waits during microphone capture, Do Not Disturb, fullscreen, passive use, or active typing, and the panel shows the reason. Auto rhythm is also on by default — after a completed break that you postponed, the work interval nudges up by one coarse 5-minute step, and later settles back toward your preset. Manual rhythm controls snap strongly onto coarse whole steps (5 minutes for work), so the panel stays simple; exact seconds remain an IPC-only option and are never auto-adjusted.

## How time is counted

One timeline covers all displays. The focused app gets the time, even with two windows tiled side by side. A microphone can keep the desktop active while the keyboard is idle. A due break waits during capture when smart deferral is on. The panel shows the reason.

Wayland reports input idle separately from compositor idle. When input goes quiet but the compositor stays active, Pausey keeps counting. A visible surface marked as video can also be matched to a playing MPRIS session by application ID or a PipeWire stream by process ID. The doctor command reports these signals as `idleInhibited` and `playbackSource`.

The work clock stops at the break deadline. Screen time continues while smart deferral waits for a busy period to end. A persistent inhibitor can postpone a break indefinitely. Turn off smart deferral for fixed deadlines. Locking the session or turning off all displays stops credit.

D means today. W and M show the last 7 and 30 dates including today. Average time uses days with activity. Unknown app time and the tail of the ranking appear as Other. Previously merged app history cannot be recovered.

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

- Click the bar to see the next break, start a short or long break early, or review focused apps. Middle-click starts the next scheduled kind.
- Right-click toggles reminders. Activity tracking has its own switch in the shell API. Reset restarts the interval without granting rest credit.
- In Settings, adjust the work interval, short break, long break and number of short breaks before a long one. Zero schedules long breaks only. Break screen offers two choices: Minimal (built-in default) or Custom (a pack you supply yourself).
- Use the visible postpone action when available. Hold the exit control for an urgent interruption. Standard navigation remains available. Bind shell commands yourself if you want shortcuts.

### Agent-First IPC (7 Commands)

Zero extra binary required — Quickshell `ShellIpc` enforces exact argument counts, and `describe` returns the complete machine contract (arity, enums, wire formats, runnable examples, error codes, and discovered custom guardians):

```bash
omarchy-shell io.github.lizliz404.pausey describe
omarchy-shell io.github.lizliz404.pausey summary
omarchy-shell io.github.lizliz404.pausey doctor
omarchy-shell io.github.lizliz404.pausey panel toggle        # open | close | toggle
omarchy-shell io.github.lizliz404.pausey set pet minimal  # single key (boolean: true|false|1|0|on|off)
omarchy-shell io.github.lizliz404.pausey set tideOpacity 25  # integer 0..100, default 25; 0 turns the tide off
omarchy-shell io.github.lizliz404.pausey set json '{"workSeconds":1200,"microBreakSeconds":20,"longBreakSeconds":180,"microsPerLong":2}'
omarchy-shell io.github.lizliz404.pausey rest micro          # next | micro | long | show | reset | postpone
omarchy-shell io.github.lizliz404.pausey forget              # wipe today + 30-day local screen-time history
```

Read `describe` for keys, ranges and legacy scene IDs. A failed patch applies nothing. Check the effective numeric settings in `summary` after any change. The preset name only records the starting template. `waitingToInterrupt` distinguishes a due break from an active microphone earlier in the cycle.

### Custom Guardian Packs (`guardian.json`)

Custom packs are always user-supplied: Pausey ships no bundled artwork or sound files, so poster-style artwork, private packs, and any animal artwork or audio you use live only in your own folder below and are never distributed with the plugin.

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

Select it in **Settings → Break screen → Custom** or via `omarchy-shell io.github.lizliz404.pausey set pet custom:pixel-cat`.

## Dependencies & Privacy

- **Requirements**: Omarchy 4.x, Quickshell, Hyprland. Optional: `gdbus` (GLib) for break-time `logind` lock/sleep signals and `pw-play` (PipeWire) for the gentle break sounds. Break sounds fall back to the freedesktop system sounds when no local file exists. No artwork or sound assets are bundled; custom packs are your own local files.
- **No privileges required**: Runs entirely as your normal user account with no elevated permissions.
- **100% local & offline**: Zero telemetry, zero network requests. Local state lives in `~/.local/state/omarchy-pausey/state.json`. Disable screen-time tracking anytime via `set usageTrackingEnabled false`, or wipe all local history via `forget`.

## Remove

```bash
omarchy plugin remove io.github.lizliz404.pausey
```

Or remove `~/.config/omarchy/plugins/io.github.lizliz404.pausey` and `~/.local/state/omarchy-pausey/`.

## License

[MIT](LICENSE)
