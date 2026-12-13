# 02: New roads on Business centre, Kulturpark, Juzna trieda and Cathedral square

**What to build:** Move the other four plots onto the road plan from ticket 01, so every plot has real lane counts, real crossings,
continuous markings and smooth bike lanes. Fix whatever each plot's data reveals (hlavna-south without Hlavna in OSM, tram beds with
tan slivers on Hlavna and Terasa, one-way streets ending in car parks). Then the old crossing, junction-fill and marking planners are
no longer used for drawing.

**Blocked by:** 01

**Type:** improve
**Status:** done

- [x] All five plots' level data rebuilt; road-plan tests run on all five
- [x] Gap, kink, crossing and lane-count tests pass on all five plots
- [x] Before/after shots per plot (a junction, a crossing, a bike lane, a bus street), looked at; no tan slivers between track beds
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Comments

- Built: hlavna-south, kulturpark, juzna and cathedral rebuilt from Overpass (`scripts/build-osm-level.mjs`, trimJuzna kept; a rebuild from the
  same raw data is byte-identical; `busStops`/`busLines` kept from the old files, they come from the OSM API). OSM crossings / signals / routes:
  hlavna-south 90/16/48, kulturpark 52/5/48, juzna 83/18/53, cathedral 14/0/0. `ROAD_PLAN_PLOTS` now holds all five Kosice plots, so their
  zebras, stop lines, lines and bike strips come from the road plan; other extracts keep the old planners until ticket 06. Junction corner
  asphalt still comes from `junction-fill.ts`, as on Terasa in ticket 01.
- Road plan: zebras that overlap are trimmed but keep their OSM node (or the wider one wins). A zebra steps up to 0.3 m along the street to
  stay off a house wall, and one squeezed under 2.4 m by a track bed is skipped (hlavna-south: 2). A crossing OSM tags on a junction node
  moves out at most 12 m. Offset lines are tidied (no kinks from 1 cm stubs). A way that ends on another carriageway between its nodes makes
  a T junction there (Juzna after trimJuzna). Each carriageway now knows its two ends (`ends`: junction / edge / parking / dead). The bus-lane
  divider is solid. Stop lines keep the longest stretch clear of a track bed (none under 1.5 m).
- Tan slivers: a paved bed with a gap of 3 cm to 1.6 m to the carriageway beside it gets that gap paved (`bedKerbFills`, runs of 3 m or
  more, not over houses or platforms or under junction asphalt). New test `tests/core/bed-gaps.test.ts`. The wider wedges where a street
  bends away from the bed stay pavement (seen at Terasa 33,-129 and hlavna-south -35,-88).
- Walkers: no walker waits on a thin edge of a corner fill any more (the waiting place is checked in 0.1 m steps). That fixed the Juzna
  walker-off-crossing at -44.3,-27.1.
- Tests: the real-data road-plan suite runs on all five plots, with per-plot minimums for gaps, kinks, crossings on OSM nodes, lane counts,
  bike strip ends and street ends. `npm test`: 55 files, 665 tests green. `check.mjs all` PASS on High and Low, no console errors (flicker
  depth low 0.97 % High, 0.98 % Low, the known plot-4 tip). Shots: `shots/02/before` and `shots/02/after` (not committed), all looked at.
- Open:
  - The soak `s6-34-traffic-soak.mjs --seed 1` fails on High, in the old traffic sim. Before this ticket these plots passed with the old
    planners. Plot 3 has 6 jams: a car waiting at r20 s25 (-51.4,-101) and a car crossing on r90 block each other. Plot 2 has 2
    car-walker conflicts at -64.3,-62.9: a turning car stops 1.5 m from a walker on the side-street zebra. Low passes. Both are for ticket 03.
  - Some real zebras still have no walkers. Kulturpark has no cycleway in OSM, so it has no bike strips.
  - Dead ends for ticket 03: the cathedral one-ways Bocna and Masiarska end at the pedestrian zone, and Hrnciarska and Stara bastova
    are two-way dead ends. The Juzna one-ways Hlavna and Hollego end in car parks (`parking`).
  - hlavna-south lies on Zizkova and has no Hlavna in OSM (accepted in S0006 40).
  - Kerbs, manholes and drains still come from the old planner.
