# 08: Galeria: a mall that looks open

**What to build:** The mall and its plaza look alive: depth behind the ground floor glass (shop fronts with light and simple displays),
clear entrances with canopies and doors, coloured panels and screens that glow in the evening, people going in and out, benches, flower
boxes, bikes and flags on the plaza. Boards stay free of brands except "GALERIA".

**Blocked by:** 07

**Type:** improve
**Status:** done
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` for people and plaza

- [x] Entrances, shop fronts and plaza match the real layout (references in the comments)
- [x] People walk to and from the doors and never through walls or cars
- [x] No holes in the walls (the shell check of 02 passes for this model too)
- [x] Shots day and night, before and after, looked at; budget of the plan kept
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

### References (looked at, not stored)
- OpenStreetMap (ODbL): OC Galeria footprint (way 51949720), plaza fountain basin (576434098), main plaza entrance (547030773), car-park pavilion entrance (663099449) & canopy (1390953126), Brectanova side entrance (1815769908), Toryska street shop steps (579032357-579032362).
- Wikimedia Commons photos (looked at only): "OC Galeria Kosice.jpg" (2019), "OC Galeria.jpg" (2021), "OC Galeria - panoramio.jpg", "OC Galeria - panoramio (1).jpg".

### Model (`scripts/blender/galeria.py`, `assets/levels/kosice/galeria.glb`)
- Recessed ground-floor shop fronts (`shoprow`) with interior walls, ceilings, floors, simple geometric displays, lit posters, glass doors, deep entrance canopies with downlights, colourful awnings on Toryska, and glowing evening tenant panels & abstract LED screens (no foreign brands — only `GALERIA`).
- Fixed daytime shop-front occlusion bake (`bake_alone` in `galeria.py`): `facadekit` joined the `lod == 4` far-LOD glass stand-ins into the mesh before baking AO, sealing every shop pocket to AO = 0 (black by day). Dropping `lod == 4` faces on a temporary copy during the AO bake restored bright, readable daytime shop interiors and displays while preserving crisp evening glow.
- Closed-shell check (`scripts/blender/shellcheck.py` / S0008 02): `galeria_LOD0` (19,611 tris), `galeria_LOD1` (16,322 tris), and `galeria_LOD2` (3,235 tris) all report **0 open edges, 0 faces seen from behind** (`SHELL CHECK ok`).

### Plaza furniture & shoppers (`js/core/galeria-plaza.ts`, `js/landmarks/galeria.ts`, `tests/core/galeria-plaza.test.ts`)
- Built a deterministic plaza layout & shopper simulation in `js/core/galeria-plaza.ts` (exact fitted `(u, w)` frame matching `galeria.py`):
  - **10 benches**, **10 concrete flower boxes** with green shrubs and colourful blooms, **3 bike racks** with **6 colourful parked bikes**, **6 tall flagpoles** with neutral colour-block banners in Galeria's palette (no foreign brands), and **4 litter bins** — merged into one vertex-coloured mesh (`galeria-plaza-props`, 1 draw call inside LOD 420 m High / 340 m Low, 0 draw calls from distant plots).
  - **18 shoppers** (12 continuously walking in and out of the main plaza doors, hall shop door, pavilion car-park porch, and Toryska street doors; 6 seated on the plaza benches) — rendered in one CPU-skinned mesh (`galeria-shoppers`, 1 draw call inside LOD 380 m High / 300 m Low, 0 draw calls from distant plots).
- `tests/core/galeria-plaza.test.ts` verifies all props and 180 s of shopper trajectories stay clear of every building wall, the fountain basin, existing planters/lamps, each other, and all road carriageways / car-park aisles of `terasa.json`, and that shoppers visit all four entrance zones.

### Verification
- Day & night before/after shots inspected in `shots/08/` (`after-entrance-{day,night}.png`, `after-plaza-{day,night}.png`, `after-plaza-life-day.png`, `after-plaza-fountain-day.png`, `after-porch-{day,night}.png`, `after-street-{day,night}.png`, `after-toryska-{day,night}.png`, `after-above-day.png`).
- `npx tsc --noEmit && npx vitest run`: **64/64 test files, 776/776 tests passed**.
- `check.mjs all` High: **RESULT PASS** — all 5 plot audits 0 findings, all 8 flicker checks PASS, p50/p90 16.7 ms (60 fps), **1132 draw calls** (budget <= 1143), 0 console errors.
- `check.mjs all` Low: all 5 plot audits 0 findings, perf p50/p90 16.7 ms (60 fps), **257 draw calls** (budget <= 265), 0 console errors (only pre-existing Low `flicker shadow ground` 0.25%, tracked in S0008 10).
