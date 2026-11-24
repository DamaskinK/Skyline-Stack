# S0005: Live menu, plot flights and a real Kosice around every plot

**Type:** improve (size L)
**Status:** approved
**Triage:** ready-for-agent
**Source:** developer playtest notes, 2026-11-24 (Russian, summarised below), with photos and game screenshots in
`work/tasks/S0005-menu-and-kosice-world/ref/` (`photo-*` are third-party photos, reference only, not committed).

## Problem Statement

The demo build plays, but the developer's playtest found that the world around the tower does not yet read as Kosice
and the menu feels cheap:
- The main menu shows a pixel panorama (S0004 19). It looks poor. There is no real loading screen at the start.
- Behind the outskirts plots (Terasa) the horizon is empty. Real Kosice has relief: the old town sits in the Hornad
  basin, Terasa and KVP are on higher ground to the west, panel estates (KVP, Dargovskych hrdinov, Tahanovce, Furca)
  stand on the hills around the basin, and behind them the wooded mountains. The far ring today is a ring of generic
  houses and the old town looks much larger than it is; in reality panel estates, the business centre and Aupark
  start right after it.
- Flights between plots all go to the city centre, and some buildings pop in late during the flight.
- At the end of a plot there is no quick way to the next plot.
- Streets: kerbs zig-zag, road textures are uneven, the distance shimmers (aliasing). Cars drive into each other and
  appear out of thin air. A row of garages with tiled hip roofs (screenshot `game-unclear-houses.png`) reads as
  unknown little houses. One side of the paved square (`game-square-empty-side.webp`) is empty.
- Buses are generic; in Kosice they are blue and white (DPMK, `photo-dpmk-bus.png`).
- Terasa: the car park in front of the plot is where the real Galeria shopping centre stands. Bus and tram stops
  with waiting people are missing.
- The construction site is open, without fence, workers or machines.
- Kulturpark is a fenced area with a low fence, a road right behind the fence and footpaths; inside: faceted concrete
  seats, wooden decks, flower pots, benches, people; a basketball court next to it; white barracks with black canopies
  (`photo-kulturpark-*`).
- Business centre: the developer wants the streets around Krajsky sud v Kosiciach, Business Centre Kosice and Steel
  Arena (`photo-krajsky-sud.webp`, `photo-business-centre-kosice.webp`, `photo-modern-corner-block.webp`).

## Solution

1. **Boot loader and a live 3D menu.** A real loading screen at start (logo, progress bar, short hints) that loads
   the first menu location completely (assets, scene build, shader compile) before the menu appears. Behind the menu
   the five Kosice plots take turns: each shows a slow cinematic camera path (orbit, street-level glide, crane-high
   pass) for 20-30 s, then a fade to the next one. The next location is built in the background and shown only when
   it is fully ready (no pop-in). The pixel panorama stays only as the fallback if WebGL fails.
2. **Logical plot-to-plot flights.** Going from plot A to plot B flies the camera from A's site to B's site along a high
   arc across the real city, looking along the way, then descends onto B. B's scene is built and compiled before the
   flight starts; the far ring is one city-wide scene, so nothing pops in. First entry into a city starts from a view
   above the city edge, not from the centre.
3. **Next plot button** on the result screen when the next plot is open.
4. **Real relief and real districts.** A heightmap of the Kosice basin and the hills from open elevation data
   (Copernicus GLO-30 DEM or AWS Terrain Tiles, attribution in CREDITS) replaces the made-up terrain. The middle/far
   ring is generated from OpenStreetMap building footprints of the whole city (simplified, merged, instanced per
   class): old town only where it really is, panel estates where they really stand (on the hills), the business centre,
   Aupark, factories. Panel estates light their windows at dusk. Wooded mountains close the horizon behind them.
   Every plot sees what it would see in reality.
5. **Street quality.** Smooth kerbs and road edges (no zig-zag), continuous road UVs, anisotropic filtering and
   proper mipmaps, plus an anti-aliasing pass (SMAA or TAA on High, FXAA on Low) so the distance does not shimmer.
