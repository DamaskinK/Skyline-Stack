# 03: Next plot button on the result screen

**What to build:** developer: "add to the menu, when you finish, a Next level button for convenience." On the result
screen of a plot run, when the next plot of the district is open (or the next city after the last plot), show a
primary "Next plot" button (text in `js/strings.ts`, pixel style, keyboard Enter). It starts the flight of ticket 02 to
the next plot. On a failed run the button is hidden unless the next plot is already open from before.

**Blocked by:** None (can start immediately; uses ticket 02's flight when that lands, the current intro until then).

**Type:** feature
**Status:** ready-for-agent

- [ ] Pure function `nextPlotOf(progress, city, plotId)` with tests (last plot, locked next, next city).
- [ ] Button on the result screen at 1280 and 390 px; Enter works; browser check passes.

## Comments
