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
