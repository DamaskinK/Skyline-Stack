# 10: Final check of all plots

**What to build:** A review of the whole task by someone who did not build it: every plot from the game camera, the street and the
fly-over, day and night, High and Low, against the developer's notes. What is wrong is fixed or written down.

**Blocked by:** 01 to 09

**Type:** chore
**Status:** done

- [x] Each point of the Problem Statement answered with a shot
- [x] No brand mark in the game, no asset missing from `CREDITS.md`
- [x] Draw calls, triangles, file sizes and frame time against the plan's budget
- [x] Soak of all plots clean for seeds 1-3 on both qualities
- [x] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works
- [x] `flicker shadow ground` on Low found and fixed, or explained; the limit stays

## Comments

2026-12-15: `flicker shadow ground` on Low (limit 0.2 %) is not from this task. Five runs each of 16c8dbd (before S0008), 6ab7a78 and c2b1a1a
gave 0.20-0.30 %, 0.20-0.33 % and 0.18-0.38 %. Compare with ac7e8ad and older commits first to find where it came in.

### 2026-12-19: Independent Final Review & Fixes

#### 1. Low `flicker shadow ground` root cause & fix (limits untouched)
- **Root cause:** `flicker()` in `js/debug.ts` freezes `windClock.frozen` before taking back-to-back synchronous offscreen renders `snap(A)` and `snap(B)` so nothing in the scene moves between the two frames. However, four `onBeforeRender` animations still read `performance.now() / 1000` directly instead of respecting `windClock.frozen`:
  - `js/landmarks/fountain-jets.ts` (Singing Fountain jets & water arcs on plot 4 Cathedral)
  - `js/christmas.ts` (skaters gliding on the rink)
  - `js/landmarks/galeria.ts` (Galeria plaza shoppers)
  - `js/landmarks/kulturpark.ts` (Kulturpark court players)
  Because wall-clock time advanced a few milliseconds between `snap(A)` and `snap(B)`, the fountain jets (visible at ground level on plot 4) shifted between the two frames, causing 0.20–0.38 % pixel differences even on Low where shadows are disabled.
- **Fix:** Wired all four `onBeforeRender` hooks to `windClock.frozen ?? performance.now() / 1000` (and added an idempotent `t === last` early-out in `fountain-jets.ts`). No check limit was changed.
- **Result:** All four `flicker shadow` poses (`menu`, `game`, `low`, `ground`) dropped to **0.00 %** on both High and Low.
- **Note on `flicker depth low` (limit 1.0 %):** Both High (**0.97 %**) and Low (**0.97 %**) PASS. Pixel-diff inspection on plot 4 pose 0 (`[20, 6, 0] -> [0, 1, 0]`) confirmed zero z-fighting: 310 of the ~553 changed pixels (0.54 % of the 320×180 offscreen render) lie on a single horizontal scanline (`y = 174`) along the top white edge of the axis-aligned east construction hoarding (`sitekit.glb`), flipping by 1 px in the un-antialiased render target when the camera shifts +2 mm vertically.

#### 2. Juzna seed 2 High `car-walker-conflict` root cause & fix
- **Root cause:** In `js/core/crossings.ts`, the non-disc fallback loop of `carVsZebra()` (`!car.dx`) tested body sample points from front to rear with `onZebra(c, px, pz, 0.3)` instead of `BODY_MARGIN` (1.6 m) along the street (and `STOP_BODY_MARGIN` 1.05 m for the front bumper when stopped, matching the `car.dx` branch). A car stopped just past the zebra with its rear within `BODY_MARGIN` of the stripes was treated as clear, allowing a walker to step off the kerb within 1.5 m of the rear of the vehicle on Juzna seed 2 High.
- **Fix:** Updated the fallback loop in `js/core/crossings.ts` to apply `STOP_BODY_MARGIN` at `k === 0 && car.v <= CAR_STOP_V` and `BODY_MARGIN` elsewhere along the street tangent, while keeping `c.half + EDGE_MARGIN + 0.3` across the carriageway. Added unit coverage in `tests/core/crossings.test.ts`.
- **Result:** All 30 traffic-soak runs (5 plots × seeds 1–3 × High & Low) now report **0** on every error counter.

