# 49: Kulturpark roofs and colours from the satellite (ARCUS, barracks, halls)

**What to build:** Finding of 32 (`shots/32/kp/compare.png` next to `ref/kulturpark-satellite.webp`; `shots/32/kp/south-top.png`). The layout matches the satellite, the roofs do not:
- ARCUS (long school building south of Skladna, satellite: stepped green metal roofs): it is in the OSM data (building at plot (-41, 149), 2 209 m2, 5 levels; ticket 44 wrongly said "no OSM building") but the game draws a flat grey slab. Give it green pitched / stepped roofs; its wings can be traced from the satellite (about 100 x 35 m, three steps to the south-east).
- THE GREAT block north of Skladna (plot (-40, 102), 1 646 m2): flat tan roof with roof boxes, as the satellite.
- Main barracks block (middle of the park, about 60 x 45 m): flat grey in the game, tan / beige in the satellite; the long halls north of it (Kulturpark hall, SteelPark, LitPark) are dark blue-grey in the satellite, near black in the game.
- Red roofs on the west side of Rastislavova already match.
Use the existing per-building trim hook (`buildingTrims` in `js/core/landmark-sites.ts`, `js/near-ring.ts`) or the roof builders; no new external assets (any model: modeler, CC0 or own, noted in `CREDITS.md`). Keep Low within the draw-call budget.

**Blocked by:** None

**Type:** feature
**Status:** ready-for-agent

- [ ] Top-down shot beside the satellite: ARCUS green, barracks block tan, halls dark blue-grey (`shots/49`, local), looked at.
- [ ] Street-level shot of ARCUS from Skladna; `placementAudit` 0, `npm test`, `check.mjs all` (High and Low) pass.

## Comments
