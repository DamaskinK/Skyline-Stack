# 09: Galeria on Terasa (carried over from S0005 10)

**What to build:** see `work/tasks/S0005-menu-and-kosice-world/10-galeria-on-terasa.md` (model script `scripts/blender/galeria.py` exists from 100b140).
Finish model, place on the real footprint, people going in and out.

**Blocked by:** 02.

**Type:** feature
**Status:** done

- [x] Acceptance boxes of S0005 10: model and placement on the real footprint, screenshots from the Terasa game cameras and the near shots (ticket 18 Comments); audit 0 findings on Terasa (`check.mjs audit`, all plots).
- [ ] People going in and out of the entrances: not built (the generic walkers use the footways round the mall; no door routes). Open for a later ticket.

## Comments
- 2026-12-08 (skyline-modeler, model part): `scripts/blender/galeria.py` (from 100b140) reviewed and finished; it writes `assets/levels/kosice/galeria.glb`
  (the mall: main block, hall, glass pavilion, west wing, parking house with cars on the roof, roof deck, loading bay, plaza with fountain) and
  `galerialot.glb` (surface car park south-west of the mall and the sign pylon at the Trieda SNP / Toryska corner). Run:
  `Blender -b --factory-startup -P scripts/blender/galeria.py -- assets/levels/kosice --which mall|lot [--stage geom] [--previews <dir>] [--lods]`.
  Changes: mirrored sign text fixed (letters() checks handedness), outline fitted to the current OSM way 51949720 (design lines were ~1.7 m east),
  top storey re-proportioned from the panoramio photo (parapet 18 m, ridge 27 m, ribbed leaning prow below the smooth upper face, white corner block),
  grey panel cladding as on the 2019/2021 photos, dark entrance frame with the name on its lintel, tenant boards under the top storey, mesh pylon top,
  atlas re-balanced (cars, plinth, ground at low density). Numbers: mall LOD0/1/2 17.3k/14.8k/2.8k triangles, 1.68 MB, 4 materials (atlas, glass, panel,
  lot) = 4 draw calls; lot 7.3k/6.9k/2.0k, 0.84 MB, 2 materials.
- Placement (for the builder, city frame of `js/landmarks`, x east, z south): both GLBs have their origin at ORIGIN = (-1430, 690), no rotation, nodes
  `galeria_LOD0..2` / `galerialot_LOD0..2` (works with `blenderModel`); y = 0 is the plaza level (the mall has a 6 m apron below it, the lot 2.5 m).
  Footprint for the landmark hulls (OSM 51949720, simplified 0.5 m):
  `[-1510.9, 624.1, -1478.9, 616.6, -1481.2, 607.0, -1399.4, 588.0, -1398.3, 592.3, -1363.6, 584.2, -1348.4, 654.1, -1375.6, 660.7, -1370.3, 683.1, -1346.9, 677.6, -1335.7, 743.9, -1409.0, 761.1, -1423.4, 699.1, -1476.8, 711.5, -1479.5, 699.6, -1492.8, 702.7]`;
  plaza, lawn and walk west of it (keep trees/cars off): `[-1513.6, 722.3, -1476.7, 711.4, -1423.6, 699.0, -1409.0, 761.1, -1462.2, 773.6, -1473.1, 727.2, -1510.9, 734.0]`;
  surface car park: `[-1589.3, 748.9, -1505.5, 729.3, -1494.8, 775.0, -1578.5, 794.7]`, pylon at (-1579.0, 800.0) (OSM node 8097821638).
  Heights 27 m (top storey), 18 m (main block), 12.6 m (hall), pylon 25.5 m. Suggested LOD distances [0, 250, 600].
- Where it is: the real mall is not inside the Terasa plot extract. It stands 564 m south-south-east of the Terasa tower site (plot site (-1674, 212)),
  in the middle ring at Toryska / Trieda SNP; its surface car park is on its south-west side towards the Trieda SNP junction. From the Terasa start
  pose the top storey with the name on its north end is what reads (preview `galeria-game.png`).
- References (Wikimedia Commons, looked at, nothing copied): https://commons.wikimedia.org/wiki/File:OC_Gal%C3%A9ria_Ko%C5%A1ice.jpg (from the car park),
  https://commons.wikimedia.org/wiki/File:OC_Gal%C3%A9ria_-_panoramio.jpg (prow on Toryska), https://commons.wikimedia.org/wiki/File:OC_Gal%C3%A9ria.jpg (plaza),
  https://commons.wikimedia.org/wiki/File:OC_Gal%C3%A9ria_-_panoramio_(1).jpg (pylon at night), https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice,_v%C4%9B%C5%BE_u_Galerie.jpg (pylon),
  https://commons.wikimedia.org/wiki/File:Pred_OC_Gal%C3%A9ria_-_panoramio.jpg (car park and pylon). OSM: ways 51949720, 1528161997, 834301986, 1390953126, 576434098, node 8097821638.
- Still open (builder): `js/landmarks/galeria.ts` placement, manifest entries, hull + middle-ring clearance, people at the entrances; then the in-game
  check (`tests/browser/s5-10-galeria.mjs` expects that module), perf and `check.mjs audit --plot all`. The model was not checked in the game yet.
- 2026-12-08 (skyline-builder, placement part): done together with ticket 18, see its Comments. `js/landmarks/galeria.ts` places `galeria.glb` and `galerialot.glb` at ORIGIN (-1430, 690) in the city frame (LOD [0, 250, 600]),
  hulls `galeria`, `galeria-plaza`, `galeria-lot`, `galeria-pylon` in `js/core/landmark-sites.ts` (no generic building, tree, bench, car, walker or street on them), manifest entries, middle-ring circles (mall r 122, lot r 62).
  The Terasa plot moved, so the mall now stands 250 m east of the tower (the original 564 m of the note above is gone); `tests/browser/s5-10-galeria.mjs` runs on the new offsets. High: the mall with its car parks and Trade Center
  in the aerial view; low: same models (LOD 2 beyond 600 m). Perf and checks in ticket 18.
