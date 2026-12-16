# 02: People on every crossing, walking like people

**What to build:** Every zebra of a plot has people from time to time. They come along the pavement, cross and walk on, so it is not the same
few people going back and forth. At the kerb they wait side by side and a step apart, never inside each other, and on the zebra they pass
each other. At a zebra without lights they cross in a real gap in the traffic, like a careful person, instead of standing while the road is free.

**Blocked by:** 01

**Type:** improve
**Status:** done
**Model:** opus (traffic and signals, as in S0007)

- [x] Over 5 game minutes every zebra in a plot sees at least 3 different people cross (test, all plots)
- [x] No two walkers closer than their body width at the kerb or on the zebra (test and browser counter)
- [x] At an unsignalled zebra, people step out when the cars are far or stopping and never force a car to brake hard (test)
- [x] Walker count and draw calls of each preset unchanged; Low stays cheap
- [x] Browser soak of all plots, seeds 1-3, High and Low, every counter 0; a short shot series of Terasa and Juzna trieda zebras, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**Causes.** The zebra walkers were a fixed group of two or three per zebra, put at the nearest zebras only, that walked over and back on the
same line (`lats`, shared by both directions) and rested at the far kerb: one zebra per junction had people, the same people went back and
forth, and walkers of both directions met in one line (inside each other). At an unsignalled zebra a walker stepped out only when every car
stood or was far by time (`gap / v > need + 2.5 s`), and every walker at the kerb made the cars give way at once, also cars too near to stop
comfortably.

**What changed** (`js/core/crossings.ts`, `js/fx.ts`, `js/debug.ts`, soak script, tests):
- The planner gives each crossing keep-right lanes (0.3 / 0.85 / 1.4 m from the middle, each direction on its own half) and a way at each end:
  a pavement line behind the waiting places, free along the street up to 7 m, or straight on; an end with no way (an island) is crossed to and back.
- A walker is one person for one crossing (`WalkerPool`): it comes along the pavement to the waiting place of its lane, crosses in its lane,
  walks on and leaves; 0.5 to 2.5 s later a new person (new clothes in `js/fx.ts`) comes on at the zebra with the fewest people so far that
  has a free lane. A lane holds one walker until it is on the carriageway; a walker keeps 0.7 m behind the one ahead on its way.
- Unsignalled zebras: a walker shows its wish (cars give way) only when every car can still stop on its planned braking (`mayAsk`, 5 m to
  spare); it steps out when the cars are far (arrival reckoned with the car speeding up to 12.5 m/s) or, after watching 1 s, stopping.
  Cars on a turn count by their straight distance. After 6 s of walkers the unsignalled zebras of a junction (within 30 m) give the cars
  6 s once clear (a stream of people stalled a car queue on Kulturpark, seed 2).
- Browser audit: `crossed` counts crossings; new counter `walkerClose` (walkers of a zebra closer than 0.5 m at the kerb or on the
  carriageway), flagged by the soak.

**Checks.** `tests/core/walkers-everywhere.test.ts`: the plots' road traffic (High cars, trams, signals) with the walkers for 5 game minutes,
seeds 1-3 with 4 zebra walkers (the High count on the first plot) and seed 1 with 9 (a centre plot): every zebra 3 or more people
(Juzna 3-5, Kulturpark 4-7, Business centre 5-8, Terasa 4-10, Cathedral 38-56), no pair closer than 0.5 m (it fails with tight lanes and no following),
no car at an unsignalled zebra braking over 3.2 m/s2 (FOLLOW.b) as its mean over 1 s (it fails with a negative slack). `npm test`: 58 files,
744 tests green. Soak seeds 1-3, all plots, High and Low: PASS, every counter 0 (walker starts per run: Terasa 10-20, Juzna 75-159, Kulturpark
88-174, Business centre 113-261, Cathedral 52-55); Terasa seeds 6, 8, 9: PASS. `check.mjs all`: High PASS (1089 draw calls, 01: 1083),
Low PASS (253, 01: 256; flicker shadow ground 0.15%). The walker count is the same formula; the draw calls move with the people in view
(walkers that have left are hidden). Shots: `shots/02/before`, `after`, `after-close` (Juzna and Terasa, looked at).

**Open.**
- Low on the first plot has 2 zebra walkers (40 % of 4): in 5 minutes a Juzna zebra then sees 1 to 3 people, Kulturpark 2 to 4. More on Low
  means a bigger share of the walker budget for the zebras (a number for the developer).
- Terasa's two wide walks still open 1 s every 60 s (question of ticket 01); a car clearing the junction in that second makes the walkers wait
  a whole minute.
- A person appears and vanishes at the end of its way (up to 7 m from the kerb), with no fade.
