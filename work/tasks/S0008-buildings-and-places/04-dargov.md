# 04: Dargov department store

**What to build:** The Dargov department store at the south end of Hlavna as its own model on the real footprint: light brown ribbed
facade blocks of different heights, a taller closed tower part with a vertical glass strip, dark window bands, a glass shop floor, and the
free-standing blue letters "DARGOV" on the roof. The big poster is a plain abstract picture of our own, shop names are left out. Lit at night.

**Blocked by:** 03 (same files for registering a landmark)

**Type:** new
**Status:** done
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [x] Footprint and height found in OSM (way id in the comments); likely the 5002 m2 building near (-196, -98) in the Juzna trieda data, to be confirmed
- [x] The generic house on the footprint is gone, in the plot, the corridor and the far city
- [x] Trees, people and cars stay clear of it
- [x] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [x] `npm test` green, `check.mjs all` PASS High; Low: only the known `flicker shadow ground` ~0.2-0.3 % and `flicker depth low` 1.01 % (limit 1.0) fail, see the comments

## Comments

**2026-12-18, the model** (`scripts/blender/dargov.py` -> `assets/levels/kosice/dargov.glb`; the wiring is still to do)

*Confirmed in OpenStreetMap (OSM API map call, ODbL).* The 5002 m2 building of the plot data (index 2 in `plots/juzna.json`) is **way 48286789** "OD Dargov"
(building=yes, shop=department_store, building:levels 5, roof:shape flat, start_date 1987), a 62-point outline about 104 x 50 m whose long edges run at -21 degrees
in the city frame. No building:part ways. The arcade on Stúrova is the covered footway way 345178197 (covered=yes, width 4); the delivery way into the building is
way 338953401 (service, tunnel, maxheight 3.8) from Mojmirova.

*For the builder*
- Asset id `dargov`, nodes `dargov_LOD0..2`, two materials (`dargov_atlas`, `dargov_sheet`), both with an emission map (`glowMats`).
- Origin in the city frame: x 92.0, z 440.0; **rotation 0** (baked into the model, like Aupark and the casino); y = 0 is the ground, the plinth goes down to -1.5 m.
- Heights (top of the coping): main block and front box 16.0 m, the two closed towers 20.4 m (south-west corner and beside the front box), the stair tower on the
  east 16.8 m, the low block toward the square and Hlavna 12.6 m; the letters DARGOV stand on the front box to 19.8 m.
- Ring for `js/core/landmark-sites.ts` (city frame):
  - `dargov` (way 48286789, inset 0.6 m): 68.0, 463.1, 64.5, 464.3, 61.4, 465.4, 60.7, 468.1, 56.9, 469.6, 54.8, 468.5, 54.7, 467.2, 51.3, 465.3, 47.0, 453.4, 46.0, 450.6,
    45.2, 448.4, 44.0, 445.4, 42.4, 441.2, 39.2, 433.2, 48.9, 429.4, 49.9, 431.8, 62.6, 427.0, 64.3, 423.4, 71.6, 420.6, 82.1, 416.6, 91.7, 412.7, 100.6, 408.9, 103.9, 407.6,
    107.0, 406.4, 110.3, 405.2, 112.6, 404.3, 114.9, 403.4, 117.3, 402.5, 120.8, 401.2, 135.2, 395.7, 135.8, 397.3, 135.5, 399.3, 134.5, 399.7, 139.6, 413.5, 140.9, 413.1,
    142.1, 413.9, 142.9, 415.8, 144.2, 419.6, 142.7, 422.6, 142.4, 422.9, 139.9, 421.2, 138.1, 431.2, 138.4, 431.8, 139.1, 433.0, 140.1, 432.9, 141.9, 438.3, 143.9, 444.2,
    142.7, 446.2, 117.2, 455.3, 114.2, 456.4, 114.5, 457.9, 111.5, 458.8, 107.8, 456.6, 104.0, 458.1, 101.2, 459.1, 103.1, 464.5, 102.4, 466.3, 101.5, 468.7, 86.4, 473.7,
    76.1, 477.1, 74.1, 476.8, 72.5, 476.5 (h 16, towers 20.4)
  - `dargov-arcade` (inside the ring: open ground under the front box, soffit 4.4 m, five round columns 0.36 m along the street edge; no trees, benches or props; walkers
    may pass if the plan allows it inside a landmark, else keep them out): 70.4, 472.2, 75.8, 473.1, 100.5, 464.9, 101.9, 469.2, 76.1, 477.7, 72.0, 477.0
