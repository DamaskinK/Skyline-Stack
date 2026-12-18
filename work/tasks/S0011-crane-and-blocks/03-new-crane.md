# 03: New crane model

**What to build:** The crane is rebuilt in the style of the house kit and the landmarks: a tower crane with lattice mast, jib and counter-jib,
cab, counterweights, trolley and hook block, original design, no maker's brand. The hook, cable and trolley keep their game behaviour.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** done
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [x] Blender script in the pipeline, three LODs, at most 15k triangles at LOD0, lit cab and warning lights at night
- [x] The jib, trolley and hook line up with the game's hook position at every height and swing
- [x] Christmas theme still adds its decorations to the crane, or the new crane gets its own
- [x] Shots from the game camera, close and far, day and night, before and after, looked at; budget of the plan kept
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

### Model built

- **Script:** `scripts/blender/crane.py` (built with `facadekit.py`, closed-shell verified: `0` open edges across `LOD0`, `LOD1`, `LOD2`).
- **Build command:**
  ```bash
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/blender/crane.py -- assets/models --previews work/tasks/S0011-crane-and-blocks/shots/03
  ```
- **Asset:** `assets/models/crane.glb` — **477 KB** (488,952 bytes), Draco (`KHR_draco_mesh_compression`) + WebP (`EXT_texture_webp`), 1024×1024 baked atlas (`21.7 px/m` texel density).
- **Style & design:** Original top-slewing European tower crane matching the stylized Kosice `housekit` / `sitekit` palette (no maker brand marks): yellow zigzag lattice mast with internal ladder & joint flanges, fixed mast-head collar with grated platform & handrail, geared slewing ring & pedestal with twin motors, two-tone white/yellow operator cab with sun visor, dark window gaskets, windshield wiper, rear access landing & warm amber night-lit windows, cathead tower head with pinned tie-bar clevises, hoist guide sheave & anemometer, triangular jib with under-heel work floodlights, counter-jib with walkway, electrical cabinet, flanged cable winch & 5 distinct chamfered concrete ballast slabs, underslung 4-wheel trolley rolling clear of all jib struts, chamfered hazard-striped hook block with open-top grooved sheaves & forged steel hook with safety latch, concrete foundation with steel cross-ties & switch box, plus a toggleable Christmas overlay (`crane_xmas`).

#### Node contract & pivots (game frame: +x east, +y up, +z south, metres; jib points along local +x)

Every piece is exported as 3 clean single-primitive nodes `<piece>_LOD0`, `<piece>_LOD1`, `<piece>_LOD2` (24 nodes total):

