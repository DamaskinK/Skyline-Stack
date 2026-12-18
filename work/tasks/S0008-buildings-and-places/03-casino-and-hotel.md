# 03: Casino building and hotel tower

**What to build:** The long low building opposite Aupark and the hotel tower that stands on it, as one model on the real footprint. Low
part: two high storeys, dark glass band on top, tall blue glass panels below, a recessed shop floor. Tower: a narrow slab about 12 storeys
high, blue glass on the narrow front, a grey concrete strip beside it, dark horizontal bands on the long sides, a light frame on the roof.
Signs: "CASINO" on the roof edge and "HOTEL" on the tower, no other names; a blank dark screen board on the roof. Lit windows and signs at night.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** done
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [x] Footprint and height found in OSM (way ids in the comments); in the Juzna trieda data the likely low part is the 4497 m2 building near (-90, -165), to be confirmed
- [x] The generic houses on the footprint are gone, in the plot, the corridor and the far city
- [x] No real brand on the building
- [x] Trees, people, cars and bus stops stay clear of it; the buses in front still run
- [x] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**2026-12-15, the model** (`scripts/blender/casino-hotel.py` -> `assets/levels/kosice/casinohotel.glb`; the wiring is still to do)

*Confirmed in OpenStreetMap (Overpass, ODbL).* The 4497 m2 building of the plot data is the low part: way 27037739, a 58.6 x 76.6 m rectangle, 3 levels (index 0 in
`plots/juzna.json`). Tower: `building:part` way 578219579, 17.5 x 47.6 m, 10 levels, height 46. Entrance canopy on the north side: `building=roof` way 722982064
(index 159 in the plot data, h 0).

*For the builder*
- Asset id `casinohotel`, nodes `casinohotel_LOD0..2`, two materials (`casinohotel_atlas`, `casinohotel_sheet`), both with an emission map (`glowMats`).
- Origin in the city frame: x 209.4, z 374.0; **rotation 0** (baked into the model, like Aupark); y = 0 is the ground, the plinth goes down to -2.5 m.
- Height: low part 11.3 m, boards on its roof to 15.4 m, tower slab 44.5 m, stair core 45.5 m, lattice 46.1 m (aerials 47.8 m).
- Rings for `js/core/landmark-sites.ts` (city frame):
  - `casino-hotel` (way 27037739, inset 0.6 m): 166.9, 353.1, 218.3, 327.5, 251.9, 395.0, 200.5, 420.6 (h 11.3)
  - `casino-hotel-tower` (way 578219579, for the height only, it stands inside the first ring): 198.6, 356.6, 219.2, 399.6, 234.9, 392.0, 214.3, 349.1 (h 46)
  - `casino-canopy` (way 722982064, keep clear; two posts at its outer corners, underside 3.0 m): 195.7, 331.0, 198.5, 336.7, 204.9, 333.5, 202.1, 327.9 (h 3.4)
- OSM ways to drop: 27037739, 578219579, 722982064. **Keep** 48286993 (car park, 3 m east of the wall) and 556758956 (the black glass building on the south-east).
- Keep clear: the south front (three steps, inside the footprint) and the doors: casino door on Hlavna at (180.5, 381.6), hotel door under the canopy. Nothing of the
  model stands outside the footprint at ground level but the canopy posts; the facade trim is 0.12 m proud at 3.6 m. The plot data has short footways
  that end at the south wall and one under the canopy.
- LOD distances: suggested [0, 220, 600]. The build site of Juzna trieda is about 180 m away: LOD0 there.
- Ground height under the footprint was not checked in the game.

*Estimated* (not in OSM): the split of the 46 m into storeys (3.2 m each), the stair core standing 3 m in front of the slab inside the outline, the east sides of both parts
(as the west sides), the plant and skylight on the roofs, the canopy's shape and posts.

*Open question, position of the tower.* Two Commons photos, solved together for camera and building (3.6 px rms), put the tower about 6.5 m nearer to the trams than way
578219579 does; they agree with our heights of the low part (11.4 m, we have 11.2) but give a tower of only about 42 m. The OSM outline is kept, photos are not data.
`TOWER_SOUTH` in the script moves the tower in one line if the developer prefers the photos.

*Signs.* CASINO on the roof board and over the casino door; HOTEL on the top band of both long sides (where the real sign is), over the north entrance, and down the concrete strip
of the south end. The last one is our addition: from the plot only that end is seen. The big screen is dark, the third roof board blank.

*Numbers.* Triangles 10618 / 3516 / 3252, two draw calls per LOD, 1351536 bytes (2048 atlas and one 2048 facade sheet shared by all glass). Letters stay in every LOD, without
them their baked shadow stays on the board. Closed-shell check: 0 open edges and 0 faces seen from behind on every LOD, in the script and on the finished GLB.

*References (looked at, not stored in the repo):* the developer's street views 12-13T1131-7, -9, -11, and Wikimedia Commons
https://commons.wikimedia.org/wiki/Category:Hotel_Doubletree_by_Hilton_Ko%C5%A1ice ("Hlavna 001 - Doubletree by Hilton (1)" to "(4)", "Hotel Double Tree by Hilton - panoramio.jpg",
"Hlavna ulica, hotel Double Tree by Hilton - panoramio.jpg").

Previews by day and night (not committed): `shots/03/casinohotel-{corner,tram,end,hlavna,north,game,above,entrance,shops}[-night].png`, `casinohotel-lod{0,1,2}.png`.

**2026-12-18, the wiring** (`js/landmarks/casinohotel.ts`, registered in `js/landmarks/kosice.ts`, `js/far-ring.ts`, `js/core/landmark-sites.ts`, `manifest.json`)
Asset `casinohotel` at (209.4, 374.0), LOD [0, 220, 600]. Rings `casino-hotel`, `casino-hotel-tower`, `casino-canopy` as in the comment above. Ways 27037739, 578219579, 722982064 are
dropped from the far city and the corridor (`FAR_IDS`, like Aupark) and from the plot by the rings; 48286993 and 556758956 stay. Clearance circle r 42 for the middle ring.
Seen: `tests/browser/s8-03-casino.mjs` (shots in `shots/03/`, not committed): the aerial and the street shots show the model alone on its plot with no generic house under or through it,
doors and canopy free, lit windows and the HOTEL / CASINO signs at night. The plan audit (trees, props, people, cars clear of the rings) PASSes on all 5 plots. Buses: the traffic and stops
tests stay green (not looked at one bus passing the front in a shot).
Numbers: `npx vitest run` 760 passed; `check.mjs all` High PASS, 1098 draw calls (1083 before, +15 incl. moving traffic; model 2 per LOD), Low PASS, 256 draw calls (250 before, the same);
Low `flicker shadow ground` 0.17 %. Open: at night the underside of the entrance canopy is pure white (looks too bright, a model matter).
