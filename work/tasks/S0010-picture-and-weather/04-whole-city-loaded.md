# 04: The whole city is loaded for the finale flight

**What to build:** The rest of the district (far city parts, other plots' landmarks) loads in small parts while the player builds, so the
finale flight shows the whole city. Loading never makes a frame stutter.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** ready-for-agent

- [ ] Finale flight recorded as a frame series: no empty or popping areas (looked at)
- [ ] Frame-time record of a full run: no frame over 50 ms from loading
- [ ] Memory after the run reported (High and Low); Low stays phone-cheap
- [ ] `npm test` green, `check.mjs all` PASS High and Low
