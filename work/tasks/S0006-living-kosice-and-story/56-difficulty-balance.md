# 56: Rebalance difficulties and calm tutorial swing

**What to build:** Developer (2026-12-11, after testing): "Playing feels harder, it swings more even on Easy; during the tutorial it shouldn't swing so hard, and on Easy it shouldn't swing so hard either — try to balance it so Easy feels fun and relaxed, Normal needs a bit of focus, and Hard takes real skill to play."

- **Tutorial calm mode (`TUTORIAL.ease` in `js/config.ts`):**
  - Add `ease: { swingAmp: 0.44, swingSpeed: 0.62, wind: 0.25, sway: 0.30, slide: 0.40 }` to `TUTORIAL` in `js/config.ts`.
  - Add deterministic `setTutorialEase(active: boolean)` on `Run` (`js/core/run.ts`): store `baseDiff` (post-`applyTrait`), and compute `easedDiff` taking `Math.min(baseDiff.k, TUTORIAL.ease.k)` for `swingAmp`, `swingSpeed`, `wind`, `sway`, `slide`.
  - When `setTutorialEase(true)` is called at run start (before the first block drops), apply `easedDiff` immediately to `this.diff` and `this.tower.diff`.
  - **Zero phase jump:** when `setTutorialEase(false)` is called when the tutorial ends or is skipped, do NOT mutate `swingSpeed` while a block is hanging (`hookAt` uses `sin(w * t)` which would teleport the hook). Instead, set `pendingDiff = baseDiff` and swap `this.diff = this.pendingDiff; this.tower.diff = this.diff; this.pendingDiff = null` cleanly at the start of the next `spawn()` (or immediately if `!this.block`).
  - Wire `game.run?.setTutorialEase(true)` in `js/tutorial-ui.ts` `maybeStart()` and `game.run?.setTutorialEase(false)` in `js/tutorial-ui.ts` `end()` (keep the edit in `tutorial-ui.ts` strictly 2 lines so merging with ticket 55 is trivial).
- **Difficulty rebalance (`DIFFICULTY` in `js/config.ts`):**
  - `easy`: `lives: 5, perfect: 0.14, good: 0.34, swingAmp: 0.52, swingSpeed: 0.68, wind: 0.40, sway: 0.40, slide: 0.45, score: 0.75`, `meters: { crane: 0.22, wind: 0.22, precision: 0.25, lives: 1 }`.
  - `normal`: keep `lives: 3, perfect: 0.08, good: 0.25, swingAmp: 1, swingSpeed: 1, wind: 1, sway: 1, slide: 1, score: 1` (preserves `tests/core/balance.test.ts` Kosice curve).
  - `hard`: `lives: 3, perfect: 0.055, good: 0.18, swingAmp: 1.32, swingSpeed: 1.28, wind: 1.55, sway: 1.45, slide: 1.50, score: 1.6`, `meters: { crane: 1, wind: 1, precision: 0.95, lives: 0.6 }` (restores Hard challenge after ticket 54).
- **Unit tests (`tests/core/difficulty-balance.test.ts`):**
  - Verify tutorial ease reduces swing amplitude, peak hook speed, wind speed, and tower sway deterministically, and releases cleanly on next spawn without jumping a hanging block.
  - Verify three-tier balance with `playPlot` (`js/core/bot.ts`) over 20-30 seeded runs on Kosice plots:
    - Easy: `average` >= 0.90 on plots 0-2, `sloppy` >= 0.65 on plot 0.
    - Normal: `tests/core/balance.test.ts` passes cleanly.
    - Hard: clearly harder than Normal (`average` completion substantially lower than Normal on plots 1-4, `sloppy` <= 0.10 on plots 2-4, `good` still able to clear early plots and faces a serious challenge on late plots).

**Blocked by:** None

**Type:** balance
**Status:** ready-for-agent

- [ ] `TUTORIAL.ease` in `js/config.ts`, `Run.setTutorialEase` in `js/core/run.ts` (zero phase jump on hang), and 2-line wiring in `js/tutorial-ui.ts`.
- [ ] `DIFFICULTY` rebalanced for Easy (relaxed), Normal (unchanged), Hard (challenging), with updated `meters`.
- [ ] `tests/core/difficulty-balance.test.ts` passes; `tests/core/balance.test.ts` and `tests/core/wind-lean.test.ts` pass; full `npm test` green.
- [ ] `check.mjs all` and `s6-07-tutorial.mjs` PASS; bot completion & star tables across Easy/Normal/Hard x sloppy/average/good x 5 plots recorded in Comments.

## Comments
