# 11: Business centre among the court, BCK and Steel Arena (carried over from S0005 13)

**What to build:** see `work/tasks/S0005-menu-and-kosice-world/13-business-centre-real-streets.md`; the S0005 builder was interrupted after touching
`hlavna-south.json` and `levels.ts` (100b140): check that state first.

**Blocked by:** 02.

**Type:** change
**Status:** done

- [x] Acceptance boxes of S0005 13 (site with reasons in Comments, the four buildings placed on their footprints and seen in the menu shots and game cameras; balance, audit and the six failing tests green).

## Comments
- 2026-12-08 (main): at S0006 HEAD 4448940 `npm test` has 6 failures left by the interrupted S0005 13 move (100b140): district order, hlavna-south menu shots, placement on juzna and hlavna-south. Finishing this ticket must bring them back to green.
- 2026-12-08 (builder): finished the move. `hlavna-south` now stands at lat 48.71611, lon 21.25159: a public car park (OSM zone T3 lot, about 530 m2, 70 m east / 5 m south of the interrupted pick)
  east of the Zizkova / Sturova crossing. Reasons: the interrupted pick (48.71607, 21.25064) sat 7 m from Zizkova, so its tower stood on the road in the juzna extract (the two `tower-road` findings) and it was 746 m from
  Cathedral square, further than Kulturpark (721 m), which broke the district order; the new pick is 700 m or less from the cathedral, clear of the streets, with Business Centre Kosice 150 m north-west, BCK III 145 m west,
  the court and Steel Arena beyond, tram and bus stops in the 250 m extract (seen in the game cameras at floor 0 and 10, and in the menu contact sheet).
  Changes: `js/levels.ts` (site), the extract (`node scripts/build-osm-level.mjs kosice plots` then `node scripts/build-osm-transit.mjs`, both with `ONLY_PLOT=hlavna-south`),
  `js/core/menu-shots.ts` (three shots re-picked from a scan of the real extract plus the Sturova hulls: all on the east side, looking west at the buildings, 25 m clear), and
  `trimNetwork` in `js/core/placement.ts` (a finished tower of another plot now cuts the streets and lanes under its circle like the own pad does, so juzna's lot aisle no longer runs through its tower in the hlavna-south view).
  Results: `npm test` 215/215 (was 209 + 6 failing), typecheck clean, `check.mjs all --quality high` RESULT PASS (5 plots, 0 findings), s6-01 plot 1 and 3 PASS (0 overlaps, 0 stuck), s6-02 plots 1 and 3 OK (0 intruders).
  Screenshots (not in git): `/private/tmp/claude-501/s/956536711998/scratchpad/s6-11/` (high-p3-f0-cam1.png, high-p3-f10-cam1.png, menu/hlavna-south.png).
- How to move a plot site (for ticket 18, Terasa to the Magistrat): 1) edit `site` in `js/levels.ts` (keep the id); 2) `ONLY_PLOT=<id> node scripts/build-osm-level.mjs kosice plots` (falls back to the OSM API if Overpass fails) and then
  `ONLY_PLOT=<id> node scripts/build-osm-transit.mjs` (the first run drops `busStops` / `busLines`, the stops and buses tests fail without them); 3) run `npm test` and read: district order (`plotDistance` to the cathedral must keep the order),
  placement `tower-road` (the pad must keep from streets: pick a lot centre 15 m or more from a street), menu-path and flight-path tests; 4) re-pick the three menu shots in `js/core/menu-shots.ts` by scanning `a0` for arcs of r 100 / 120 against
  `plotBoxes` of the new extract plus the Sturova rings (not in the test's boxes, they matter at run time), then look at `node tests/browser/s5-01-shots.mjs --plots <id> --out <dir>`; 5) the other plots' extracts need no rebuild (their towers are circles). A cut of a street by a foreign tower is automatic now.
  Note for 18: the Terasa tower is the one the juzna / hlavna-south extracts do not see (more than 270 m away), so the foreign-tower cut matters only for the pair juzna / hlavna-south.
