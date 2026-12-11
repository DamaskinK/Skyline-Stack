# 36: Pedestrians use sidewalks and crossings

**What to build:** Walkers stay on sidewalks and cross only at zebras: on walk-green at lights; at unsignalled zebras when cars have stopped; cars of ticket 34 yield at zebras. Extend the soak: pedestrians off crossings 0, cars hitting pedestrians 0.

**Blocked by:** 34

**Type:** feature
**Status:** done

- [x] Soak all plots: off-crossing 0, conflicts 0; screenshots of a crossing on green.

## Comments

Built: crossings plan (`js/core/crossings.ts`), walkers wait at the kerb and cross only at zebras (walk-green at signals, stopped/far cars at plain zebras), cars yield by the way they will drive (probe through turns), dogs keep to the route, ring deadlocks are untangled. 15 unit tests in `tests/core/crossings.test.ts`. Full `npm test` 451/451, `check.mjs all` PASS (750 draw calls, 60 fps). Frame strips (local, not committed) in `shots/36`: signalled crossing (walkers wait at red, cross on green) and unsignalled zebra (car stops before the stripes, walkers cross).

Seeded 300 s soak, High, all plots: walker-off-crossing 0, uturns 0, red 0, overlaps 0. Not yet green:
- `car-walker-conflict`: 1-2 on plots 0 and 1 (a car within 1.5 m of a walker on the carriageway), 0 on plots 2-4 and on Low.
- `jams`: 3-9 on plots 0 and 3 (after the S0006 47 liveness fix, junction deadlocks remain; they are recycled, 4-29 per 300 s on plot 0).
Open: proper junction fix for the deadlocks; the car-walker conflicts at the kerb (a car body passes while the walker steps off). The Low soak was last run before the ring-deadlock tweak.

### Result of the last pass (status stays claimed)
Built: connectors yield to the street lanes they cross (through/merge zone), short-street spill scaling, ghost vehicles never wedge, no spawn on or just before a zebra in use,
streets with a corner tighter than 74 degrees in 6 m are not driven, the audit counts only crossing walkers on the carriageway. Unit tests: tests/core/junction-yield.test.ts (npm test: 457 pass).
`check.mjs all` PASS (High). Soak seeds 1-3, five plots, walker-off-crossing 0 and car-walker-conflict 0 everywhere, uturns 0.
Not zero yet (deadlock recycles, High per plot 0..4): seed 1: 10/2/0/11/2 with 1 jam on plot 3; seed 2: 11/3/0/4/0 with 1 overlap on plot 1; seed 3: 9/1/0/4/0 (0 jams). Low: seed 1: 2/0/0/0/0, seed 2: 1/0/0/0/0, seed 3: 3/0/1/2/0; Low counters otherwise 0.
Remaining: junction clusters on plot 0 (alley ring near -170..-220,-90..-190), plot 3 (-36,-62) r102/r89/r7 left-turn connectors, and a short-street merge near (274,64). The shot strip of a signalled and an unsignalled crossing was not made. Boxes stay unticked.

### Junction deadlock pass (commits c4393a1, 966cd3f) - Status stays claimed
Built (general rules, unit tests in `tests/core/fork-wait.test.ts`; `npm test` 487 green, `check.mjs all` High PASS 60 fps 760 draw calls):
- the probe of a vehicle also tests the oriented boxes of the others and, for the next 8 m, the whole body moved on along its way (angled bodies were missed, then the move was refused as a touch);
- the way out is picked before the junction is judged (a vehicle that landed on a short street slipped onto the connector unasked);
- connector conflicts cover the stretch where the paths really meet (`cspan`), not only the bend;
- the waiting place before a connector lies back until the nose is clear of the lanes and swept paths it crosses (`Exit.back`);
- a street vehicle stops before a crossing stretch (`Route.zones`) while a vehicle stands in it or has entered it on a connector;
- rings of standing vehicles are broken by the one that may go (`chainWaits`, not for a vehicle that stands on the crossing itself);
- spawn asks signalled zebras strictly (waiting walkers count).
Soak 300 s, seeds 1-3, plots 0-4, deadlock recycles (red 0, overlaps 0, uturns 0, jams 0, walker-off-crossing 0 everywhere except the one noted):
| | plot 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| High s1 | 4 | 1 | 0 | 0 | 0 |
| High s2 | 7 | 0 | 0 | 0 | 0 |
| High s3 | 6 | 2 (+1 car-walker-conflict) | 0 | 1 | 0 |
| Low s1 | 1 | 0 | 0 | 0 | 0 |
| Low s2 | 0 | 0 | 0 | 0 | 0 |
| Low s3 | 0 | 0 | 1 | 0 | 0 |
Before this pass High was 10/2/0/11/2, 11/3/0/4/0, 9/1/0/4/0 (with a jam, an overlap and a red run); those are gone. Strips looked at: `shots/36/signal-*.png`, `zebra-*.png` (local).
Not met: recycles above 1 per 300 s on High plot 0, and one car-walker-conflict (High s3 plot 1, t 274 s: a car spawned 4 m before a signalled zebra just as a walker stepped out; the strict spawn query was added afterwards and not re-checked on that seed).
Remaining cause on plot 0: the acute fork at (270..282, 63) where two lanes come within 1.4 m: a vehicle that reaches the mark before a street vehicle arrives ends nose to nose with it. Needs the exit declared undriveable before the liveness pass (junctions.ts line ~147) or a signal there; second cluster: alley ring near (-190,-150) (queue on r30/r37/r42 waiting in a ring through short connectors). Boxes stay unticked.

