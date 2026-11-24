# 04: Real relief of the Kosice basin from elevation data

**What to build:** developer: "the background at Terasa is boring, why is it empty behind; you must repeat the relief of
the city, how buildings and districts stand, and the elevations." A script `scripts/build-dem.mjs` downloads open
elevation data for a box of about 14 x 14 km around Kosice (AWS Terrain Tiles Terrarium PNG, or Copernicus GLO-30),
and writes one compact heightmap (e.g. 512 x 512, 16-bit PNG or binary, origin = the city site, metres). `terrainY`
in `far-ring.ts` reads it instead of the made-up bearing/noise terrain; the Hornad valley and river follow the real
course (OSM waterway already in the extracts or a city-wide river line). Each plot keeps a flat pad round its near
ring, blended into the real slope (Terasa and KVP sit higher than the old town; the near ring must sit at the plot's
real height, so offset the terrain by the plot's own elevation). Mountains behind: Cierna hora (north), Volovske vrchy
(west), wooded, with distance haze. CREDITS row for the data.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** ready-for-agent

- [ ] Heightmap file in `assets/levels/kosice/`, reproducible script, CREDITS row with URL and licence.
- [ ] From every plot the real hills appear at the real bearings (compare with a topo map; screenshot per plot).
- [ ] No terrain pokes through any near ring (`check.mjs audit --plot all` 0 findings, flicker passes).

## Comments
