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
- **Second round (main session review).**
  - Traffic from the first frame: the road simulation spreads the count over its lanes on its first step, and `js/world.ts` runs it `WARM_S` (60 s)
    at plot load. In-plot cars, High at game start (count 27, cars of 24 non-bus slots in the 250 m square), t0 / t30 / t120: Terasa 17/15/15,
    Juzna 13/15/12, Kulturpark 19/12/16, Business centre 17/10/11, Cathedral 4/4/7. The old game had 18, 16, 23, 23, 18 at t0. About 75-80 % of the old density;
    Cathedral is low because its in-plot net is small and the dead ends are not driven. Core test: t0 at least 0.75 of the steady count.
  - Juzna bike lanes and the zebras beside Aupark: OSM has none. No cycleway tag on Namestie osloboditelov (ways 134924304, 148079466, 213910631,
    364700777, 467414012, 470714670, 932301269) or Juzna trieda (148079461, 298761204, 298761891, 470714666, 470714668), no highway=cycleway, no
    sidewalk:*:bicycle. No crossing node by the Aupark stop: the nearest are 635082077 (unmarked, about 60 m), 1482497540 (traffic_signals),
    1482497561 (crossing=traffic_signals) and the signal crossings of the junction 60 m west. The old game invented them. Left out.
  - Buses on the asphalt: junction-fill tapers run at least 1:8 (`TAPER_RATE`), so the Toryska lane drop keeps the bus on the road. New core test
    (bus bodies, 10 min): Terasa within 0.25 m. Held where they are now: Juzna 0.66 m (-87,-22, the S-curve from the Sturova bus lane),
    Kulturpark 0.74 m (-130,227) and 0.34 m (-75,-65), Business centre 0.5 m (114,-93).
  - A bus move shares a stretch with every move of its junction within 3.2 m (`W_CONFLICT_BUS`): the browser soak found an articulated bus and a car
    side by side on the Juzna S-curve, 2.8 m apart. Test added.
  - Car parks full from the start (`lifeCount('parked')` is the full preset count). A bay that no drawn car park holds whole gets its own asphalt,
    so the Business centre car at (121,222) stands on asphalt (the audit was right: the bay stuck out of the thin street-side strip).
  - Aisles in a surface car park are not streets: no kerb, no paint (test). No hedge lump on a drawn car park or in a bay (test). The Juzna hedge
    stood on P5 (an OSM grass sliver, way 1363527182, drawn across the lot). Terasa and Cathedral had hedge lumps in aisle stalls too.
  - Checks: `npm test` 53 files, 682 tests. `check.mjs all` PASS High (1006 draw calls) and Low (265), no console errors. Browser soak `--seed 1` PASS,
    all counters 0. `s7-06-fixed-step` PASS. Shots `shots/06/after-t0-*` and `after-t60-*` (life 0) were looked at. Business centre view 1 is a roof close-up.
- **Third round (empty streets).**
  - Moving cars no longer grow with the district: the preset count drives from game start (High 90, Medium 56, Low 24; before: 27, 17, 7). The Kulturpark
    cap of 30 (`TRAFFIC_CAP`, S0006 34, for the old simulation) is gone, because the core soak runs Kulturpark with the full High fleet.
  - Cars per direction on multi-lane streets of 100 m or more (core, 5 min after warm-up, metres per car): High: Terasa 63, Juzna 46, Kulturpark 94,
    Business centre 60, Cathedral 10. Medium: 78-146. Low: 190-305. In-plot cars at t0 / t30 / t120 (High, browser): Terasa 49/52/51, Juzna 44/50/61,
    Kulturpark 52/48/52, Business centre 48/42/53, Cathedral 19/22/23. Sim cost at 90: 0.07 ms a step (at 200: 0.15).
  - Not built, report to the main session: (a) Lanes never reached. Lanes gained past a junction (two lanes in, three out) are fed by no move.
    Turns feed only one lane. Some streets leave a junction complex at a node no inner stretch reaches. Others start out of a dead end (only a U-turn
    reaches them), and on a few the turn is too tight for `drivable`. Examples: Juzna Bottova, the Palarikova loop, the third lane of Namestie
    osloboditelov; Business centre Stura and Kuzmanyho. I fed them three ways: the left lane into a gained lane, a neighbour lane's moves into an unfed lane,
    and a direct move across the complex. Buses had to be kept off these moves (they overlapped at Kulturpark). Every variant pushed Terasa or
    Business centre over the 120 s stand limit of the core soak at 90 cars. (b) More cars: at 104 to 200 cars, Business centre stands reach
    130-255 s on every seed. The Kukucinova / Moyzesova queue into the southbound corridor saturates at the L13/L14 complex, and a Terasa left turn
    (lane at 190,-117) starves under heavier oncoming traffic. Both need more network capacity (signal timing, permissive left turns, that corridor)
    before the count can rise or every lane can be fed.
  - Checks: `npm test` 682 green; browser soak `--seed 1` PASS (all 0, Kulturpark now at 90); `check.mjs all` PASS High (1024 draw calls, 16.7 ms)
    and Low (268), no console errors. Shots `shots/06/after3-t0-*`, `after3-t60-*` (game start)
    looked at: several cars on Juzna trieda, Terasa and Kulturpark main streets at t0; Cathedral views show only parked cars (its driven streets are few).
- **Open.**
  - Aupark life on P5: not built, because it needs a decision. P5 is OSM way 50000955 (juzna.json parking 5, at (214,-45)). It has no aisle and no access
    way. It lies inside the one-way Palarikova loop (carriageway 16), and its stalls open straight onto that street. The car-park life needs a way
    that ends in the lot. Option 1: add an invented driveway in `scripts/build-osm-level.mjs`. Option 2: a new life mode, where cars enter and back out of a stall straight from a street lane (the sim would need a gap check).
  - Dead-end streets get no parked cars beyond what the kerb bays already give.
  - Low draw calls: 265 against 244 on main. Full car parks add parked-car LOD meshes, and one street-life person adds more (see Numbers).
  - Dead ends are not driven: no car enters a street it cannot leave. This covers the Cathedral one-ways Bocna and Masiarska (in OSM an 11 m gap
    of paving separates them from street 88, which leads on to the north edge), the two-way dead ends, and the Juzna one-ways into car parks. Bridging the gap or
    driving into the car parks is a decision.
  - The third box stays open: Low draw calls are above main. So does the shots box: the main session has not looked at the shots yet.
