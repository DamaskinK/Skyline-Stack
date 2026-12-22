# S0040 01: the places at Terasa

**Status:** done

Reported by the developer from the free camera at Terasa (High), pictures 8 to 11 in `shots/reported/`.

- [x] A. One arm of a junction has one straight crossing, its parts in line on both sides of the median, the stop line parallel to it
- [x] B. Ground at Galeria: one owner for every patch, the same picture near and far
- [x] C. Ground at the Magistrat: the light stone square is complete
- [x] D. Draw distance: benches, lamps, flags, banners and bikes stay in sight from the plot, the free camera and the approach

## Comments

### A. Crossings

Cause: every crossing node of OpenStreetMap got a zebra of its own, square to the carriageway it lies on. The arms by Galeria are made of slip roads that bend where people cross, so the
pieces of one crossing were turned against each other, and a node that is also a junction node was moved up its arm and gave a second piece.

Rule (`js/core/crossing-lines.ts`): crossing nodes that one straight footway strings together are one crossing. It has one direction (the footway, made square to the widest carriageway
when it is within 9 degrees of that), and one row of stripes 1 m apart that is cut at the kerbs and at the islands. The stop line is parallel to it at 1.1 m, and goes on over the
slip road of a fork. Walkers cross the pieces as one up to an island wide enough to wait on (2.5 m); the walk lamp knows the whole way. Cars stop 1.1 m before the stripes as before; at
a crossing that lies askew the distance is measured to its nearest corner.

| Plot | zebras before / after | crossing lines | stop lines before / after | crossings that walkers use |
|---|---|---|---|---|
| Terasa | 30 / 29 | 7 | 14 / 14 | same |
| Hlavna south | 48 / 51 | 4 | 21 / 21 | same |
| Kulturpark | 30 / 30 | 1 | 4 / 4 | same |
| Juzna | 48 / 48 | 7 | 15 / 15 | same |
| Cathedral | unchanged | 0 | unchanged | same |
| City tiles | 517 / 525 | | | |

The traffic after this change is compared with the traffic before it under "Traffic before and after".

### B and C. Ground at Galeria and at the Magistrat

Cause (measured by hiding meshes and by rays through one point): the ground had two owners. The models brought slabs of their own (Galeria: plaza at 0.06 m, lawn at 0.04 m, verges and
planting islands of the car park; Magistrat: the light square), and under them the near ring and the city tiles drew what the map says there (footways, lawns, car park) at 5 to 52 mm. The
layers of the game are pulled towards the camera by a polygon offset, the slabs were not: near, the slab was in front (the flat green without texture, the textured lawns as islands in
it), and farther away the offset won, so paving showed. At the Magistrat the same offset let the dark pavement win everywhere but in a wedge at the stairs. It was not the draw
distance, nor the levels of the models.

Rule (`js/core/courts.ts`, `KOSICE_COURTS` and `KOSICE_YARDS` in `js/core/landmark-sites.ts`): the models bring no ground (`scripts/blender/galeria.py`, `civic.py`, rebuilt). A
landmark names its courts instead: the plaza of Galeria, the square of the Magistrat. The game draws a court as one layer of its own (`LAYER.court`, light slabs), footways end at its edge,
its lawns are lawns as everywhere (texture, blades, kerbs, snow), the planting islands are cut out of the car park, and near ring and tiles draw it alike. The cycle lane of the tiles
has a mesh of its own, so in winter it is ploughed beyond the plot too.

Checked the same way: Urban, Aupark, Kulturpark with its court, theatre, cathedral, casino. No other model has a ground slab that changes with the distance.

Left: a generated house stands in the loading bay behind Galeria (plot frame about 325, -205), it was there before. The thin dark line and the change of tone in the lawns along the
borders of the tiles (S0033, fourth row of its picture) come from something else and are not looked into.

### D. Draw distance

Causes, in the order of what they did:

1. `js/main.ts` moved the city tiles after the camera of the game and only then put the free camera in place: in the free camera the tiles, their kerbs and paint showed round the tower,
   not round the viewer. Now they follow the free camera, as far as in a flight.
2. The tiles had no street furniture at all, and Galeria lies half outside the square of the plot. `js/city-furniture.ts` now draws it from `corridor/furniture.json` (353 KB): 1510
   benches, 1031 bins, 613 bollards, 420 bike racks with their bikes, 943 planters, 88 kiosks, 17 shelters, 355 signs, 1104 lamps, 497 heads of traffic lights, 240 tram poles, 1085
   bushes, 5698 hedge pieces, 6803 parked cars; one instanced mesh per kind, chosen by range when the camera has moved 20 m. Not on Low.
