# 19: "Next plot" hangs on a dark blue screen

**What to build:** Developer: after finishing a plot, the result screen's "Next plot" button (`#btnPlotNext`, js/ui.ts -> `startGame('plot', ...)`) leaves a dark blue empty screen while the music plays (Chrome, http://localhost:8005, HEAD 46617fb). Likely from ticket 05 (e5134ce: js/main.ts, js/game.ts, js/ui.ts, js/core/flight-path.ts). Reproduce through the real path (finish a plot, press Next plot, also Enter on the result screen), read the console, fix the root cause. Add the result-screen path to a browser check (today `tests/browser/s5-02.mjs` starts plots only from the district map).

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] Next plot works from every plot to the next (4 hops), via button and Enter.
- [x] Browser check covers the result-screen path and fails on the old code.

## Comments

**Root cause.** `menuWorld.warm()` (js/menu-world.ts, called by `startGame` for every plot that the menu did not build itself, so for every Next plot and for the map's Play on an unseen plot) awaited Three's `renderer.compileAsync`. That function polls the programs from a `setTimeout` and does `materialProperties.currentProgram.isReady()`. `renderer.compile` had collected 5-6 materials of the previous plot (old tower floors) that were disposed right afterwards, so they had no program at the second poll and the TypeError was thrown inside the timer, outside the promise: it never settled, `startGame` sat behind the black veil (`starting` stayed true, no flight, no run), the music kept playing. Intermittent (about two runs of three in headless Chrome), which is why ticket 05's check, which starts plots from the map, did not see it. Console showed `Cannot read properties of undefined (reading 'isReady')`.

**Fix.** `linkPrograms()` in js/menu-world.ts polls the programs itself: a material without a program counts as done, the wait is capped at 8 s, and `compile()` still catches errors. The boot loader used the same call, so it is protected too.

**Check.** `node tests/browser/s6-19-next.mjs [--app URL] [--quality low|high]`: part 1 models the failure deterministically (a collected material that is not ready at the first poll and has no program at the second) and requires `menuWorld.warm()` to resolve: it FAILS on the old code (`hung`) and passes now. Part 2 plays Terasa with a bot and goes through the result screen's Next plot for all four hops in story order (button, Enter, button, Enter), requiring a flight, the run started, no veil or loader left, and no console errors; all pass high and low (3 repeated high runs green).

