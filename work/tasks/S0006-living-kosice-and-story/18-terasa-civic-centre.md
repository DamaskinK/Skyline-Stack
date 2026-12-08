# 18: Terasa plot by the Magistrat: Trade Center (Siemens), police, Magistrat, Galeria with its real car parks, roads and tram tracks

**What to build:** developer (2026-12-08, Russian, translated): "Next to Galeria build the Siemens office and the police building, this is how
they look in real life (photos). Also build the Magistrat of Kosice (city hall). So that everything is visible, we build the tower somewhere on
the Magistrat's side, to its left, so that it can be seen, or change the camera so we see everything. Next to the mall there must be a car park
as in reality, and the same roads and tram tracks."

So the Terasa plot (`js/levels.ts`, id `terasa`, site lat 48.7191, lon 21.23475 today) moves south to the civic centre on Trieda SNP, and four
landmarks stand in its view: Galeria (model done, ticket 09), Trade Center with the SIEMENS sign, the police building next to it, and the
Magistrat. Roads, tram tracks on Trieda SNP and the car parks come from OpenStreetMap as they are (rebuild the plot extract).

Reference photos (developer's, not to be published; `ref/` stays local like the rest of `work/`):
- `ref/photo-trade-center-siemens-police.webp`: Trade Center Kosice, 8 storeys, dark-blue/white glass grid with grey frames, SIEMENS letters
  (teal) and "TRADE CENTER KOSICE" on the roof edge; left of it a 4-5 storey white building with orange bands and a ground-floor arcade
  (taken as the police building, see below); right a 2-storey shop row (DATAS, FOTO signs). Shot from the road side with the median.
- `ref/photo-magistrat.webp`: Magistrat mesta Kosice (1985): long white horizontal ribbon-window wings, beige stone-clad vertical
  fins on the left block, broad stone stairs up to a raised paved square with planters, the Kosice coat of arms on the white end wall.

## OpenStreetMap data found (Overpass, 2026-12-08). Local metres: x east, z south from the CURRENT Terasa site (48.7191, 21.23475)

| What | OSM | Centre lat, lon | x, z (m) | Tags |
|---|---|---|---|---|
| Trade Center (SIEMENS office) | way 51949703 (POI node 6564789865 "Siemens") | 48.71491, 21.23626 | 111, 467 | building=commercial, 8 levels, office |
| Police: PZ SR Okresne riaditelstvo Kosice-okolie, Cudzinecka policia, MsP stanica Zapad | nodes 1009390848, 6135779145, 906738557 | 48.71496-48.71512, 21.2357 | ~74-97, ~445-505 | the police POIs sit on the Trieda SNP side of the Trade Center block. Candidate buildings: way 52902279 (Trieda SNP 35, public, 7 levels, office) and way 51949704 (Trieda SNP 39, public, 5 levels). Pick the one matching the photo (white + orange bands, left of Trade Center as seen from the road) and note the choice here. |
| Magistrat mesta Kosice | way 52280645 (main), relation 8334375 and parts 51785698, 51785720, 52902273, 591562108, 591562110, 1390917237 | 48.71419, 21.23349 | -93, 547 | townhall, Trieda SNP 48A, 8 levels, start_date 1985 |
| OC Galeria (mall) | way 51949720 | 48.71496, 21.23817 | ~251, ~460 | retail, 4 levels, Toryska 5 (model: `galeria.glb`) |
| Galeria multi-storey car park | way 1528161997 | 48.71527, 21.23792 | ~233, ~426 | amenity=parking, "Parkovaci dom OC Galeria" (not modelled yet) |
| Galeria surface car park + pylon | model `galerialot.glb` (ticket 09) | | | |
| Miestny urad MC Zapad | node 462621277 | 48.71459, 21.23608 | 98, 502 | townhall (district office) |

Magistrat to Galeria is about 350 m, so with a 250 m half extract the new site must lie between them for all four to be in the near ring.

## Decisions made without asking (developer can veto)

- The new tower site is west of Trieda SNP's civic block, "to the left of the Magistrat" as the developer asked: pick a free lot (no
  building, road, track, path or parking; same rules as `js/core/site-outline.ts` of ticket 02) within about 150 m of the Magistrat so that
  the game cameras see Magistrat, Trade Center, police and Galeria from the tower at low and mid floors. If no lot fits, keep a lot nearby
  and adjust the plot's camera poses / menu shots instead (the developer allowed either). Write the chosen lat/lon and the reason here.
