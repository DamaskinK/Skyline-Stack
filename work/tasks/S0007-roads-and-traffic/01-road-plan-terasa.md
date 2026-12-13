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
**Status:** ready-for-agent

- [ ] Terasa level data rebuilt with the new OSM fields; the build script stays deterministic
- [ ] Road-plan module is pure and covered by Vitest on Terasa's real data and small synthetic fixtures (one-way, bus lane, crossing near a signal, roundabout)
- [ ] Tests: no marking gap over a small tolerance, no kink over a set angle outside junctions; every zebra on an OSM crossing node and every marked carriageway crossing has a zebra; lane counts match OSM tags
- [ ] Terasa drawn from the plan; before/after shots of two junctions, a crossing and the bike lane, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors, draw calls within 3 % of before
