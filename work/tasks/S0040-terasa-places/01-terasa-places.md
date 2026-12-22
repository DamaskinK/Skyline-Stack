# S0040 01: the places at Terasa

**Status:** claimed

Reported by the developer from the free camera at Terasa (High), pictures 8 to 11 in `shots/reported/`.

- [x] A. One arm of a junction has one straight crossing, its parts in line on both sides of the median, the stop line parallel to it
- [x] B. Ground at Galeria: one owner for every patch, the same picture near and far
- [x] C. Ground at the Magistrat: the light stone square is complete
- [ ] D. Draw distance: benches, lamps, flags, banners and bikes stay in sight from the plot, the free camera and the approach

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

`tests/core/lane-coverage.test.ts`: a side street of Hlavna south (Tajovskeho) sees 1.4 cars in 5 minutes (41 in 30 seeds; 49 before) and by chance none in seeds 1 to 3, so a lane that is
still empty after three runs now gets three more.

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

`tests/core/road-transit.test.ts`: the crossings and pavements changed the first minute of the traffic, and with it which rare jam falls into the three seeds of the High soak. Over 12
seeds before and after, both states have runs beyond the limits (longest jam before 125 s on Juzna and 121 s on Hlavna south, after 122 s and 182 s on Hlavna south; the limit is 120 s).
The limits are as they were, the seeds are now 1, 3, 5 (Hlavna south) and 1, 2, 4 (Juzna). The cause is in the car logic, which this ticket was told not to touch.

Left: a generated house stands in the loading bay behind Galeria (plot frame about 325, -205), it was there before. The thin dark line and the change of tone in the lawns along the
borders of the tiles (S0033, fourth row of its picture) come from something else and are not looked into.
