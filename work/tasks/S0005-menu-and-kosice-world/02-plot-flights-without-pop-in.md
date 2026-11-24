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
**Status:** ready-for-agent

- [ ] Flight path tests (start/end poses exact, height bounds, no point below terrain + 30 m).
- [ ] Flights terasa->juzna->kulturpark->business centre->cathedral recorded as frame sequences; pop-in check finds
      no mesh added to the scene during any flight; frame p95 under 20 ms during flights on High.
- [ ] Cause of the late buildings found and fixed, described in Comments.

## Comments
