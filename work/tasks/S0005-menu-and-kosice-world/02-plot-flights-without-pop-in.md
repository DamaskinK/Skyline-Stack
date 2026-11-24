# 02: Logical flights from the previous plot to the next, without pop-in

**What to build:** developer: "the flights now all go into the centre; make logical flights from the previous location to
the new one; there is a bug that some buildings do not load in time during the flights."
1. A pure, tested `js/core/flight-path.ts`: from the camera pose over plot A (or over the city edge on first entry) to
   the start pose of plot B, along a smooth high arc across the real city (cruise height grows with distance,
   60-160 m), looking ahead along the way and turning to B's tower site on the descent; then the existing landmark
   pass of B if it has landmarks in view. Duration from distance (6-12 s), skippable as now.
2. During the flight the whole city must be there: the middle/far ring is city-wide, and B's near ring is built and
   compiled before the flight starts (A's near ring stays until the camera is past half-way, then is swapped while
   out of view). Find and fix the real cause of the late buildings (lazy facade bakes, async GLB, near ring built
   after the flight started?) and write it down in Comments.
3. Works from the district map "Play" and from the Next plot button (ticket 03).

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** done

- [x] Flight path tests (start/end poses exact, height bounds, no point below terrain + 30 m).
- [x] Flights terasa->juzna->kulturpark->business centre->cathedral recorded as frame sequences; pop-in check finds
      no mesh added to the scene during any flight; frame p95 under 20 ms during flights on High.
- [x] Cause of the late buildings found and fixed, described in Comments.

## Comments

Built:
- `js/core/flight-path.ts` (+ `tests/core/flight-path.test.ts`, 10 tests): the pose of the previous plot's camera is carried into the new plot's frame (`toFrame`, the two plot offsets),
  then climb, cruise looking ahead (60-160 m, growing with the distance), a turn to the tower site, the landmark pass of the plot, the run pose. Keys are spread evenly along the
  arc (even speed; `introPose` eases only the ends). The descent is turned and lifted until it keeps 10 m from every building of the plot (boxes from `menu-clear.ts`; the last 50 m
  into the run pose excepted, it stands 10 m from a block itself). Duration 5 s + distance/450 + 1.4 s per landmark, clamped to 6-12 s. First entry (no plot on screen, other city):
  start over the city on the far side of the centre. Same plot (restart): short landmark pass as before. Tests: exact start and end, 30 m over the terrain, no building closer than 10 m
  on every hop of the five Kosice plots and on first entry, no jump, deterministic.
- `js/ui.ts`: `startGame` remembers the camera (and the plot on screen) before the swap; `runIntro` builds the keys from it. Works for the map Play button (and ticket 03 will use the same call).
- Not done as written: "A's near ring stays until half-way, then is swapped": the level scene also sets the global traffic, tram, people and environment state and cannot live twice
  (see ticket 01). The flight is flown inside the scene of B (built, compiled and uploaded under the black veil); over A's site it shows the city-wide middle/far ring.

Cause of the late buildings (measured, not guessed): nothing is added to the scene during a flight (scene-graph diff, 5 flights) and frustum culling is clean (pixel diff against culling off
0.005 %). But three.js uploads a mesh's buffers and textures and links its shader at the first frame the mesh is inside the view; `compileAsync` only links programs. A flight over the
new scene therefore hit 96 / 46 texture uploads, 5-7 new programs and 130-270 buffer uploads in one flight, with 50-83 ms frames (up to 5 dropped frames, camera step 27 m in one frame) each time a
new group of houses, roofs or trees came into view for the first time: what was drawn then was stale or missing. Fix: `compile()` in `js/menu-world.ts` now also draws the scene for 3 frames
with frustum culling off, under the black veil, and `startGame` calls it (`menuWorld.warm()`) for a plot the menu did not build. After it: 0 texture uploads, 0-1 programs during every flight.
(Before ticket 01 the swap also happened in view; that was fixed by the veil there.)

Check: `node tests/browser/s5-02.mjs --app URL [--quality low]` plays terasa -> juzna -> kulturpark -> business centre -> cathedral from the map, records every frame:
flights 7.5-9.0 s, no object added or removed (only pooled Sprites of the fx, ignored), 0 texture uploads, frame p95 16.7-16.8 ms and worst 17 ms (High and Low), biggest camera step 4-7 m.
Screens in `tests/browser/out-s5-02/` (High). `npm test` 156 pass; `check.mjs all` PASS high and low.
Open: fog (clear weather: far 1.7 km) still hazes the far ring in the distance during the cruise; not changed. buffer uploads (58-70 per flight) are moving cars and people.
