# 32: Recheck Kulturpark and Business centre against reality

**What to build:** Developer: Kulturpark "still looks old, needs a look"; Business centre fine except traffic. Compare both plots in the game with OSM and photos, list what is wrong in Comments, fix small things here, open new tickets for big ones.

**Blocked by:** 24

**Type:** review
**Status:** done

- [x] List of findings with screenshots (see Comments, 2026-12-10).
- [ ] Small fixes: NOT made here (review run without code edits, ordered by the main session); they are listed below as "small fix" for a later builder.

## Comments

- From 38 (main session): a black railing from the Kulturpark landmark model stands in the middle of the street near (25,-16): needs a model fix (modeler).

### 2026-12-10 review (skyline-builder, review only, no code touched)
Method: real play start of plots 2 and 3 plus `__debug.snap` views (`tests/browser/s6-42-shots.mjs`, `s6-44-compare.mjs`, `s6-47-shots.mjs`, scratch scripts under `tests/browser/out32`, not committed), compared with `ref/kulturpark-satellite.webp`, the plot extract `assets/levels/kosice/plots/kulturpark.json` (OSM, frame: x east, z south, origin = tower site) and `ref/centre-satellite.webp`. Shots are local in `shots/32/` (`cam0/`, `kp/`, `bc/`, `traffic/`). All looked at. Note: port 8006 was already taken by another session's server (an old copy), so everything here was served on 8016 from this worktree.

**Confirmed or refuted**
- Canopy small in camera 0: CONFIRMED. `cam0/kulturpark-start.png`: a strip about 270 x 50 px at the right edge, ties not readable, the barracks hall fills the view. At floor 2 the same (`cam0/kulturpark-f2.png`). Street level and air views are good: `kp/canopy-under.png` (ties, pillars, picnic table, pallets match `ref/kulturpark-ties-1`), `kp/canopy-aer.png`, `kp/canopy-out.png`. Fix: ticket 48 (builder).
- ARCUS south of Skladna missing: PARTLY REFUTED. It exists in OSM (plot (-41, 149), 2 209 m2, 5 levels; 44 said it did not) and stands in the game as a flat grey slab (`kp/south-top.png`, grey block south of the Skladna street, the round fountain garden below it). What is missing is the look: green stepped metal roofs. Fix: ticket 49 (builder, modeler only if the roofs are made as a GLB).
- Black railing near (25, -16): REFUTED. In the current frame (`kp/rail-a.png`, plain lawn at (25, -16)) and at the old frame position (the old site was 57 m west and 66 m north of the new one, so (25, -16) is now about (-32, -82), `kp/rail-old-a.png`, `kp/rail-old-top.png`) the street is clear. The only black railings are normal OSM barriers along the lawn edge beside the square (`kp/parking-kuk.png`, `kp/canopy-out.png`), not in the carriageway.
- Business centre traffic: CONFIRMED sparse: 5 vehicles within 150 m (mean 5.2, max 7), 1-2 cars in camera 0 (`traffic/plot3.png`), and no tram although overhead wires and tram beds are there (`bc/zizkova.png`). Fix: ticket 51 (builder, after 36).

**Kulturpark, what matches the satellite** (`kp/compare.png`): street grid, paved square with the canopy, court with six kids (`kp/court.png`, kids and ball visible), the three dark halls, LitPark, the Kulturpark hall with the terrace (`kp/hall-front.png`), woods in the south park, east car park, red roofs along Rastislavova, Skladna with signals and sign (`kp/south-street.png`), flight-in from Kosice sky down to the court (`kp/intro-2.png`, `intro-4.png`).
**Kulturpark, differences**
1. (big, ticket 48) Camera 0 does not show the canopy.
2. (big, ticket 49) Roof colours: ARCUS flat grey instead of green; main barracks block grey instead of tan; halls near black instead of dark blue-grey.
3. (big, ticket 50) Street edges: almost no parked cars along Kukucinova / Mlynarska / Vojvodska, no street trees along Rastislavova and Vojvodska, the south wood one lime colour; a blue pool with a deck west of the court that the satellite does not show (check OSM).
4. (small fix, modeler) Canopy seen from above (`kp/canopy-top.png`): dark brown stripes hide the square; the satellite shows light marks on the paved square. Lighter tie palette on the roof stand-in (`canopyRoof` in `js/landmarks/kulturpark.ts`) or thin it out beyond 55 m.
5. (small fix, builder) A grey-brown footway wedge ends in a sharp point across the paved square beside the road mouth at about (-44, -80) (`kp/tri-mouth.png`); clip it at the square edge (path-clip).
6. (small fix, builder) Flight-in caption "KULTURPARK, THE COURT" ends over the lawn and the tower site; the court and canopy are out of frame (`kp/intro-4.png`): aim the last flight point at the canopy / court or rename the caption.
7. (small fix, builder) A thin black fence line stands free in the lawn east of the canopy square (`kp/canopy-top.png`, right edge); check that it follows an OSM barrier.

**Business centre (hlavna-south, plot 3), what matches**: Business Centre Kosice and BCK III glass towers behind the tower in camera 0 and in the street (`cam0/hlavna-south-start.png`, `bc/zizkova.png`), Krajsky sud block, Steel Arena in the flight-in (`bc/intro-4.png`) and in the wide top view (`bc/topdown-wide.png`), car park site with the Zizkova street, bike lane (red), tram beds and wires, pedestrian walkers, parked cars (`bc/street-site.png`). Looks fine.
**Business centre, differences**
1. (big, ticket 51) Traffic density and no tram.
2. (open question, developer) There is no satellite reference for this plot in `ref/`; the red hip roofs on the old blocks east and south of the site (ticket 41) cannot be checked against reality. If the developer wants a roof / colour check, add `ref/business-centre-satellite.webp` like the one for Kulturpark.
3. (small fix, builder) A long thin white line crosses `bc/topdown-wide.png` from the Steel Arena towards the south-west corner (a cable or a debug line?): find out what it is.

**New tickets**: 48 (camera 0 shows the canopy), 49 (roofs and colours), 50 (street edges), 51 (Business centre traffic, blocked by 36).
Not checked: Low quality (nothing in rendering was changed), play to floor 20 (cameras at floor 20 are covered by ticket 42 shots).
