# 05: Check of S0011

**What to build:** A review of the task by someone who did not build it: play one run on every plot with Steady, check the wind cap in
storm, the crane and blocks from the game camera, High and Low, phone.

**Blocked by:** 01 to 04

**Type:** chore
**Status:** done

- [x] Budget of the plan kept; physics deterministic
- [x] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works

## Comments

Independent final review of S0011 tickets 01–04 (`fe6c9df..da782f3`) against `http://localhost:8033` in worktree `.claude/worktrees/s0011`:

### Issues found and fixed during review
1. **Crane mast shadow & depth flicker (`js/entities.ts`, `scripts/blender/crane.py`, `assets/models/crane.glb`):**
   - `check.mjs all` initially failed `flicker shadow ground` on High (`0.22%`, limit `0.2%`) and Low (`0.29%`), and hit `1.01%–1.05%` on `flicker depth low` (limit `1.0%`) at the mast-adjacent angle (`210°`).
   - Root causes: (a) all crane pieces had `receiveShadow = true` (unlike the original procedural crane), causing thin-lattice self-shadow swimming; (b) on Low's coarse shadow map, `crane_mast` thin struts cast sub-texel swimming shadows onto the site; (c) `mast_section()` bars shared identical thicknesses (`0.075 m`) at diagonal/foot-strut joints (coplanar overlap) and sharp 90° flat normals doubled internal edge contrast.
   - Fix: set `receiveShadow = false` on crane rig meshes and `rig.mast.castShadow = q !== 'low'` in `js/entities.ts`; gave `mast_section()` distinct bar thicknesses (`0.080` / `0.072` / `0.060 m`) with X-truss on LOD0 (`360` tris) and N-truss on LOD1/LOD2 (`144` tris) plus welded smooth tubular normals in `scripts/blender/crane.py`, and re-exported `assets/models/crane.glb` (`475 KB`, `0` open edges, LOD0 total `9,220` / `8,292` without `crane_xmas`, assembled floor-10 crane `14,052` tris < `15k` budget).
2. **Phone portrait `#banner` overlap (`css/style.css`):**
   - On 390×844 phone portrait, `#banner` (`Steady ready (S)`) sat at `bottom: 70px` and overlapped the bottom-right `#steadyBtn` and Wind box.
   - Fix: raised `#banner` in `@media (max-width: 720px)` to `bottom: calc(218px + env(safe-area-inset-bottom, 0px)); font-size: 9px;`, placing it cleanly between `#touch` (Slow-mo) and `.br` with zero overlap (`overlapBr: false`, `overlapFocus: false`).

### Verification results
- **Typecheck & unit tests:** `npx tsc --noEmit && npx vitest run` — **61 test files, 771 tests passed** (including `wind-cap.test.ts` 7/7, `steady.test.ts` 7/7, `run.test.ts` 16/16, `wind-lean.test.ts` 4/4; physics determinism verified). Re-verified `tsc` + core wind/steady/run tests (`4 files, 34 tests`) after fixes.
- **Browser check suite (`check.mjs all`):**
  - **High:** `RESULT PASS` — placement/geometry audit `0` findings across all 5 plots (`1575 / 969 / 1493 / 1059 / 544` objects), depth flicker `0.32% / 0.61% / 0.99% / 0.43%` (<= `1.0%`), shadow flicker `0.01% / 0.01% / 0.02% / 0.10%` (<= `0.2%`), perf p50 `16.7 ms` / p90 `16.7 ms` (`60 fps`), **`1080` draw calls** (budget <= `1143`), `10,266,296` triangles, `0` console errors.
  - **Low:** `RESULT PASS` — placement/geometry audit `0` findings across all 5 plots, depth flicker `0.32% / 0.66% / 0.98% / 0.51%` (<= `1.0%`), shadow flicker `0.01% / 0.01% / 0.03% / 0.20%` (<= `0.2%`), perf p50 `16.7 ms` / p90 `16.7 ms` (`60 fps`), **`252` draw calls** (budget <= `265`), `1,655,282` triangles, `0` console errors.
- **Production build:** `npm run build` — `built dist/ (1516 KB of JS)` cleanly.
- **Playwright 5-plot & visual inspection (`work/tasks/S0011-crane-and-blocks/shots/05/`, all 21 shots inspected):**
  - **Steady across all 5 plots** (`terasa`, `hlavna-south`, `kulturpark`, `juzna`, `cathedral`): 5 consecutive perfects earned 1 Steady (`steady: 0 -> 1`, green ready button, `Steady ready (S)` banner); `KeyS` activated ~8 s calm (peak hook excursion reduced to `0.34x–0.35x`, e.g., `2.65–3.24 m -> 0.92–1.12 m`), cyan countdown timer shown and expired cleanly back to `0`; `KeyS` in FreeCam flew backwards without triggering Steady; Help screen lists `S` and updated dark steel Heavy swatch.
  - **Phone portrait (`390×844`, Low, touch):** 5 perfects earned Steady, tapping `#steadyBtn` activated Steady (`7.3s` active cyan countdown), zero overlap between `#steadyBtn`, `#anchorBtn`, `#tFocus`, and `#banner`.
  - **Wind cap in storm (Cathedral square, fixed storm):** wind gusted `12.56..17.55` sim units (HUD `35–51 m/s`, `Gusting ▲` / `Easing ▼`), hook crossed within `0.025 m` of center (`maxDz = 0.192 m` capped), landed 2 consecutive perfect drops in storm.
  - **New crane & special blocks:** verified close/far, day/night (warm amber cab windows, jib floodlights, pulsing red beacons), Christmas mode day/night (cathead fir tree + star + golden light strings), and light/heavy/bouncy blocks on High, Low, day/night, and phone portrait — crisp, distinct at a glance, zero console errors.
- Confirmed statuses and checkboxes in `01..04*.md` are all `done` and accurately ticked.
