# 01: The pause asks before it throws a run away

**Type:** ui
**Status:** done
**Source:** S0024: the course instructions require a confirmation before irreversible actions; "Restart" and "Quit to menu" in the pause act at once and the run is lost.

## What to build
- [x] Restart and Quit to menu in the pause ask first (action button and Cancel), one question at a time, in the look of the Christmas warning in Settings.
- [x] No question when no block is placed yet. The text is true for plots, custom runs and Endless.
- [x] Cancel has the focus. Esc closes the question and stays in the pause. Arrow keys, Enter, mouse and touch work; the focus returns to the button that opened the question; screen readers get it announced.
- [x] Resuming or opening the pause again never shows an old question. The result screens stay as they are.
- [x] Normal and Christmas look, phone widths, High and Low.
- [x] Browser script `tests/browser/s24-pause-confirm.mjs`; older scripts that quit through the pause still work.

## Comments
- Nothing of an unfinished run is saved: score, high scores and the plot result are written only after the run ends. So the text is "Progress of this run is lost." for plots and custom runs with a floor target, and "The tower and its score are lost." for Endless.
- "No block placed" means no landing yet. A run that only missed (lives lost, no floor) is left without a question.
- In the pause the question takes the place of the menu, so keys and mouse reach only its two answers. The second click of a double click is no answer. A held Esc closes the question and stops there.
- A mouse that rests over the pause no longer takes the focus when the panel changes under it; moving it onto a button still does.
- Added: "Tutorial with the foreman: Replay" in Settings, opened from the pause, threw the run away the same way. It asks now, under its row.
- Checks: `s24-pause-confirm.mjs` passes on High and on Low with Christmas (23 s each); tsc and vitest (940) pass; `check.mjs all` passes on Low and High. The first High run was over the depth flicker limit in pose `low` (1.01%, limit 1.0%); the base measures 0.98 to 0.99%.
- `s9-02-camera.mjs` quits a run with floors and now answers the question; run on one hop, passes. `s1-19.mjs` and `s13-03-christmas.mjs` quit before any block and need no change. The winter tree check of `s13-03` fails the same way on base 66b2a95.
- Not checked: a real screen reader (the question has `role="alert"` like the Christmas warning, and Cancel is described by its text). The game has no gamepad support.
- Left as they are: "Menu" and "Play again" on the Endless result screen drop a score that was not saved with "Save"; closing or reloading the tab loses the run; "Story of the crew: Replay" forgets which story lines were seen.
