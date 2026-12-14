# 04: Buses and trams on the new simulation

**What to build:** Bus and tram lines on the new sim, following the OSM route relations in every direction they have. On Terasa,
Kulturpark and Business centre buses run both ways, each in its own lane (bus lane where OSM has one, else the right lane). On Juzna
trieda the real lines run on their own streets on both sides of Aupark. Buses are released per line on a timetable with a fixed headway,
stop at the real bus stops and pull out again, and never run as a column. Trams run both ways with the same junction reservations.

**Blocked by:** 02, 03

**Type:** improve
**Status:** done

- [x] Soak test on every plot that has lines: no two buses of a line closer than half the headway; buses and trams run in every direction their lines have; buses stop at every stop on their path
- [x] Juzna trieda shows buses on both bus streets beside Aupark; shots looked at
- [x] No bus or tram overlaps, red-light runs or deadlocks in the soak
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Notes from the 03 review (main session)
- Until buses move here, a bus (old sim) and a road car only see each other as static discs: they can lock each other in a junction. Moving buses and trams onto the road sim removes this; the soak must count bus-car face-offs.
- Bus lanes, shared lanes and dead-end lanes (Gudernova/Markusova loop, cw1 into j3) are not driven yet.
- Use TRAFFIC_SEED (or the plot seed) for the road sim instead of the literal 20260524 in world.ts.
- The 420 m run-on is left out of the overlap checks; include it in the core soak.
- `advance` drops time above 6 steps per frame (0.2 s): fine for pauses, note it.

## Comments
- Built: `js/core/road-transit.ts` (new) puts the bus and tram lines on the road simulation. Bus lines are the OSM route relations, each
  direction a path through the net (Dijkstra along the route, bus lane first: `only` 1 lanes on Sturova), with halts at the real stops
  on the right kerb (the whole bus in a lane). Tram tracks become `only` 2 lanes and crossings that share the junction reservations, with
  contacts on car lanes they cross. A timetable releases each line on a fixed headway, holds a vehicle at a halt so the next one leaves
  no sooner than 0.6 headway after it, and releases the next vehicle of a line only after the one ahead has left the plot, so a
  delayed bus never brings a column. `road-traffic.ts`: bus lanes, line vehicles (path, halts, dwell), articulated and tram sections,
  run-ons that bend, run straight, turn 30/60 degrees or follow a nearby street, whichever meets no other street, and no spawn onto a
  track a tram is about to take. `world.ts` draws road buses with the Blender bus (doors open at halts, `dwelling()` for the stop life),
  `trams.ts` draws the trams from the simulation (`follow` / `sync`), the old simulation drives nothing on a road plot, and the road
  simulation uses TRAFFIC_SEED. The `advance` note (time over 6 steps a frame is dropped) is in the file head.
- Core soak (`tests/core/road-transit.test.ts`, 10 game minutes, run-on included), Terasa / Business centre / Kulturpark / Juzna,
  High (90 + 3 trams) and Low (24 + 1), seeds 1 and 2: 0 overlaps, red runs, deadlock cycles, bus-car face-offs; no unserved line
  direction, no stop missed; longest unexplained stand 2.8 s; closest spacing of two vehicles of a line 0.66 headway (Juzna High 2).
  `npm test` 57 files, 691 tests green. `check.mjs all` PASS High and Low (flicker depth low 0.96 % / 0.98 %), no console errors.
- Browser soak `s6-34-traffic-soak.mjs --seed 1`: still FAIL, on cars only (no bus or tram in any finding): Terasa clean; jams on
  Business centre (High 3, was 24) and Juzna (High 23 / Low 6, was 32 / 3) at red lights and their queues, 3 car-walker conflicts on the
  Kulturpark side-street zebra (-68, -63, seen in 02), car overlaps at the Cathedral edge (71 / 6, was 61 / 3). These are ticket 06.
- Shots in `shots/04/` (not committed), looked at: buses both ways on Toryska (p0), Sturova in its bus lane and Juzna trieda beside
  Aupark (p1), Kulturpark (p2), Business centre Sturova bus lane and Moyzesova (p3), trams both ways (p0, p1). Street-level shots
  are hidden by buildings; the views from above are the ones to look at.
- Open: the timetable numbers are defaults for the developer to tune in `TRANSIT` (bus headway 90 s, tram 120 s, dwell 12 / 10 s,
  hold 0.6 headway up to 20 s, spacing 0.6 headway). With one vehicle of a line in the plot at a time the real interval grows when a
  trip through the plot takes longer than the headway. Kulturpark lines run one way only, as OSM has them inside the plot.
