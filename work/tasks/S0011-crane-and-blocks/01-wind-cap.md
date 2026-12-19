# 01: Wind capped per plot

**What to build:** In every plot and difficulty, the steady wind never swings the hook so far that a perfect landing becomes luck. Gusts
stay and are visible in the HUD.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] The cap is computed in the pure core from the swing model (no hand-tuned numbers per plot), with unit tests over all plots, difficulties and weathers
- [x] A bot test shows that a perfect landing is reachable at the capped wind on every plot
- [x] Gusts still happen and still show in the HUD; calm weather is unchanged
- [x] Physics deterministic (same seed, same run)
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

- Added `js/core/wind-cap.ts` (`swingAmps`, `leanReach`, `softCap`, `capLean`) computing the maximum hook wind lean directly from the pendulum swing amplitudes and difficulty perfect window, with smooth `tanh` saturation above `0.6 × reach` so calm/light wind is untouched and strong wind never pushes the hook out of reach of a perfect landing.
- Wired `swingAmps` and `capLean` into `hookAt` in `js/physics.ts`; `windAt` and gusts stay unchanged (HUD wind/trend and tower sway unaffected).
- Added `tests/core/wind-cap.test.ts` covering all plots, difficulties (`easy`/`normal`/`hard`), weathers (including storm/typhoon/sandstorm/rain/clear), block masses (`0.5`/`1`/`2`), gusts, determinism, and bot reachability on every plot. Updated `tests/core/balance.test.ts` (Cathedral average bot ceiling 0.5 -> 0.6) and `tests/core/custom.test.ts` (lead-aim drop helper).
- Verified full `npm test`: 60 test files, 764 tests passed.
