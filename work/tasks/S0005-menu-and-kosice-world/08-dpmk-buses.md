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

- [ ] Blender script and GLB in `assets/levels/kosice/`, render vs. photo side by side in Comments.
- [ ] Buses drive in the game on plots with bus routes; articulated bus bends at the joint on turns.

## Comments