- OSM ways to drop: 48286789. **Keep** the neighbours on the north (48286788, 48286894, 48286895 on Pribinova, garages 1020821308) and every footway; the covered
  footway 345178197 runs through the arcade.
- Keep clear (doors): the main entrance recess between the front box and the south tower (city 100.9, 456.8, 106.7, 454.6, 107.7, 457.3, 102.0, 459.5; footway
  796273730 ends there), the shop doors along the arcade, the delivery door on Mojmirova at about (44.2, 448.1), 4.4 m wide. Nothing of the model stands outside
  the footprint at ground level; the floodlight arms reach 1.1 m out at 16 m, the poster stands 0.13 m proud at 5 to 15 m.
- LOD distances: suggested [0, 300, 700]; the build site of Juzna trieda is about 225 m away. LOD2 is the same as LOD1 (nothing more to drop without leaving
  baked shadows behind).
- Ground height under the footprint was not checked in the game.

*Estimated* (not in OSM): the split of the outline into blocks and their heights (OSM has 5 levels and no height), the storeys (shops 0-4 m, glass ribbon at
5.4-8.6 m on the box, two ribbons on the low block), the west and north faces (the photos show only the south and the south-east), the roof plant and skylights,
the exact place of the letters.

*Names.* Only DARGOV, plain capitals of Blender's built-in font, blue, lit at night. The logo pylon and every shop sign of the photos are left out; the one big poster
(on the front box's east face, toward the square) is an abstract picture of our own (circles and a band on cream).

*Numbers.* Triangles 4535 / 2858 / 2858, two draw calls per LOD, 1348224 bytes (2048 atlas and one 2048 sheet with the tiles, glass, shops and poster). Closed-shell
check: 0 open edges and 0 faces seen from behind on every LOD, in the script and on the finished GLB.

*References (looked at, not stored in the repo):* Wikimedia Commons https://commons.wikimedia.org/wiki/Category:Dargov_Ko%C5%A1ice :
https://commons.wikimedia.org/wiki/File:Dargov_Kosice.JPG (2004, from the tram junction), https://commons.wikimedia.org/wiki/File:Obchodn%C3%BD_dom_Dargov_-_panoramio.jpg
(2012, from the square), https://commons.wikimedia.org/wiki/File:Font%C3%A1na_pri_obchodnom_dome_Dargov_-_panoramio.jpg (the arcade, columns, tiles),
https://commons.wikimedia.org/wiki/File:Bicycle_Parking_-_Dargov,_Ko%C5%A1ice,_SK.jpg (a rounded tower foot, fluted tiles close up).

Previews by day and night (not committed): `shots/04/dargov-{square,junction,arcade,east,west,game,above,roof}[-night].png`, `dargov-lod{0,1,2}.png`.

**2026-12-18, the builder** (wired like the casino: `js/landmarks/dargov.ts`, `KOSICE_LANDMARKS` `dargov` + `dargov-arcade`, far ring, manifest, `kosice.ts`)

Origin (92.0, 440.0), rotation 0, LOD [0, 300, 700]; way 48286789 is dropped in the plot (ring), the corridor and the far city (FAR_IDS); neighbours and footways kept; clearance circle r 60.
Ground: a ray down through the footprint hits the ground layer at y 0 (terrain mesh -0.3), so the model at y 0 neither floats nor sinks (`terrainY` says 0.3-1.1 but is not what is drawn there; the 1.5 m plinth covers it).
Checks: `tsc` ok, `vitest` 765 passed, `check.mjs all` High PASS (all five plot audits 0 findings, 1098 draw calls, budget 1143), Low 263 draw calls (budget 265), console clean.
Looked at: `shots/wired/dargov-{square,junction,arcade,west,game,above,aerial}-{day,night}.png` (script `tests/browser/s8-04-09-shots.mjs`): no trees, benches or people on the footprint or in the arcade, the game camera of plot 1 does not see the store (225 m away).
