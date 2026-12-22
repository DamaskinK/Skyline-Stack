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
