# 37: Stops beside the track, boarding and alighting

**What to build:** Developer: tram stops stand on the track (Terasa for sure). Audit every bus and tram stop on all plots: platform and shelter beside the track/kerb, never on it (add a placement-audit check). Vehicles of ticket 34 stop at the platform, doors open, people get off first, waiting people get on, 8-15 s dwell; people walk to stops and wait; those who got off walk away on sidewalks (ticket 36). See js/stop-life.ts.

**Blocked by:** 34, 36

**Type:** bugfix
**Status:** done

- [x] Audit: 0 stops on a track or carriageway on all plots; screenshots of a tram stop at Terasa before/after.
- [x] Screenshots of people getting off and on.

## Comments

- From 38 (main session): the Hlavna tram junction (plot 3, junctions 0/1) still shows tan patches between overlapping tram beds at the OSM turnouts, and Terasa junction 1 has two thin slivers along the paved bed: fill the bed gaps here.
- Implemented stop placement audit (`auditPlatforms`, `auditBusStops`, `auditStops` in `js/core/geometry-audit.ts`, wired into `geometryAudit` and `check.mjs`), platform/shelter offset sizing beside tracks and carriageways (`PLATFORM_SPECS`, `platformRing`, colinear `stopBays` kerb shifting in `js/core/placement.ts`), door animations and platform-aligned stopping (`js/trams.ts`, `js/buses.ts`, `js/world.ts`), sidewalk/crossing alighting-before-boarding life (`js/core/stop-life.ts`, `js/stop-life.ts`), Hlavna turnout `bedFills` (`js/core/placement.ts`, `js/trams.ts`, `js/core/path-clip.ts`, `js/core/geometry-audit.ts`), Terasa `medianFills` (`js/core/junction-fill.ts`), and tram timetable/junction crossing fixes (`js/core/tram-route.ts`, `js/core/junctions.ts`, `js/core/traffic.ts`, `js/near-ring.ts`).
- Per-plot stop & bed audit (all 5 plots: 0 `auditStops`, 0 `geometry`, 0 `byCategory`, 0 `planByCategory` findings):
  - plot 0 (`terasa`): 2 tram platforms, 4 bus shelters (`served: 1`), 138 `bedFills` polys
  - plot 1 (`juzna`): 4 tram platforms, 1 bus shelter (`served: 1`), 520 `bedFills` polys
  - plot 2 (`kulturpark`): 0 tram platforms, 2 bus shelters (`served: 2`), 0 `bedFills` polys
  - plot 3 (`hlavna-south`): 6 tram platforms, 4 bus shelters (`served: 4`), 321 `bedFills` polys
  - plot 4 (`cathedral`): 0 tram platforms, 0 bus shelters (`served: 0`), 0 `bedFills` polys
- `npm test` (`tsc --noEmit && vitest run`): 48 test files passed, 526 tests passed (`tests/core/stops.test.ts` 13, `tests/core/geometry-audit.test.ts` 28, `tests/core/tram-route.test.ts` 10).
- `check.mjs all` High: 0 findings across all 5 plots (`1570`, `1391`, `1205`, `925`, `559` objects), depth flicker max `menu 0.31%` / `game 0.54%` / `low 0.94%` / `ground 0.43%` (limit `1.0%`), shadow flicker max `0.11%` (limit `0.2%`), `p50 16.7 ms` / `p90 16.7 ms` (`60 fps`), 0 console errors.
- `check.mjs all --quality low`: 0 findings across all 5 plots, depth flicker max `menu 0.29%` / `game 0.51%` / `low 1.00%` (mean `0.62%`) / `ground 0.40%` (limit `1.0%`), shadow flicker max `0.06%` (limit `0.2%`), `p50 16.7 ms` / `p90 16.7 ms` (`60 fps`), 0 console errors.
- `s6-34-traffic-soak.mjs --seed 1`: High PASS and Low PASS across all 5 plots (0 on `uturns`, `red`, `overlaps`, `jams`, `walker-off-crossing`, `car-walker-conflict`, `deadlock-recycles`, `jumps`; tram-in-view samples High `1059` / `595` / `2883`, Low `420` / `172` / `866`).
- Local verification screenshots in `work/tasks/S0006-living-kosice-and-story/shots/37/` (uncommitted): `before-terasa-stop0-top.png`, `after-terasa-stop0-top.png`, `before-terasa-stop0-eye.png`, `after-terasa-stop0-eye.png`, `before-terasa-stop1-top.png`, `after-terasa-stop1-top.png`, `before-terasa-junc1-top.png`, `after-terasa-junc1-top.png`, `before-juzna-stop0-top.png`, `after-juzna-stop0-top.png`, `before-hlavna-junc0-top.png`, `after-hlavna-junc0-top.png`, `before-hlavna-junc1-top.png`, `after-hlavna-junc1-top.png`, `before-hlavna-junc-wide.png`, `after-hlavna-junc-wide.png`, `after-board-tram-{0_25s,1_1s,2_2s,3_6s,5_5s}.png`, `after-board-bus-{0_25s,1_1s,2_2s,3_6s,5_5s}.png`.
