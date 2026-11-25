# 14: Garages that read as garages, and the empty side of the square

**What to build:** developer: "on screen 8 I cannot understand what these little houses are" (`ref/game-unclear-houses.png`:
a row of boxes with big windows and tiled hip roofs with chimneys) and "on screen 7 from the opposite side there is
emptiness, add something" (`ref/game-square-empty-side.webp`). Find which OSM class makes the row (garages,
building=garages/garage, sheds) and draw it as a Slovak garage row: one storey, flat or slight shed roof with a
bitumen membrane, metal up-and-over doors in mixed colours, no windows, no chimneys. Find the plot of screen 7, look
at the real place in OSM and fill the empty side with what really stands there (buildings, trees, car park, playground).

**Blocked by:** None (can start immediately).

**Type:** fix
**Status:** done

- [x] Garage rows on all plots look like garages (screenshot).
- [x] The empty side filled with real content (before/after screenshot); audit 0 findings.

## Comments
Garages, sheds and kiosks (footprints under 45 m2, not tagged tall) are drawn by `addGarage` in `js/near-ring.ts`: one storey, flat bitumen roof with a dark lip inside the footprint (no overhang, no clipping), metal up-and-over doors in mixed faded colours on the free long side, no windows, no chimney; kiosks (under 15 m2) get a serving window and an awning.
Ground: the base layer between OSM areas is now a packed-earth/gravel texture (was flat grey); car parks get white bay lines (`addBays`).
Empty side: on Terasa the empty field 40-130 m east of the tower is a fenced dog park (OSM leisure=dog_park, 2779 m2). `scripts/build-osm-level.mjs` now extracts it (`k: 'dogpark'`), terasa.json rebuilt (2 buildings of drift: 261 -> 259), the near ring draws it as park with trees and a 1.2 m fence. Audit 0 findings on all 5 plots; npm test 178 pass.
Open: car-park trees/benches and square paving not added; check.mjs console 404 is the far.bin of ticket 15 (in progress).
Shots: `tests/browser/s5-14-shots.mjs`, before/after in `tests/browser/out-s5-14/` (gitignored).
