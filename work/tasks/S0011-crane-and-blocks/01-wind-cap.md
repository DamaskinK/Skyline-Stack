# 01: Wind capped per plot

**What to build:** In every plot and difficulty, the steady wind never swings the hook so far that a perfect landing becomes luck. Gusts
stay and are visible in the HUD.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** ready-for-agent

- [ ] The cap is computed in the pure core from the swing model (no hand-tuned numbers per plot), with unit tests over all plots, difficulties and weathers
- [ ] A bot test shows that a perfect landing is reachable at the capped wind on every plot
- [ ] Gusts still happen and still show in the HUD; calm weather is unchanged
- [ ] Physics deterministic (same seed, same run)
- [ ] `npm test` green, `check.mjs all` PASS High and Low
