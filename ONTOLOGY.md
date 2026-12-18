# Pausey ontology

## One timeline, three questions

| Quantity | Definition | Boundary |
| --- | --- | --- |
| Display on | At least one enabled monitor reports power on | Multiple displays never multiply elapsed time. A missing power signal is uncertain. |
| Active time | Elapsed unlocked, awake, display-on time outside breaks while the user appears active and tracking is enabled | Includes reading until the idle threshold. Capture and playback can inhibit idle. This is an estimate, never a measure of productivity. |
| Work interval | Active time advancing toward the next scheduled break | Stops at the deadline, including while a prompt waits. Independent of whether app history is enabled. |
| Credited rest | Time the break surface is present on the required displays while awake, unlocked and visible | Indicates an opportunity to rest. No inference about gaze or health. |

## Attribution

Credit each interval once to the foreground app that held keyboard focus during it. Close the old interval before changing owners. Store app IDs and durations locally. Never inspect window titles, speech content, typed text or URLs. Keep unavailable identity in Other. Apply top-N grouping only after summing the selected range.

| Real case | Expected accounting |
| --- | --- |
| Browser dictation for 90 seconds | Browser gets 90 seconds if it retains focus. Input method and microphone get no extra credit. At the deadline wait for capture to finish and show the reason. |
| Editor and browser tiled side by side for a minute | If focus switches after 42 seconds, editor gets 42 and browser 18. Screen area and mouse position do not decide ownership. |
| Background audio while focus stays in editor | Never credit both apps. Audio may keep the desktop active after input stops, a known limit when someone walks away. |
| Two screens, one off | Count at most once while another remains on. Lock or all displays off suspend credit. |
| No reliable foreground window | Preserve eligible time under Other. Do not infer an app from yesterday's ranking. |
| Automatic deadline during a call | Work reaches zero remaining. Active time continues. No rest credit until the overlay is visible. |

Day means today in local time. Week and month mean rolling 7 and 30 local dates including today. Daily averages use active dates. Missing observations cannot prove zero use. Earlier summaries that already merged apps into Other cannot be reconstructed.

## Actions

Short break and long break start that duration immediately. Next starts the scheduled kind. Completing a short break advances the cycle. Completing a long break starts a new cycle. Zero short breaks means long breaks only on the automatic schedule.

Postpone moves a due break later within policy. Standby suspends reminders while tracking can continue. Reset restarts the work interval without recording rest. Emergency exit ends an interruption without declaring a completed break. Forget erases usage history. These actions have different effects and must never share a label.
