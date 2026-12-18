# 04: Clouds drift calmly

**What to build:** The clouds move slowly in the wind's direction and never swing back and forth or jump, also when the wind changes and in
snow, rain and storm. The sky layer's offset is added up over time and eased toward the new wind, instead of `wind * time`; the 3D clouds
fade before they wrap round, so none pops to the other side. Speed as seen from the ground looks like real clouds: slow, a little faster in a storm.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** done

- [x] Test: with any wind change, the sky offset moves by at most a set small amount per second, never backward against the eased wind
- [x] No 3D cloud is seen to appear or vanish at full size (fade at the wrap)
- [x] A recording (frame series every 0.5 s over 60 s) in clear, snow and storm with gusts, looked at: no jumps, no loop
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**Cause.** The sky shader moved the clouds by `wind * time * 0.004` with `time` = seconds since start, so any change of the wind (gust, turn, weather) shifted the whole sky by change x elapsed time x 0.004 at once; the 3D clouds moved with the raw wind and wrapped at +-230 m at full size. Also found: since S0006 13 the call `o3.updateMatrix()` in the 3D cloud loop sat inside a trailing comment, so the puffs never got their own matrix (they were drawn at a stale one and were not seen as clouds). Restored, so the 3D clouds now show (dark ones in a storm, few in clear weather).

**Built.** js/core/cloud-drift.ts (pure): an eased wind (time constant 6 s, change capped at 0.5 wind units per second, wind capped at 6), the sky offset as a sum over time (`offset += rate * dt`, calm rate 0.012/0.004 uv/s as before, plus 0.0012 per wind unit, whole rate capped at 0.022), the 3D cloud velocity (own 0.33..0.77 m/s plus at most 1.8 m/s of wind), and `edgeFade`: a cloud shrinks to nothing over the last 50 m before the wrap line, so it wraps while invisible. js/world.ts feeds the sky shader a `drift` uniform instead of `wind` and `time`, and moves and fades the 3D clouds with these functions. Speed is slower than before in all weather (old sky rate was 4x per wind unit; old 3D clouds 0.6-1.4 m/s plus 0.25 x wind).

**Tested.** tests/core/cloud-drift.test.ts (8 tests): the offset moves at most the cap per second through steps, reversals and a storm gust; it is a sum over time with no jump at a wind change; the eased wind slews at most 0.5/s and never overshoots; the offset never runs backward when the wind turns round; calm and storm rates are close (storm under 2x calm); same result at 30 and 120 fps; fade is 1 inside, 0 at the wrap line, smooth in between. Browser: tests/browser/s13-04-clouds.mjs plays Terasa and feeds the game its own wind (gusts, turns, hard flips every 10-15 s, raw wind up to 13.5) for 60 s each in clear, snow and storm, one frame of the sky every 0.5 s (shots/04/high-<weather>/, 120 frames each, looked at: the sky stays the same shape, features move a little, no jump, no loop) and per-frame numbers: sky rate max 0.015 / 0.016 / 0.017 uv/s, its change at most 0.0006 uv/s per s, eased wind change at most 0.5 per s, 3D clouds at most 1.2 m/s, 0 / 3 / 4 wraps all at size 0.000, no cloud size step over 0.06 in a frame. `npm test`: 738 pass; `check.mjs all` PASS on High and on Low (this run).
- Not done: Low quality in the cloud script (the shared checks ran on Low); a 3D cloud still appears or vanishes when the cloud cover of the weather changes (by design, scaled smoothly over a few seconds).
