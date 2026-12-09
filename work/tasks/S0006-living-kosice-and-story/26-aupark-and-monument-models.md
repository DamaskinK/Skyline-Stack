# 26: Models: Aupark and the Namestie osloboditelov monument

**What to build:** For ticket 27: Blender models (skyline-modeler, scripts/blender, Draco GLB, LODs, previews) of the Aupark Kosice shopping centre and the monument on Namestie osloboditelov, from OSM footprints and public photos (reference only), same node contract as galeria.glb (origin in the city frame, hulls in Comments).

**Blocked by:** None

**Type:** feature
**Status:** done

- [x] GLBs with LOD0-2, previews compared with photos, hulls and origins in Comments.
- [x] CREDITS.md / sources noted.

## Comments

### Built (skyline-modeler, 2026-12-09)
- `assets/levels/kosice/aupark.glb` from `scripts/blender/aupark.py`: the mall (OSM way 123269482) with the glass entrance hall, the white cantilevered canopy with its opening, beam and V struts, the two-storey glass box with the roof terrace, the dark skewed entrance prisms on the NW side, the white / dark grey blocks with green glass ribbons, blank tenant boards and a billboard, the skylight, and Aupark Tower (OSM way 144890919, 47.5 m to the parapet, dark glass with green panels, roof plant, mast, sign boxes). Own plain lettering "aupark" (white letters glowing red at night on the glass box, red elsewhere), no logos.
  Nodes `aupark_LOD0..2`, triangles 12077 / 4894 / 1223, 1.16 MB, 6 materials (atlas + glass, tower glass, entrance-prism glass, white panel, dark panel tiles) = 6 draw calls per LOD.
  Bounds in the GLB frame: x -154.7..121.7, y -2.5..56.5 (mast; tower roof 47.5, mall 13.4-23.8, canopy top 20.6), z -103.5..104.6.
- `assets/levels/kosice/osloboditelov.glb` from `scripts/blender/osloboditelov.py`: the Soviet Army soldiers memorial (OSM way 48286996, Wikidata Q62476105): travertine terrace with three steps, two pylons (about 10.9 m) on the axis by the cross path (footway 48286998) with bronze hammer-and-sickle emblems, plaques and top lanterns, grave rows with dark plaques and stars, flower beds, pedestals with hexagonal lanterns, star bowls.
  Nodes `osloboditelov_LOD0..2`, triangles 8474 / 5786 / 2618, 0.75 MB, 2 materials (atlas + travertine tile) = 2 draw calls per LOD. Bounds: x -14.1..14.1, y -1.2..10.9, z -19.1..19.1.
- Previews (not committed): `/private/tmp/claude-501/s/792968016112/scratchpad/final/` (`aupark-{square,canopy,south,nw,tower,aerial,game,lod0..2}.png`, `osloboditelov-{wsw,axis,pylon,aerial,game,lod0..2}.png`). Rebuild: `Blender -b --factory-startup -P scripts/blender/<id>.py -- assets/levels/kosice --previews <dir> --lods`.