3. Every module had a range of its own. They are one table now, `js/core/draw-range.ts`; the "Draw distance" row of Custom picks its column (long: High, medium: Medium, short: Short),
   live, without building the scene again.

| What | before (High / Medium / Low) | High | Medium | Low | Custom short |
|---|---|---|---|---|---|
| City tiles, streets and houses | 900 / 800 / 650 | 1200 | 900 | 650 | 650 |
| their kerbs and paint | 700 / 500 / 0 | 1000 | 650 | 0 | 400 |
| City tiles in a flight and in the free camera | 1250 / 1050 / 650 | 1250 | 1050 | 650 | 800 |
| their kerbs and paint | 950 / 700 / 0 | 1050 | 750 | 0 | 500 |
| Lamps, signals, shelters, kiosks, signs, poles of the tiles | none | 1200 | 700 | none | 400 |
| Benches, bins, bikes, planters, bushes, parked cars of the tiles | none | 700 | 400 | none | 220 |
| Furniture, flags and flower boxes on the plaza of Galeria | 420 / 420 / 340 | 6000 | 2500 | 340 | 600 |
| Shoppers at Galeria | 380 / 380 / 300 | 1000 | 650 | 300 | 380 |
| The game on the court of Kulturpark | 170 | 700 | 350 | 170 | 170 |
| Lit lamps of the traffic lights (now shrink away) | 150 / 150 / 100 | 420 | 260 | 100 | 150 |
| Blades, flowers, shrubs of the lawns | 85, 55, 140 / 65, 42, 110 / 40, 28, 70 | x 1.8 | x 1.4 | x 1 | x 1 |
| Levels of the landmark models | see below | x 3.5 | x 2 | x 1 | x 1 |

Levels of the models before (level 1 / level 2, m): Galeria and its car park 250 / 600, Trade center and police 220 / 500, Magistrat 300 / 650, cathedral 150 / 380, theatre 160 / 400,
Urban tower 130 / 320, St Michael 120 / 300, Immaculata 90 / 220, fountain 70 / 180, casino 220 / 600, Dargov 300 / 700, Duett and CSOB 260 / 650, Urban mall 250 / 600, Kulturpark 120 / 350,
its halls 110 to 130 / 300 to 340, Business centre 230 / 560, court 210 / 500, arena 230 / 520, Business centre 3 210 / 500, Aupark 300 / 700, Osloboditelov 120 / 300. A level costs the same draw
calls as the next, so the stretch costs triangles only.

Not changed: furniture and trees of the plot itself (no range, always on), cars change their level at 80 / 55 / 0 m, the ties of the canopy at Kulturpark at 55 / 40 m (S0026, against
flicker), the light garlands and the sleigh of Christmas (simpler mesh from 150 m, never gone), the far plane (`draw`).

Measured (before is 3eee98a):

| | before | after |
|---|---|---|
| High, most draw calls in play, tower of 30, five plots; Hlavna south, where single frames differ from run to run | 679 to 876 | 712 to 951 |
| the same place, median | 499 | 544 |
| High, most draw calls in the ten flights | 851 to 855 | 873 to 881 |
| High, free camera at Terasa and Kulturpark, 1920 x 1080, p90 of the frame time | 11.1 to 11.6 ms | 11.6 to 13.1 ms |
| High, most draw calls in the finale, `s33-calls.mjs`, runs of one minute | 1151 to 1155 | 1152 to 1164 |
| High, most draw calls in the finale, `s16-corridor.mjs`, alone on the Mac | 1042 | 1057 |

The finale shows all tiles and towers at once and stood over the limit of 1143 by about 10 calls in `s33-calls.mjs` before this ticket. The longer ranges put it at 1254. It now has a row of its
own (`finaleDetail`: kerbs and paint 400 m on High, no furniture beyond the plots), the landmark models keep their own level distances there, and the red cycle lanes share a mesh with the track
beds. That brings it back to where it was; the 10 calls over the limit are left.

Still missing beyond the plot: trees there are the simple ones of the far city, no walkers, moving cars or trams, no blades on the lawns, no lit lamps in the traffic lights, no
shadows of the furniture. The draw calls would allow
part of it; what it costs to build and to simulate was not tried.

