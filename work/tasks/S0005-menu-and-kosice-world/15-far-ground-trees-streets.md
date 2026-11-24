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
**Status:** ready-for-agent

- [ ] Screenshots from every plot toward the city: green parks, tree-lined streets, woods on the hills (before/after).
- [ ] High and Low 60 fps at 2560x1440 DPR 2 within the draw-call budget; audit and flicker pass.

## Comments