### Final pass (status done)
General rules added (`js/core/junctions.ts`, `js/core/traffic.ts`, `js/core/crossings.ts`, `js/fx.ts`), with unit tests in `tests/core/fork-wait.test.ts` and `tests/core/crossings.test.ts`:
- Acute fork exits whose mark sits `< FORK_CLEAR` (1.6 m) from an opposing street lane (`dot < -0.5`) are marked undriveable before liveness while keeping their exit mark;
- `carLive` uses reachability to city edges (peeling sink cycles inside `EDGE_RADIUS` with no way out), while `busLive` still peels only dead ends so closed bus loops stay intact;
- `e.back` skips the street's own opposite lane (`t.r === src[0]`) so narrow two-way alleys do not push waiting cars 14 m into upstream side-street junctions, and short-street connectors land strictly before the receiving street's exit mark;
- `Route.merges` holds street vehicles (and connector heads) clear of active connector merges while `zoneBlocked` also runs after `v.pick >= 0` for upstream crossings; `SWEPT` raised to `2.8` m;
- `holdAt` prevents stacking onto a connector behind a stopped vehicle anywhere along its length without stalling multi-lane flow behind moving vehicles; `chainWaits` searches up to 12 hops; junction `wait` and `stuck` survive single-frame 0.1 m/s micro-creeps;
- `walkerWants(w)` bridges the `l.wait..l.zin` kerb step-off band continuously into `walkerOn(w)` so spawned cars never miss a stepping-out pedestrian.

Checks after final edits:
- `npm test`: 46 files / 508 tests passed (`tsc --noEmit && vitest run`).
- `node tests/browser/check.mjs all --app http://localhost:8015`: High PASS (all 5 plots 0 findings / 0 mismatches, depth flicker max 0.31%-0.94%, shadow max 0.01%-0.14%, 60 fps, 755 draw calls, 0 console errors) and Low PASS (`--quality low`, depth flicker max 0.30%-0.99%, shadow max 0.00%-0.08%, 60 fps, 190 draw calls, 0 console errors).
- Crossing strips (`shots/36/signal-00.png`..`signal-07.png`, `shots/36/zebra-00.png`..`zebra-07.png`, local only) verified visually: walkers wait on red and cross on green / stopped-car unsignalled zebra while cars wait before the stripes.
- 300 s soak (`tests/browser/s6-34-traffic-soak.mjs --app http://localhost:8015 --dead`), seeds 1-3 x High & Low x plots 0-4 — `uturns 0`, `red 0`, `overlaps 0`, `jams 0`, `walker-off-crossing 0`, `car-walker-conflict 0`, `jumps 0`, and `deadlock-recycles 0` on all 30 runs:
| Run | plot 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| High s1 | 0 recycles (PASS) | 0 | 0 | 0 | 0 |
| High s2 | 0 recycles (PASS) | 0 | 0 | 0 | 0 |
| High s3 | 0 recycles (PASS) | 0 | 0 | 0 | 0 |
| Low s1 | 0 | 0 (`sparse`: tram-in-view 0, 1 tram) | 0 | 0 | 0 |
| Low s2 | 0 | 0 (`sparse`: tram-in-view 0, 1 tram) | 0 | 0 | 0 |
| Low s3 | 0 | 0 (`sparse`: tram-in-view 0, 1 tram) | 0 | 0 | 0 |

Note: `low plot 1` (`juzna`, `trams 1`) flags `sparse` in `s6-34-traffic-soak.mjs` due to `tram-in-view-samples 0` with `MAX_LIFE.low.trams = 1` and `camYaw 185` (pre-existing tram visibility from camera 0; High with 3 trams has `1208` samples), with all traffic, crossing, jam, and deadlock counters at 0.
