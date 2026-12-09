# 28: Models: themed tower blocks per plot, themed gold blocks

**What to build:** Developer: only Terasa has its own themed blocks with the new textures; every plot needs its own set, and the gold (perfect) blocks themed too. Themes: Terasa panel block (exists), Juzna 1950-60s city house, Kulturpark brick loft like the barracks, Business centre glass and steel, Cathedral old town (render, cornices, tiles). Per plot: floor module(s), lobby, crown, and a gold variant in the same style (skyline-modeler, scripts/blender like the S0001 tower floor/crown/lobby).

**Blocked by:** None

**Type:** feature
**Status:** done

- [x] Four new sets + gold variants, previews, triangle counts, same node contract as the Terasa set.

## Comments

### 2026-12-09, skyline-modeler: five sets built (four new + Terasa with its gold floor), wiring left for ticket 29
**Script:** `scripts/blender/towersets.py` (imports `tower.py` and `housekit.py`; `tower.py` and `tower.glb` are untouched).
Run: `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/blender/towersets.py -- assets/levels/kosice [--only juzna,business] [--previews <dir>]`.

**Files** (all in `assets/levels/kosice/`, Draco, not yet in `manifest.json`):
| plot id (levels.ts) | file | theme | KB |
|---|---|---|---|
| terasa | `tower-terasa.glb` | panel block (same geometry as tower.glb) + gold floor | 58 |
| juzna | `tower-juzna.glb` | 1950-60s city house: sand render, cordons, two-light casements, steel-rail balconies, hipped tile roof | 80 |
| kulturpark | `tower-kulturpark.glb` | brick loft: textured red brick, pilasters, segmental arches, steel factory windows, sawtooth roof, chimney | 204 |
| hlavna-south | `tower-business.glb` | glass and steel: curtain wall, mullions, louvres / fins, thin roof plate on raking columns | 56 |
| cathedral | `tower-oldtown.glb` | Hlavna burgher house: yellow render, quoins, pediments, iron balconies, deep cornice, steep tile roof, corner turret | 107 |

**Node contract** (identical in every file, root children by name, same as `tower.glb` plus two gold nodes):
`tw_floor_0`, `tw_floor_1`, `tw_floor_2` (lit-window variants), `tw_floor_0_lod1` .. `tw_floor_2_lod1` (flat LOD, Low preset),
`tw_floor_gold`, `tw_floor_gold_lod1` (perfect drop, NEW), `tw_crown` (origin on the roof plane, placed at block centre + CFG.H/2 as now),
`tw_lobby` (origin on the ground, 5.2 x 2.4 m + 0.6 m apron), `tw_sign` (one quad, UV 0..1, flipped like the Terasa one).
Floors: 3.94 x 2.758 m round their centre (CFG.W/H x 0.985, the physics box is unchanged). Bands reach 4.5 cm below the floor and the business slab band 4.5 cm above it, so the 4 cm stacking joint is covered; balconies / louvres stand up to 0.65 m off the wall.
New signs are 2.8 x 0.26 m (Kulturpark 1.9 x 0.18 on the canopy fascia), i.e. the 512 x 48 canvas aspect, not the thin Terasa band.

**Triangles** (floor / lod1 / gold / crown / lobby): Terasa 796 / 44 / 796 / 450 / 718; Juzna 1246-1304 / 60 / 1246 / 544 / 1078;
Kulturpark 1320-1350 / 84 / 1300 / 662 / 1735; Business 408 / 56 / 408 / 606 / 592; Old town 1568 / 72 / 1568 / 1341 / 1715.

**Materials (by name; one primitive each per node):**
- `kit_detail`: vertex colour (COLOR_0). Today's `towerBody` works as is.
- `kit_glass`: room glass, `roomGlass()` as today (vertex red > 0.88 = lit at night; panes with v in [-10,-9] draw the room). Business spandrels and the old-town turret windows are glass without room UVs.
- `kit_brick` (Kulturpark only, floors/crown/lobby, NOT the lod1 floors): vertex colour x an embedded 512 px brick colour map + normal map (WebP in the GLB), UVs in repeats of 1.2 m. Use the GLB's own material (`mesh.material`, set `vertexColors = true`, roughness 0.92) or it falls back to flat red with `towerBody`.
- `kit_gold` (gold floors only): vertex colour (gold tones) x metal; suggested `MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.3 })` like the other gold in entities.ts.
- `kit_warmglass` (gold floors only): every pane lit (vertex 1.0); suggested a warm glass, e.g. roomGlass-like with color 0xffd9a0 and a small emissive 0xffb350 by day, full glow at night (push to glowMats).
Draw calls per floor: 2 (detail + glass), Kulturpark 3 (+ brick), gold 3-4, lod1 2 (detail + glass).

