# S0032: the last small gaps in the game

Known open points from the hand-off of 2026-12-22. One commit per part.

1. **Nothing is lost without a question.** S0024 made Restart, Quit and tutorial Replay ask first. Still silent: leaving an Endless result with an
   unsaved score; closing or reloading the tab during a run (the browser's own `beforeunload` question, only while a run has floors, never for
   the game's own reload when the Christmas setting changes); "Story of the crew: Replay"; choosing a graphics preset over Custom values.
   Same dialog and wording style as S0024, texts in `js/strings.ts`, keyboard and touch.
2. **Christmas finale, 53 to 59 s:** few or no shells are in the frame (`s17-finale.mjs --xmas 1`, "shells in the frame per second"). At least 2 in
   every second of that stretch, 3 to 7 as elsewhere; the crescendo stays. Draw calls of the finale stay at most 1143.
3. **Crane hook** clears the tallest crown by only about 0.2 m at game over: at least 1 m on every plot and crown, no jump of the hook, physics unchanged.
4. **Shadow distance** has no 84 m button in the settings although the value exists in a preset: show it, if the value is really in use.

Look at each result in shots (High and Low, phone portrait for the dialogs). Unit tests for the rules.

## Added by the coordinator

5. **Names and one text:** the billboards showed "BLOXX COLA" (the game's old working title) and "RETRO FM" (real radio stations): use made-up names of our own. The text of Normal said "Weather starts to bite after floor 30": say what the game does.

## Results

- [x] 1. Questions before an unsaved Endless score is left, before the tab is closed or reloaded during a run with a floor, before "Story of the crew: Replay" (only when a line was seen) and before a preset overwrites Custom values (only when no preset button would bring them back). Rules in `js/core/confirm.ts`, browser check `tests/browser/s32-confirm.mjs` (High and Low, 390 px, touch and keyboard); `s24-pause-confirm.mjs` still passes.
  - "Back to the menu? Your score is not saved." (Leave / Cancel)
  - "Play again? Your score is not saved." (Play again / Cancel)
  - "Replay the story? The game forgets which lines you have seen." (Replay / Cancel)
  - "Switch to High? Your Custom graphics values are lost." (Switch / Cancel; also "Low" and "Medium")
  - Closing the tab uses the browser's own question.
- [x] 2. Shells in the frame 53 to 59 s: before 0 1 2 0 2 0 0, after 3 3 5 3 6 5 3. Through the flyover every second has 3 or more; crescendo max 24 as before. Two causes: the camera sprints and swings on the Terasa to Hlavna leg, and it flies low and looks down there, so hardly any sky was in the frame. So the look-at rises 26 m in the middle of that leg (Christmas only) and moments with fewer than 3 shells get more (`fireworks.fill` in `js/config.ts`). Finale draw calls on High 1039 (limit 1143).
- [x] 3. The hook block now waits 1.2 m over the crown (measured 1.21 to 1.29 m on all six places, High and Low; before about 0.1 m at the tallest) and glides sideways to its idle swing instead of jumping. On the last floor of a level it lifts one floor higher while the block falls. Physics unchanged. `tests/browser/s32-hook.mjs`.
- [x] 4. "84 m" button added (the High preset uses it); six buttons stay in one row at 360 px.
- [x] 5. "SKYLINE COLA" and "RADIO SKYLINE". Normal: "The intended balance. Weather can turn after floor 10." (floors 0 to 9 are always clear, for every difficulty; the Easy and Hard texts were already true).

## Found on the way

- `s17-finale.mjs --quality low` fails its draw call budget (333, limit 265) in the first 15 s of the flight, the same on 1366d95 without these changes. Not touched.
