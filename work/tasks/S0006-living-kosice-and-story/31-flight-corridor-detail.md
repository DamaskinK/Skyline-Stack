# 31: City detail along the flight routes

**What to build:** Developer: outside the prepared plot rings there are no proper houses, ground and roads. Along every flight route (ticket 22 routes, about 150 m each side) build the near-ring quality: house kit buildings, textured roads with markings and kerbs, lawn/ground of ticket 04; LOD and stream like the rings; no pop-in during flights.

**Blocked by:** 22

**Type:** improve
**Status:** done

- [x] Frame strips of two flights before/after (local, `shots/31/strip-{before,after}-kulturpark-to-hlavna-south.png`, `strip-{before,after}-hlavna-south-to-cathedral.png`; looked at).
- [x] Perf: flight frame p95 <= 17 ms high (5.6-7.4 ms uncapped, 16.7-16.8 ms with vsync), Low 60 fps (16.7 ms).

## Comments

## Comments
Built in `js/corridor.ts` (browser) and `js/core/corridor.ts` (pure, 14 Vitest tests), numbers in `CORRIDOR` (js/config.ts). Commits on `s/S0006-31-corridors`.

**What the flights really cover.** Since ticket 22 a flight is cut to the last 600 m of street, the camera starts 100-400 m from the near-ring box and spends most of the time over the ring. So the corridor is
the ground under the whole camera path (up to 1400 m, 150 m each side, in chunks of 100 m), not the 1900 m between two plots. Over the near ring itself there is nothing to add; the corridor shows in the
first seconds (the departure over the previous plot's street, the descent towards the ring) and in the arrival orbit where it leaves the ring. Corridor sizes: 714 / 876 / 775 / 814 / 1101 m,
8-12 chunks, 36-89 buildings, 47-93 street runs per hop.

**How it works.** `Corridor.prepare` runs in `runIntro` (js/ui.ts) behind the plot loader, after the flight is built: (1) the far city is made again with the buildings of each chunk in a pair of meshes of their own
(`bucket` in `buildFarCity`, `rebuildFarCity` in js/far-ring.ts, ~100 ms: these are the far-quality proxies); (2) per chunk a detailed group: the same footprints, heights and colours as the far city, with baked house-kit
facades incl. cornices and parapets (`addFacadeWall` without `lean`), tile roofs with eaves (`pitchedRoof`) and wings (`roofWings`) for houses, old blocks and churches, membrane flat roofs, church spires; streets of land.bin
(motorway to street, tram) cut at the plot's extract: asphalt, cobble sidewalks, 3D kerbs, centre dashes and edge lines on the big streets, tram bed with rails, street lights (kit `streetlight`), all following the terrain
and keeping off junctions; ground: earth everywhere on an 8 m grid and the lawn (grass shader of the near ring) on top in 2 m cells where land.bin is green or the built-up density is low;
(3) everything is shown once, `menuWorld.warm()` uploads it, then `update` (js/main.ts, every frame of the flight) shows the detail of the chunks within `show[quality]` (High 560, Medium 460, Low 340 m, hysteresis 80 m)
and the proxy of the others. Nothing is built or uploaded while the camera flies. `release` (flight done or skipped) removes the detail and shows the proxies again: the game camera sees what it always saw
(measured: 0 corridor groups after the flight, all proxies visible, draw calls back to the level before). `?corridor=0` switches it off (the before pictures).
Data: only the existing far.bin and land.bin (OpenStreetMap, already credited), no download. No new asset.

**Perf** (headless Chrome, M5 Pro, `tests/browser/s6-31-flight.mjs`; uncapped = `--disable-frame-rate-limit`, so the numbers are what a frame costs; the vsync-capped runs show 16.7 ms everywhere, before and after).
High, 5 hops, uncapped p50 / p95 ms, draw calls (median / peak), triangles (median, whole frame incl. shadows and AO passes):
| hop | before | after |
|---|---|---|
| terasa > juzna | 5.1 / 6.5, 1024 / 1129, 7.22 M | 5.2 / 6.0, 1062 / 1197, 7.24 M |
| juzna > kulturpark | 5.7 / 6.7, 928 / 1102, 8.57 M | 5.1 / 5.9, 951 / 1075, 8.58 M |
| kulturpark > hlavna-south | 6.2 / 7.1, 1230 / 1439, 7.17 M | 6.5 / 7.4, 1239 / 1445, 7.17 M |
| hlavna-south > cathedral | 5.0 / 6.7, 1003 / 1425, 5.49 M | 5.1 / 6.1, 1039 / 1438, 5.50 M |
| cathedral > terasa | 5.1 / 5.9, 787 / 1040, 8.85 M | 5.0 / 5.6, 929 / 1106, 8.93 M |
Interleaved repeat on kulturpark > hlavna-south (3 pairs, the other agents on the machine make single runs noisy): 6.2-6.3 / 6.9-7.2 before, 6.4-6.5 / 7.2 after (+0.2 ms).
Low: uncapped p50 / p95 before 2.1-2.5 / 2.6-5.3 (one noisy run), after 1.9-2.7 / 2.3-3.6; draw calls 198-335 median before, 219-339 after (peak 257-364 before, 324-416 after); capped: 16.7 / 16.8 ms in all 10 flights,
no frame over 16.8 ms. Build time of the corridor 210-360 ms (High), 210-280 ms (Low), behind the loader (loader to flight start 3.3-5.0 s, was 3.2-4.6 s). `check.mjs all` High: 1010 draw calls, 60 fps; Low: 244 draw calls, 60 fps.

**Checked.** `npm test` 574 green (52 files); `check.mjs all --app :8026` PASS High and Low (depth flicker Low 0.93 %); `s6-34-traffic-soak.mjs --seed 1` PASS High and Low (all counters 0, plot 3 High 1
deadlock recycle as on the S0006 tip before); no console errors in any flight. Strips looked at: kulturpark > hlavna-south (the first second shows the new streets with lines and kerbs, tile roofs and lawn
over the departure plot's neighbourhood) and hlavna-south > cathedral (corridor mostly under the camera or beyond the frame: nearly identical, as intended - no pop-in seen).

**Open / honest limits.**
- The effect is modest: the corridor is the part of the flight over ground that is neither the near ring nor far away, which is a few seconds at the start. The big visible difference is the departure plot's neighbourhood
  (kulturpark > hlavna-south, juzna > kulturpark). The camera looks mostly at the arrival ring, so most frames are unchanged.
- House-kit 3D modules (balconies, dormers, roof props) are not built in the corridor, only the baked facades of the kit, as in the near ring beyond its 48 m kit radius; a ring beyond 250 m from the plot has no tower
  to look at the modules from anyway. Roads have no zebra crossings, bike lanes, bus stops or traffic: land.bin has only centre lines and a class. Street trees come from the existing far trees (js/far-land.ts), none added.
- The swap from proxy to detail happens at 560 m (High) from the nearest chunk; with a corridor of 700-1100 m most of it is already on at the start. The swap itself is a change of far-quality to detail (a few pixels
  at that distance), no hitch (nothing is built, buffers are uploaded in the warm-up).
- After the flight the far city stays in two parts (main mesh and 8-12 chunk proxies, +16-24 meshes, frustum culling off as before): identical look, a few draw calls more until the plot is left.
- Flights from a plot that was not the previous one in the story (map jumps) are covered too, because the corridor is made from the flight that is flown.
