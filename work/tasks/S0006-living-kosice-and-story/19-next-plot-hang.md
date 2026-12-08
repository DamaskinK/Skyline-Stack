# 19: "Next plot" hangs on a dark blue screen

**What to build:** Developer: after finishing a plot, the result screen's "Next plot" button (`#btnPlotNext`, js/ui.ts -> `startGame('plot', ...)`) leaves a dark blue empty screen while the music plays (Chrome, http://localhost:8005, HEAD 46617fb). Likely from ticket 05 (e5134ce: js/main.ts, js/game.ts, js/ui.ts, js/core/flight-path.ts). Reproduce through the real path (finish a plot, press Next plot, also Enter on the result screen), read the console, fix the root cause. Add the result-screen path to a browser check (today `tests/browser/s5-02.mjs` starts plots only from the district map).

**Blocked by:** None

**Type:** bugfix
**Status:** ready-for-agent

- [ ] Next plot works from every plot to the next (4 hops), via button and Enter.
- [ ] Browser check covers the result-screen path and fails on the old code.

## Comments