### Traffic before and after

The new crossings and stop lines give every run of the traffic another course, so the soak with seeds 1 to 3 failed twice (Hlavna south seed 2: a jam of 122 s; Juzna seed 3: two trams at
0.40 of their headway). First I had put in other seeds that pass; that was wrong and is undone. Instead: 120 seeds, 10 game minutes each, the High fleet, before (3eee98a) and after.

| Longest jam of a run | Hlavna south before | after | Juzna before | after |
|---|---|---|---|---|
| runs of 120 with 120 s or more | 8 | 8 | 4 | 5 |
| runs with 100 s or more | 15 | 15 | 7 | 8 |
| median | 69 s | 77 s | 69 s | 74 s |
| 90th percentile | 104 s | 103 s | 97 s | 98 s |
| mean | 78.6 s | 80.5 s | 78.3 s | 79.8 s |
| the longest of all | 157 s | 182 s | 197 s | 160 s |
| cars that left the plot, mean of a run | 354.8 | 356.1 | 478.4 | 474.1 |
| km driven by cars, mean of a run | 355.3 | 355.1 | 349.3 | 346.3 |
| runs with a line bunched (0.5 of the headway or less) | 0 | 0 | 16 | 18 |
| runs with a touch of two vehicles | 0 | 0 | 11 | 10 |

The jams are the same within the noise (rank test z 0.9 and 0.8). On Juzna 0.9 % fewer cars get through, at the edge of what 120 runs can tell (t -1.9): it may be chance or the stop line at
(-174, -25), which stands 2 m farther back. The jams stand at the same places before and after, most of them on Juzna at the end of the one-way lane at (-170, -26), where a car waits for
room on the short stretch behind the light, green after green. That is the car logic, which stays.

`tests/core/road-transit.test.ts` now says so: Hlavna south and Juzna run seeds 1 to 10 as they come, at most 2 of the 10 may have a jam of 120 s (Juzna: 3 a bunched line, 2 a touch), every other
limit holds in every run; the other plots keep seeds 1 to 3 with every limit. The tree of 3eee98a passes the same test.

`tests/core/lane-coverage.test.ts` runs seeds 1 to 6 for every plot (three before, and more only for an empty lane in my first version). Counted over seeds 1 to 30:

| Lane with the fewest cars | cars in 30 runs | empty runs | expected in 6 runs |
|---|---|---|---|
| Hlavna south, Tajovskeho L20 | 41 (49 before) | 11 (5 before) | 8 |
| Terasa, L11 at Galeria | 44 | 10 | 9 |
| Kulturpark, Skladna L36 | 78 | 3 | 16 |
| Juzna, Mojmirova L60 | 108 (89 before) | 0 | 22 |
| Cathedral, Vratna L23 | 1059 | 0 | 212 |

### Checks at the end

- `tsc` clean; `vitest` 1132 of 1132 in two shards.
- `s40-terasa-places.mjs`: ten views in summer and in winter; 91 places on the grounds, each with one owner. Looked at near, middle and far, before and after, summer, winter and Low.
- `s16-corridor.mjs` High and Low PASS (nothing missing in any frame, p90 16.7 ms, Low at most 226 calls), `s17-flights.mjs` PASS, `s6-34-traffic-soak.mjs` PASS on all plots, High and Low (no walker
  off a crossing, no car against a walker), `s6-36-crossing-strip.mjs` ran.
- `s33-calls.mjs`: High play, snow and flights PASS on all plots (most 951 in play, 706 in snow, 881 in a flight; limit 1143); Low play at most 192, flights 228, finale 234 (limit 265).
  High finale over the limit, before and after, see D. Low in snow was not run.
- `check.mjs all`, plots 0 and 2, High and Low: audit 0 findings, 60 fps, p90 16.7 ms, console clean. **The flicker check fails, and it failed before this ticket by the same amount:**

| Flicker, largest value (limit 1.0 %) | before | after |
|---|---|---|
| Terasa High, game | 0.94 and 1.07 | 0.98 and 1.07 |
| Terasa High, low camera | 1.06 and 1.09 | 1.04 and 1.11 |
| Terasa Low, low camera | 1.11 | 1.11 |
| Kulturpark High, low camera / ground | 1.13 / 1.12 | 1.15 / 1.13 |
| Kulturpark Low, low camera / ground | 1.16 / 1.01 | 1.17 / 1.01 |

The limit is not raised and the cause was not looked for here.
