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

## Notes from the 04 and 05 checks (main session)
- Browser soak `--seed 1` fails on the base too (cars on the old sim): High plot 1 about 24 jams, plot 3 about 32 jams, plot 4 about 61 overlaps; Kulturpark car-walker conflicts on the side-street zebra. Moving all cars to the road sim must bring these to zero.
- Juzna one-ways Hlavna and Hollego end in car parks; Cathedral one-ways Bocna and Masiarska end at the pedestrian zone, Hrnciarska and Stara bastova are two-way dead ends.
- Juzna lot at (-150,-170): the aisle is drawn with lane dashes like a street, a hedge row runs across the bays, and at game start only about a third of planned parked cars show (the parked share grows with the tower). Lots should look used from the start.
- The lot at (-150,-170) cannot run car-park life (no exit lane reaches the plot edge; left turn too tight).
- Galeria car-park life waits for S0008 (its lot is the Blender model with cars in the texture). Aupark has no surface lot of its own in OSM (P7/P8 underground); use the nearest surface lot P5 for its car-park life.
