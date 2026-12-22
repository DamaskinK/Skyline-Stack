# S0040 01: the places at Terasa

**Status:** claimed

Reported by the developer from the free camera at Terasa (High), pictures 8 to 11 in `shots/reported/`.

- [x] A. One arm of a junction has one straight crossing, its parts in line on both sides of the median, the stop line parallel to it
- [ ] B. Ground at Galeria: one owner for every patch, the same picture near and far
- [ ] C. Ground at the Magistrat: the light stone square is complete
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