| Piece | Origin / pivot | Placement & rotation in `js/entities.ts` | Key dimensions / attachment points |
|---|---|---|---|
| `crane_base` | Mast axis at ground `y = 0` | `(mx, 0, mz)`, `ry = 0` | `3.10 × 3.10 m` pad (`±1.55`, fits inside site's `3.2 m` clear box `[-15.6,-4.6,-12.4,-1.4]`), buried to `y = -0.40`, concrete top `y = 0.35`, anchor collars `y = 0.43..0.92` |
| `crane_mast` | Mast axis at section foot `y = 0` | `InstancedMesh`, stacked down from `top = jibY + MAST_TOP` (`MAST_TOP = -4.4`): place at `y = top - 3.0 * (k + 1)` while `top - 3.0 * k > 0`, `ry = 0` | `SEC = 3.0 m` tall, `MW = 1.60 m` outer chord width (`MC = 0.72 m`, fits inside `MAST_FENCE` `1.6 m`) |
| `crane_collar` | Mast axis at jib rail level `y = 0` | `(mx, jibY, mz)`, `ry = 0` | Fixed adapter & grated platform from `y = -4.40` to `-3.15`; handrail top at `y = -2.41` (15 cm below cab floor frame bottom `-2.26`) |
| `crane_top` | Mast axis at jib rail underside `y = 0` | `(mx, jibY, mz)`, `ry = yaw` (`yaw = -Math.atan2(cz - mz, cx - mx) = -Math.atan2(3, 14)`) | Jib `x = 0.62..32.0 m` (working trolley span `2.1..30.2 m`, tower axis at `r = hypot(14, 3) = 14.32 m`), bottom rail chords `y = 0..0.17`, `z = ±0.65`, top chord `y = 1.55`; counter-jib to `x = -11.0 m`; tower head apex pin `y = 7.10 m`; cab on `-z` side facing camera 0 (`y = -2.26..-0.02`) |
| `crane_beacons` | Same as `crane_top` | `(mx, jibY, mz)`, `ry = yaw` (child of slewing group) | 3 red Fresnel aviation warning light domes: tower head `(0.58, 8.50..8.78, 0.36)` (clear of `crane_xmas` fir), jib tip `(31.88, 1.12..1.38, 0)`, counter-jib end `(-10.92, 1.02..1.28, 0)` |
| `crane_trolley` | Jib axis at rail underside `y = 0` | `(tx, jibY, tz)` along jib (`tx = mx + r*cos(yaw)`, `tz = mz - r*sin(yaw)`, default `tx = cx, tz = cz`), `ry = yaw` | Wheels sit tangent on `y = 0.17` rails; chassis strictly `y <= -0.06` (zero jib clipping); hoist ropes leave the two grooved sheaves at local `(±0.30, -0.75, 0)` -> world `(tx ± 0.30*cos(yaw), jibY - 0.75, tz ∓ 0.30*sin(yaw))` |
| `crane_hook` | Game hook position `(hx, hy, hz)` | `(hx, hy, hz)`, `rotation.order = 'YXZ'`, `ry = yaw` (aligns sheaves with trolley so cables never twist), `rz = Math.atan2(hx - cx, jibY - hy) * 0.8` | Hoist ropes enter grooved sheaves at local `(±0.20, +0.40, 0)`; 4 block slings hang from forged hook throat at local `(0, -0.70, 0)` (exact match with existing `js/entities.ts`) |
| `crane_xmas` | Same as `crane_top` | `(mx, jibY, mz)`, `ry = yaw`, shown only when `xmasOn()` | Fir tree + golden star perched cleanly above cathead railing (`y = 7.15..9.80`, clear of tower-head beacon & anemometer) + warm golden light strings along jib pendant, counter-jib pendants & jib top chord |

#### Materials, night glow & draw-call budget

- **2 materials total:**
  1. `crane_atlas` (all pieces except `crane_beacons`): `map` (`atlas_color`), `roughnessMap`/`metalnessMap`/`aoMap` (`atlas_orm`, R=AO, G=roughness, B=metalness), `emissiveMap` (`atlas_emit`, `emissiveFactor = [1, 1, 1]`).
     - Night-emissive roles baked into `atlas_emit` (no channel clipping): warm golden-amber cab windows (`glass` `#ffb44c` × 0.95, lower chin/rear `glass_low` `#e29234` × 0.72), warm-white jib work floodlights (`flood` `#ffe8c0`), Christmas bulbs (`bulb` `#ffbe50`) and star (`star` `#ffce48`).
     - Clone & register `crane_atlas` in `glowMats` (`emissive.set(0xffffff); emissiveIntensity = 0`) and apply `stretchFog(...)` just like the old crane materials.
  2. `crane_beacon` (untextured PBR on `crane_beacons` only): crimson base `#d81818`, `emissiveFactor = [1.0, 0.013, 0.006]`, `roughness = 0.22`, `metalness = 0.10`.
     - Clone & apply `stretchFog(...)`; in `updateCrane(...)`, drive `emissiveIntensity` independently at night with a smooth pulse (e.g. `atm.night * (0.6 + 3.4 * (0.5 + 0.5 * Math.sin(clock * 4)))`, `0` by day) so the 3 red domes remain visible in daylight and pulse vividly at night.
- **Draw calls (assembled crane):** **8** standard (`base` + instanced `mast` + `collar` + `top` + `beacons` + `trolley` + `hook` + `cables`), **9** in Christmas mode (`+1` for `crane_xmas`) — **down from 11** on the old procedural crane (**-3 draw calls** standard / **-2** Christmas on both High and Low, comfortably inside the S0011 budget of High <= +10, Low <= +3).

#### Triangle counts per LOD

| Piece | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| `crane_top` | 4,944 | 3,468 | 2,416 |
| `crane_mast` (1 × 3.0 m section) | 408 | 240 | 192 |
| `crane_collar` | 324 | 96 | 36 |
| `crane_trolley` | 964 | 476 | 308 |
| `crane_hook` | 1,008 | 828 | 308 |
| `crane_base` | 542 | 190 | 142 |
| `crane_beacons` | 150 | 150 | 150 |
| `crane_xmas` (Christmas only) | 928 | 616 | 376 |
| **GLB total (all 8 pieces)** | **9,268** | **6,064** | **3,928** |
| **GLB total (without `crane_xmas`)** | **8,340** | **5,448** | **3,552** |
| **Assembled floor-10 crane (17 mast sections, no xmas)** | **14,868** | **9,288** | **6,624** |

Both the GLB LOD0 sum (`9,268`) and the fully assembled 10-floor crane (`14,868`) stay under the `15,000` LOD0 triangle budget. Suggested quality preset mapping: High -> `LOD0` (far / menu distant `LOD1` or `LOD2`), Low -> `LOD1` (or `LOD2` far).

#### EEVEE preview renders (all visually inspected; untracked in `work/tasks/S0011-crane-and-blocks/shots/03/`)

- Full silhouette & far views: `crane-side.png`, `crane-side-night.png`, `crane-far.png`, `crane-far-night.png`
- Close-ups: `crane-cab.png`, `crane-cab-night.png`, `crane-counterjib.png`, `crane-jibtop.png`, `crane-hook.png`, `crane-mastfoot.png`
- Gameplay cameras: `crane-game0.png`, `crane-game1.png`, `crane-game2.png`, `crane-game0-night.png`, `crane-game2-night.png`
- LOD verification: `crane-lods-sheet.png` (side-by-side LOD0 / LOD1 / LOD2), `crane-lod0.png`, `crane-lod1.png`, `crane-lod2.png`
- Christmas mode: `crane-xmas-day.png`, `crane-xmas-night.png`

### Wiring

- Wired `assets/models/crane.glb` into `js/entities.ts` (`preloadCrane`, `buildCraneRig`, `updateCrane`) and preloaded it in `prepareLook()` (`js/game.ts`) so it is ready before the boot loader hides and works on Kosice, Newtown, and the live menu.
- Implemented the full 8-piece node contract (`crane_base`, instanced `crane_mast` up to 120 × 3.0 m sections stacked down from `jibY - 4.4`, fixed `crane_collar`, yaw-slewed `crane_top`, `crane_beacons`, `crane_trolley`, `crane_hook`, and toggleable `crane_xmas` driven by `xmasOn()`).
- Cloned `crane_atlas` into `glowMats` + `stretchFog` (driving night cab windows, jib floodlights, and Christmas bulbs/star) and cloned `crane_beacon` with `stretchFog` driven independently by `atm.night` pulse in `updateCrane`.
- Swaps between `LOD0`, `LOD1`, and `LOD2` by quality preset and distance with zero allocations; removes procedural fallback meshes once loaded (net -3 draw calls standard, -2 Christmas).
- Hoist ropes connect trolley sheaves `(±0.30, -0.75, 0)` to `crane_hook.matrixWorld`-transformed sheaves `(±0.20, +0.40, 0)` with `rotation.order = 'YXZ'`, `ry = yaw`, so cables never twist; 4 block slings hang from the transformed forged hook throat `(0, -0.70, 0)`.
- Visually verified all in-game shots in `work/tasks/S0011-crane-and-blocks/shots/03/game-{day,close,far,night,highfloor,xmas-day,xmas-night}.png`.
