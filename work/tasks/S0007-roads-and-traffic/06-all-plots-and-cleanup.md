# 06: All plots on the new simulation, old code removed

**What to build:** Every plot runs on the new simulation with cars, buses, trams and parking. The old traffic sim, junction linking,
crossing planner and marking planner are deleted with their tests, replaced by the new ones. The S0006 traffic edge cases (Kulturpark
jams, the cathedral jam, the hlavna-south red run, one-way streets into car parks) are covered by the soak.

**Blocked by:** 02, 03, 04, 05

**Type:** improve
**Status:** ready-for-agent

- [ ] Soak on all five plots, several seeds, High and Low vehicle counts: all zero (stalls, deadlocks, red runs, overlaps, bus spacing)
- [ ] Old traffic, junction, crossing and marking modules and their tests removed; no dead imports
- [ ] Browser traffic soak replaced or updated and PASS; frame time and draw calls on High and Low no worse than before S0007
- [ ] Final before/after shots per plot, looked at by the builder and the main session
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors
