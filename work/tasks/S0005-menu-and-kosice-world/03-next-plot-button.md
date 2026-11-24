# 03: Next plot button on the result screen

**What to build:** developer: "add to the menu, when you finish, a Next level button for convenience." On the result
screen of a plot run, when the next plot of the district is open (or the next city after the last plot), show a
primary "Next plot" button (text in `js/strings.ts`, pixel style, keyboard Enter). It starts the flight of ticket 02 to
the next plot. On a failed run the button is hidden unless the next plot is already open from before.

**Blocked by:** None (can start immediately; uses ticket 02's flight when that lands, the current intro until then).

**Type:** feature
**Status:** done

- [x] Pure function `nextPlotOf(progress, city, plotId)` with tests (last plot, locked next, next city).
- [x] Button on the result screen at 1280 and 390 px; Enter works; browser check passes.

## Comments
Built: `nextPlotOf(progress, city, plotId, nextCity)` in `js/core/district-progress.ts` (3 tests: locked next, open from before after a failed run, last plot -> next city only when it is open). "Next plot" button (`plot.next` in `js/strings.ts`) first in the actions of `#sPlot`, focused on show, Enter works; it calls `startGame` (the ticket 02 flight) for the next plot or the next city's first plot. Hidden when there is none.
Check: `node tests/browser/s5-03.mjs --app URL` PASS (button, focus, 390 px fit, Enter starts the flight to juzna). Screens in `tests/browser/out-s5-03/`. `npm test` 159 pass; `check.mjs all` PASS high.
Open: the browser run of a failed run with a locked next plot was not reproduced (the wild-drop bot still counted at target 3); that case is covered by the unit test only. No other real city has a district yet, so the next-city path is tested with Newtown only.
