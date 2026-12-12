# 49: Kulturpark roofs and colours from the satellite (ARCUS, barracks, halls)

**What to build:** Finding of 32 (`shots/32/kp/compare.png` next to `ref/kulturpark-satellite.webp`; `shots/32/kp/south-top.png`). The layout matches the satellite, the roofs do not:
- ARCUS (long school building south of Skladna, satellite: stepped green metal roofs): it is in the OSM data (building at plot (-41, 149), 2 209 m2, 5 levels; ticket 44 wrongly said "no OSM building") but the game draws a flat grey slab. Give it green pitched / stepped roofs; its wings can be traced from the satellite (about 100 x 35 m, three steps to the south-east).
- THE GREAT block north of Skladna (plot (-40, 102), 1 646 m2): flat tan roof with roof boxes, as the satellite.
- Main barracks block (middle of the park, about 60 x 45 m): flat grey in the game, tan / beige in the satellite; the long halls north of it (Kulturpark hall, SteelPark, LitPark) are dark blue-grey in the satellite, near black in the game.
- Red roofs on the west side of Rastislavova already match.
Use the existing per-building trim hook (`buildingTrims` in `js/core/landmark-sites.ts`, `js/near-ring.ts`) or the roof builders; no new external assets (any model: modeler, CC0 or own, noted in `CREDITS.md`). Keep Low within the draw-call budget.

**Blocked by:** None

**Type:** feature
**Status:** done

- [x] Top-down shot beside the satellite: ARCUS green, barracks block tan, halls dark blue-grey (`shots/49`, local), looked at.
- [x] Street-level shot of ARCUS from Skladna; `placementAudit` 0, `npm test`, `check.mjs all` (High and Low) pass.

## Comments

### 2026-12-12, skyline-builder
- **What changed:**
  - Added `wingsFromBoxes` in `js/core/roof-wings.ts` (explicit rectangular wing decomposition with automatic `inner` edge detection against the footprint and adjacent wings).
  - Added `RoofOverride` / `KULTURPARK_ROOFS` / `buildingRoofs` in `js/core/landmark-sites.ts` (city frame, shifted by plot offset in `js/level-scene.ts`) for ARCUS (`[-56.5, 935.0]`: 6 disjoint standing-seam green metal wings `#33997d` covering the north main wings and 3 stepped SE wings, `style: 'mid'` with `pitched: true` so no parapet pokes through), THE GREAT (`[-55.6, 891.8]`: tan flat roof + `lift` mechanical boxes), main barracks block Alfa (`[-73.8, 805.0]`: warm tan flat roof + central `vents`), and East Hall (`[10.0, 771.6]`: dark blue-grey standing-seam pitched roof `#4d5b76`).
  - Added per-vertex tinting to `flats` (`js/near-ring.ts`, `membraneMaterial` in `js/roof-props.ts`) and `mech` support (`lift`/`vents`) in `js/roof-props.ts` with 0 extra draw calls; suppressed `mid_parapet` when `pitched` in `js/house-kit.ts` and `js/baked-facades.ts`; marked metal pitched roofs `kind: 'metal'` so `tileProps` skips clay-tile chimneys/skylights on them; shifted `BK_ROOF` to slate blue-grey.
  - Tinted `kulturpark_roof` and `kphalls_roof` in `js/landmarks/kulturpark.ts` (`styleKulturpark`) to dark slate blue-grey matching the satellite (0 extra draw calls, red roofs west of Rastislavova untouched).
  - Added unit tests in `tests/core/roof-wings.test.ts` and `tests/core/kulturpark.test.ts`.
  - Note: East Hall (`osm.buildings[109]`) lies 17.7 m from the post-ticket-48 Kulturpark tower site and is therefore dropped by `CLEAR = 24` in `keptBuildings`; its override remains ready in `KULTURPARK_ROOFS` if `CLEAR` or the site changes.
- **Verification:**
  - `npm test` (`tsc --noEmit` + Vitest): 51 files, 554/554 tests pass.
  - `check.mjs all` High: PASS, 0 audit/geometry findings across all 5 plots, depth flicker max 0.93% (shadow 0.11%), 60 fps, 978 draw calls, 0 console errors.
  - `check.mjs all` Low: PASS, 0 audit/geometry findings across all 5 plots, depth flicker max 1.00% (0.98%–1.01% range on plot 4; shadow 0.07%), 60 fps, 238 draw calls, 0 console errors. (Note: `--plot 2` Low flicker was 1.48% low / 1.28% ground, pre-existing near-site grass/canopy variance noted in ticket 44.)
- **Shots** (`work/tasks/S0006-living-kosice-and-story/shots/49/`, local, not committed): `compare.png`, `arcus-skladna.png`, `cam0.png`, `kulturpark-f10.png` (all inspected visually alongside `ref/kulturpark-satellite.webp`).
