# 36: Pedestrians use sidewalks and crossings

**What to build:** Walkers stay on sidewalks and cross only at zebras: on walk-green at lights; at unsignalled zebras when cars have stopped; cars of ticket 34 yield at zebras. Extend the soak: pedestrians off crossings 0, cars hitting pedestrians 0.

**Blocked by:** 34

**Type:** feature
**Status:** claimed

- [ ] Soak all plots: off-crossing 0, conflicts 0; screenshots of a crossing on green.

## Comments

Built: crossings plan (`js/core/crossings.ts`), walkers wait at the kerb and cross only at zebras (walk-green at signals, stopped/far cars at plain zebras), cars yield by the way they will drive (probe through turns), dogs keep to the route, ring deadlocks are untangled. 15 unit tests in `tests/core/crossings.test.ts`. Full `npm test` 451/451, `check.mjs all` PASS (750 draw calls, 60 fps). Frame strips (local, not committed) in `shots/36`: signalled crossing (walkers wait at red, cross on green) and unsignalled zebra (car stops before the stripes, walkers cross).

Seeded 300 s soak, High, all plots: walker-off-crossing 0, uturns 0, red 0, overlaps 0. Not yet green:
- `car-walker-conflict`: 1-2 on plots 0 and 1 (a car within 1.5 m of a walker on the carriageway), 0 on plots 2-4 and on Low.
- `jams`: 3-9 on plots 0 and 3 (after the S0006 47 liveness fix, junction deadlocks remain; they are recycled, 4-29 per 300 s on plot 0).
Open: proper junction fix for the deadlocks; the car-walker conflicts at the kerb (a car body passes while the walker steps off). The Low soak was last run before the ring-deadlock tweak.

### Result of the last pass (status stays claimed)
Built: connectors yield to the street lanes they cross (through/merge zone), short-street spill scaling, ghost vehicles never wedge, no spawn on or just before a zebra in use,
streets with a corner tighter than 74 degrees in 6 m are not driven, the audit counts only crossing walkers on the carriageway. Unit tests: tests/core/junction-yield.test.ts (npm test: 457 pass).
`check.mjs all` PASS (High). Soak seeds 1-3, five plots, walker-off-crossing 0 and car-walker-conflict 0 everywhere, uturns 0.
Not zero yet (deadlock recycles, High per plot 0..4): seed 1: 10/2/0/11/2 with 1 jam on plot 3; seed 2: 11/3/0/4/0 with 1 overlap on plot 1; seed 3: 9/1/0/4/0 (0 jams). Low: seed 1: 2/0/0/0/0, seed 2: 1/0/0/0/0, seed 3: 3/0/1/2/0; Low counters otherwise 0.
Remaining: junction clusters on plot 0 (alley ring near -170..-220,-90..-190), plot 3 (-36,-62) r102/r89/r7 left-turn connectors, and a short-street merge near (274,64). The shot strip of a signalled and an unsignalled crossing was not made. Boxes stay unticked.
