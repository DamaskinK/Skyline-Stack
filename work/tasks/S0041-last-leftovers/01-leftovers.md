# S0041 01: the last leftovers

**Status:** done

- [x] 1. The High finale stays at or under 1120 draw calls, normal and Christmas, with special floors, and looks the same
- [x] 2. No generated house stands in the loading bay behind Galeria
- [x] 3. The dark line and the change of grass tone along the borders of the city tiles

## Comments

### 1. The finale

In the worst frames about 330 calls were people and bicycles (a person is one mesh, a cyclist 13); the finished towers were 56 to 103. So the people, dogs and bicycles are drawn together in the finale
(`LiveBatch` of `js/low-batch.ts`, already used on Low), with their shadows, and the towers keep their materials. The switch is `setFinaleBatches`, beside the ranges of the finale. Play and flights on High are as before.

Same frame, batched and single: 0.1 to 0.6 % of the pixels differ, two equal frames differ by 0.15 to 1.07 %. The only thing left out is the shadow of a person more than 30 m outside the view.

### 2. The loading bay

OpenStreetMap has two low parts of the mall inside the loading bay, without a height, so they became houses of four storeys. Rule: no house stands in the yard of a landmark (`KOSICE_YARDS` in
`js/core/landmark-sites.ts`): `planNearRing` drops them for the near ring and the tiles, the footprints of Galeria do it for the far ring. Test in `tests/core/courts.test.ts` over all plans and tiles.
The bake (from the saved response of S0040) changed one tile, `2_4.json`, and the index.

### 3. The borders of the tiles

- **The dark line**: every chunk of the tiles has a skirt 3 m down round its edge, against slits beside a hidden chunk. Seen from above a skirt is a line on the border, and the depth bias of the ground grows with the
  slope, so the upright skirt won against the ground beside it. A skirt now folds away where the chunk beside it shows.
- **The tone**: the lawns of the tiles were drawn as never mown, those of the near ring as a park: no mown strips and a drier green from 238 m on. The tiles now use the same table (`MOW` in `js/core/ground-plan.ts`).
- **Low**: the lawns of the tiles are a tint of the bare ground there, far paler than the lawn of the near ring. The tinted ground takes the colour of the near ring's lawn now (`lawnOnEarth` in
  `js/ground-life.ts`), in the same draw call. No bake was needed for any of this.

### Numbers

`s33-calls.mjs`, the highest frame (limits: High 1143, Low 265), finished towers with every special floor:

| | High, normal | High, Christmas | Low, normal | Low, Christmas |
|---|---:|---:|---:|---:|
| finale, before | 1154 | 1102 | | |
| finale | 858 | 948 | 234 | 262 |
| flights | 872 | 900 | 241 | 250 |
| play | 749 | 813 | 199 | 210 |
| snow | 749 | 808 | 200 | 207 |

- `s16-corridor.mjs` and `s17-flights.mjs` pass on High and Low, p90 16.7 ms. Types are clean.
- Vitest: shard 1 passes (570). In shard 2 the runner lost contact with `road-traffic.test.ts` while the browser checks loaded the machine; the other 47 files passed there, and that file passes alone (30).
- `check.mjs all --plot 0`: 60 fps, audit without findings, but the depth flicker is over its limit of 1.0 %, as it was before this ticket. High, same command, before and after: game view 1.10 and 1.09 %, now
  1.08 to 1.10 %; low camera 1.10 %, now 1.09 to 1.10 %. Low: low camera 1.12 %, now 1.11 to 1.13 %. The limit stays.

### Open

- On Low the footways of the tiles stay without snow in winter and without a paving pattern, so they still change at the border of the near ring. They share one mesh with the streets.
