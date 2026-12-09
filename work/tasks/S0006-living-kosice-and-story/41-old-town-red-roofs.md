# 41: Red tiled roofs in the old town

**What to build:** Developer: in the centre most roofs are red (terracotta tiles, pitched, some with dormers), ours are bare flat grey. On the centre plots (cathedral, hlavna-south, and old-town parts of other plots: buildings with OSM `roof:shape` pitched, or in the historic core polygon) give near-ring houses pitched terracotta roofs (gable / hip by footprint, ridge along the long side, a few dormers and chimneys), with slight colour variation per house; far facades and far ring follow with a cheap red roof colour. Modeler builds the roof kit pieces if needed (`scripts/blender/`), builder wires them. Compare with `ref/centre-satellite.webp` from the same height.

**Blocked by:** None (modeler part may run in parallel with 40)

**Type:** feature
**Status:** ready-for-agent

- [ ] A top-down shot of the centre plot reads mostly red like the satellite (`shots/41`, local).
- [ ] Low preset stays within budget (draw calls and fps as before ±10 %).
- [ ] `npm test`, `check.mjs all` pass.

## Comments

### 2026-12-10, skyline-modeler: no new roof models needed, the roofs are procedural
- Pitched roofs are built in code: `js/near-ring.ts` `pitchedRoof` (hip, ridge along the long axis) and `gableRoof` (gable, ridge along the long side, plaster gable ends), tinted per house from `ROOF_COLORS` (seven terracotta shades) on the tiling `roof_tiles_{col,nrm}.webp` (clay plain tiles, 4 m period, from `scripts/blender/roofprops.py`). Dormers come from the house kit (`old_dormer` in `housekit.glb`, `addDormers` in `js/house-kit.ts`), chimneys, roof windows and gutters from `roofprops.glb` (`js/roof-props.ts`).
- Why the centre reads grey: `near-ring.ts` line ~517 gives a house a pitched roof only when `(old || barracks) && area < 1500 && convexish(p) && rectAxis(p) !== null`. Most old-town footprints are L / U shaped or courtyard blocks, fail `convexish` / `rectAxis` and get `fillPoly(flats, ...)`, the grey flat roof. The fix is builder work: a roof for non-rectangular footprints (split into rectangles along the street front and roof each, or a straight-skeleton hip), `roof:shape` from OSM where tagged, and a terracotta tint for the far facades / far ring. The existing tile texture, colours, dormer and chimney pieces cover the look; nothing to model.