- The plot keeps the id `terasa` and its story place (first plot); the name stays "Terasa".
- Models: Trade Center, police building and Magistrat by `skyline-modeler` in Blender (`scripts/blender/<name>.py`, Draco GLB in
  `assets/levels/kosice/`, LODs, EEVEE preview), fitted to the OSM footprints like `galeria.py`. Signs: "SIEMENS" and "TRADE CENTER KOSICE"
  appear on the real building and the developer asked for it; keep the plain lettering (no logo artwork), credit as own work in `CREDITS.md`.
  The Kosice coat of arms on the Magistrat as a simplified own drawing (public-domain municipal arms).
- Galeria's multi-storey car park (way 1528161997) is modelled too (simple, decks + ramps), with parked cars from ticket 17.

**Blocked by:** 11 (plot move logic and the six failing tests; do 11 first or together), 09 placement code (Galeria). Models can start now.

**Type:** change
**Status:** ready-for-agent

- [ ] Terasa site moved by the Magistrat; extract rebuilt (`scripts/build-osm-level.mjs`, `scripts/build-osm-transit.mjs`): Trieda SNP roads, tram tracks, stops, car parks as in OSM.
- [x] Models: Trade Center (SIEMENS), police building, Magistrat, Galeria multi-storey car park; previews compared with the photos.
- [ ] All four landmarks placed with hulls (no audit findings), visible from the game cameras at floor 0 and 10 and in the menu shot.
- [ ] Menu shots, district order, flights and placement tests updated; `npm test` and `check.mjs all` green.
- [ ] Screenshots from the game camera showing the tower with the Magistrat, Trade Center and Galeria.

## Comments
- 2026-12-08 (skyline-modeler, model part): `scripts/blender/civic.py` writes `assets/levels/kosice/tradecenter.glb`, `police.glb` and
  `magistrat.glb`: `Blender -b --factory-startup -P scripts/blender/civic.py -- assets/levels/kosice --which tc|police|magistrat [--stage geom] [--previews <dir>] [--lods]`.
  Footprints from Overpass (ways 51949703, 51949704, 52280645; ODbL). The civic block sits on a grid turned 13.4 degrees, so each model is designed
  in that frame on the OSM vertices (round trip within 0.2 m). Relation 8334375 and ways 51785698, 51785720, 52902273, 591562108, 591562110 and
  1390917237 are the tram and bus stop area "Magistrat mesta Kosice" (platforms), not parts of the building; the Magistrat is the one outline
  52280645, and its masses (which wing is a tall slab, the octagonal hall, the raised terrace) come from an aerial view and the photos.
- Police footprint: **way 51949704 (Trieda SNP 39, 5 levels)**, not 52902279. The photo shows ground floor + 4 ribbon storeys (5 levels; 52902279
  has 7). The photo was taken from the Galeria side, about city (-1466, 748), looking west-north-west: from there 51949704 stands directly south-west
  of the Trade Center, left of it and nearer the camera, its short south face left of the nearest corner and its long east face receding toward the
  Trade Center, with the Trade Center's south front and east side and the low shop row (51949702/51949701) on the right, all as in the photo.
  52902279 lies north-west of the Trade Center and would be hidden behind it. The aerial view agrees (white flat roof with a plant room on 51949704;
  the orange roof next to it is the 2-level office 51949706). The OSM police POIs sit on the Trieda SNP side of the block; the "POLICIA" box is on 51949704.
- Galeria multi-storey car park (way 1528161997): it is not a separate building. It shares the mall outline (51949720) and is already modelled in
  `galeria.glb` (ticket 09: the parking house behind louvres with cars on its roof deck at 9.8 m, plus the roof deck 834301986). A second model would
  overlap it, so none was made. If the builder wants the ticket 17 fleet on it instead of the baked cars, galeria.py needs a flag to drop them (say so).
- What the models show: Trade Center: 8 levels (shops under a navy canopy with blank boards, 7 glass storeys of 3.3 m: deep blue spandrels, pale
  panes with some blue ones, grey mullions and transoms modelled in LOD0), the dark roof fascia with "TRADE CENTER KOSICE" (with the hacek, as on the
  building), teal "SIEMENS" letters on a steel frame above the south front toward its east end (south side only, as in the photo and the aerial view),
  the billboard frame and roof plant. Police: arcade on white columns (shops 2.4 m back), four storeys of white ledges with ribbon glass and orange
  piers every 4.2 m, a thick white parapet, plant room, two masts, a white box with "POLICIA" at the south-east corner. Magistrat: tall slabs (A north-east,
  C north with the stone stair tower and its red-brown glazing strip, D south-west, 25.3 m) with continuous ribbon windows and stone end walls; the
  main wing behind the terrace (4 ribbon storeys over a white base, the open roof pergola with rust rafters); lower wings W1, C2 and the green-roof
  podium on the west; the glass hall B with roof lights; the octagonal hall in beige stone with tall dark slits (16.5 m / 10 m); the raised terrace
  (+3.6 m) with broad lower steps, a landing, two upper flights with the tiered planted bed between them and a cheek wall; planters; the paved square
  with darker stripes; the coat of arms (own simplified drawing) on the white panel at the east end of wing A above the glass hall.
