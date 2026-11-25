# 15: Far ring ground: parks, woods, streets and trees between the real buildings

**What to build:** follow-up of 05 (main session review of `tests/browser/out-s5-05/high-p0-city.png`,
`high-p4-south.png`): the real buildings stand on a flat grey-brown ground with no streets, no parks and almost no
trees, so the city between them reads as a desert. Kosice is green: tree-lined streets, parks, woods on the hills.
1. Ground of the middle/far ring from OSM land use (city-wide, offline like far.bin): parks, grass, forest/wood,
   allotments, farmland, cemeteries, industrial and residential land, water, sports pitches; painted into the terrain
   texture (or a ground atlas) at the right colours; main roads and tram lines as thin dark lines.
2. Trees: instanced low-poly trees (reuse the vegetation kit) in parks, woods, along major streets and in the green
   courtyards of panel estates, density falling with distance, impostors/billboards beyond ~1.5 km. Wooded hills read
   as forest (canopy texture plus scattered tree instances near the city edge).
3. Re-run the far-city fetch so multipolygon buildings are included (05 left that open); fix the modern-flats class.
4. Mountains: the real relief stays, but check the horizon from each plot: if the hills read as a flat band, give
   them more readable ridgelines (aerial perspective per layer, darker nearer ridges), not fake height.

**Blocked by:** 05.

**Type:** change
**Status:** done

- [x] Screenshots from every plot toward the city: green parks, tree-lined streets, woods on the hills (before/after).
- [x] High and Low 60 fps at 2560x1440 DPR 2 within the draw-call budget; audit and flicker pass.

## Comments

Built: `scripts/build-far-land.mjs` -> `land.bin` (0.83 MB, 21 572 land-cover areas, 8 599 street / tram / rail lines within 9 km, OSM, ODbL). `js/far-land.ts` paints it into the ground
(woods and parks with a canopy pattern, residential land green with streets as dark lines with pavement edge, fields, allotments, cemeteries, industry, water) and scatters trees:
parks, woods, gardens, courtyards of estates, both sides of streets, none on buildings or streets. Ground is three textures now: detail 2.2 km round the plot (4096 High / 3072 Medium / 2048 Low),
mid to 6.5 km, outer. Trees: two instanced meshes (crowns with trunks to 2.2 km about 12 500 on High, single-crown blobs to 7 km about 14 000), counts x0.6 Medium, x0.28 Low; blobs are the impostors.
`far.bin` re-fetched with multipolygon buildings (+117); modern flats 7 -> 580 (compact tall `apartments` without a date). Fixed a `setLand` read crash (relations with more than 255 rings, ring count is one byte).
Checks: `npm test` 188 pass; `check.mjs all` High: audit 0 findings, flicker PASS, 60 fps, 722 draw calls (far ring adds 5 meshes), 4.7 M triangles; Low: 60 fps, 183 calls, PASS.
Shots: `tests/browser/out-s5-15/{before,after1,after2,after-low}/`. Ridgeline: with forest on the hills the ridges read as layers of wooded hills; no extra change made.
Open: Medium preset not shot; tree sway absent on far trees; trees at the very old town are sparse because OSM has few street trees there.
