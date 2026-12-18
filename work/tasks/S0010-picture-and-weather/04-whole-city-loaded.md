# 04: The whole city is loaded for the finale flight

**What to build:** The rest of the district (far city parts, other plots' landmarks) loads in small parts while the player builds, so the
finale flight shows the whole city. Loading never makes a frame stutter.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Finale flight recorded as a frame series: no empty or popping areas (looked at)
- [x] Frame-time record of a full run: no frame over 50 ms from loading
- [x] Memory after the run reported (High and Low); Low stays phone-cheap
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- No code change. The finale flight was recorded on the S0010 tip (Cathedral run cut to 6 floors, four earlier plots counted, 80 s flight, 12 shots per quality in `shots/04/before` (High) and `shots/04/low`): the whole district is drawn along the entire path (middle and far ring, all landmarks, the finished towers of the other plots as far towers); no empty and no popping areas were seen.
- Frame times of the whole run incl. the flight (about 5300 frames): High max 33.3 ms, p99 16.8 ms, 0 frames over 50 ms; Low max 16.8 ms, 0 over 50 ms. JS heap after the run: High 287 MB, Low 238 MB (GPU memory not measured). Draw calls at the end: High 1193, Low 221.
- Open question for the developer: the other plots' surroundings are the far ring (blocky, lower detail, flat far towers), not full near rings. Loading a detailed near ring per plot in idle time would be a new, heavy feature (extract per plot, build in parts under 50 ms, memory); I did not start it. Say if you want it.
- `npm test` and `check.mjs` ran on the 01 commit (no code changed since).