**How Terasa is loaded today (js):** `level-scene.ts:70` calls `setTowerKit(assets.tower)` (manifest id `tower` -> `tower.glb`). `setTowerKit` (entities.ts:18) maps every root child by name to merged geometries; material name containing `glass` -> `roomGlass()`, everything else -> `towerBody`.
`makeBlockMesh(hex, golden, variant, style, lod)` (entities.ts:97) uses `tw_floor_${variant % 3}${lod ? '_lod1' : ''}` only when `style === 'panel' && !golden`; gold blocks and other styles get the textured box. `makeFoundation` uses `tw_lobby` + `tw_sign` (text from `signMaterial`) for `bt.facade === 'panel'`; `makeCrown` uses `tw_crown` (entities.ts:152).
`game.ts:166` builds the falling block with `makeBlockMesh(color, bt.golden, ev.floor % 3, facadeStyle())`; `district-towers.ts:71` builds the finished towers on the district map.

**What ticket 29 needs:** add the five files to `manifest.json` (ids e.g. `tower-terasa` ...), keep one kit per plot (a `Map<plotId, kit>` from `setTowerKit`-like parsing; same node names in every file), choose the kit by `plot.id` instead of `style === 'panel'`, use `tw_floor_gold(_lod1)` when `golden`, handle the three new material names above (glass test by `includes('glass')` already catches `kit_warmglass`, so test `warmglass` first). Endless/other cities keep today's default.

**Previews** (EEVEE, HDRI sky; stack = lobby, floors 0, 1, 2, gold, 1, crown; flat LOD stack beside it):
`work/tasks/S0006-living-kosice-and-story/shots/28/sets-game-and-gold.webp`, `sets-crown-and-lobby.webp`, `sets-back-and-lod.webp` (columns: Terasa, Juzna, Kulturpark, Business, Old town).

**References** (looked at, not stored in the repo; Wikimedia Commons):
- Juzna / 1950s houses: https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice_-_Moyzesova_62.jpg , https://commons.wikimedia.org/wiki/File:Moyzesova_ulica_-_panoramio.jpg , https://commons.wikimedia.org/wiki/File:Ju%C5%BEn%C3%A1_trieda_-_%C5%A0t%C3%BArova_ulica_-_panoramio.jpg , https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice_-_Ju%C5%BEn%C3%A1_trieda_-a1.jpg
- Brick loft: https://commons.wikimedia.org/wiki/File:Taba%C4%8Dka_Kulturfabrik_-_panoramio.jpg , https://commons.wikimedia.org/wiki/File:Brick_buildings_in_Zvonarska_Kosice.jpg , https://commons.wikimedia.org/wiki/File:Kas%C3%A1rne-Kulturpark_-_panoramio_(2).jpg (no red-brick Kosice photo on Commons fits the brief; brick bond and steel windows follow the developer's description)
- Business: https://commons.wikimedia.org/wiki/File:Cassovar.JPG , Aupark Kosice photos of ticket 26
- Old town: https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice_-_Hlavn%C3%A1_ulica_-a.jpg , https://commons.wikimedia.org/wiki/File:Kosice_-_Hlavna_ulica_16.jpg , https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice_-_N%C3%A1m._Oslobodite%C4%BEov_20.jpg , https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice_-_N%C3%A1m._Oslobodite%C4%BEov_21.jpg
No external asset is embedded: the brick maps are generated by the script (no CREDITS entry needed).

**Open:** not checked in the game (wiring is ticket 29); gold looks muted in the EEVEE preview, judge it in game with the HDRI and adjust the gold material there if needed.

