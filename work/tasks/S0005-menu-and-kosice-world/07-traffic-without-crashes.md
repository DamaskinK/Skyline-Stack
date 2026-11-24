# 07: Traffic without crashes and without cars out of thin air

**What to build:** developer: "cars often drive into each other and appear out of the air; this cannot be, everything
must happen off-screen." A pure, tested traffic core: every car keeps a safe gap to the car ahead in its lane (speed
follows the leader), yields at junctions and crossings (one car in a junction box per conflicting direction), buses
stop at stops. Cars appear and disappear only where the camera cannot see (outside the frustum or hidden behind
buildings; check at spawn and despawn time) or at the ends of the extract roads that are out of view. Parked cars
never overlap moving ones.

**Blocked by:** None (can start immediately).

**Type:** fix
**Status:** done

- [x] Core tests: no two cars overlap in 10 minutes of simulated traffic on every plot's road graph; no spawn inside
      the view frustum.
- [x] Browser check: 2 minutes on each plot, overlap count 0, spawn-in-view count 0.

## Comments

**2026-11-25, S0005 07 (builder).** Rules are pure in `js/core/traffic.ts` (tests: `tests/core/traffic.test.ts`); `js/world.ts` only asks them and places the models; route data is unchanged (`js/near-ring.ts` and `js/far-ring.ts` untouched).
- Corners: every route gets rounded corners (quadratic Bezier, at most ~2.4 m off the OSM corner), so lanes are arcs, not kerb cuts. Buses use only streets 6 m or wider whose sharpest turn within 18 m is under 46 degrees (an 18 m bus cannot take a tight OSM corner inside the carriageway; cars still use all streets). Test: every disc of every bus stays within the carriageway plus 1 m (worst 0.93 m) on all five plots.
- Gap keeping and junctions: a vehicle is a chain of discs along its path (the rear of a bus follows the front); it looks 14 m ahead along its own lane, speed never exceeds what stops 2.2 m short of a blocker; a blocker on a crossing path is yielded to when it has the right of way (lower id) or stands still; last line of defence: a move that would overlap another vehicle is not made. Cars of different routes now see each other (before, only the same route and direction).
- Spawn and despawn: only where `View.hidden` says nobody sees it (frustum planes from the current camera with a 10 m margin, checked at spawn and despawn time on every call, so menu shots and flights are covered); a hidden stuck vehicle (25 s) is taken away; a one-way street end despawns when hidden, a two-way end turns the car round. The car and bus models are placed from the same poses.
- Numbers: core test, 10 simulated minutes, 40 vehicles, moving camera, every plot: 0 overlaps, 0 spawns and 0 despawns in view (about 900 to 3000 spawns each); no vehicle appears with the camera seeing everything. Browser `node tests/browser/s5-07-traffic.mjs` (2 min real time on each of the 5 plots, High): overlaps 0, popInView 0 (independent THREE frustum test on the real positions), spawnedVisible 0, despawnedVisible 0, 12 vehicles active (the preset's count at the start). Low: plots 1 and 3, 30 s, same result. `check.mjs all --quality high`: all checks PASS except the console check (404 of `assets/levels/kosice/far.bin`, ticket 04 in progress).
- Open: occlusion by buildings is not used (only the frustum), because there is no cheap occluder list; buses still take the car routes, do not stop at stops (ticket 09); a bus that cannot find a street that fits does not appear. Cars waiting at a visible dead end stand there until the camera looks away.
