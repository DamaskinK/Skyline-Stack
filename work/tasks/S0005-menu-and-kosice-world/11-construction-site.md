# 11: A real construction site round the tower

**What to build:** developer: "it would be cool to fence off the construction site and add builders who go about their
work there, add machinery too, and so on." Blender models: hoarding fence panels with a gate, site cabins (stacked
containers), an excavator, a concrete mixer truck, a flatbed lorry with pallets, a cement silo, stacks of rebar and
pallets, a portable toilet, traffic barriers. Workers: the people figure kit in hi-vis vests and helmets with simple
loops (carrying, guiding the crane with an arm signal, welding with a spark FX, sitting on a break, walking to the
cabin). The site fills the free pad round the tower without blocking the camera.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** done

- [x] Fence and props on every plot's site, audit 0 findings, nothing on roads.
- [x] Workers animate; screenshot at floor 0 and at floor 10.

## Comments
- 2026-11-25 modeler: site kit `assets/levels/kosice/sitekit.glb` from `scripts/blender/sitekit.py` (37 parts, LOD0/LOD1, Draco, materials `site_atlas`,
  `site_mesh`, `site_figure`; LOD0 about 33k triangles for the whole kit, 1.6 MB). First layout in `js/construction-site.ts` (hook in `js/level-scene.ts`,
  `?site=off` for the bare plaza): hoarding ring at |x|, |z| = 15 with the gate toward the nearest street, items dropped where they meet near-ring obstacles
  (the Singing Fountain on the cathedral plot) or the driveway. Shots: `node tests/browser/s5-11-site.mjs`.
  Builder step left open: workers (figures + kit nodes `hardhat`, `vest`, already in the figure frame) at `site.userData.spots` (guide, weld, carry, rest,
  cabinDoor, stairTop, gate); animation through `site.userData.excavator` (upper/boom/stick/bucket, cylinders need re-aiming with lookAt) and `site.userData.drum`
  (spin rotation.z) needs an update call from the render loop.
  References (Wikimedia Commons): File:2023-02-21 Veže Brezovec construction site, Dolný Kubín, Slovakia 01.jpg; File:Eurovea 2 - stavenisko.jpg;
  File:Heras Baustellensicherung.JPG; File:Stacked container buildings.jpg; File:Tatra Betonmischer in Prag, 2010.jpg;
  File:Mercedes-Benz Axor based cement mixer truck.JPG; File:Liebherr R 926 Litronic - Flickr - Alexandre Prevot.jpg;
  File:Mitte Chausseestraße für Anspruchsvolle.JPG; File:Toilettenkabine Dixi.JPG (all at https://commons.wikimedia.org/wiki/<File:...>). No brand copied.
- 2026-12-08: open work moved to S0006 (`work/tasks/S0006-living-kosice-and-story/`).
- 2026-12-08: finished in S0006 02 (fitted outline, builders' job loops, nobody else inside).