### Wiring data for ticket 27 (city frame, format of js/landmarks/galeria.ts and js/core/landmark-sites.ts)
Every GLB has its origin at ORIGIN[id], no rotation, y = 0 = ground at the origin.
```ts
// ORIGIN
aupark: { x: 420.0, z: 352.0 }, osloboditelov: { x: 228.91, z: 464.18 },
// HEIGHT (footprint / collision): aupark 23.8 (mall), aupark-tower 47.5, osloboditelov 10.9
// LOD_DIST suggestion: aupark [0, 300, 700], osloboditelov [0, 120, 300]
// KOSICE_LANDMARKS rings (OSM outlines inset 0.6 m, flat [x, z, ...])
'aupark': [487.8, 280.1, 519.5, 339.8, 491.2, 354.9, 490.5, 353.5, 299.8, 455.7, 286.8, 419.2, 290.7, 417.1, 288.8, 412.1, 294.7, 407.9, 298.5, 412.8, 304.1, 409.9, 301.5, 403.0, 308.2, 397.6, 313.5, 404.9, 316.5, 403.3, 308.7, 388.4, 465.7, 290.6, 463.6, 286.6, 502.6, 249.4, 512.0, 267.2],
'aupark-tower': [512.6, 268.3, 521.1, 284.2, 522.6, 288.9, 529.9, 300.8, 540.4, 320.4, 541.1, 322.7, 541.1, 325.0, 540.6, 326.9, 539.3, 328.8, 537.5, 330.2, 520.6, 339.2, 489.5, 280.6],
// keep-clear: the canopy overhang toward the square and the strut footing (nothing generated under it)
'aupark-canopy': [283.7, 454.7, 298.1, 447.1, 279.7, 412.2, 265.3, 419.7],
// the memorial: convex hull of the terrace and steps
'osloboditelov': [214.8, 449.7, 222.4, 445.1, 231.9, 458.7, 235.1, 464.0, 243.0, 478.7, 235.4, 483.3],
```
The procedural OSM buildings with these ways (123269482, 144890919) and the memorial area must be suppressed where the models stand, as for galeria. The mall's long SE facade faces the road (Moyzesova / Juzna trieda side), the canopy and glass hall face Namestie osloboditelov to the SW.

### References (look only, nothing copied; Wikimedia Commons)
Aupark: https://commons.wikimedia.org/wiki/File:Aupark_Ko%C5%A1ice_2012.JPG, https://commons.wikimedia.org/wiki/File:Aupark-Ko%C5%A1ice.jpg, https://commons.wikimedia.org/wiki/File:Aupark_Ko%C5%A1ice_(za_tmy).JPG, https://commons.wikimedia.org/wiki/File:Aupark_-_panoramio_(2).jpg, https://commons.wikimedia.org/wiki/File:Aupark_-_panoramio_(3).jpg, https://commons.wikimedia.org/wiki/File:Aupark_Tower_-_juh.jpg, https://commons.wikimedia.org/wiki/File:Aupark_Ko%C5%A1ice.jpg, https://commons.wikimedia.org/wiki/File:Aupark_Ko%C5%A1ice_z_dia%C4%BEky.jpg, https://commons.wikimedia.org/wiki/File:Aupark,_Vianoce_2012_-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:J%C3%BAl2012_006.jpg, https://commons.wikimedia.org/wiki/File:Aupark_interi%C3%A9r_I._-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:Aupark_interi%C3%A9r_III._-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:N%C3%A1mestie_oslobodite%C4%BEov_KE.jpg, https://commons.wikimedia.org/wiki/File:N%C3%A1mestie_oslobodite%C4%BEov_Ko%C5%A1ice_-_z%C3%A1pad_slnka.jpg, https://commons.wikimedia.org/wiki/File:Pred_Auparkom_-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:N%C3%A1mestie_osloboditelov.jpg
Memorial: https://commons.wikimedia.org/wiki/File:Kosice_(Kassa)_war_memorial_near_city_centre_-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:N%C3%A1mestie_oslobodite%C4%BEov_-_pam%C3%A4tn%C3%ADk_-_panoramio.jpg, https://commons.wikimedia.org/wiki/File:Soviet_soldiers_monument_in_Kosice_01.jpeg, https://commons.wikimedia.org/wiki/File:Soviet_soldiers_monument_in_Ko%C5%A1ice_2011_01.jpg (also _02, _03, _04), https://commons.wikimedia.org/wiki/File:WW_II_monument_-_panoramio_-_Ivan_Z..jpg, https://commons.wikimedia.org/wiki/File:WW_II_monument_-_panoramio.jpg
OSM: https://www.openstreetmap.org/way/123269482, https://www.openstreetmap.org/way/144890919, https://www.openstreetmap.org/way/48286996, https://www.openstreetmap.org/way/48286998 (data (c) OpenStreetMap contributors, ODbL).

### Open
- Not checked in the game (wiring is ticket 27): perf, `check.mjs audit` and flicker belong to that ticket. Coplanar spacing was kept at >= 3 cm and no cap sits at y = 0 except the skirts below ground.
- Aupark atlas density is low (4.7 px/m, the roofs are huge); the facades use tiled textures, so only roofs, frames and small parts take the atlas.

