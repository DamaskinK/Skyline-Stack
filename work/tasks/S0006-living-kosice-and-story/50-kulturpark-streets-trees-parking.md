# 50: Kulturpark street edges: parked cars, trees along the streets, darker wood

**What to build:** Finding of 32 (`shots/32/kp/compare.png`, `parking-kuk.png`, `kulturpark-f2.png`; satellite `ref/kulturpark-satellite.webp`). Remaining differences of the surroundings after ticket 44:
- Parked cars: the satellite shows continuous rows of parked cars along Kukucinova and Mlynarska (north-west), along the west edge of Vojvodska and the east car park; the game has almost none on these streets (44 noted "no parking row NW along Kukucinova"). Add parked rows where the OSM `parking:lane` tags or the satellite say so (`ParkedCars`, `js/core/placement.ts`).
- Street trees: the satellite has a tree line along Rastislavova (both sides) and Vojvodska; the game has bare verges there.
- The south wood is one bright lime colour with equal crowns; the satellite is dark green with yellow and brown autumn crowns and a denser band north-west of SteelPark. Vary crown size and colour (a few autumn tints), keep the instanced count within budget.
- The blue pool with a wooden deck west of the court has no counterpart in the satellite (there are brown deck squares and two lawn pads); check the OSM tag and drop or relabel it if it is not real.

**Blocked by:** None

**Type:** feature
**Status:** done

- [x] Compare shot north-up beside the satellite: parked rows, tree lines, mixed wood visible (`shots/50`, local), looked at.
- [x] Pool checked against OSM, result noted in Comments; audit 0, `npm test`, `check.mjs all` pass (draw calls and Low fps unchanged within 5 %).

## Comments

### 2026-12-12, skyline-builder
- **Pool OSM finding:** The polygon west of the court in `assets/levels/kosice/plots/kulturpark.json` (`water[2]`, city `(-150.8, 749.8)`..`(-142.9, 748.3)`) was OSM way `631950338` tagged `{"amenity":"fountain","drinking_water":"no","fountain":"decorative","lit":"yes","natural":"water"}`. On the satellite (`ref/kulturpark-satellite.webp`) it is a flush ground-level decorative dry/mist fountain on the concrete promenade beside stage `Romeo` (`way 864668042`, brown timber deck), with grass pad `way 556311171` (`landuse=grass`) immediately north of them — not a raised-rim blue pool. Dropped `water[2]` from `kulturpark.json`, filtered small `water` inside `paved` squares in `trimNetwork` (`js/core/placement.ts`), and carved `way 556311171` out of `KULTURPARK_PAVED[1]` (`js/core/landmark-sites.ts`) so the green lawn pad and brown deck show cleanly without the blue pool.
- **What changed:**
  - **Parked cars (`js/core/placement.ts`, `js/fx.ts`):** Added `planLotCars` to handle wide car parks (`>= 10.5 m`, both outer rows), single-row perpendicular/echelon/parallel street-side strips (`3.6..10.5 m`, e.g. Kukucinova `pk[5]`/`pk[28]`, east strips `pk[53..55]`/`pk[62]`, Mlynarska `pk[8]`/`pk[9]`/`pk[36..38]`/`pk[61]`), and narrow parallel strips (`1.9..3.6 m`, e.g. Vojvodska `pk[63]`) with `lotMargin` / corner containment so cars stay inside bays/kerbs and clear of carriageways, footways, fences, and `site.paved`. Raised `MAX_LIFE.high.parked` (`70 -> 560`) and `medium.parked` (`46 -> 260`) in `js/fx.ts` (leaving `low.parked = 24` untouched) so outer rows up to ~196 m show at story progress 2. Kulturpark plan counts: `491` parked cars (`351` lot, `140` street).
  - **Street trees & wood crowns (`js/core/placement.ts`, `js/core/landmark-sites.ts`, `js/vegetation.ts`):** Added `planStreetTrees` placing avenue tree lines (`10.5 m` spacing, clear of roads/footways/bike lanes/stops/signs/cars) along both sides of Rastislavova and Vojvodska; expanded `KULTURPARK_WOODS` with a denser NW/west band around SteelPark (`step = 4.4`) and narrow Rastislavova/Vojvodska verge strips (`2*area/perim < 15`, avenue-only); darkened `GREENS` and split `TINTS` per variant (`0`: dark forest green, `1`: mid olive green, `2`: olive/golden-yellow/russet-brown autumn) with wider crown scale (`0.68..1.83` in woods) at 0 extra draw calls. Kulturpark plan counts: `917` trees (`476` inside `KULTURPARK_WOODS`).
  - **Tests:** Added unit tests in `tests/core/kulturpark.test.ts` and `tests/core/placement.test.ts`.
- **Verification:**
  - `npm test` (`tsc --noEmit && vitest run`): `51` files, `558/558` tests pass.
  - `node tests/browser/check.mjs all --app http://localhost:8021` (High): `RESULT PASS`, 0 audit/geometry findings across all 5 plots (`0..4`), depth flicker max `0.95%` (shadow `0.15%`), `60 fps` (`p50 16.7 ms · p90 16.7 ms`), `988` draw calls, `9300751` triangles, 0 console errors.
  - `node tests/browser/check.mjs all --app http://localhost:8021 --quality low` (Low): `RESULT PASS`, 0 audit/geometry findings across all 5 plots (`0..4`), depth flicker max `1.00%` (shadow `0.07%`), `60 fps` (`p50 16.7 ms · p90 16.7 ms`), `238` draw calls (unchanged vs 238 baseline), `1535523` triangles, 0 console errors.
- **Shots** (`work/tasks/S0006-living-kosice-and-story/shots/50/`, local, not committed): `compare.png`, `top.png`, `parking-kuk.png`, `woods-court.png`, `east-park.png`, `pool-fixed.png`, `cam0.png`, `kulturpark-f10.png` (all inspected visually).
