# 41: Red tiled roofs in the old town

**What to build:** Developer: in the centre most roofs are red (terracotta tiles, pitched, some with dormers), ours are bare flat grey. On the centre plots (cathedral, hlavna-south, and old-town parts of other plots: buildings with OSM `roof:shape` pitched, or in the historic core polygon) give near-ring houses pitched terracotta roofs (gable / hip by footprint, ridge along the long side, a few dormers and chimneys), with slight colour variation per house; far facades and far ring follow with a cheap red roof colour. Modeler builds the roof kit pieces if needed (`scripts/blender/`), builder wires them. Compare with `ref/centre-satellite.webp` from the same height.

**Blocked by:** None (modeler part may run in parallel with 40)

**Type:** feature
**Status:** ready-for-agent

- [ ] A top-down shot of the centre plot reads mostly red like the satellite (`shots/41`, local).
- [ ] Low preset stays within budget (draw calls and fps as before ±10 %).
- [ ] `npm test`, `check.mjs all` pass.

## Comments
