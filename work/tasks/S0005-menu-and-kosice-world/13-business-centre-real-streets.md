# 13: Business centre among Krajsky sud, Business Centre Kosice and Steel Arena

**What to build:** developer (`ref/photo-business-centre-kosice.webp`, `photo-krajsky-sud.webp`,
`photo-modern-corner-block.webp`): "for the business centre take the street and repeat it near Krajsky sud v Kosiciach,
Business Centre Kosice, Steel Arena; these are also very beautiful places." Move the plot (id `hlavna-south` kept) to a
real open spot among these buildings (Sturova / Moldavska / Nerudova, pick from OSM), regenerate the extract, and model
in Blender: Business Centre Kosice (two curved green-glass blocks, the dark glass cylinder tower, the grey core with
the roof terrace), the Regional Court (long beige 1960s block with brown vertical fins and the stair hall),
Steel Arena, and the curved white-and-dark corner block of the photo. Real tram lines and stops stay in view.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** claimed

- [ ] Site with reasons in Comments; the four buildings modelled and placed on their footprints.
- [ ] Balance and audit pass; screenshot from the start pose and from the intro.

## Comments

- 2026-11-25 (modeler): the four models, built by `scripts/blender/sturova.py --which bck|court|arena|bck3` (toolkit `scripts/blender/facadekit.py`), placed on their
  OSM footprints by `js/landmarks/sturova.ts` (city frame, added to the Kosice landmarks; the footprints join the landmark hulls, so plot extracts drop the
  generic kit houses on them). Seen in the juzna extract (Steel Arena 110 m from the tower, BCK III, the court) and from every other plot at their real bearing.
  OSM: BCK ways 1254828923 + 303996256 and parts 103231131/103231132/1393341061/1393341062/103231134/575651058 (13 levels, 50 m); court 52011574 (one outline,
  heights from the photos: slabs of 9 and 8 storeys, 3-5 storey wings); Steel Arena 50178304 (now "TIPOSBET ARENA", 34 m); the corner block of
  `ref/photo-modern-corner-block.webp` is Business Centre Kosice III (way 698024848, 12 levels, Sturova / Nerudova; identified from
  "Business Centre Kosice III - vystavba.jpg"); OSM has one outline for it, so the split into tower / office / stepped wing / podium follows the photo.
  References (Wikimedia Commons, not stored): https://commons.wikimedia.org/wiki/File:Business_Centre_Kosice.jpg ,
  https://commons.wikimedia.org/wiki/File:Business_Centre_Ko%C5%A1ice_(1).JPG , https://commons.wikimedia.org/wiki/File:Business_Centre_Ko%C5%A1ice_(2).JPG ,
  https://commons.wikimedia.org/wiki/File:Krajsk%C3%BD_s%C3%BAd_Ko%C5%A1ice.jpg , https://commons.wikimedia.org/wiki/File:Krajsk%C3%BD_s%C3%BAd_Ko%C5%A1ice_budova.jpg ,
  https://commons.wikimedia.org/wiki/File:Steel_Arena_Ko%C5%A1ice.jpg , https://commons.wikimedia.org/wiki/File:Ko%C5%A1ice,_Steel_arena,_kompletn%C3%AD_pohled.jpg ,
  https://commons.wikimedia.org/wiki/File:U.S._Steel_arena_-_panoramio.jpg , https://commons.wikimedia.org/wiki/File:Business_Centre_Ko%C5%A1ice_III_-_v%C3%BDstavba.jpg ,
  https://commons.wikimedia.org/wiki/File:Cassovar.jpg (ruled out for the corner block), OSM https://www.openstreetmap.org/way/698024848 .
  For the far ring (ticket 05): call `landmarkFootprints()` from `js/landmarks/sturova.ts` and drop the far-city buildings that touch those rings.
- 2026-12-08: open work moved to S0006 (`work/tasks/S0006-living-kosice-and-story/`).
