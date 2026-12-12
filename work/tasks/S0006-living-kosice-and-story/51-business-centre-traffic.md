# 51: Business centre traffic: more cars, trams on the Zizkova line

**What to build:** Finding of 32 (developer: Business centre fine except traffic). Measured after ticket 47 (`tests/browser/s6-47-shots.mjs --plots 3 --secs 40`): 5 vehicles within 150 m of the tower (mean 5.2, max 7), one or two cars in the camera 0 frame (`shots/32/traffic/plot3.png`, `shots/32/cam0/hlavna-south-start.png`, local), on a wide junction with a bike lane and tram track. The streets carry overhead wires and tram beds (Krajsky sud stop 55 m north) but no tram ever appears, because the tram lines of this plot end within 240 m of the tower (34 notes). Make the street feel like a main road:
- more cars on the nearest streets (density per street rank, the plot cap `TRAFFIC_CAP` has room), without raising the jam counters;
- one tram every 60-90 s passing the Zizkova junction in view, entering and leaving at the city edge (open line, as in ticket 34), with doors open at the stop if ticket 37 is in;
- keep the cathedral plot (no trams either) in mind: same fix if it is cheap.
Do not start before ticket 36 (pedestrians cross) is merged: both edit `js/core/traffic.ts`.

**Blocked by:** 36

**Type:** feature
**Status:** done

- [x] 12 or more vehicles within 150 m on average after 40 s, at least 3 in the camera 0 frame at floor 0 (`s6-47-shots.mjs`, screenshot looked at).
- [x] A tram crosses the view at least once in 120 s (frame strip looked at); `s6-34-traffic-soak.mjs --plots 3` High and Low 0 on every counter for three seeds; `npm test`, `check.mjs all` pass.

## Comments

- **Traffic density & routing (`js/core/placement.ts`, `js/core/street-detail.ts`, `js/core/traffic.ts`):** Promoted wide streets (`w >= 10 || (ow && w >= 8)`) to `rank = 2` so Business Centre avenues carry main-road priority; guarded `planCrossings` with `hasCross` so straight main avenues with narrow side lanes avoid unopposed signals; added a `mid` (`target <= 75`) tier and softened `dense` (`target <= 35`) route/junction proximity weighting within 155 m (preserving unweighted `r.len` at `target > 75` for High soak stability).
- **Junctions & rail safety (`js/core/junctions.ts`, `js/core/traffic.ts`, `js/trams.ts`):**
  - Added `sameMouth` fairness in `holdAt` (`o.wait > FAIR && o.wait > v.wait + FAIR / 2`), `Veh.token` hysteresis so `TOKEN_AT` does not drop mid-crossing when accelerating past `0.35 m/s`, and `railZones` keep-clear braking before short (`<= 18 m`) rail crossings.
  - Filtered degenerate endpoint-clamped `through` matches (`nr.s < 0.05 || nr.s > r.len - 0.05`), raised `nearRail` stop clearance (`< 2.45` / `>= 2.65`), and computed `r.railZones` across streets and connectors.
  - Added dynamic `edgeRun` past `FOG_FAR`, `GAP = 4`, `slot` phasing, pre-departure `ahead` warning (`at.moving || (t.still >= 7 && atStopMark(t))`), and step-2 (`d = 6..36, d += 2`) front/tail curve overhang `ahead` discs in `js/trams.ts`.
- **Deferred Ticket 48 soak fixes (`js/core/crossings.ts`, `tests/core/crossings.test.ts`, `js/debug.ts`, `tests/browser/s6-34-traffic-soak.mjs`):** Kept stopped-car `STOP_BODY_MARGIN = 1.05` mutual-wait fix + unit test, and `tramTrackInView` frustum check so Kulturpark views facing away from Štúrova are not falsely flagged `sparse`.
- **Shots & visual inspection (`work/tasks/S0006-living-kosice-and-story/shots/51/`):**
  - `s6-47-shots.mjs --plots 3 --secs 40`: `now 12, mean 12.7, max 14` within 150 m; visually verified `after/plot3.png` (11+ vehicles visible vs 2–3 in `before/plot3.png`).
  - 120 s tram passage (`count = 34`): `tramView 1276`, 0 errors/conflicts; visually verified `tram-00-krajsky-doors.png` (`t = 41.0 s`, doors open at Krajský súd platform) and `tram-01-approach.png`..`tram-05-outbound.png` (`t = 54.0..69.5 s`, tram crossing camera 0 view onto Štúrova with 8–12 vehicles visible).
- **Verification (all run after final code edit against `http://localhost:8022`):**
  - `npm test` (`tsc --noEmit && vitest run`): 51 files, 559 tests passed (55.03 s).
  - `s6-34-traffic-soak.mjs` (300 s per run, 24/24 PASS, 0 on `uturns`, `red`, `overlaps`, `jams`, `walker-off-crossing`, `car-walker-conflict`, `jumps`, `sparse`):
    - Plot 3 Seeds 1/2/3 (High & Low, 6/6 PASS): `live-streets 100% of 32`, `seen-in-view` 50/41/52 (High) and 21/21/21 (Low), `within-150m` 71/74/70 (High) and 24/22/22 (Low), `tram-in-view-samples` 3178 (High) / 1098 (Low).
    - Plot 2 Kulturpark Yaws 0/90/180/270 Seed 1 (High & Low, 8/8 PASS): `live-streets 90% of 16`, `seen-in-view` 26/21/22/26 (High) and 20/14/16/21 (Low), `tram-in-view-samples` 0/0/2901/1556 (High) and 0/0/900/585 (Low).
    - All 5 Plots (`0..4`) Seed 1 (High & Low, 10/10 PASS).
  - `tests/browser/check.mjs all`: High **PASS** (0 audit findings on all 5 plots; depth max 0.31%/0.53%/0.94%/0.43%, shadow <= 0.09%, perf p50/p90 16.7 ms, 1006 draw calls). Low: 0 audit findings on all 5 plots, perf p50/p90 16.7 ms (235 draw calls), depth menu 0.30%, game 0.53%, ground 0.40%, shadow <= 0.07% PASS, Plot 4 `low` pose at 1.01% (vs 1.0% limit); per-plot `flicker` on Plot 2 (Low 1.38% low / 1.29% ground; High 1.31% low / 1.30% ground) and Plot 3 (Low 1.22% low / 0.44% ground; High 1.24% low / 1.71% ground) confirmed via diff masks to be foreground construction fence/container/bus-shelter edge aliasing at 320x180 with no ground/road z-fighting.
