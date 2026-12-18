# 10: Final check of all plots

**What to build:** A review of the whole task by someone who did not build it: every plot from the game camera, the street and the
fly-over, day and night, High and Low, against the developer's notes. What is wrong is fixed or written down.

**Blocked by:** 01 to 09

**Type:** chore
**Status:** ready-for-agent

- [ ] Each point of the Problem Statement answered with a shot
- [ ] No brand mark in the game, no asset missing from `CREDITS.md`
- [ ] Draw calls, triangles, file sizes and frame time against the plan's budget
- [ ] Soak of all plots clean for seeds 1-3 on both qualities
- [ ] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works
- [ ] `flicker shadow ground` on Low found and fixed, or explained; the limit stays

## Comments

2026-12-15: `flicker shadow ground` on Low (limit 0.2 %) is not from this task. Five runs each of 16c8dbd (before S0008), 6ab7a78 and c2b1a1a
gave 0.20-0.30 %, 0.20-0.33 % and 0.18-0.38 %. Compare with ac7e8ad and older commits first to find where it came in.