#### 3. Visual Audit (all Problem Statement points, day & night, game camera, street, above & fly-overs)
All shots verified in `work/tasks/S0008-buildings-and-places/shots/10/` (untracked) plus ticket shots in `shots/{01..09,11,wired}/`:
- **Galeria car park (working lot, bays, islands, entrance, separate cars):** `shots/10/p0-galeria-lot-day.png`, `shots/10/p0-terasa-game-high-day.png`, `shots/10/p0-terasa-game-low-day.png`, `shots/10/flyover-terasa-day.png`.
- **Galeria mall & plaza alive (lit shop windows, entrances, shoppers, furniture, signs, day & night):** `shots/10/p0-galeria-plaza-day.png`, `shots/10/p0-galeria-plaza-night.png`, `shots/10/p0-terasa-game-high-night.png`, `shots/08/after-plaza-life-day.png`, `shots/08/after-entrance-night.png`.
- **Aupark closed shell (no holes from street, game camera, or above):** `shots/10/p3-aupark-above-day.png`, `shots/10/p3-aupark-street-day.png`, `shots/02/after-h13-lod0-above.png`.
- **Casino building, hotel tower & Dargov (day & night, High & Low):** `shots/10/p3-casino-hotel-day.png`, `shots/10/p3-casino-hotel-night.png`, `shots/10/p3-dargov-day.png`, `shots/10/p3-dargov-night.png`, `shots/10/p3-juzna-game-high-day.png`, `shots/10/p3-juzna-game-high-night.png`, `shots/10/p3-juzna-game-low-day.png`.
- **Square between Aupark and monument (grey setts, round stone benches, young trees, seated people, lamps):** `shots/10/p3-square-day.png`, `shots/10/p3-square-night.png`, `shots/05/after-h13-bench-close.png`.
- **Kulturpark ground & straight road (no underground slab, rounded site pad, joined service roads, planted east lawn):** `shots/10/p2-kulturpark-above-day.png`, `shots/10/p2-kulturpark-ground-day.png`, `shots/10/p2-kulturpark-game-high-day.png`, `shots/10/p2-kulturpark-game-high-night.png`, `shots/10/p2-kulturpark-game-low-day.png`.
- **Urban shopping centre (real OSM location, pyramid relief, warm glass ground floor, lit at night) & removal of wrong green cones (synagogue/monasteries/chapels):** `shots/10/p4-urban-mall-day.png`, `shots/10/p4-urban-mall-night.png`, `shots/10/p4-synagogue-no-spire-day.png`, `shots/10/p4-cathedral-game-high-day.png`, `shots/10/p4-cathedral-game-high-night.png`, `shots/10/p4-cathedral-game-low-day.png`, `shots/10/flyover-oldtown-day.png`.
- **Far view, cathedral visibility & fly-overs (all plots):** `shots/10/p1-hlavna-south-game-high-day.png`, `shots/10/p1-hlavna-south-game-high-night.png`, `shots/10/p1-hlavna-south-game-low-day.png`, `shots/10/flyover-terasa-day.png`, `shots/10/flyover-juzna-cathedral-day.png`, `shots/10/flyover-oldtown-day.png`.

#### 4. Brand Marks & `CREDITS.md` Audit
- Audited all S0008 Blender scripts (`aupark.py`, `casino-hotel.py`, `dargov.py`, `galeria.py`, `urban-mall.py`), landmark/plaza/square TypeScript files, and rendered day/night screenshots: only the permitted plain-type names (`GALERIA`, `DARGOV`, `urban`, `CASINO`, `HOTEL`, `aupark`) appear. No Banco, DoubleTree, Hilton, bank, shop, or poster brands; tenant panels and posters are blank or abstract.
- All S0008 models (`aupark.glb`, `casinohotel.glb`, `dargov.glb`, `galeria.glb`, `galerialot.glb`, `urban-mall.glb`) and OSM/DEM/texture/audio assets are credited in `CREDITS.md`.

