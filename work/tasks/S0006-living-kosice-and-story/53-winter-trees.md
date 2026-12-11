# 53: Winter trees in snow (bare, snowy, festive)

**What to build:** Developer (2026-12-11): in snow the trees cannot stay green with leaves; add models for a New Year mood. Modeler: `scripts/blender/winter-trees.py` -> `assets/models/winter-trees.glb` (Draco), low-poly in the style of `js/vegetation.ts` trees: (a) 3 variants of a bare deciduous tree with snow on the branches, (b) 2 snowy spruces, (c) 1 spruce with warm string lights and a few baubles (emissive material for the bulbs). Each variant as one mesh with vertex colours, pivot at the trunk base, about the size of the current trees, a LOD (simpler mesh) per variant; triangle budget small enough to instance hundreds (bare tree <= 400 tris LOD0). EEVEE preview PNG, looked at. Builder (wiring, after the model): when the weather is snow (and snow cover > 0), swap the green trees for the winter variants (instanced, same positions; mix: most bare, some spruce, festive spruces near squares and the site); back to green when snow ends; Low keeps 60 fps; CREDITS.md row (own work).

**Blocked by:** 13 (done)

**Type:** feature
**Status:** ready-for-agent

- [ ] Model + preview (modeler).
- [ ] Wired in snow on two plots, screenshots (`shots/53`), `npm test`, `check.mjs all` PASS, Low 60 fps in snow.

## Comments
