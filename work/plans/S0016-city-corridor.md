# S0016: Detailed city corridor for flights and the finale

**Type:** feature (size L)
**Status:** done (builder, 2026-12-20)
**Source:** developer's feedback of 2026-12-19 (`HANDOFF-2026-12-19.md`, section 1). Branch `s/S0016-city-corridor` from `1b1c580`.

## Problem

During the intro flights and the 80 s finale the camera sees past the near ring of the plot on screen. There the city is the
far city (plain blocks) plus, since S0015 01, an `outer-detail-ring` whose streets come from the coarse `land.bin` lines. Those
streets do not look like the near ring (other widths, other asphalt, no road plan, painted tram strips), and the edge of the
detail is a hard line. The plots that are not on screen are plain far city, so the finale and the flights show them undone.

## Approach

**One road system.** The corridor is drawn from the same plan as a plot: `planNearRing` (road plan, junction fills, sidewalks,
kerbs, zebras, stop lines, lane paint, bike lanes, track beds, kept buildings) run on OpenStreetMap data of the whole story zone.

1. **Data (offline).** `node scripts/build-osm-level.mjs kosice corridor` downloads the story zone
   (`x -1980..680, z -320..1180` m in the city frame, plus a margin), extracts it with the same rules as the plot extracts, cuts it
   into **tiles** of 250 m and plans every tile with `planNearRing` (Node, the TypeScript core bundled by esbuild, as the script
   already does for `levels.ts`). Each tile is planned with 100 m of context around it; the frame origin of the plan lies 400 m
   off the tile, so the construction-site rules of a plot never touch it. Widths are evened over the whole zone first.
   The result is baked per tile into `assets/levels/kosice/corridor/<i>_<j>.json` (drawing data in the city frame: carriageway
   lines and widths, fills, sidewalks, lots, kerbs, paint quads, beds, rails, old tracks, bike lanes, parks, water, buildings).
   Nothing is planned in the browser. The plot JSONs stay as they are. OSM is ODbL: the source line stays in every file.
2. **Chunks (runtime, `js/city-tiles.ts`).** Tiles are drawn into **chunks** of 2 x 2 tiles (500 m). A chunk has a **base** (ground,
   asphalt, lots, sidewalks, beds, bike lanes, water, building walls on the baked facade atlas, tile and flat roofs) and a
   **detail** layer (kerbs, paint, rails). Every layer of a chunk is one merged mesh per material, so a chunk costs about 9 + 3
   draw calls; on Low the base is 3 vertex-coloured meshes and there is no detail layer. Geometry is in the city frame; the
   chunk root moves with the plot offset. Ground layers follow `terrainY`; on a plot change every chunk is draped again (stored
   base heights, no rebuild).
3. **Seam with the near ring.** The near ring owns the square of its extract (`+-half` round the plot), the corridor owns the rest:
   corridor ground layers discard their fragments inside that square (one uniform), corridor buildings that touch the square are
   hidden (they are split per plot), and the near ring cuts its road and sidewalk ribbons at the square (they ran on along
   whole OSM ways before). Both sides come from the same plan rules, so widths, materials and paint meet.
4. **Far city.** The far-city buildings of the zone go into per-chunk proxies (`beginCorridorFarCity`, as before); a built,
   shown chunk hides its proxy. The old `outer-detail-ring` and the old flight corridor are removed.
5. **Streaming.**
   - *Needs.* A camera path (flight, finale, menu flight) gives the set of chunks within the view distance of any of its samples
     (`chunksNear`, pure, `js/core/city-tiles.ts`).
   - *Gate.* `runIntro` awaits `CityTiles.ensure(needs)` behind the plot loader before the flight starts; the finale awaits it
     before `game.finale` is set (the epilogue covers the time; the black veil if not ready). Nothing is built during a flight.
   - *Time slicing.* Building runs in steps of at most 4 ms per frame (one tile piece per step), in the background while a plot is
     played, nearest to the plot and the next flight first; behind a loader the budget is larger.
   - *Release.* After a flight the detail layers of chunks farther than 900 m from the plot are disposed; bases stay (they are
     what the far city shows otherwise). Tile data stays in memory.
6. **LOD.** Detail layers show within 700 m of the camera (High) / 500 m (Medium); bases everywhere in the zone.

## Checks

- Core tests: tiling and chunk maths, triangle clipping to a box, needs of every story flight, menu flight and the finale,
  and a walk along each path: every ground sample within the view distance is in a chunk of the needs (or in the plot square).
- Browser: `tests/browser/s16-corridor.mjs` (flights Terasa -> Business centre, Kulturpark -> Juzna, Juzna -> Cathedral and the
  finale at 0/20/40/60 s): screenshots, draw calls, frame times, and at every frame that every chunk in view is built and shown.
- Budgets: High <= 1143 and Low <= 265 draw calls, p90 <= 18 ms, `#boot` about 5 s.

## Comments

- Built: `scripts/corridor-bake.mjs` (77 planned tiles, 4.5 MB, ~1.5 MB gzip, the landmark hulls of sturova/galeria included),
  `js/city-tiles.ts` (24 chunks, GPU drape on the DEM, near-ring materials and uv frame, plot square clipped/folded, background build
  4 ms/frame, `ensure` behind the loader before every intro flight and the finale), far city folded per chunk in its vertex shader
  (2 draw calls as before), Low chunk = ground + streets + walls + roofs.
- Draw calls max, before -> after (s16-corridor.mjs, chrome ANGLE Metal, 1280x720): High Terasa->BC 662 -> 733, Kulturpark->Juzna
  740 -> 808, Juzna->Cathedral 740 -> 815, finale 864 -> 1045; Low 320 -> 318, 287 -> 302, 355 -> 363, finale 402 -> 498.
  p90 16.7 ms everywhere. Ground coverage of every flight and the whole finale path: 0 samples missing. Boot +0.2 s (High 3.4 -> 3.6 s).
- Open: Low stays over 265 draw calls in flights and the finale (it was over before as well); `js/corridor.ts` (the old outer ring)
  is no longer used and can go in a cleanup; the High traffic soak fails on Juzna with one walker off the crossing, also on `1b1c580`.

