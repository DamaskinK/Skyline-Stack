# 50: Kulturpark street edges: parked cars, trees along the streets, darker wood

**What to build:** Finding of 32 (`shots/32/kp/compare.png`, `parking-kuk.png`, `kulturpark-f2.png`; satellite `ref/kulturpark-satellite.webp`). Remaining differences of the surroundings after ticket 44:
- Parked cars: the satellite shows continuous rows of parked cars along Kukucinova and Mlynarska (north-west), along the west edge of Vojvodska and the east car park; the game has almost none on these streets (44 noted "no parking row NW along Kukucinova"). Add parked rows where the OSM `parking:lane` tags or the satellite say so (`ParkedCars`, `js/core/placement.ts`).
- Street trees: the satellite has a tree line along Rastislavova (both sides) and Vojvodska; the game has bare verges there.
- The south wood is one bright lime colour with equal crowns; the satellite is dark green with yellow and brown autumn crowns and a denser band north-west of SteelPark. Vary crown size and colour (a few autumn tints), keep the instanced count within budget.
- The blue pool with a wooden deck west of the court has no counterpart in the satellite (there are brown deck squares and two lawn pads); check the OSM tag and drop or relabel it if it is not real.

**Blocked by:** None

**Type:** feature
**Status:** ready-for-agent

- [ ] Compare shot north-up beside the satellite: parked rows, tree lines, mixed wood visible (`shots/50`, local), looked at.
- [ ] Pool checked against OSM, result noted in Comments; audit 0, `npm test`, `check.mjs all` pass (draw calls and Low fps unchanged within 5 %).

## Comments
