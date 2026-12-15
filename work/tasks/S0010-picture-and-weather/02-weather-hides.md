# 02: Fog and blizzard hide the crane and the far city

**What to build:** In fog and in a snowstorm the crane, its jib and the far city fade into the weather, as in real fog. The block on the hook
and the top of the tower stay readable, so the game stays fair.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Shots in fog, snow and storm at floors 0, 8 and 16, looked at: crane and far city fade, the block stays readable
- [x] Clear weather looks the same as before (shots)
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- Crane materials stretch their fog distance (`craneFog` in `js/world.ts`, up to x5 in thick fog, x3.3 in snow/storm); the hook block, the block and the tower are untouched, so they stay readable.
- The "push the fog out to 1.8 km" for real rings now applies only to clear-ish weather (fogFar 200-300 m ramp); rain, snow, storm and fog keep their own range, so the far city fades. Hills and far towers (fog:false) fade by opacity with the same weather value.
- Shots before/after (plot 4, floors 0, 8, 16; clear, fog, snow, storm) in `shots/02/`; clear weather looks the same. Crane and far city fade, the block stays readable.
- `npm test` green (731). `check.mjs all` High PASS (60 fps, 1081 draw calls); Low: only `flicker shadow ground` 0.23 % fails (known, S0008 10), 60 fps, 253 draw calls.
