# 29: Themed blocks in the game

**What to build:** Wire the ticket 28 sets per plot (and the gold variants) in the block/tower code; Endless keeps a default. Physics unchanged (same block size and mass).

**Blocked by:** 28

**Type:** feature
**Status:** done

- [x] Screenshot of a tower on each plot incl. a gold block.
- [x] Tests green, physics determinism test unchanged.

## Comments

### 2026-12-12, builder: themed tower kits, gold variants, and district towers wired
- **Manifest (`assets/levels/kosice/manifest.json`):** Added `tower-terasa` (`tower-terasa.glb`), `tower-juzna` (`tower-juzna.glb`), `tower-kulturpark` (`tower-kulturpark.glb`), `tower-business` (`tower-business.glb`), and `tower-oldtown` (`tower-oldtown.glb`) alongside the default `tower` (`tower.glb`).
- **Kit mapping (`js/core/tower-kits.ts`):** Pure mapping from Kosice plot IDs (`terasa`, `juzna`, `kulturpark`, `hlavna-south`, `cathedral`) to kit asset IDs, floor/gold/LOD1 node names (`tw_floor_0..2(_lod1)`, `tw_floor_gold(_lod1)`), and material classification (`warmglass` checked before `glass`). Endless (`plotId = null`) and non-Kosice plots stay on the default `tower.glb` / procedural fallback; special blocks (`heavy`, `light`, `bouncy`) keep their distinct plain colors while `normal` and `golden` blocks use the plot kit.
- **Materials & gold tuning (`js/entities.ts`, `js/world.ts`):**
  - `kit_detail` -> `towerBody` (`vertexColors: true, roughness: 0.85`).
  - `kit_glass` -> `roomGlass()`.
  - `kit_brick` (Kulturpark non-LOD1) -> preserves the GLB's `MeshStandardMaterial` with embedded 512 px brick diffuse + normal maps (`vertexColors = true`, `roughness = 0.92`).
  - `kit_warmglass` -> warm amber glowing glass (`color: 0xffcf7a`, `emissive: 0xffa630`, `roughness: 0.15`, `metalness: 0.2`, `dayGlow: 0.28`, `envScale: 2.2`), pushed to `glowMats` with `world.ts` adding `dayGlow` + night `glow`.
  - `kit_gold` -> tuned in-game with the HDRI (`vertexColors: true`, `color: 0xfff4d0`, `metalness: 0.62`, `roughness: 0.22`, `emissive: 0xb8760e`, `emissiveIntensity: 0.22`, `envScale: 3.2` respected in `world.ts` `updateEnvIntensity`) so gold blocks gleam cleanly in sun and shade without turning muted.
- **Wiring (`js/level-scene.ts`, `js/entities.ts`, `js/game.ts`, `js/district-towers.ts`):** Parsed and cached kits in `WeakMap` via `setPlotTowerKits(assets)`; wired `plotId` into `makeBlockMesh`, `makeFoundation` (`tw_lobby` + `tw_sign` with `bt.sign || city`), `makeCrown`/`makeRoof` (`tw_crown`), `Game`, and `realTower` in `district-towers.ts` (completed district towers within `REAL_M` render with their plot's themed kit, verified `{ real: 3, far: 2 }` with `kit_brick` merged).
- **Verification:**
  - `npm test` (`tsc --noEmit && vitest run`): 50 test files, 539 tests passed (includes new `tests/core/tower-kits.test.ts` and untouched `tests/core/run.test.ts` physics determinism tests).
  - `node tests/browser/check.mjs all --app http://localhost:8018` (High): all 5 plot audits 0 findings, depth flicker max `0.31%` / `0.54%` / `0.95%` / `0.42%` (<= 1.0%), shadow flicker max `0.19%` (<= 0.2%), `perf p50 16.7 ms · p90 16.7 ms · 60 fps · 757 draw calls · 5473933 triangles`, 0 console errors, `RESULT PASS`.
  - `node tests/browser/check.mjs all --app http://localhost:8018 --quality low` (Low): all 5 plot audits 0 findings, depth flicker max `0.27%` / `0.51%` / `1.00%` / `0.39%` (<= 1.0%), shadow flicker max `0.06%` (<= 0.2%), `perf p50 16.7 ms · p90 16.7 ms · 60 fps · 193 draw calls · 1278942 triangles`, 0 console errors, `RESULT PASS`.
- **Screenshots (`work/tasks/S0006-living-kosice-and-story/shots/29/`, untracked):** `plot-0-terasa.png`, `plot-0-terasa-gold.png`, `plot-1-juzna.png`, `plot-1-juzna-gold.png`, `plot-2-kulturpark.png`, `plot-2-kulturpark-gold.png`, `plot-3-hlavna-south.png`, `plot-3-hlavna-south-gold.png`, `plot-4-cathedral.png`, `plot-4-cathedral-gold.png`, `endless-kosice.png`.
