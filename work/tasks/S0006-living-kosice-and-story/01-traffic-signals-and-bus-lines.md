# 01: Traffic that obeys signals, real bus lines, more cars

**What to build:** developer: "our bus is gone, cars are old, they barely drive, jams form; traffic lights should work and cars, trams and buses drive by them."
Signal cycle per junction (OSM `highway=traffic_signals` nodes, plus generated ones where a main road crosses a tram line or another main road),
shared by cars, DPMK buses and trams (`js/trams.ts`); vehicles brake to the stop line on red/amber, pedestrians cross on their green; signal heads in the
scene show the state. Buses follow real OSM bus lines through the plot (S0005 08 open box, `scripts/build-osm-transit.mjs`) and dwell at stops
(`js/stop-life.ts`). Raise car counts per preset (Low phone-safe). Jam guard: a vehicle stuck > 20 s while off-screen is recycled; never pop in view.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** done

- [x] Core test: signal cycle never gives green to two crossing approaches; vehicles stop at the line on red.
- [x] Every plot: DPMK buses visible, cars >= 2x S0005 on High, `trafficStats` 0 overlaps, no vehicle stuck > 20 s on-screen over a 3 min run.
- [x] Screenshots of a red light with a queue and a bus at a stop on two plots.

## Comments
Built (core: `js/core/signals.ts`, `tests/core/signals.test.ts`, 10 tests; browser check `tests/browser/s6-01-signals.mjs`):
- Signals: no OSM `traffic_signals` nodes exist in the plot extracts, so lights are generated at every junction of two main roads with a third street (up to 12 per plot, was 4)
  plus at tram lines that cross a carriageway away from a junction (no such crossing exists in the five plots; unit-tested on a synthetic one). Cycle 24 s (green 9, amber 2, red 13, 1 s all-red,
  group 1 half a period later; was 32 s: queues waited 22 s). One rule set for everybody: cars/buses (`carLimit`), trams (their timetables are played forward with the cycle
  and stop at the line, `makeSignalSchedule`), walkers (hold at the zebra of a signalled arm until its cars have red and >= 7 s of it is left, `walkerHold`). Arms whose pole did not fit are
  `bare` (still obeyed, no head drawn).
- Traffic: `MAX_CARS` 96; High 90 at 5 finished plots (was 40), 27 at the start (was 12); Medium 56, Low 24. The first 40 cars keep the old random sequence (sky life unchanged).
- Jam guard: a standing vehicle that nobody sees is recycled after 20 s (`STUCK_MAX`). Root cause of the long on-screen jams was vehicles standing for good at the exit of a one-way street: one-way streets
  now chain into the one-way street their exit joins (`extendOneWay`), run on up to 90 m past an exit at the extract edge until out of view, and streets that end inside the extract (car parks) get no traffic (`dead`).
- Bus stops are now put on every overlapping route (chained one-way routes share a piece of street).
- Debug: `__debug.signalInfo()`, `__debug.vehicleSpots()`, `trafficStats().stuckVisible / longestStuckVisible`.
Results (High, 1280x720, 180 s per plot, port 8005): plots 0-4: peak 27 cars at the start level, 3 buses seen on every plot, overlaps 0, popInView 0, spawned/despawned in view 0, vehicles seen standing > 20 s: 0,
longest queue 4-6 cars at a red arm, signals 12/12/12/12/8, walkers held at a zebra seen on plot 0 (1). Low (plots 0 and 3, 90 s): peak 7, 1 bus, same zeros. `check.mjs all`: flicker PASS, perf 16.7 ms p90 / 60 fps / 584 draws, no console errors;
audit has 2 findings (`tower-road` on plots 1 and 3), the same two as on the commit before this ticket (and in `tests/core/placement.test.ts`), not from this change. `npm test`: 194 pass, the 6 failures are the same 6 as before
(district, menu-path hlavna-south x3, placement juzna / hlavna-south).
Screenshots: /private/tmp/claude-501/s/486028549556/scratchpad/s6-01/high-p{0..4}-red-queue.png and high-p{0..4}-bus-at-stop.png (low-p0/p3 in `low/`).
Open: one-way streets near the middle of a plot that end in a car park have no traffic (by design, see above); trams wait for the same cycle (about 13 s of 24 on red at a junction they share with cars);
walkers only wait at zebras of signalled arms (a walker crossing a junction mouth elsewhere is not held).
