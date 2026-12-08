# 01: Traffic that obeys signals, real bus lines, more cars

**What to build:** developer: "our bus is gone, cars are old, they barely drive, jams form; traffic lights should work and cars, trams and buses drive by them."
Signal cycle per junction (OSM `highway=traffic_signals` nodes, plus generated ones where a main road crosses a tram line or another main road),
shared by cars, DPMK buses and trams (`js/trams.ts`); vehicles brake to the stop line on red/amber, pedestrians cross on their green; signal heads in the
scene show the state. Buses follow real OSM bus lines through the plot (S0005 08 open box, `scripts/build-osm-transit.mjs`) and dwell at stops
(`js/stop-life.ts`). Raise car counts per preset (Low phone-safe). Jam guard: a vehicle stuck > 20 s while off-screen is recycled; never pop in view.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** ready-for-agent

- [ ] Core test: signal cycle never gives green to two crossing approaches; vehicles stop at the line on red.
- [ ] Every plot: DPMK buses visible, cars >= 2x S0005 on High, `trafficStats` 0 overlaps, no vehicle stuck > 20 s on-screen over a 3 min run.
- [ ] Screenshots of a red light with a queue and a bus at a stop on two plots.

## Comments
