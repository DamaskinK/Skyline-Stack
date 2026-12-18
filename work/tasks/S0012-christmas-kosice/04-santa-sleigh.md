# 04: Santa's sleigh instead of the balloon

**What to build:** With the theme on, a sleigh with Santa and reindeer flies the balloon's route (or a better one over the plot) instead of the
hot-air balloon, with a soft bell sound when near. Original model, three LODs.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** claimed
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] Model in the Blender pipeline, at most 8k triangles at LOD0, simple leg motion of the reindeer, a light at night
- [ ] Never crosses the crane, the tower being built or buildings; theme off shows the balloon as before
- [ ] Shots from the game camera, day and night, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low

## Comments

### Model built

Original stylized low-poly Santa's sleigh and 4-reindeer harness team built headlessly in Blender 5.3 (`scripts/blender/sleigh.py`) to harmonize with Kosice winter kits (`christmas-kit.py`) and landmarks, with zero brand marks.

- **GLB path:** `assets/models/sleigh.glb` (Draco + WebP, **257.3 KB** / 263,464 bytes)
- **Rebuild command:**
  ```bash
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/blender/sleigh.py -- assets/models/sleigh.glb --previews work/tasks/S0012-christmas-kosice/shots/04
  ```
- **Coordinate frame & forward axis:** Game / Three.js right-handed coordinates (`1 unit = 1 m`), **`+Z` forward** (reindeer noses at `+Z`, sleigh tail at `-Z`), **`+Y` up** (runner base sits near `y = 0`), `+X` left / `-X` right (Rudolph is the right-lead reindeer at `x = -0.70`, facing the inner tower side on a clockwise orbit, with head raised proudly so his glowing red nose is visible from both side profiles).
- **Bounding box / scale (LOD0, rest pose):**
  - `min = (-1.301, 0.012, -5.446)`, `max = (1.301, 3.319, 5.551)`
  - `size = 2.60 m (W) x 3.31 m (H) x 11.00 m (L)` (generous ~1.25x hero scale for sky readability from the game camera)
- **Node contract (3 LODs, identical 5-mesh rig under each root group):**
  - Root groups: `sleigh_LOD0`, `sleigh_LOD1`, `sleigh_LOD2` at `(0, 0, 0)` (each ready for `THREE.LOD.addLevel`)
  - Child mesh nodes under `sleigh_LOD<n>`:
    - `sleigh_body_LOD<n>` — pivot `(0, 0, 0)`: ornate red-and-gold sleigh with sweeping curved runners, gold S-scrollwork, plush white fur backrest trim, glowing front brass carriage lantern, festive side rail fairy bulbs, stuffed burlap gift sack & wrapped presents, jolly Santa holding reins, harnesses/traces, and 4 reindeer bodies/necks/heads/branching antlers/collars/bells
    - `sleigh_legs_lead_f_LOD<n>` — pivot `(0, 1.34, 4.57)`: lead pair front legs (shoulder pivot)
    - `sleigh_legs_lead_b_LOD<n>` — pivot `(0, 1.36, 3.43)`: lead pair back legs (hip pivot)
    - `sleigh_legs_rear_f_LOD<n>` — pivot `(0, 1.18, 1.72)`: rear pair front legs (shoulder pivot)
    - `sleigh_legs_rear_b_LOD<n>` — pivot `(0, 1.20, 0.58)`: rear pair back legs (hip pivot)
- **Gallop animation contract (local X rotation around each pivot):**
  ```ts
  lead_f.rotation.x =  Math.sin(t) * 0.44;
  lead_b.rotation.x = -Math.sin(t + 0.45) * 0.44;
  rear_f.rotation.x =  Math.sin(t + 1.15) * 0.44;
  rear_b.rotation.x = -Math.sin(t + 1.60) * 0.44;
  ```
  Upper leg caps are tucked inside the torsos so swings up to `±28°` stay seamless with zero joint gaps.
- **Night light coordinates (local sleigh frame, optional point light / halo attachment):**
  - Front brass carriage lantern bulb: `(0.0, 1.90, -0.96)`
  - Rudolph glowing red nose: `(-0.719, 2.361, 5.475)`
- **Triangle counts & mesh integrity (0 open edges, 0 non-manifold edges on all 15 meshes):**
  - `LOD0`: **7,434 tris** (`body`: 6,474; `legs_lead_f/b`, `legs_rear_f/b`: 240 each) — under 8,000 budget
  - `LOD1`: **4,322 tris** (`body`: 3,810; leg nodes: 128 each)
  - `LOD2`: **2,422 tris** (`body`: 2,038; leg nodes: 96 each)
- **Materials & draw calls:**
  - **1 shared PBR atlas material (`sleigh_atlas`)** across all 15 meshes (3 packed 512x512 WebP textures: `sleigh_color` 49.8 KB, `sleigh_orm` 50.3 KB with Cycles-baked AO + roughness + metallic, `sleigh_emit` 7.6 KB lighting the front lantern glass, side fairy bulbs, prow star gem, and Rudolph's red nose).
  - Set `mat.emissiveIntensity = atm.night * 3.0` (0 by day, glowing warmly at night — same `emissiveMap` pattern as Kosice landmarks).
  - **5 draw calls per active LOD** (1 primitive per mesh, net +2 over the 3-draw-call hot-air balloon it replaces).
- **EEVEE previews inspected (`work/tasks/S0012-christmas-kosice/shots/04/`, untracked):**
  - `sleigh-hero-3q.png` (3/4 front-right daylight hero)
  - `sleigh-side-day.png` (full side profile daylight)
  - `sleigh-closeup-santa.png` (Santa, sleigh scrollwork, seat, sack & wrapped presents)
  - `sleigh-closeup-reindeer.png` (reindeer team, antlers, saddles, collars, bells & reins)
  - `sleigh-game-cam.png` (game camera distance & upward angle, daylight)
  - `sleigh-night-hero.png` (3/4 front night flight with lantern, rail bulbs & Rudolph glow)
  - `sleigh-night-side.png` (side profile night glow)
  - `sleigh-night-game-cam.png` (game camera distance & angle, night)
  - `sleigh-gallop-test.png` (extreme `±28°` leg articulation joint verification)
  - `sleigh-lods.png` (`LOD0` / `LOD1` / `LOD2` side-by-side comparison sheet)