- Numbers: tradecenter LOD0/1/2 3008/2060/1678 triangles, 239 KB, 2 materials (atlas, curtain glass); police 1908/1908/1842, 161 KB, 2 materials
  (atlas, ribbon glass); magistrat 4488/4075/3091, 1014 KB, 4 materials (atlas, ribbon glass, stone, paving). Galeria for comparison: 17.3k, 1.68 MB, 4.
- Node contract (for the builder): nodes `tradecenter_LOD0..2`, `police_LOD0..2`, `magistrat_LOD0..2` (same layout as galeria, works with `blenderModel`);
  no rotation in the GLB; origin = city frame point (x east, z south): Trade Center (-1564, 679), police (-1577, 717), Magistrat (-1765, 760).
  y = 0 is the ground at the origin (the Magistrat: the square east of it; the terrace is +3.6), every model has an apron to y = -4 for the slope
  (the Magistrat's north and west sides stand lower in reality). Heights: Trade Center 30.0 (SIEMENS to 32.6), police 18.2 (sign box 20.4),
  Magistrat slabs 25.3, stair tower 27.8, main wing pergola 24.4, octagonal hall 16.5. Suggested LOD distances [0, 220, 500] (TC, police) and
  [0, 300, 650] (Magistrat; LOD2 keeps the ribbons and the arms, only small parts drop).
  Hull footprints (city frame, OSM): Trade Center `[-1582.0, 666.5, -1552.4, 659.5, -1545.1, 690.2, -1574.7, 697.3]`;
  police `[-1592.5, 706.1, -1575.3, 702.0, -1575.0, 703.3, -1567.6, 701.5, -1561.9, 725.1, -1586.6, 731.0]`;
  Magistrat `[-1822.0, 741.4, -1819.0, 740.7, -1820.5, 735.0, -1803.3, 730.9, -1804.2, 726.7, -1794.5, 724.4, -1793.4, 728.9, -1769.5, 723.4, -1776.2, 694.2, -1767.9, 691.9, -1768.5, 689.3, -1756.1, 686.4, -1753.4, 697.8, -1741.8, 695.2, -1732.9, 731.7, -1744.6, 734.4, -1743.2, 740.1, -1762.1, 744.4, -1763.4, 738.6, -1774.0, 741.1, -1765.0, 779.8, -1745.3, 775.5, -1741.0, 770.4, -1724.3, 766.8, -1724.0, 768.0, -1726.7, 768.6, -1726.1, 770.0, -1707.5, 781.0, -1709.6, 782.8, -1707.4, 791.8, -1712.8, 800.4, -1711.0, 801.7, -1717.9, 813.2, -1737.4, 817.0, -1736.5, 814.5, -1751.6, 805.0, -1757.4, 806.4, -1753.7, 824.1, -1759.5, 825.4, -1758.8, 828.3, -1768.5, 830.6, -1774.3, 804.4, -1780.4, 805.6, -1779.8, 808.4, -1789.5, 810.6, -1794.9, 787.9, -1799.6, 788.9, -1800.5, 785.6, -1816.6, 789.1, -1827.0, 746.5, -1821.2, 745.2]`;
  the Magistrat model also covers its terrace, stairs and the paved square east of it (keep trees, cars and procedural ground off):
  `[-1750.3, 710.2, -1724.8, 704.2, -1707.3, 777.6, -1711.2, 778.5, -1725.4, 770.1, -1736.0, 769.5]` (the square stops short of the lawn by Trieda SNP).
  The OSM buildings around (52902279, 52902267, 51949706, 51949701, 51949702, 51949749) stay procedural.
- Not done here: placement, hulls, the plot move and the in-game checks (builder). The models were not seen in the game yet; previews and a composite
  with Galeria and OSM context boxes were compared with the photos.
- References (looked at, nothing copied): the developer's photos in `ref/`; https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_mesta_Ko%C5%A1ice_(1).jpg,
  https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_mesta_Ko%C5%A1ice_(2).jpg, https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_mesta_Ko%C5%A1ice_(3).jpg,
  https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_mesta_Ko%C5%A1ice_-_panoramio_(1).jpg, https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_mesta_Ko%C5%A1ice_-_panoramio.jpg,
  https://commons.wikimedia.org/wiki/File:Magistr%C3%A1t_m%C4%9Bsta_Ko%C5%A1ice.jpg; Esri World Imagery tiles (z19) around 48.7145 N, 21.234 E for the roof plan;
  OSM ways 51949703, 51949704, 52902279, 52280645, 1528161997, 51949720, relation 8334375.
