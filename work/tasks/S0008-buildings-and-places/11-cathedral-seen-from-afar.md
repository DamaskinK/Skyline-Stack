# 11: The cathedral and the tall landmarks are seen from every plot

**What to build:** From the Juzna trieda plot (about 500 m south) the Cathedral of St. Elisabeth cannot be made out: in the developer's
screenshot of 2026-12-18 (game camera, Clear, High) the old town on the left shows red roofs and small spires but not the cathedral's tower
and roof. The developer asked earlier for a much longer draw distance; the cathedral is the one that matters. From every plot the cathedral
(and the other tall landmarks: St. Urban's tower, the theatre) must show at full outline at any distance inside the city, in clear weather.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** done

- [x] The cause is named (LOD distances, a far cut-off, loading only near plots, fog, the far-city replacing it, the camera's far plane)
- [x] From the game camera of each plot the cathedral is seen where it really stands, with its tower; shots of each plot, High and Low, looked at
- [x] Fog and storm may still hide it (S0010 02); clear weather shows it
- [x] Budget: High at most +6 draw calls, Low at most +2 (the far LOD of the cathedral is cheap)
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

### Root causes
Two causes prevented St. Elisabeth Cathedral (and the tall old-town landmarks at long range) from reading clearly from every plot in clear weather:

1. **Broken `cathedral_LOD2` mesh in `cathedral.glb` (from 380 m out).** The Blender decimation for `cathedral_LOD2` tore the north tower and roofs into spikes and floating triangles. Because `LOD_DIST.cathedral = [0, 150, 380]`, every plot outside the cathedral square itself — Juzna trieda (517 m), Hlavna-south (671 m), Kulturpark (679 m), and Terasa (1894 m) — switched to `LOD2` and showed the shredded spikes instead of the cathedral outline. St. Urban's tower (`st-urban`, LOD2 at 320 m), State Theatre (`state-theatre`, LOD2 at 400 m), and St. Michael's Chapel (`st-michael-chapel`, LOD2 at 300 m) were inspected at 450 m and had intact LOD2 meshes.
2. **Uncapped linear fog on landmark materials past `fog.far` (~1.67 km).** `js/far-ring.ts` and `js/baked-facades.ts` cap clear-weather fog with `HAZE_FOG_GLSL` (leaving distant silhouettes readable while keeping `fogFactor = 1.0` when `fogFar < 500 m`), whereas `blenderModel` in `js/landmarks/kosice.ts` used default Three.js linear fog. From the Terasa plot (cathedral 1894 m, St. Urban's tower 1908 m, State Theatre 1913 m), landmarks exceeded `fog.far` (~1669 m) and turned into flat sky-colour silhouettes even in Clear weather while the hills and far city behind them remained visible.

### Fix (`js/landmarks/kosice.ts`)
- Added `FAR_FROM_LOD1 = new Set(['cathedral'])`: `blenderModel` reuses `levels[1]` (cloned without shadow casting) as `LOD2` for the cathedral, keeping the intact tower and roof outline at `>= 380 m` with the same three meshes (0 extra draw calls).
- Applied `HAZE_FOG_GLSL` (from `js/baked-facades.ts`, with `customProgramCacheKey = () => 'landmark-haze'`) to `blenderModel` materials so landmarks match the far city's clear-weather haze cap out to any city distance while thick fog, rain, snow, and storm (`fogFar < 500 m`) still hide them (S0010 02).

### Verification
- **All 5 plots, High & Low (Clear):** Game-camera shots (`shots/11/after-{terasa,hlavna-south,kulturpark,juzna,cathedral}-{high,low}.png`), aimed shots from every plot (`shots/11/haze-{terasa,hlavna-south,kulturpark,juzna,cathedral}-aim.png`), and far-LOD comparison sheet (`shots/11/m-far.png`) inspected. St. Elisabeth Cathedral, St. Urban's tower, and State Theatre show clean outlines at every distance (88 m to 1913 m), including from Juzna trieda (517 m) and Terasa (1894 m).
- **Weather (S0010 02):** Juzna trieda verified in Clear (`fog.far = 1659 m`, cathedral clear), Fog (`fog.far = 117 m`, cathedral hidden), and Storm (`fog.far = 175 m`, cathedral hidden) (`shots/11/weather-juzna-{clear,fog,storm}.png`).
- **Budget & draw calls:** Delta is `+0` High and `+0` Low (same 3 meshes for cathedral LOD2, shader-only fog cap). Measured by `check.mjs all`: High `1132` draw calls (budget `<= 1143`, 60 fps, p50/p90 16.7 ms, **PASS**); Low `262` draw calls (budget `<= 265`, 60 fps, p50/p90 16.7 ms; all 5 plot audits 0 findings; only pre-existing Low flicker `depth low` 1.00% / `shadow ground` 0.20% tracked in S0008 10).
- **`npm test`:** `tsc --noEmit` and `vitest run` green.
