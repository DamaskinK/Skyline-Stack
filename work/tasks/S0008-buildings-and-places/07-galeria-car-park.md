# 07: Galeria: a working car park

**What to build:** The surface car park of Galeria belongs to the road plan: white bay lines, aisles with arrows, entrances and exits to the
real streets, trees and lamps on their islands, separate parked cars of different models, and a few cars that drive in, park, stand for a
while and leave. The cars that are part of the mall model go.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done
**Model:** opus (traffic, as in S0007)

- [x] Bays, aisles and entrances come from OSM where it has them; what is filled in is listed in the comments
- [x] No car stands on an aisle or a bay line; moving cars never pass through parked ones, trees or lamps
- [x] Cars are seen to enter and leave within 2 minutes of game time
- [x] Terasa traffic soak clean on High and Low for seeds 1-3, no limit loosened; other plots unchanged
- [x] Shots from the car park, the game camera and above, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**Built.** The Galeria surface car park is the road plan's now (`nearRingSites` in `js/core/landmark-sites.ts`): the `galeria-lot` hull is no longer a landmark
footprint, its ring goes to the plan as a surface car park (OSM has the car park only as a multipolygon, so the ring is filled in from the hull), and the
plan lays asphalt, white bay lines and bays with separate parked cars of the game's car models along the OSM aisles (17322642, 295475595-609, 295475657/658,
1181400374). The model `galerialot.glb` (`scripts/blender/galeria.py --which lot`, rebuilt, 843 -> 384 kB) keeps only what stands on the ground: the ten
planting islands with a tree and a lamp each (lamps moved off the aisles onto the islands), the north grass verges and the sign pylon; its slab, baked stalls
and baked cars are gone. The islands are given to the plan as footprints (`GALERIA_ISLANDS`, same numbers as the script): no bay, car or life path on them.

**Entrance.** The real entrance, OSM 1115967060 (10.2 m) to the Toryska junction at (180.4, -152.1), lay under the mall model's paved walk to the car park,
which also cut Toryska there (two dead street ends). The walk is gone from `galeria.glb` (rebuilt with `--which mall --lods`, nothing else changed) and the
`galeria-plaza` hull stops east of the street (one corner kept so the mall's low SW block, an OSM way without height, stays hidden). The junction, its
zebras and the entrance are the plan's again, and the car park gets life from it: 3 life bays. A car park the caller names may find its life bays up to
45 m from the in hub (`LIFE_R_FAR`, `ParkingOptions.far`), because Galeria is entered at the corner of its aisle grid and the bays within the usual 26 m
gave only one gentle path; every other car park keeps 26 m (life bays of all other plots unchanged, checked).

**Filled in (not in OSM):** the lot ring (the landmark hull), the islands, lamps and trees (from the model). Aisles are two-way in OSM, so no arrows are
painted (open: the ticket text mentions arrows; there is no arrow paint in the game yet).

**Numbers.** New `tests/core/galeria-lot.test.ts` (bays in the ring > 60, no bay corner on an island, an entrance from a junction with >= 3 life bays, life
paths more than 1.1 m from every island). `npm test` 769 green (62 files). Browser probe, plot 0, 120 s of game time from a fresh start: a car stood in its
bay at 22 s and left at 52 s, another left at 24 s, a third took a bay at 46 s and stood in it at 86 s. Soak seeds 1-3, all 5 plots, High and Low: Terasa 0 on
every counter in all 6 runs; the only finding is the older Juzna seed 2 High car-walker-conflict (also on HEAD before 06). Vehicle counters of plots 1-4
are identical to the run before this ticket; two walker totals on plots 1 and 4 differ by one or two walkers. `check.mjs all` High PASS (1102-1114 draw
calls, 10.31 M triangles, 60 fps, audit 0 on all plots; one of three runs hit `flicker shadow ground` 0.22 %), Low PASS but the known `flicker shadow ground`
0.24 % (253 draw calls). Shots (not committed): `shots/07/before-*`, `w1..w3-*`, `after-h13-{game,above-low,lot,ent}`.

**Open:** draw calls on High are about +12..24 over the run before this ticket (more distinct parked car models in view at the start pose). The mall's
roof deck of the parking house keeps its baked cars (it is not the surface car park).
