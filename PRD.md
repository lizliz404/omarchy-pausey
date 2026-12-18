# Pausey product requirements

These requirements cover the Omarchy plugin only. The Tauri and Windows desktop prototype is retired and is not a target. Its earlier desktop and website specification is kept for reference at Git tag `frozen-pre-omarchy-2026-12-13`. A small text page at `/pausey` on the personal site is planned and not yet public. The old domain `pausey.lizliz.xyz` remains only as a transition entry. No separate product site is planned.

## Omarchy beta

The original need was simple. Count time at the computer, then put something across the screen that makes it easy to stop working. Bring the memorable interruption of Cat Gatekeeper to the Linux desktop with original art, local data and native control. The first audience is people who routinely work past reminders, starting with the maintainer.

The central tension is interruption versus trust. A reminder that vanishes into the background has little value. Covering the screen mid-dictation or claiming the wrong app took the afternoon gives people a reason to uninstall. Success means taking a break and resuming work without managing a timer, investigating the numbers or depending on an agent to repair the installation.

### Product contract

1. Observe one desktop timeline. Count active use across split windows and displays only once. Allow a person to turn history off and keep breaks. See [definitions and cases](ONTOLOGY.md).
2. At the deadline, interrupt visibly across enabled displays. During a call, dictation or another configured deferral, explain the wait and keep tracking activity. Preserve a safe way back to work. A visual cover provides no OS security guarantee.
3. Allow early short or long rest and editable intervals. Keep normal use free of mandatory setup, shortcuts, account creation and manual exports. See [surfaces and commands](IA.md).
4. Let agents inspect, change and verify settings through the native shell. Return effective values and reject bad requests atomically. Keep app identity local, without recording titles, URLs or microphone content.
5. Ship one convincing original or appropriately licensed scene before adding variety. Evaluate it at actual size, in motion, under both theme polarities and with reduced motion. See [design](DESIGN.md).

### Investment and release decisions

Measure leverage by fewer wrong interruptions, fewer manual interventions, accurate app attribution and low idle overhead. Reuse native components and proven licensed assets when they meet the need. Code volume, number of characters and number of passing checks are poor proxies for retention.

Before applying to the Omarchy marketplace, live with the installed beta for several ordinary workdays. Include dictation across a deadline, rapid focus changes, a locked session, sleep and resume, an early long break, language changes and one agent-applied rhythm change. Reconcile a known interval against the app totals. A trapped session, data loss, double counting, unexplained freeze or repeated urge to disable the plugin blocks the application. The maintainer decides after that trial. Do not publish automatically.
