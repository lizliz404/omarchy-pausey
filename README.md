# Pausey

Pausey helps people on Omarchy step away from the screen. It counts active desktop time locally and covers the workspace when a break is due. A large, quiet character makes the interruption hard to ignore. The user can always recover control.

The idea came from wanting a desktop version of the interruption that made Cat Gatekeeper memorable in the browser. The first user is the person living with the plugin every day. The test is whether it stays enabled through days of real work, including dictation, calls and split windows.

```mermaid
flowchart LR
  A[Desktop activity] --> B[One active timeline]
  B --> C[Focused app totals]
  B --> D[Break schedule]
  D --> E{Safe to interrupt?}
  E -->|Wait| E
  E -->|Yes| F[Fullscreen break]
  F -->|Completed| D
```

## Start here

| Question | Source |
| --- | --- |
| What should ship and why? | [PRD](PRD.md) |
| What counts as work or rest? | [Ontology](ONTOLOGY.md) |
| Where does a control belong? | [Information architecture](IA.md) |
| How should this look, move and feel? | [Design](DESIGN.md) |

These documents describe the Omarchy plugin only. The Tauri and Windows desktop prototype is retired and is not a target. Its earlier product and website specification is preserved at Git tag `frozen-pre-omarchy-2026-12-13`. The [plugin repository](https://github.com/lizliz404/omarchy-pausey) holds the source and its own installation guide. In the development checkout, `omarchy-plugin/` is a separate Git worktree. Check its status and run `node --test tests/*.mjs` there. Changes to one worktree do not enter the other automatically.

A small text page at `/pausey` on the personal site is planned and not yet public. The old domain [pausey.lizliz.xyz](https://pausey.lizliz.xyz/) remains only as a transition entry. No separate product site, demo or campaign is planned.

## Try it locally

Open the top bar to see the next break and focused apps. An agent can read the current installation without opening any windows.

```sh
omarchy-shell io.github.lizliz404.pausey describe
omarchy-shell io.github.lizliz404.pausey summary
omarchy-shell io.github.lizliz404.pausey doctor
```

The beta is for daily use before a marketplace decision. A passing build or a website demo cannot establish that a desktop interruption works.
