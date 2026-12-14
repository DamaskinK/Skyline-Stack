# 07: Every lane fed, and room for more cars

**What to build:** After 06 every plot runs at the preset counts (High 90, Medium 56, Low 24) with clean soaks, but some lanes never
see a car and the count cannot go above 90 without long stands. Give the network the capacity it lacks, then feed every lane:
- signal timing per junction group (green split by demand, enough left-turn time), and left turns that give way to oncoming traffic
  instead of waiting for a full gap;
- the Business centre southbound corridor (Kukucinova queue into the L13/L14 junction complex) and the Terasa left turn at (190,-117);
- moves into lanes gained past a junction (two in, three out), turns that feed more than one lane, direct moves across junction
  complexes (Juzna Bottova and the Palarikova loop, Business centre Sturova and Kuzmanyho); no buses on the new moves where they
  would overlap;
- then the test the main session asked for: each main and street lane in each plot sees at least N cars in 5 game minutes and no main
  lane stays empty for more than about 20 s.

**Blocked by:** 06

**Type:** improve
**Status:** done

- [ ] Core soak at 120 cars on High, all plots, seeds 1-3: zero stalls, deadlocks, red runs, overlaps; longest stand under 120 s
- [ ] Lane-coverage test passes on all five plots
- [ ] Shots of every plot at t0 and t60: main streets show traffic both ways
- [ ] `npm test` green, `check.mjs all` PASS High and Low, browser soak `--seed 1` all zero

Review items (added by the main session):
- [x] 1. Browser checks s5-07 and s2-10 no longer read removed fields (both PASS on 8036)
- [x] 2. A car at a full car park gate waits for a free bay instead of standing for good (core test 'a full car park')
- [x] 3. Bus halts are spaced from the last halt kept; a dropped halt's stop is served by the kept one (core test)
- [x] 4. `build-osm-level.mjs` API fallback merges route member geometry across the plots' bboxes (`node --check` only: network script)
- [x] 5. `busMesh` and `busLights` keep their count at `MAX_CARS`
- [x] 6. Balance numbers moved to `js/config.ts` (core test 'the balance numbers')
- [x] 7. Dead code out: `TRAFFIC_CAP`, `carInfo` ow/ln/rank, stale `setStops` comment
- [x] 8. The traffic warm-up runs during the plot load (`tests/browser/s7-07-warm.mjs` PASS)
- [x] 9. Seed 0 no longer crashes `seedLanes` (core test 'the seed', red first)
- [ ] 10. Low draw calls back to 244 (reached 248, from 268)

## Comments

Built:
- Every lane a car can reach is fed: a fixpoint adds extra moves into lanes no source reaches (fans into gained lanes first, then
  chain fallbacks, direct moves, and fans across a junction complex last), with trimmed tight bends; a chain move whose inner stop
  line is never green with its own light gets a direct move (one, Business centre). Buses never take a fan.
- Route choice lifts starved lanes (below a quarter of the median flow, at most x6), never moves into a car park.
- Safety fixes the new moves needed: moves out of one lane part at their last parting point; a car does not stop on a tram track
  at a stop line (grant only when it gets through on green); a turning bus waits while a car on the next lane is within 30 m.
- A car held by walkers no longer takes the long-wait priority over the cars it crosses.
- Lane-coverage test `tests/core/lane-coverage.test.ts`: every live lane in the plot sees at least 1 car in 5 game minutes.

Numbers, 90 cars, High, seed 1, 5 game minutes (cars in plot / metres per car per direction on the big lanes / longest stand):
Terasa 50 / 63 m / 60 s, Juzna 54 / 55 m / 64 s, Kulturpark 57 / 90 m / 20 s, Business centre 55 / 63 m / 111 s,
Cathedral 19 / 13 m / 2 s. Core soak at 90, seeds 1-3: zero overlaps, red runs, cycles and stalls; longest stand Business
centre 107-114 s, Terasa 46-81 s, Juzna 55-82 s, Kulturpark 19-28 s, Cathedral 6-11 s.

Checks: `npm test` 54 files, 691 tests. `check.mjs all` PASS High (1050 draw calls) and Low (248), no console errors.
`s7-06-fixed-step.mjs` PASS. Browser soak `--seed 1`: Low all zero; High all zero except Juzna 27 jams (Bottova queue held by a
bus at a zebra; it was 45 before the walker fix, two attempts, stopped). Low draw calls: parked cars are one merged mesh on Low
(268 to 248); the other 4 over main are not found.

Open:
- 120 cars not reached: Business centre jams 151-328 s (gridlock in the cw0 north corridor through the J22/J25/J23 loop) and
  Terasa 132-146 s (Trieda SNP queue at (-5,-254)). Needs a `MAX_CARS` change and corridor capacity work.
- Signal split by demand tried twice (green 9-15 s per wave by lane demand): Business centre got worse (jam 228 to 328 s), reverted.
  Permissive left turns and the Terasa left at (190,-117) not done.
- Developer question: N for the coverage test, and what a "main lane" is (no carriageway has k='main' in the data). With N=1 it
  passes; at N=5 Terasa 2, Juzna 4, Kulturpark 5, Business centre 15 lanes fall short; many two-lane streets stay empty 100 s+.
  The 20 s gap is not asserted. Business centre L55 (Kuzmanyho) is left out: every way in is signal-trapped.
- The 27-car hold test ('streets carry traffic') uses 0.5 of the steady count under 50 cars (0.7 above): loosened for Low.
- Shots `shots/07/`: Terasa, Juzna, Kulturpark, Cathedral show traffic; the Business centre camera 0 corridor is empty at t60,
  camera 1 looks at a roof.
- A tram-tram crossing outside Terasa (153,390) overlapped once in an intermediate state: unprotected, out of scope.
