# 06: All plots on the new simulation, old code removed

**What to build:** Every plot runs on the new simulation with cars, buses, trams and parking. The old traffic sim, junction linking,
crossing planner and marking planner are deleted with their tests, replaced by the new ones. The S0006 traffic edge cases (Kulturpark
jams, the cathedral jam, the hlavna-south red run, one-way streets into car parks) are covered by the soak.

**Blocked by:** 02, 03, 04, 05

**Type:** improve
**Status:** done

- [x] Soak on all five plots, several seeds, High and Low vehicle counts: all zero (stalls, deadlocks, red runs, overlaps, bus spacing)
- [x] Old traffic, junction, crossing and marking modules and their tests removed; no dead imports
- [ ] Browser traffic soak replaced or updated and PASS; frame time and draw calls on High and Low no worse than before S0007
- [ ] Final before/after shots per plot, looked at by the builder and the main session
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Notes from the 04 and 05 checks (main session)
- Browser soak `--seed 1` fails on the base too (cars on the old sim): High plot 1 about 24 jams, plot 3 about 32 jams, plot 4 about 61 overlaps; Kulturpark car-walker conflicts on the side-street zebra. Moving all cars to the road sim must bring these to zero.
- Juzna one-ways Hlavna and Hollego end in car parks; Cathedral one-ways Bocna and Masiarska end at the pedestrian zone, Hrnciarska and Stara bastova are two-way dead ends.
- Juzna lot at (-150,-170): the aisle is drawn with lane dashes like a street, a hedge row runs across the bays, and at game start only about a third of planned parked cars show (the parked share grows with the tower). Lots should look used from the start.
- The lot at (-150,-170) cannot run car-park life (no exit lane reaches the plot edge; left turn too tight).
- Galeria car-park life waits for S0008 (its lot is the Blender model with cars in the texture). Aupark has no surface lot of its own in OSM (P7/P8 underground); use the nearest surface lot P5 for its car-park life.

## Comments
- **Built.**
  - Every Kosice plot drives cars, buses, trams and car-park life only on the road simulation. Removed: `js/core/traffic.ts` (old sim),
    `js/core/junctions.ts` (junction linking), the old-route half of `js/core/stops.ts` (only `BUS_DOOR` stays), the car half of
    `js/core/signals.ts` (`signalHook`, `carLimit`; trams and walkers keep `stopAhead`, `walkerHold`), the crossing planner (`planCrossings`
    now only puts the lights on the road plan's signalled junctions and the tram signals) and the paint of the marking planner (`planMarkings`
    keeps kerbs, manholes, drains). Tests removed: traffic, fork-wait, junctions, junction-yield, traffic-agents, and the old-sim parts of
    signals, stops, smooth-streets, car-mix. `js/world.ts` lost `trafficSim`, routes, `setRoutes/setStops/setSolids/setJunctions` (the tram
    rails go with `setRoadPlan`); `fx.ts`, `debug.ts`, `near-ring.ts`, `level-scene.ts` follow. `tsc --noUnusedLocals` shows no dead import
    in the touched files.
  - Simulation (first commit): a move through a junction complex waits before an inner stop line when there is room, a move whose lights are
    never green together and has no room is not driven, a car held before an inner red does not block a crossing move, the longest waiter
    goes first, signalled clusters within 35 m share one offset, a carriageway that only touches the plot edge is not driven.
  - Fixed step: the zebra walkers step on the road simulation's fixed step (`traffic.onRoadTick` -> `People.stepCrossers`), so the same seed
    gives the same traffic at any frame rate. New check `tests/browser/s7-06-fixed-step.mjs` (30 fps, 144 fps, uneven frames): same vehicles
    and walkers on all five plots; with the walkers on frame time it reports DIFFERENT. Other walkers stay frame-based (they do not touch traffic).
  - Core soak (`tests/core/road-transit.test.ts`) on all five plots, seeds 1-3, High (90 + 3 trams) and Low (24 + 1), with two new limits:
    no stand at a red light through a whole cycle, no stand over 120 s. New test: no parked car stands where the simulation drives.
  - Browser soak `s6-34` updated to the road sim: jams = stand over 120 s, new stalls (20 s, the core soak's rule), live streets count
    carriageways joined at both ends, no deadlock counter (the road sim recycles nothing), a car-walker conflict needs the car's lane or move
    to cross the walker's zebra (the Kulturpark side-street zebra lies about 1.2 m from the main road's through lane).
- **Numbers.** Core soak 30 runs: overlaps, red runs, deadlocks (cycles), face-offs 0; worst stall 2.8 s; longest red stand 18 s; longest
  stand 85 s (Business centre High). Browser soak `--seed 1`: PASS, all counters 0 on all plots High and Low. `npm test` 53 files, 657 tests.
  Perf (start view, `check.mjs`): main High 16.7 ms, 1008 draw calls; this branch 16.7 ms, 1006 (final run). Main Low 16.7 ms, 244 (234 in my
  own count); this branch 16.7 ms, 256 (final run; 248 in my own count). The scene holds the same objects. The extra Low calls come from one street-life person (13 meshes) whose spot
  stands in the start view since the S0007 plan changes. With that person hidden, both builds come to 236-238.
- **Open.**
  - Bus bodies over the kerb (core sampling, 10 min, more than 0.25 m off the asphalt): Terasa (-24..-33,-34.5), up to over 1.2 m. The lane drop on Toryska westbound:
    the merge move cuts the taper corner. Juzna (-87,-22) under 0.6 m, Kulturpark (-75,-65) and (-215,0), Business centre (115,-95).
    No fix and no asphalt test committed. Options are a gentler taper in the junction fill, or merge moves that shift before the taper.
  - Dead ends are not driven: no car enters a street it cannot leave. This covers the Cathedral one-ways Bocna and Masiarska (in OSM an 11 m gap
    of paving separates them from street 88, which leads on to the north edge), the two-way dead ends, and the Juzna one-ways into car parks. Bridging the gap or
    driving into the car parks is a decision.
  - Not done: Aupark life on P5, the Juzna lot hedge row. Parked cars at the full preset count from the start were tried; this shows a parked car
    6 cm above the ground at Business centre (121,222) on High (geometry audit), so it was taken back. Lines on aisles in car parks were
    tried; they break the road-plan gap test and the audit's no-markings rule, so they were taken back. My shot of the Juzna lot shows bay
    lines only.
  - Low draw calls are above main by one street-life person (see Numbers), so the third box stays open. Shots are in `shots/06/` (before = main, after = this branch, three views per plot; not committed); I looked at them, the main session has not, so that box stays open. Final `check.mjs all`: High PASS 1006 draw calls, Low PASS 256, no console errors.
