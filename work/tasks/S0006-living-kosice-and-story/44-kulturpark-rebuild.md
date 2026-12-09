# 44: Kulturpark rebuilt from the satellite

**What to build:** Developer: Kulturpark does not look like the real one; rebuild it hard. References: `ref/kulturpark-satellite.webp` (top-down), `ref/kulturpark-square.webp`, `ref/kulturpark-ties-1.webp`, `ref/kulturpark-ties-2.webp`. Real layout (Kasarne / Kulturpark, between Rastislavova W, Kukucinova / Mlynarska N, Vojvodska E, Skladna S):
- the paved square in the north with the tie canopy: a grid of tall grey square pillars with steel cables and a net from which thousands of neckties hang (blue/grey/white, a red band), benches and pallets under it, a basketball hoop on one pillar;
- the basketball court next to the square with kids playing (animated: dribble, shoot, run);
- the long white former barracks halls with dark roofs (Kulturpark hall, SteelPark, LitPark library), glass fronts, along the square and the path south;
- lawns with trees, concrete pyramid seats, the parking along the east edge, panel blocks along Vojvodska, the green-roofed long building south of Skladna, red-roofed houses along Rastislavova;
- roads and their junctions as on the satellite.
Modeler: tie canopy (instanced ties, LOD), barracks halls, pyramid seats (`scripts/blender/kulturpark-*.py`). Builder: layout from OSM plus the models, the court with playing kids, remove the old Kulturpark railing that stands in the street (ticket 32 note). The tower site stays where ticket 33 put it unless it overlaps the square or court; then move it to the nearest free lawn and say so.

**Blocked by:** None for the modeler part; builder after 40

**Type:** feature
**Status:** ready-for-agent

- [ ] Top-down shot matches the satellite layout (buildings, square, court, roads) side by side (`shots/44`, local).
- [ ] Street-level shot under the tie canopy comparable to `ref/kulturpark-ties-1.webp`.
- [ ] Kids play on the court; no railing in the street; audit 0; Low within budget.

## Comments
