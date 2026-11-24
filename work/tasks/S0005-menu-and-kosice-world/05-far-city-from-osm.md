# 05: The middle and far ring become the real city of Kosice

**What to build:** developer: "far districts on the mountains: at the horizon on the hill there must be panel high-rises,
they can light up at night too, and behind them the mountains for depth of the background. In the centre the old town
looks huge but it is not: panel blocks start soon, the business centre, Aupark shopping centre and others are near."
Extend `scripts/build-osm-level.mjs` (or a new script) to extract all buildings of the city in a radius of about 6 km:
footprint simplified (5-8 points), height from levels/height or class default, class (old-town house, panel block,
modern office/flats, shopping centre, industrial, church, family house). Write one compact file per city (budget
2-3 MB). `far-ring.ts` builds the middle and far ring from it on the terrain of ticket 04: merged geometry per
class with the baked facades (panel blocks get the panel far facade with windows that light up at dusk like the near
ring; family houses as small pitched roofs; industry grey). The old town appears only where it really is. Drop the
generic houses ring. Landmarks keep their models; the near ring cut-out stays.

**Blocked by:** 04.

**Type:** change
**Status:** done

- [x] From Terasa: KVP and the city basin below, estates on the far hills, mountains behind (screenshot + map compare).
- [x] From the cathedral: the compact old town, then panel blocks, the business centre and Aupark at their real bearings.
- [x] Draw calls within the budget (`check.mjs all` High and Low pass, 60 fps High); windows lit at dusk.

## Comments

Built: `scripts/build-far-city.mjs` (4 x 4 Overpass tiles, cached outside the repo; OSM API fallback) writes `far.bin` (0.76 MB, 27 860 buildings within 6 km: house 19 060,
old 857, panel 2 599, office 188, mall 43, industry 1 436, church 63, garage 1 096, other 2 511; modern flats only 7 by the start_date rule). `js/far-city.ts` draws them:
one baked-facade mesh (nearest / tallest blocks, 4 600 High, 3 200 Medium, 1 800 Low; windows light at dusk) and one vertex-coloured mesh for the rest, bases at terrainY
(wall reaches down to its lowest corner), hip roofs on houses / old town / churches, flat roofs elsewhere. The generic houses ring is gone. `build-dem.mjs` also writes
`dem2.bin` (400 x 400, 100 m cells, +-20 km, max 1235 m); `terrainY` blends it in from 5.2 km, an outer terrain ring runs to 20 km, camera far is 30 km (set in `level-scene.ts`),
haze (`HAZE_FOG_GLSL` in `baked-facades.ts`) is shared by terrain, facades, houses and water. Ground texture follows building density, so urban ground lies only where houses stand.
River (coordinator addition): `scripts/build-river.mjs` -> `river.json`, the OSM waterway=river line and its width from the riverbank polygons (median 30 m). The real Hornad
runs about 1.3 km EAST of the cathedral (z = 0 -> x ~ 1380), not 500 m west: the valley in dem.json was another channel. The old dem.json river line and the 3 m bed cut are gone;
water is a ribbon with faded edges and soft ends (also fades toward the near ring), grass embankments and mud in the ground texture.
Models (ticket 13): `landmarkFootprints()` of `js/landmarks/sturova.ts` is passed as `exclude` to `buildFarCity`; touching OSM buildings are dropped.
Hook for future models: `FAR_MODEL_IDS` / `replaceFarBuildings()` in `js/far-city.ts` (OSM ids, relation ids for multipolygons); the build script prints ids of named big buildings
(Aupark w123269482, Aupark Tower w144890919, Business Centre Kosice w1254828923).
Checks: `npm test` 174 pass; `check.mjs all` High: audit 0 findings on 5 plots, flicker PASS, 60 fps, 620 draw calls (whole scene; far ring itself 5 calls), console clean;
Low: 60 fps, 155 calls. Screenshots: `tests/browser/out-s5-05/` (`high-p<N>-<city|north|west|east|south>.png`, `high-p4-aupark/bck/river.png`, `dusk/`).
Open: relations (multipolygon buildings) are missing from the cached tiles (the query was `out geom tags`, now fixed to `out geom`; re-run to add them); mountains at 20 km rise
only ~3 degrees from Terasa, so the horizon reads as layered hills, not alpine; far houses have no night lights (only facade-baked blocks light up); no Medium shots taken.
