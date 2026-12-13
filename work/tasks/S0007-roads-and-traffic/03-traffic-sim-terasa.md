# 03: New traffic simulation for cars on Terasa

**What to build:** A new pure traffic simulation driving cars on the road plan's lanes, stepped on a fixed step (the game accumulates
frame time and steps in fixed slices). Junctions use reservations: a car enters only when its whole path through the junction is free
and its phase is green or it has priority, so cars never deadlock waiting on each other. No despawn timers for stuck cars in view; cars
enter and leave at plot edges and car parks out of view. Cars give way on zebras with walkers. Brake lights follow braking. A debug
overlay behind a URL flag draws lanes, junction phases and car states. Terasa runs on the new sim; other plots stay on the old one.

**Blocked by:** 01

**Type:** improve
**Status:** done

- [x] Soak test (Vitest, fixed step, no view) on Terasa for 10 game minutes over several seeds: zero cars stopped over 20 s away from a red light or a queue behind one, zero junction deadlocks, zero red-light runs, zero overlaps
- [x] Same seed twice gives the same car positions; frame rate does not change the result
- [x] Brake lights on only while braking
- [x] Browser: Terasa watched for 3 minutes on High and Low with shots, no car standing on a lane without reason, no pop in view
- [x] `npm test` green, `check.mjs all` PASS High and Low, no console errors

## Comments

**Built.** `js/core/road-traffic.ts`: a pure simulation on the road plan's lanes, stepped at 1/30 s (`advance(dt)` accumulates frame
time, `pose(i, alpha)` interpolates for drawing). The net: one segment per lane between junctions; junctions closer than 12 m merge into
one junction complex; moves through a complex are curves (right turn from the rightmost lane, left from the leftmost, straight on into
the lane of the same index, no U-turns). Lanes of different streets that run within 2.2 m of each other at a junction are trimmed, so the
shared stretch is part of the moves. Free ends at the plot edge run on straight to 420 m from the centre: cars are born and leave there,
in the fog. Interior dead ends and lanes with no way out are not driven.
Junction reservation: a car enters only when its phase is green (amber only if it cannot stop), every conflicting move is clear of the
shared stretch, its exit lane has room for its whole body, no walker is on a zebra on its path, and no car with priority is close
(signalled: straight before right before left; else by street rank; a car waiting 8 s gets its turn). Two moves that end in the same lane
merge: the second follows the first instead of waiting for it to leave. Cars never stop over a tram track. A stop line inside a junction
(Terasa's east complex) is obeyed too.
Game: `js/world.ts` runs Terasa's cars on it (every slot but the buses); buses and trams stay on the old sim (`TrafficSim.slots` mask),
each sees the other's vehicles as obstacles. The signal heads step on the road sim's clock. Walkers wait for and are waited for by both
(`js/fx.ts`). Brake lights: the lamp material tints only the red tail vertices by the instance colour (`js/cars.ts`, no extra draw call),
lit while the car brakes or stands. Debug overlay `?traffic=debug` (`js/traffic-debug.ts`): lanes blue, moves cyan, stop lines in their
phase colour, a cone over each car in the colour of what holds it (`STATE_COLOUR`).

**Numbers.** Core soak (`tests/core/road-traffic.test.ts`, 60 cars, 10 game minutes) seeds 1 / 2 / 3: longest unexplained stop
12.0 / 12.0 / 9.6 s, longest stand at a red or in a red queue 39.3 / 32.5 / 26.7 s, 0 red runs, 0 overlaps, 0 blocker cycles, 0 cars
standing on a tram track, 533 / 520 / 510 cars through. Same positions at 60 fps, 144 fps, an uneven frame pattern and a rerun. Zebras:
0 cars entered over walkers, 895 give-ways. Brake lights: 0 hard brakings dark, 0 cruising cars lit. Births and exits all over 400 m
from the centre. Removing the signal and conflict checks gives 297 red runs and 88 overlaps; removing the zebra check gives 17 entries.
Browser: traffic soak `--plots 0 --seed 1` PASS High and Low (0 red, overlaps, jams, U-turns; was 8 red, 1 overlap, 4 jams before the
inner stop lines and the merge rule). `s5-07-traffic.mjs` 3 real minutes on Terasa: popInView 0. `check.mjs all` PASS High (60 fps,
1006 draw calls) and Low (60 fps, 256), no console errors. `npm test` 55 files, 623 tests green.
Shots (not committed): `shots/03/` — `high|low-{game,over,junction}-tNNN.png` every 30 s over 3 minutes with 90 / 24 cars,
`high-debug-*` with the overlay, `high-brake-standing.png` / `high-brake-cruising.png`.

**Open.**
- Tail lamps of a car that does not brake glow at `TAIL_OFF = 0.3` (`js/cars.ts`); a look number for the developer (0 = dark).
- In the game Terasa is not fully deterministic yet: buses and trams stay on the old frame-step sim (tickets 04, 06), walkers too.
- Car parks are not sources yet (ticket 05); parked cars keep fully lit tails. A parked car stands on the tram bed inside the junction
  at (41, -41) (existing parking data, seen in `high-junction-*`).
- Not driven: shared dir-0 lanes, bus lanes, a few dead lanes (the Gudernova / Markusova loop, cw1 into j3).
- Cars on the 420 m run-on outside the extract are not in the overlap audits (in the fog, like the old sim's ghost run-on).
