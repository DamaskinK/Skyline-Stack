# 03: Christmas theme loads before play, the same on every plot

**What to build:** Whether the theme is on is decided before a level starts, and the loading screen stays until all of it is ready: market,
rink, garlands, winter trees and the snow look. The theme is then the same on every plot of the run. Changing it in the settings during a
run shows a short warning ("Restart this level to apply? Progress of this run is lost.") and restarts the same level through the loading
screen; changing it in the menu applies to the next level. Nothing of the theme appears or disappears in the middle of play.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** ready-for-agent

- [ ] The causes are named (late GLB loads in the running level, the theme read at different moments, plot changes keeping the old state)
- [ ] A browser test runs every path: on at start; off at start; switched in the menu both ways; switched during a run both ways (warning, restart of the same level); then two plot changes. Each plot shows the expected theme from its first frame
- [ ] No asset request and no frame over 50 ms after the level is shown, in those runs (network and frame-time records)
- [ ] UI text in the string table; the warning works with keyboard and touch
- [ ] `npm test` green, `check.mjs all` PASS High and Low
