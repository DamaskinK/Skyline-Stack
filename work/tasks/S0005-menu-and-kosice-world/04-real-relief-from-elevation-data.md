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
**Status:** done

- [x] Heightmap file in `assets/levels/kosice/`, reproducible script, CREDITS row with URL and licence.
- [x] From every plot the real hills appear at the real bearings (compare with a topo map; screenshot per plot).
- [x] No terrain pokes through any near ring (`check.mjs audit --plot all` 0 findings, flicker passes).

## Comments

Built: `scripts/build-dem.mjs` (AWS Terrarium z13, 36 tiles, 14 x 14 km, 27 m cells) writes `dem.bin` (512 KB, Uint16 decimetres) and `dem.json`
(Hornad centre line from the valley floor); both are in the Kosice manifest (new asset type `binary`). `terrainY` is the real relief minus the plot's own
elevation (Terasa 247 m, old town 213 m, Juzna 206 m), flat pad to 330 m, real slope from 1100 m; the mesh is centred on the plot (72 x 256), ground
texture woods follow height and slope, a 3 m river bed is cut. The real Hornad runs ~500 m west of the cathedral (the old guess of 2.35 km was wrong), so
the middle-ring river exclusion shrank from 300 to 90 m and the river mesh skips the square of the near ring. Haze cap lowered a little.
Checks: `npm test` 159 pass; audit --plot all 0 findings; flicker --plot all PASS; shots high and low no errors. Screenshots per plot:
`tests/browser/out/relief-p0..p4-high.png` (gitignored). Open: the mountains beyond 7 km (Cierna hora proper) are not in the box, so the hills are
modest; the river line is rough north of z = -4.6 km (in the hills) and south of the city; flight-path tests still use a made-up terrain.
