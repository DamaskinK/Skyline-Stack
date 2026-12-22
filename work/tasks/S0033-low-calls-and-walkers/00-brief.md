# S0033: draw calls on phones, the walker on Juzna, loose ends of pavements

**Status:** claimed

- [x] 1. Low at 265 draw calls or fewer everywhere
- [x] 2. The walker of Juzna stays off the asphalt
- [x] 3. No pavement ends in the middle of a lawn (near rings; one is left, and 74 in the tiles, see below)

Known open points from the hand-off of 2026-12-22. One commit per part.

1. **Low (phones) goes over 265 draw calls** outside plain play: about 400 in the finale, 281 to 323 in some flights, up to 327 in snow games, 272 on tall
   Terasa towers. Find what adds the calls and bring all of them to at most 265 by merging, instancing and culling, without a visible loss
   and without a shorter draw distance. If the finale cannot reach it, say what is left and why. Do not change High's picture.
2. **Traffic soak, Juzna, High:** a walker steps off a crossing (`s6-34-traffic-soak.mjs`, seeds 1 to 3). Find the cause and fix it; the rules of cars
   stay as they are (the developer likes them), no limit is loosened.
3. **Loose ends of pavements** (left by S0029): narrow strips of paving that end square in the middle of a lawn, e.g. Terasa (90, 76) and
   Hlavna south (95, -169), plot frame. A pavement goes on to the next pavement or crossing, or the strip is not drawn. Fix by rule, for the near ring and
   the tiles. After a change of street rules: `node scripts/road-patches.mjs kosice`, then `node scripts/build-osm-level.mjs kosice corridor`.
   The numbers in `tests/even-limits.json` may only go down.

Before and after pictures for 1 and 3, numbers for 1 and 2.

## Comments

### Part 1: draw calls on Low

Cause: every person was one draw call and an umbrella two more, a cyclist fifteen, a dog several; so were every particle of the dust, every part of a tower floor and the moving
machines of the site. Nothing of the city itself was the problem. `js/low-batch.ts` draws all small moving meshes of one material as one mesh (`LiveBatch`: one buffer, the
matrices in a small float texture, whatever is outside the view or hidden left out) and the particles of one picture as one instanced mesh (`SpriteBatch`). It is on for Low only; the
meshes, their motion and the draw distances are what they were. High and Medium draw as before.

Measured with `tests/browser/s33-calls.mjs` (the most of all frames, 1280 x 720, play with all three cameras; `play` on all five plots, tall towers built to 40 floors where they stood that long):

| Low | before, normal | after | before, Christmas | after |
|---|---:|---:|---:|---:|
| play, floor 0 to 18 | 271 | 199 | 267 | 207 |
| play, tall towers | 300 | 191 | 309 | 199 |
| snow | 289 | 200 | 295 | 207 |
| flight menu to Terasa | 297 | 213 | 258 | 229 |
| flight menu to Hlavna south | 351 | 208 | 296 | 214 |
| flight menu to Kulturpark | 237 | 199 | 247 | 212 |
| flight menu to Juzna | 259 | 192 | 257 | 196 |
| flight menu to Cathedral | 341 | 193 | 270 | 220 |
| flight Terasa to Hlavna south | 371 | 227 | 312 | 236 |
| flight Hlavna south to Kulturpark | 248 | 196 | 247 | 207 |
| flight Kulturpark to Juzna | 249 | 193 | 251 | 198 |
| flight Juzna to Cathedral | 290 | 161 | 216 | 185 |
| flight Terasa to Kulturpark | 239 | 205 | 239 | 216 |
| finale | 396 | 233 | 324 | 261 |

"After" is measured on the final branch, with the new weather of main (S0036) and with every special floor in all finished towers. Such a tower has up to 11 materials instead of 3, which the
first version missed (269 calls in the Christmas finale of `s17-finale.mjs`); `js/district-towers.ts` gives them to the same batches now. In play with rain: 200 (Christmas 207), with a storm: 198 (205).

The same frame with the batches on and off differs by more than 6 of 255 in at most 0.4 % of the pixels (rain, storm and snow on Juzna; finished towers 0.01 %).

### Part 2: the walker of Juzna

Cause: walking routes are planned at least 0.8 m clear of the asphalt, but a walker who makes way for others could go up to 0.88 m from the line of the route. Where a footway runs
along a street (Juzna, at (-26.6, 118)) two walkers side by side stood 8 cm on the asphalt for seconds. Both numbers are one now (`WALK_REACH`, 0.8 m, `js/core/path-clip.ts`). The rules
of the cars, the crossings and the limits of the check are untouched. `tests/core/walk-routes.test.ts` tests every route of all plots (red with 0.88 on four plots).

| `s6-34-traffic-soak.mjs`, frames a walker stood on asphalt | seed 1 | seed 2 | seed 3 |
|---|---:|---:|---:|
| High, before | 220 (Juzna) | 165 (Juzna), 1 (Hlavna south) | 4 (Hlavna south) |
| High, after | 0 | 0 | 0 |
| Low, after | 0 | 0 | 0 |

Every other counter of the check is 0 too, before and after.

### Part 3: loose ends of pavements

Cause: a planned sidewalk was cut where something stood in its way and then ended there, and the footways of OpenStreetMap often stop short of what they lead to. The rule for every loose
end (`js/core/walk-ends.ts`): not drawn as far as another pavement runs beside it; else on to the next pavement, street or wall within 8 m; else cut back to the last pavement or crossing it
touches, or left out. It runs before anything is placed, for the near rings and the tiles. Streets, zebras, tram lines, stops and all routes are the same as before.

Two sides of a border must decide alike. Along the borders of tiles, and in the 12 m where a near ring hands over to them, pavements are left as they are. The tiles read slits 48 m past
their border instead of 12, and a slit on the hand-over line comes whole from the tile. So the order is now: first `build-osm-level.mjs kosice corridor`, then `road-patches.mjs kosice`.

| `tests/even-limits.json`, before / after | Terasa | Hlavna south | Kulturpark | Juzna | Cathedral | tiles (not limited) |
|---|---:|---:|---:|---:|---:|---:|
| loose ends (new kind `walk`; before: main, same measure) | 137 / 2 | 78 / 3 | 175 / 4 | 113 / 5 | 73 / 8 | 2705 / 238 |
| of them on lawn | | 1 after | | | | 727 / 74 |
| gap | 7 / 3 | 3 / 3 | 2 / 2 | 13 / 5 | 0 / 0 | 150 / 78 |
| crumb | 14 / 8 | 18 / 14 | 16 / 11 | 10 / 9 | 4 / 3 | 313 / 205 |
| sliver | 23 / 22 | 33 / 33 | 25 / 20 | 25 / 21 | 16 / 12 | 501 / 454 |
| parkkerb | 13 / 5 | 14 / 12 | 27 / 27 | 14 / 7 | 7 / 7 | 645 / 361 |
| seams to the tiles | 18 / 10 | 15 / 10 | 4 / 4 | 10 / 3 | 5 / 4 | tile to tile 32 / 23 |

The other kinds are unchanged on the plots; in the tiles `kerb` is 394 (393).

Left: on the plots all but one (Hlavna south (133.8, -137.2), on lawn) are dead ends of OpenStreetMap on paved ground. In the tiles 74 still end on a lawn: 36 in the open,
10 under a near ring (seen only from another plot or in a flight) and 28 along the borders, where pavements are left alone, e.g. Terasa (190, 245), 7 m past the hand-over. Changing them there too left 52, but broke the seams (Cathedral 8, limit 5), so that was taken back.
