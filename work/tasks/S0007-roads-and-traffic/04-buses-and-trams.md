# 04: Buses and trams on the new simulation

**What to build:** Bus and tram lines on the new sim, following the OSM route relations in every direction they have. On Terasa,
Kulturpark and Business centre buses run both ways, each in its own lane (bus lane where OSM has one, else the right lane). On Juzna
trieda the real lines run on their own streets on both sides of Aupark. Buses are released per line on a timetable with a fixed headway,
stop at the real bus stops and pull out again, and never run as a column. Trams run both ways with the same junction reservations.

**Blocked by:** 02, 03

**Type:** improve
**Status:** ready-for-agent

- [ ] Soak test on every plot that has lines: no two buses of a line closer than half the headway; buses and trams run in every direction their lines have; buses stop at every stop on their path
- [ ] Juzna trieda shows buses on both bus streets beside Aupark; shots looked at
- [ ] No bus or tram overlaps, red-light runs or deadlocks in the soak
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Notes from the 03 review (main session)
- Until buses move here, a bus (old sim) and a road car only see each other as static discs: they can lock each other in a junction. Moving buses and trams onto the road sim removes this; the soak must count bus-car face-offs.
- Bus lanes, shared lanes and dead-end lanes (Gudernova/Markusova loop, cw1 into j3) are not driven yet.
- Use TRAFFIC_SEED (or the plot seed) for the road sim instead of the literal 20260524 in world.ts.
- The 420 m run-on is left out of the overlap checks; include it in the core soak.
- `advance` drops time above 6 steps per frame (0.2 s): fine for pauses, note it.
