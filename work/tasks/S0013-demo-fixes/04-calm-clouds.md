# 04: Clouds drift calmly

**What to build:** The clouds move slowly in the wind's direction and never swing back and forth or jump, also when the wind changes and in
snow, rain and storm. The sky layer's offset is added up over time and eased toward the new wind, instead of `wind * time`; the 3D clouds
fade before they wrap round, so none pops to the other side. Speed as seen from the ground looks like real clouds: slow, a little faster in a storm.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** ready-for-agent

- [ ] Test: with any wind change, the sky offset moves by at most a set small amount per second, never backward against the eased wind
- [ ] No 3D cloud is seen to appear or vanish at full size (fade at the wrap)
- [ ] A recording (frame series every 0.5 s over 60 s) in clear, snow and storm with gusts, looked at: no jumps, no loop
- [ ] `npm test` green, `check.mjs all` PASS High and Low