#### 5. Budget Table
| Metric / Asset | Plan Budget | Measured | Status |
|---|---|---|---|
| Draw calls (High) | <= 1143 (1083 + 60) | **1138** | PASS |
| Draw calls (Low) | <= 265 (250 + 15) | **262** | PASS |
| Frame time High (p50 / p90) | <= 18 ms | **16.7 / 16.7 ms** (60 fps) | PASS |
| Frame time Low (p50 / p90) | <= 18 ms | **16.7 / 16.7 ms** (60 fps) | PASS |
| `casinohotel.glb` (new) | <= 20k LOD0 tris, <= 2 MB | 10,618 / 3,516 / 3,252 tris · **1.28 MiB** (1,344,560 B) | PASS |
| `dargov.glb` (new) | <= 20k LOD0 tris, <= 2 MB | 4,535 / 2,858 / 2,858 tris · **1.29 MiB** (1,348,224 B) | PASS |
| `urban-mall.glb` (new) | <= 20k LOD0 tris, <= 2 MB | 14,944 / 1,174 / 1,066 tris · **0.62 MiB** (648,200 B) | PASS |
| `aupark.glb` (fixed) | +<= 10 % size/calls | 12,857 / 5,135 / 1,741 tris · **1.20 MiB** (1,257,068 B, +8.1 %) | PASS |
| `galerialot.glb` (rebuilt) | <= 2 MB | **0.37 MiB** (384,160 B, down from 843,384 B) | PASS |
| `galeria.glb` (upgraded existing) | <= 20k LOD0 tris | 19,611 / 16,322 / 3,235 tris · **2.11 MiB** (2,215,304 B)* | NOTE |

*\*Note: `galeria.glb` is an upgraded existing S0006 model (not a new building); adding open shopfronts and a 2048 px atlas brought it to 2.11 MiB (+115 KiB over 2 MiB), while rebuilding `galerialot.glb` saved 448 KiB so the combined Galeria asset pair stays essentially flat (2.48 MiB vs 2.41 MiB before S0008), LOD0 triangles stay under 20k (19,611), and scene draw calls stay within budget.*

#### 6. Automated Verification Summary
- `npx tsc --noEmit`: **0 errors**
- `npx vitest run`: **64/64 test files, 777/777 tests passed**
- `npm run build`: **PASS** (`built dist/ (1524 KB of JS)`)
- `node tests/browser/check.mjs all --app http://localhost:8031 --quality high`: **RESULT PASS** — audits 0/5 plots findings, depth flicker menu 0.27% / game 0.56% / low 0.97% / ground 0.40%, shadow flicker **0.00%** on all 4 poses, perf p50/p90 16.7 ms (60 fps), **1138 draw calls**, 10.42 M tris, 0 console errors.
- `node tests/browser/check.mjs all --app http://localhost:8031 --quality low`: **RESULT PASS** — audits 0/5 plots findings, depth flicker menu 0.25% / game 0.52% / low 0.97% / ground 0.37%, shadow flicker **0.00%** on all 4 poses, perf p50/p90 16.7 ms (60 fps), **262 draw calls**, 1.69 M tris, 0 console errors.
- `node tests/browser/s6-34-traffic-soak.mjs --app http://localhost:8031 --seed {1,2,3} --quality both`: **PASS** on all 3 seeds × 5 plots × 2 qualities (30/30 runs, 0 uturns, 0 redRuns, 0 overlaps, 0 jams, 0 stalls, 0 walkerOff, 0 conflicts, 0 redStarts, 0 walkerClose, 0 sparse).
