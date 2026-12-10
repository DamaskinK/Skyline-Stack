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
