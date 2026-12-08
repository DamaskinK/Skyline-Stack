# 08: Kosice city buses (DPMK) in Blender

**What to build:** developer (`ref/photo-dpmk-bus.png`): "make buses in the style of the city too, make all models in
Blender, this is how buses look in the city." Two models through the headless Blender pipeline (ADR 0003): an
articulated 18 m bus and a solo 12 m bus in the DPMK look: white upper body, blue lower body and roof, a darker blue
band at the windows, grey articulation bellows, black window band, orange LED destination display, fleet number,
wheels that can turn. LOD0 about 3-5k triangles, LOD1 for the distance. Replace the procedural bus in `world.ts`
and in the near-ring traffic.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** ready-for-agent

- [x] Blender script and GLB in `assets/levels/kosice/`, render vs. photo side by side in Comments.
- [ ] Buses drive in the game on plots with bus routes; articulated bus bends at the joint on turns.
  (done: the buses drive in the near-ring traffic and the articulated bus bends; open: they still take the car routes, not OSM `route=bus` lines, see Comments)

## Comments

**2026-11-24, S0005 08 (modeler).** `scripts/blender/bus.py` builds `assets/levels/kosice/buses.glb` (587 KB, Draco, one 2048 atlas material `bus_atlas`: colour, ORM with baked AO, emission for LED displays and lamps):
`bus18_front`, `bus18_bellows`, `bus18_rear` (origins on the joint pivot), `bus12` (origin on the rear axle), `bus_wheel`, `bus_wheel2` (twin), each `_LOD0` / `_LOD1`; section nodes carry `extras.wheels`.
LOD0 triangles with wheels: articulated 5.5k, solo 3.4k (LOD1 about 1.6k / 1.0k). Body rings with a raked, rounded nose; wheel wells and 2.5 cm door recesses cut with Exact booleans;
livery painted in numpy per projection (sides, front, rear, roof, rims) and baked: azure lower body and roof, flush black glazing, navy header, white belt line, white sweeps up the front corners and along the black nose cap,
blue apron with a silver smile, headlight clusters, orange LED destination ("19 NEMOCNICA ŠAFÁRIKA", "23 ŤAHANOVCE"), side display, fleet numbers, number plate, tail-light columns, steel rims with hand holes; black ram-horn mirrors, roof pods and hatches, 7-fold bellows.
Game: `js/buses.ts` (instanced front / bellows / rear sections and wheels: 6 instanced meshes for all buses), `js/world.ts` places them from points on the path (front axle, middle axle, rear axle), so the rear section swings round the pivot and the bellows takes half the angle; wheels roll and the front wheels steer.
Car following now keeps 2.5 m behind the rear of the vehicle ahead (a bus is 9.4 / 16 m behind its front axle). Low quality uses LOD1. Pose script: `node tests/browser/s5-08-buses.mjs --app <url> [--plots ...] [--quality low]`.
Checks: `check.mjs all` PASS (audit 0 findings on all plots, flicker PASS), perf 2560x1440 DPR 2 High 60 fps / 583 calls, Low 60 fps / 145 calls.
References: developer's photo `ref/photo-dpmk-bus.png` (SOR NS 18 of DPMK; Michal Matys, evidencia-dopravcov.eu), Wikimedia Commons Category:Buses of Dopravný podnik mesta Košice:
https://commons.wikimedia.org/wiki/File:SOR_NB_12_City_Ko%C5%A1ice.jpg, https://commons.wikimedia.org/wiki/File:SOR_EBN_11_Ko%C5%A1ice.jpg,
https://commons.wikimedia.org/wiki/File:Amfite%C3%A1ter,_Solaris_Urbino_18.jpg, https://commons.wikimedia.org/wiki/File:Solaris_Urbino_18,_N%C3%A1mestie_osvobodite%C4%BEov.jpg,
https://commons.wikimedia.org/wiki/File:Solaris_Urbino_12_IV_Ko%C5%A1ice.jpg (older yellow / green liveries: proportions, axles, doors). Render vs. photo side by side: `bus.py --compare <photo>` writes `bus-compare.png` into the previews folder.
Open for a builder: buses follow the car routes (any street), not real bus lines (OSM `route=bus` relations) and do not stop at stops (ticket 09); on tight OSM corners the path cuts the kerb (route geometry, ticket 07).
- 2026-12-08: open work moved to S0006 (`work/tasks/S0006-living-kosice-and-story/`).
