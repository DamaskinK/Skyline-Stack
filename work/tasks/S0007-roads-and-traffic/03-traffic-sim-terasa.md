# 03: New traffic simulation for cars on Terasa

**What to build:** A new pure traffic simulation driving cars on the road plan's lanes, stepped on a fixed step (the game accumulates
frame time and steps in fixed slices). Junctions use reservations: a car enters only when its whole path through the junction is free
and its phase is green or it has priority, so cars never deadlock waiting on each other. No despawn timers for stuck cars in view; cars
enter and leave at plot edges and car parks out of view. Cars give way on zebras with walkers. Brake lights follow braking. A debug
overlay behind a URL flag draws lanes, junction phases and car states. Terasa runs on the new sim; other plots stay on the old one.

**Blocked by:** 01

**Type:** improve
**Status:** ready-for-agent

- [ ] Soak test (Vitest, fixed step, no view) on Terasa for 10 game minutes over several seeds: zero cars stopped over 20 s away from a red light or a queue behind one, zero junction deadlocks, zero red-light runs, zero overlaps
- [ ] Same seed twice gives the same car positions; frame rate does not change the result
- [ ] Brake lights on only while braking
- [ ] Browser: Terasa watched for 3 minutes on High and Low with shots, no car standing on a lane without reason, no pop in view
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors
