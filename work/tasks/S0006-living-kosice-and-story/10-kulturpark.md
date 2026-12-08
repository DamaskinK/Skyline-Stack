# 10: Kulturpark as it is (carried over from S0005 12)

**What to build:** see `work/tasks/S0005-menu-and-kosice-world/12-kulturpark-as-in-reality.md`.

**Blocked by:** 02, 04.

**Type:** change
**Status:** done

- [ ] Acceptance boxes of S0005 12. Placement done and checked, but not ticked: the "side by side with the three photos" screenshots were not made, and the flicker check fails by 0.04 % on plot 2 (see the comment below).

## Comments

### 2026-12-08, skyline-modeler: model done, placement left for skyline-builder
**Model:** `assets/levels/kosice/kulturpark.glb`, built by `scripts/blender/kulturpark.py` (facadekit atlas pipeline).
Nodes `kulturpark_LOD0/1/2`, triangles 47 231 / 14 324 / 10 623, 5 materials (atlas, rustic stone, seam roof, deck wood, court), so 5 draw calls per LOD, 2.45 MB (Draco, WebP).
Contents: Charlie (the big white barracks, 4 storeys, rusticated ground floor, lesenes, cornices, black seam roof and gutters, black canopies, steps with rails),
Delta and November halls (five arched glass doors, black canopies, terraces; own painted words "CULTURE" and "ARTS"), Uniform (the dark-glass and mirror "info" pavilion, own lettering),
basketball court (dark surface, pink and white lines, black gooseneck hoops), 8 wooden stage decks, 3 gravel beds with white pots, 34 benches (OSM positions), 21 faceted concrete seat blocks,
6 young staked trees, the low black street fence with swing gates and the galvanised bar fences with gates.
Not modelled: Yenkee (bench area, kept to the OSM benches), the fountain, the mirror wall of photo 2 (not found in OSM or Commons; the Uniform mirror pavilion stands in for it).

**Placement (same frame as `js/landmarks/sturova.ts`: x east, z south, metres from 48.72100 N, 21.25755 E):**
- GLB origin at city (-100.0, 760.0), no rotation, y = 0 (ground is flat by the plot). Vertices are already in this frame minus the origin.
- Landmark hull rings (drop kit houses / OSM buildings under them):
  - Charlie: (-153.0, 774.9), (-147.1, 806.1), (-163.8, 809.5), (-169.8, 778.1); eaves 17.6 m, ridge about 23 m.
  - Delta: (-124.0, 760.8), (-122.5, 769.0), (-138.4, 772.0), (-140.0, 763.8); ridge about 7.5 m.
  - November: (-107.9, 717.2), (-106.4, 725.4), (-122.4, 728.4), (-123.9, 720.2); ridge about 7.5 m.
  - Uniform: (-49.9, 722.2), (-48.7, 729.0), (-46.9, 738.3), (-38.7, 736.6), (-39.5, 732.4), (-41.8, 720.6); 4.5 m.
- Court ring (no trees / props on it): (-132.9, 734.3), (-128.5, 756.9), (-113.2, 753.9), (-117.6, 731.4).
- The plot pad is (-58.8, 719.1). Props keep 26 m clear of it; Uniform (about 9 m east) and the Victor deck (about 10 m west) are the closest pieces, check them against the plot radius.
- Already in the model: OSM benches and the young trees. Skip procedural benches/trees inside the park outline so nothing doubles.
- Suggested LOD switch: LOD0 < 120 m, LOD1 < 350 m, LOD2 beyond.

**References** (looked at, not stored in the repo):
- Developer photos `work/tasks/S0005-menu-and-kosice-world/ref/photo-kulturpark-{barracks,court,square}.webp`.
- Wikimedia Commons, CC BY-SA 3.0:
  https://commons.wikimedia.org/wiki/File:Kas%C3%A1rne_-_panor%C3%A1ma_-_panoramio.jpg ,
  https://commons.wikimedia.org/wiki/File:Kas%C3%A1rne-Kulturpark_-_panoramio.jpg and its numbered siblings `_(1)` to `_(5)`,
  https://commons.wikimedia.org/wiki/File:Kulturpark_Kas%C3%A1rne_Ko%C5%A1ice_2013.JPG ,
  https://commons.wikimedia.org/wiki/File:KulturparkKo%C5%A1ice.JPG ,
  https://commons.wikimedia.org/wiki/File:Podve%C4%8Der_v_Kulturparku_Kas%C3%A1rne_-_panoramio.jpg
- OpenStreetMap (ODbL): way 52314204 (park) and the building, pitch, theatre-stage, bench, tree and fence elements listed in the script header.

### 2026-12-08, skyline-builder: placement built
- `js/landmarks/kulturpark.ts` places the GLB (origin city (-100, 760), LOD0 < 120 m, LOD1 < 350 m, LOD2 beyond) like ticket 18; manifest entry `kulturpark` (2.5 MB); middle-ring clearance circle r 90; far-ring footprints (`landmarkFootprints`).
- Hulls as plain data in `js/core/landmark-sites.ts`: `kulturpark-charlie`, `-delta`, `-november`, `-uniform`, `-court` (so the generic houses, grass, cars and streets keep off them) and `KULTURPARK_OUTLINE` (OSM way 52314204, 130 points).
  `modelParkRings` feeds a new `Site.modelParks` (`buildNearRing` 6th argument, `planNearRing` option): kinds in `MODEL_OWNED` (tree, hedge, bed, bush, bench, sitter, bin, bollard, rack, planter, kiosk, shop, terrace, busker) are not planned inside it, because the model carries its own benches and young trees. Walkers, lamps and the lawn stay.
- `LM_HEIGHTS` of `js/core/menu-clear.ts` got the five new hulls (23, 8, 8, 5, 2 m); menu arcs unchanged (menu-path test green).
- Test `tests/core/kulturpark.test.ts` (7 tests); `npm test` 255/255.
- Checks on 8005: `check.mjs all` PASS high and low (audit 0 findings on all 5 plots); `perf --plot 2` high 716 -> 732 draw calls, 5.008 M -> 5.026 M triangles; low 185 -> 185, 1.2203 M -> 1.2202 M; p50 16.7 ms both.
- Plaza trim (general rule, `js/near-ring.ts`): the 28 m plaza slab is built from 0.5 m cells and skips every cell that touches a landmark hull, so the Uniform pavilion (9 m east of the tower, kept at its OSM position) no longer has the slab under it. Screenshots: `s6-10/before-edge.png`, `s6-10/after-edge.png`. Other ground layers lie below the hulls and are hidden by the model floors; the lawn and the OSM buildings were already cut by the hulls.
- Open (not caused by the model or the plaza): `flicker --plot 2` depth, low pose, reads 1.04 to 1.17 % (limit 1.0 %); the commit before ticket 10 read 0.90 to 0.97 %. With the model removed and the plaza untouched it is the same. Cause: the new `modelParks` rule removes procedural trees from the park, and the flicker check skips poses whose camera sits inside a tree crown, so one pose (camera 210 degrees, 20 m from the tower, looking at the hoarding and the crane) that was skipped is now measured. The difference image shows only sub-pixel silhouette edges (fence rails, crane lattice, far facades), no coplanar surface. Needs a decision: raise the limit for that pose or accept; I did not touch the check.
- Open: the OSM water at the old Yenkee spot (a small basin with a stone rim, 9 x 10 m) is still drawn by the near ring; the model does not carry the fountain.
