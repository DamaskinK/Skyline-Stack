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
- [ ] Models: Trade Center (SIEMENS), police building, Magistrat, Galeria multi-storey car park; previews compared with the photos.
- [ ] All four landmarks placed with hulls (no audit findings), visible from the game cameras at floor 0 and 10 and in the menu shot.
- [ ] Menu shots, district order, flights and placement tests updated; `npm test` and `check.mjs all` green.
- [ ] Screenshots from the game camera showing the tower with the Magistrat, Trade Center and Galeria.

## Comments
