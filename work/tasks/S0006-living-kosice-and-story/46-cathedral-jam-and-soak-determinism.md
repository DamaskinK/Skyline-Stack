# 46: Cathedral jam near (155, -15) and a reproducible soak

**What to build:** Follow-up of 39. Cathedral (plot 4, High) showed a 4-vehicle jam on r8 / r40 near (155, -15) in about 3 of 20 full five-plot soaks, only after plots 0-3 were played in the same page (never in 8 runs of plots 3-4 alone), so some state leaks between plots. Also the soak is not reproducible: the simulation steps by real frames before the audit starts. Make the soak start from a fixed simulation state (fixed step from plot load, seeded), find what leaks between plots, fix the jam. Also: after ticket 40, one red-light run on plot 3 (hlavna-south) High at (216, 195) in 2 of 4 soaks.

**Blocked by:** None (one builder at a time)

**Type:** bugfix
**Status:** ready-for-agent

- [ ] Two full five-plot soaks with the same seed give identical counters.
- [ ] Cathedral High 0 on all counters in 5 full five-plot runs; other plots still 0; `npm test`, `check.mjs all` pass.

## Comments
