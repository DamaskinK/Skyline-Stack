# 53: Winter trees in snow (bare, snowy, festive)

**What to build:** Developer (2026-12-11): in snow the trees cannot stay green with leaves; add models for a New Year mood. Modeler: `scripts/blender/winter-trees.py` -> `assets/models/winter-trees.glb` (Draco), low-poly in the style of `js/vegetation.ts` trees: (a) 3 variants of a bare deciduous tree with snow on the branches, (b) 2 snowy spruces, (c) 1 spruce with warm string lights and a few baubles (emissive material for the bulbs). Each variant as one mesh with vertex colours, pivot at the trunk base, about the size of the current trees, a LOD (simpler mesh) per variant; triangle budget small enough to instance hundreds (bare tree <= 400 tris LOD0). EEVEE preview PNG, looked at. Builder (wiring, after the model): when the weather is snow (and snow cover > 0), swap the green trees for the winter variants (instanced, same positions; mix: most bare, some spruce, festive spruces near squares and the site); back to green when snow ends; Low keeps 60 fps; CREDITS.md row (own work).

**Blocked by:** 13 (done)

**Type:** feature
**Status:** ready-for-agent

- [x] Model + preview (modeler).
- [ ] Wired in snow on two plots, screenshots (`shots/53`), `npm test`, `check.mjs all` PASS, Low 60 fps in snow.

## Comments
- 2026-12-11 modeler: `scripts/blender/winter-trees.py` -> `assets/models/winter-trees.glb` (49 KB, Draco, needs `DRACOLoader`). Own work, no references needed (stylised, sized after `js/vegetation.ts`: trunk ~2.2-2.6 m, bare crown ~6x7 m, spruces 6.4-7.6 m tall, 4.6-5.2 m wide).
  Nodes (game frame, y up, pivot at the trunk base, no transform on the node), triangles LOD0 / `_lod`: `bare_0` 319/71, `bare_1` 262/71, `bare_2` 319/71, `spruce_0` 210/82 (tall, slim), `spruce_1` 202/82 (short, wide, more snow), `festive_0` 554/202.
  Materials: `winter_tree` (vertex colours in COLOR_0, linear, flat per-face colours: bark, snow on the upward faces, needles) and `tree_lights` (bulbs only: base 0xffc477, emissive 0xffb45a, KHR emissive strength 3). Baubles and the gold star use `winter_tree` (vertex colour). So `festive_0` / `festive_0_lod` have two primitives (GLTFLoader gives a Group with two Meshes); every other node is one Mesh with one primitive.
  Previews (local, not committed): `shots/53/row-side.png`, `row-game-40m.png`, `row-game-70m.png`, `row-top.png` (LOD row behind), `festive-dusk.png`, `festive-dusk-game.png`.
  Wiring note for the builder: load once, take each node's geometry and swap it in for the green `treeGeometry(v)` per instanced batch (same matrices, same `swayMaterial` on a `MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })`; the instance tints of `addTrees` multiply the snow too, so use a whiter tint list in winter). Festive: two InstancedMeshes (tree + `tree_lights` geometry) sharing the matrices; make the lights material glow at night like the other `glowMats` (MeshBasic or emissive, no shadow). Use `_lod` beyond ~150 m or for Low. Not added to any manifest yet (the builder chooses which manifest loads it, with `bytes` 50164). Status left `ready-for-agent` for the wiring.
