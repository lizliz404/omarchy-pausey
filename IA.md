# Information architecture

| Surface | First question | Actions |
| --- | --- | --- |
| Bar | When will the next interruption happen? | Open the panel. The tooltip explains waiting or standby. |
| Today | Can I take a break now? | Two equal choices, Short break and Long break. During rest, return to the overlay. |
| Activity | Where did time go? | Select D, W or M. The chart, totals, average and ranked apps change together. |
| Settings | How often should Pausey intervene? | Adjust work, short rest, long rest and number of short rests before a long one. Pick a scene, language and behavior. |
| Break | How long until I can resume? | See remaining rest, postpone when available, or hold to exit under the current policy. |

## Agent surface

Keep the seven native shell verbs. Discover capabilities with `describe`, read effective values with `summary` and investigate the environment with `doctor`. Use `set json` for a complete change, then compare the returned summary with the request. `panel` and `rest` handle explicit actions. `forget` is destructive and requires an explicit user request.

A rejected patch changes nothing. The preset identifies a starting point. Effective numeric values override it. The same values drive the sliders and agent readback. Agents may manage packs and advanced settings without adding primary controls. Preserve legacy scene IDs for existing configurations.

No default single-letter actions. Retain standard navigation, activation and dismissal. Users who want shortcuts can bind native commands themselves. Keep reset off the primary surface. Use the right-click reminder toggle or set standby through the shell.