6. **Traffic without crashes.** Cars follow each other with a gap, yield at junctions, and spawn and despawn only
   outside the camera view.
7. **Kosice buses (DPMK)** modelled in Blender: articulated and solo, white body, blue lower half and roof, grey
   joint, destination display; they stop at real bus stops.
8. **Stops with people:** bus and tram stops with shelters, signs and waiting people who board and leave.
9. **Terasa: Galeria shopping centre** on the real Galeria site in front of the plot (Blender model from photos).
10. **Construction site:** hoarding fence, workers in hi-vis vests and helmets doing tasks (carrying, guiding the
    crane, welding, sitting on a break), machines (excavator, concrete mixer truck, mobile crane or lorry, site cabins,
    material pallets, cement silo), all Blender models.
11. **Kulturpark as in reality:** fenced area with a low fence, the road behind it, footpaths, faceted concrete seats,
    wooden decks, flower pots, people, basketball court next to it, barracks with black canopies and the mirror wall.
12. **Business centre among the real buildings:** the plot moves next to Krajsky sud / Business Centre Kosice /
    Steel Arena on Sturova-Nerudova; these three are modelled in Blender from photos.
13. **Fix unclear buildings:** garages become real garage rows (flat or shed roof, up-and-over doors), and the empty
    side of the square gets real content from OSM and photos.

## Decisions made without asking (developer can veto)
- The 3D menu replaces the S0004 19 panorama, which was a fix for lag. The lag is solved by the loader (everything
  loaded and compiled before the menu shows) and by building the next menu location in idle time in slices; the
  frame-time check of S0004 19 (p95 under 17 ms on the menu) stays as acceptance.
- "Next level" means the next plot of the district (and the next city after the last plot when it is open).
- Elevation data: AWS Terrain Tiles (Terrarium PNG, public, attribution to the sources) or Copernicus GLO-30;
  baked offline by a script to a small heightmap file per city, like the OSM extracts.
- The far ring from OSM uses one offline-generated compact file per city (footprints simplified, heights from levels),
  rendered as merged meshes with baked facades; budget about 2-3 MB per city and the existing draw-call budget.
- Every new model is made in Blender by the modeler agent (Opus) through the headless pipeline (ADR 0003); code that
  places and wires models is done by the builder (Sonnet).

## Implementation Decisions
- Menu: a `MenuShow` module owns the cycle of plots, camera paths and preloading; it reuses `game.loadPlot` but builds
  into a second level group so the visible one stays until the swap. `renderer.compileAsync` before the swap.
- Flight: `core/flight-path.ts`, pure and tested: from pose A over the city to pose B (height from distance), used
  by the intro instead of the start-from-centre keys.
- Terrain and far city: `scripts/build-dem.mjs` and an extension of `scripts/build-osm-level.mjs` (city-wide, LOD
  footprints); `far-ring.ts` reads them; `terrainY` comes from the heightmap; plots keep a flattened pad.
- Traffic: a lane-occupancy model in the core (pure, tested): gap keeping, junction yielding, spawn and despawn in
  hidden spots (behind buildings or outside the frustum, checked each spawn).
- AA: post chain gets SMAA (three addons) on Medium/High, FXAA on Low; textures get anisotropy from the renderer max.

## Testing Decisions
- Pure parts (flight path, traffic rules, menu cycle order, next-plot logic) get vitest tests.
- Browser checks per ticket (Playwright scripts as in `tests/browser/`): screenshots, no console errors, frame times,
  `check.mjs audit` 0 findings, `flicker` passes, a new pop-in check (no mesh added to the visible scene during a
  flight or a menu cycle).

## Out of Scope
Prague, Tokyo, the world map (S0001 20), the Opus remodel of S0004 10.

## Further Notes
Order: 01-04 (menu, flights, next plot) first as they are the most visible; 05-06 relief and far city; then street
quality and traffic; then the location tickets with their models.
