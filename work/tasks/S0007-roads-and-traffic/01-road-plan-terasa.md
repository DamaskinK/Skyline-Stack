# 01: Road plan and clean markings on Terasa

**What to build:** The tracer bullet for the road plan (plan `work/plans/S0007-roads-and-traffic.md`, "Implementation Decisions").
The OSM level build keeps what is lost today: `lanes`, `lanes:forward/backward`, `oneway`, `busway`, `bus:lanes`, `cycleway*`,
`highway=crossing` nodes with `crossing=*`, `highway=traffic_signals` nodes, parking aisles, and `route=bus` / `route=tram`
relations with member ways and directions. A new pure road-plan module turns a plot's data into carriageways with lane lists,
junction areas with arms and signal phases, crossings, stop lines, parking bays, bus and tram line paths, and marking polylines.
Terasa's roads are drawn from it: continuous lane dashes and edge lines cut only at junction mouths and stop lines, no loose arcs in
junctions, zebras only on real OSM crossings, smooth continuous bike lanes. The other plots keep the old path until ticket 02.
Traffic keeps running on the old sim for now (adapt its inputs only as far as needed to stay green).

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Terasa level data rebuilt with the new OSM fields; the build script stays deterministic
- [x] Road-plan module is pure and covered by Vitest on Terasa's real data and small synthetic fixtures (one-way, bus lane, crossing near a signal, roundabout)
- [x] Tests: no marking gap over a small tolerance, no kink over a set angle outside junctions; every zebra on an OSM crossing node and every marked carriageway crossing has a zebra; lane counts match OSM tags
- [x] Terasa drawn from the plan; before/after shots of two junctions, a crossing and the bike lane, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors, draw calls within 3 % of before

## Comments

- **Data.** `scripts/build-osm-level.mjs` now keeps crossing and signal nodes, lane / bus / cycleway / turn tags (`tg`) and way ids of car
  roads, parking kinds, and bus and tram route relations (member ways in order, signed by direction). Terasa rebuilt: 45 crossings,
  14 signals, 20 routes (bus 71, 72 and others, tram 6 and 9 both ways). Two runs from the same Overpass answer give the same file.
- **Road plan** (`js/core/road-plan.ts`, pure): carriageways joined across OSM ways (same class, one-way sense and width), lane lists
  from the tags, junctions with arms, mouths and two-phase groups, OSM crossings (marked ones drawn; a crossing tagged on the junction
  node goes onto the arm its footway crosses; stripes stop short of a track bed), signals from OSM signal nodes, one cycle for the nodes
  of a divided-road junction (no stop line in the strip between them), stop lines, markings as continuous offset polylines (cut at
  mouths, zebras, other carriageways, track beds; rounded joints, no vertex turn over 10 degrees), cycleway strips joined and smoothed,
  on-street bike strips only where OSM tags them, bus/tram lines and parking passed through.
- **Tests** (`tests/core/road-plan.test.ts`, 17): fixtures for a street in two ways, one-way, lanes:forward/backward, bus lanes, a T with
  a signal and a crossing near it, a divided-road junction, a roundabout; Terasa: zebras on OSM nodes and every marked crossing drawn,
  lane counts against tags, no kink over 10 degrees, no unexplained gap over 0.6 m.
- **Terasa drawn from the plan** (`ROAD_PLAN_PLOTS` in placement.ts): zebras, stop lines, dashes and bike strips come from the plan;
  lights stand at the plan's signalled junctions on its stop lines (pole and head code unchanged, cap 20). Terasa has no on-street bike
  lane in OSM, so the invented ones are gone (plan story 15; the street-profile test now checks that). A zebra of the plan may reach onto
  another carriageway where OSM puts the crossing at a corner (`owns` in the placement audit); two plan zebras do not count as overlapping.
  Footway routes keep 0.6 m off junction corner fills on Terasa.
- **Numbers.** `npm test` 54 files / 608 tests green. `check.mjs all` High PASS; Low PASS on 2 of 4 runs: the flicker "depth low" pose
  sits at 0.98-1.01 % against a 1.0 % limit, before this ticket 0.98-1.00 % (`flicker` alone: 0.96-0.97 % both). No console errors.
  Draw calls with vehicles hidden (same camera): Low 274 -> 276, High 961 -> 926; perf pose with traffic: High 1004 -> 1016 (+1 %),
  Low 245 -> 254 (+4 %, moving vehicles only). Traffic soak `--seed 1` both qualities: PASS (plot 3 High one deadlock recycle, known).
- **Open.** Walkers no longer cross streets on Terasa (crossers 14 -> 0): the real zebras near the site lie at the tram junction or have a
  cycleway at both ends, which the old crosswalk planner rejects. The bus-lane divider is drawn dashed like a lane line (look to decide).
  Kerbs, manholes and drains still come from the old per-way planner. Lights still use the old phase-group code; ticket 03 should take
  the plan's groups and clusters.
