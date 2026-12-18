# 09: Urban shopping centre

**What to build:** The block with the green cone near the Cathedral square is replaced by the Urban shopping centre on its real footprint: a
white box whose facade is a relief of small pyramids, a full glass ground floor with warm light, a tall vertical glass strip on each street
side, a thin dark roof edge, and the lit word "urban" at the corner. No shop names. At night the white relief glows softly from below.

**Blocked by:** 01, 04 (same files for registering a landmark)

**Type:** new
**Status:** done
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [x] The real building found in OSM (way id in the comments). If the block in the developer's screenshot stands elsewhere, the mall goes to its real place, the block becomes an ordinary house, and this is reported
- [x] The relief is real geometry near and a normal map far, with no shimmer from the game camera
- [x] Asset id `urban-mall` (`urban` is St. Urban's tower)
- [x] Generic house gone in the plot, the corridor and the far city; trees, people and cars stay clear
- [x] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [x] `npm test` green, `check.mjs all` PASS High; Low: only the known `flicker shadow ground` ~0.2-0.3 % and `flicker depth low` 1.01 % (limit 1.0) fail, see the comments

## Comments

**2026-12-18, the model** (`scripts/blender/urban-mall.py` -> `assets/levels/kosice/urban-mall.glb`; the wiring is still to do)

*Where it really is (report).* The real Urban is **OSM way 25720725** "OD Urban" (building=retail, building:levels 5, Hlavna 69/111, start_date 2021),
a 74 x 29 m box at city (-96, -498), its short west side on Hlavna and its long north side on the pedestrian street (way 960856440). That is about 500 m north
of the Cathedral plot's site and outside every plot, so in the game it is only seen in the far city and the corridor. The block with the green cone in the
developer's screenshot is not Urban: it is the New Orthodox Synagogue block (way 48941743, city about 324, 79), already an ordinary house since ticket 01.
So, as the ticket says, the mall goes to its real place and that block stays a house.

*For the builder*
- Asset id `urban-mall`, nodes `urban-mall_LOD0..2`, two materials (`urban-mall_atlas`, `urban-mall_sheet`), both with an emission map (`glowMats`).
- Origin in the city frame: x -96.0, z -498.0; **rotation 0** (baked, the box stands 22.2 degrees off the axes); y = 0 is the ground, plinth to -1.5 m.
- Heights: the box with its dark edge 20.5 m, the set-back attic 23.1 m, two antenna masts at the Hlavna end to 30.4 m. Glass ground floor 0-4.4 m, set 0.6 m
  back under the box on the north and west sides.
- Ring for `js/core/landmark-sites.ts` (city frame), `urban-mall` (way 25720725, inset 0.6 m): -123.1, -502.2, -119.2, -503.7, -117.2, -504.4, -110.5, -507.0,
  -101.0, -510.7, -91.8, -514.2, -89.0, -515.3, -84.7, -517.0, -83.7, -517.3, -81.1, -518.4, -79.6, -518.9, -78.1, -519.5, -66.1, -524.1, -63.8, -517.8, -57.5, -499.9,
  -57.1, -499.0, -71.2, -493.3, -84.1, -488.0, -108.1, -478.2, -124.2, -471.6, -126.7, -477.8, -128.4, -481.9, -129.8, -485.4, -132.4, -491.7, -134.8, -497.6 (h 20.5)
- OSM ways to drop: 25720725. **Keep** the neighbours: 48358532 and 960171212 on the east (layer 1), 48358562 and 1254646052 on the south (5 levels), and
  the pedestrian way 960856440. The shop ways inside (932636401, 932636407, 932636408, 932636410, 932636411, 932636415, 863546626, 697649297) are not buildings;
  if any of them reaches the far city as a building, drop it too.
- Keep clear (doors): the main revolving door on Hlavna at city (-128.6, -480.8), the whole glass north side (shop doors every few bays), nothing stands
  outside the footprint at ground level.
- LOD distances: suggested [0, 250, 600]. At the game's distance (400 m and more) only LOD1/LOD2 show: the relief there is a normal map, no small geometry.
- Ground height under the footprint was not checked in the game.

*Estimated* (not in OSM): the box height (5 levels, 22 rows of 0.72 m panels counted on the photos), the attic set-back and height, the strip widths and
places to a panel, the south and east sides (behind the neighbours: white render below, the relief only as a map above).

*Names.* Only the lowercase word "urban" in Blender's built-in font on Hlavna over the main door, dark by day and lit by night. The shop names and logos on the
photos are left out.

*Numbers.* Triangles 14944 / 1174 / 1066 (LOD0 has about 13.8k triangles of pyramids on the north and west sides), two draw calls per LOD, 648200 bytes
(1024 atlas, one 2048 sheet with the relief and its normals, ground floor and strip glass). Closed-shell check 0 / 0 on every LOD, in the script and on the GLB.

*References (looked at, not stored in the repo):* Wikimedia Commons https://commons.wikimedia.org/wiki/Category:Obchodn%C3%BD_dom_Urban :
https://commons.wikimedia.org/wiki/File:Obchodn%C3%BD_dom_Urban_Ko%C5%A1ice.jpg (from Hlavna, the word, the doors, the masts),
https://commons.wikimedia.org/wiki/File:OD_Urban_Ko%C5%A1ice_rekon%C5%A1trukcia.jpg (the long north side, the strip with fins, the relief close),
https://commons.wikimedia.org/wiki/File:OD_Urban_Ko%C5%A1ice.jpg, https://commons.wikimedia.org/wiki/File:OD_Urban.jpg.

Previews by day and night (not committed): `shots/09/urban-mall-{hlavna,street,corner,relief,south,cathedral,game,above}[-night].png`, `urban-mall-lod{0,1,2}.png`.

**2026-12-18, the builder** (wired like the casino: `js/landmarks/urbanmall.ts`, `KOSICE_LANDMARKS` `urban-mall`, far ring, manifest, `kosice.ts`)

Origin (-96.0, -498.0), rotation 0, LOD [0, 250, 600]; way 25720725 dropped in the far city and the corridor (FAR_IDS + ring); 48358532, 960171212, 48358562, 1254646052 and the pedestrian way 960856440 kept; clearance circle r 48. It lies outside every plot, so it shows in the far city and the corridor only.
Ground: a ray down at the footprint hits the ground layer at y 0, so the model at y 0 sits on it (`terrainY` gives 4.6-5.6 there but the drawn ground is at 0; the model is not lifted). With the model hidden the footprint is bare ground, no old house left (`shots/wired/urban-hidden-model.png`).
Checks: same run as ticket 04: `tsc` ok, `vitest` 765 passed, High PASS (1098 draw calls of 1143), Low 263 of 265, console clean.
Looked at: `shots/wired/urban-{hlavna,north,south,corner,above,aerial,far}-{day,night}.png`: relief on the north and west sides, glass ground floor lit, "urban" lit at night. The far ground fades to haze at street level (far terrain, not this ticket).
