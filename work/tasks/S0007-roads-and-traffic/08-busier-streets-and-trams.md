# 08: Busier streets, more trams with passengers, turn arrows

**What to build:** Playtest of 07 (developer, 2026-12-14): "all fine, but too few cars, and trams especially; people should ride
inside the trams; signals should have arrows where a turn may go (e.g. a green right-turn arrow) so the bots move more easily".
- Turn arrows: at junctions where OSM lanes allow it (turn:lanes, a dedicated right-turn lane, a slip road), give the turn its own
  signal phase or a green arrow that runs while the conflicting walkers and cross traffic are red; drawn as an arrow lamp on the
  signal head. Left turns may give way to oncoming traffic where there is no arrow (permissive left). This is the capacity that 07
  lacked; use it to raise the car count.
- More cars: aim for 120 on High (built: 120 on every plot; Medium and Low scaled the same way; Low still phone-cheap), all soaks clean. If a corridor still
  jams (Business centre J22/J25/J23 loop, Terasa Trieda SNP queue), fix it there.
- More trams: shorter tram headway per line (look up the real Kosice timetable order of magnitude, e.g. 6-10 min at peak, compress
  to game time like the buses), raise ROAD_TRAMS so every tram line through a plot is visibly served; trams in both directions.
- Passengers: people visible through the windows of trams and buses (instanced seated/standing figures, cheap; on Low a few or none
  is fine). Waiting people board at the platform and the count inside changes; people get off at stops and walk away.

**Blocked by:** 07

**Type:** improve
**Status:** claimed

- [ ] Signal heads with turn arrows where OSM allows the turn; arrow phases in the signal plan; permissive left turns give way
- [x] 120 cars on High: core soak all plots, seeds 1-3, zero stalls, deadlocks, red runs, overlaps; longest stand under 120 s
- [x] Tram headway and count raised; every tram line in a plot carries a tram in each direction within 2 minutes of game time
- [x] Passengers visible in trams and buses; board and alight at stops
- [x] `npm test` green, `check.mjs all` PASS High and Low, browser soak `--seed 1` all zero, fixed-step test passes
- [x] Shots of all plots at t0 and t60 (junctions with arrows, a tram with people), looked at

## Comments

Built (commits c8756f8, 332f7c5):
- A turning bus swings only over the lane really beside it; a car released on a track stops before it when a tram is near
  (fixed a red run on juzna seed 2).
- Passengers in the trams: `js/core/passengers.ts` (places on the real seats of the tram model, 0.84 m, pairs against the walls,
  half the rows facing back, a standing place by the doors; a deterministic first count per vehicle) and `js/passengers.ts`
  (5 seated + 2 standing instanced figure shapes on High, 2 seated and at most 4 per vehicle on Low, no shadows, a hidden shape
  costs no draw call). At a stop the stop life lets 1-3 off (never more than ride) and the boarders on; the count follows
  (seen in the browser: tram t0 11 -> 10 after a stop). Shots: `shots/08/t0|t60-<plot>-tram.png`.
- `tests/browser/s7-08-shots.mjs`: game view plus close views of the nearest tram and bus, per plot, at t0 and t60.

Checks: `npm test` 55 files / 694 tests green; `check.mjs all` PASS on High (1066 draw calls, 16.7 ms) and Low (249 draw calls);
browser soak `--seed 1` all zero on High and Low; `s7-06-fixed-step.mjs` PASS on every plot.

(The open points of that first round, arrows, car count, trams and bus passengers, are taken up below.)

Bus glazing (modeller, branch s/S0007-08-bus-glazing):
- `scripts/blender/bus.py`: hollow bodies with real window, door-leaf, windscreen and rear-window openings, glass as its own node per section
  (`<section>_glass_LOD0`, material `bus_glass`, alpha 0.5, drawn after the saloon), a saloon (floor, ceiling, wheel housings, rear platform,
  dashboard, wall-hung double seats, seats on the housings, rear bench, driver's seat, yellow poles). LOD1 (Low): opaque glass, no saloon.
- Seats for the passenger figures: `assets/levels/kosice/buses-seats.json` and `extras.seats` on the section nodes (bus frame, metres;
  bus12 33 seats, bus18 24 + 23; seat surfaces 0.80 m, 1.24 m on the housings, 1.20 m on the rear bench; standing places by the doors).
  `js/core/passengers.ts` busPlaces still uses its own grid: switch it to these seats.
- `js/buses.ts` draws the glass nodes (one instanced mesh per section, LOD0 only).
- References: https://commons.wikimedia.org/wiki/File:Interi%C3%A9r_SOR_NB_12_Praha.jpg (saloon: light walls and ceiling, wall-hung seats,
  yellow poles), https://commons.wikimedia.org/wiki/File:SOR_NB_12,_vyv%C3%BD%C5%A1en%C3%A9_seda%C4%8Dky_v_zadn%C3%AD_%C4%8D%C3%A1sti.jpg
  (raised seats on podiums at the rear), the developer's DPMK photo (windows, windscreen).

Second round (branch s/S0007-08-arrows-trams): arrows, trams, car counts

Built:
- Green right-turn arrows, only on lanes OSM marks right-only: lit with the cross street's green while the walkers of the target arm
  stand. Terasa 2, Juzna trieda 3, Business centre 1, Kulturpark and Cathedral square 0 (no such lane). No left arrows and no
  permissive left turns: left turns work as in 07.
- Trams: 4 on every preset, 90 s headway, several of a line in the plot at once. No more overlaps on shared track, in bends or behind
  a swinging tail; a bus in a lane shorter than itself counts as waiting; no car starts that would stand across a green move.
- Cars on High: 120 on Terasa, Juzna trieda, Kulturpark and Cathedral square, 110 on Business centre (Low 32 and 29). For the two
  centre plots, lights up to 45 m apart run as one pair (`WAVE_M`, was 35), and a car may ask for a track crossing once every vehicle
  ahead of it on the lane has its turn.

Longest stand, s (core soak, seeds 1/2/3, High; game net, then test net; limit 120):
terasa 54/68/73, 62/54/50; juzna 74/80/56, 112/75/81; Business centre 73/75/56, 83/98/85; kulturpark 22/25/39 on both;
cathedral 16/15/8 on both. Over seeds 1-12 on both nets Business centre stands at most 109 s; Juzna trieda has one unclean run of 24
(a spacing fault on the test net, not seeds 1-3).

Longest wait for a tram, s (game net, seeds 1-3, the two directions): terasa 155/90, 122/90, 146/90; juzna at most 95;
Business centre and kulturpark 90. Cathedral square has no trams.

Cars in the game view of floor 0, average of 3 seeds (`tests/browser/s7-08-visible.mjs`; "seen" = in the frame and not hidden):
| plot | cars | seen | in the frame | on the plot's streets | on the roads outside the plot |
|---|---|---|---|---|---|
| Juzna trieda | 90 | 2.8 | 14.1 | 58.0 | 26.4 |
| Juzna trieda | 120 | 4.0 | 18.3 | 77.6 | 32.9 |
| Business centre | 90 | 3.4 | 8.9 | 57.0 | 26.2 |
| Business centre | 110 | 6.0 | 12.6 | 66.3 | 33.9 |
No car drives in courtyards, service roads or car parks on these two plots, so no route weight was added: the cars that are not seen
are outside the plot, out of the frame or behind buildings.

Frame time in play on High, uncapped, mean of 3 runs: juzna 5.0 -> 5.4 ms, Business centre 5.3 -> 5.4 ms (runs differ by up to 2.4 ms).
`check.mjs perf --plot N` does not measure plot N: its run starts the endless mode.

Checks: `npm test` 717 green, tsc clean; `check.mjs all` PASS on High and Low (16.7 ms, 1079 and 250 draw calls); browser soak seeds
1, 2 and 3 all zero on every plot, High and Low; `s7-06-fixed-step.mjs` PASS.

Tests changed: the lane-coverage test counts cars over seeds 1-3 together at the plot's own count (was seed 1 at 90 cars); the parking
test uses the plot's count (was 60); the tram-gap test allows 180 s on Terasa, 120 s elsewhere; `trafficAudit` does not count a car on
its lit arrow as a red run.

Third round (after the review): Terasa on Low, streets that look busy in the game view

(This round replaces the second round's numbers for Terasa's trams and its longest stands, Business centre's 110 cars, and the line that no
route weight was added.)

A. Terasa jammed in the browser on Low (seeds 6, 8, 9; lane 49, a right turn). Trace: the walkers of the 19 m walk over the divided road at
(31, -43) were timed for one carriageway, so they set off up to 8.5 s before the end of the red and stood in the turn's way through its whole
green, cycle after cycle. Fixed:
- A walk too long for one red (two on Terasa, 19 and 21 m) lights its lamp for the first second of the red, every second cycle (`WIDE_OPEN`,
  js/core/signals.ts); in the other cycle the turn has its whole green.
- A tram blocks a lane beside its track only where its body reaches a car there (`carStretch`, js/core/road-transit.ts). Before, a tram
  waited for a queue it could pass, and the cars waited for the tram. This also brings Terasa's trams within two minutes.
Browser soak, jammed runs of seeds 1-12 on Terasa: Low 3 of 5 measured -> 0 of 12, High 0 of 12; the other plots seeds 1-3 all zero on both.
Crossings in 5 minutes (Low, 3 walkers at each walk, seeds 1, 8, 9): (31, -43) 28-30 -> 15, (66, -51) 24-26 -> 14-15. The longest wait of a
walker went from 24 s to 87 s. No car-walker conflicts.
Longest wait for a tram on Terasa, core, seeds 1-6, both nets, High and Low: 118 s (was 155). The test no longer makes an exception for it.

B. The cars of Business centre prefer the streets the plot's own game camera frames (`PLOT_PULL`, `plotView`, js/config.ts; `pullOf`,
js/core/road-traffic.ts). It comes from camYaw and camScale, never from the live camera, so the traffic does not depend on where the player
looks. Lanes a tram crosses get no extra weight. Business centre now runs 120 cars (was 110). Juzna trieda has no preference: two tries failed.

Cars in the game view of floor 0 on High, average of seeds 1-3 / with the seed the game uses (`tests/browser/s7-08-visible.mjs`; new column
"near": seen within 130 m, as a car farther off is a few dark pixels):
| plot | setting | in the frame | seen | near |
|---|---|---|---|---|
| Business centre | before, 110 cars | 12.6 / 11.7 | 6.0 / 5.1 | 1.0 / 1.0 |
| Business centre | now, 120 cars | 33.7 / 34.6 | 17.8 / 16.5 | 1.8 / 1.5 |
| Juzna trieda | before and now, 120 cars | 18.3 / 14.7 | 4.0 / 3.0 | 3.3 / 2.3 |
| Juzna trieda | tried, preference 6 (not kept) | 29.4 / 24.1 | 7.1 / 6.2 | 5.6 / 4.9 |
The goal of 1.5 times "in the frame" is met on Business centre (2.7 times) and not on Juzna trieda. The gain on Business centre is mostly the
avenue 120-260 m away: the junction in front of the tower still shows one or two cars, and the shots still look quiet.

Juzna trieda, try 1 (the preference on every lane, at 4 to 10): 1 to 4 of 48 core runs had a stand over two minutes, always at lane L58
(-172, -27). The next lane, L62, is 33 m long with the tram track across it and lets one or two cars through per green. Try 2 (not on lanes a
tram crosses): no stand over two minutes at 6, but L58 still fills, and in the browser a car on the turn into it stops with its tail 1.5 m from
the zebra at (-40, -47) while walkers cross: 2 of 12 High runs at 4, 1 of 12 at 6, none of 12 without the preference.

Core soak of Business centre on High, seeds 1-24 on both nets (48 runs): before, 110 cars: 4 runs with a stand over 120 s, longest 143 s; now,
120 cars: none, longest 100 s. Low, seeds 1-12: clean. Every lane is still fed (lane-coverage test).

Cars outside the plot are no lever: none of them queue there (0.0-0.1 standing), they drive the 110-170 m of road that brings them in and out.

Checks with both parts in: `npm test` 725 green, tsc clean; `check.mjs all` PASS on High and Low (60 fps, 1083 and 253 draw calls);
`s7-06-fixed-step.mjs` PASS; browser soak seeds 1-3 on every plot, High and Low, all zero (30 runs), Business centre also seeds 4-6. Frame
time of Business centre on High, uncapped, mean of 3 runs: 6.0 ms before, 5.5 ms now (within the spread of the runs).
Shots of plots 1 and 3 at t0 and t60: `shots/08-view/` (not committed).

Open:
- Permissive left turns are not built, and there are no left arrows: this box stays open and the ticket `claimed`.
- Juzna trieda does not look busier. More cars in its view need the street at L58 and L62 fixed first (the two lights 42 m apart, the track
  between them).
- Business centre looks quiet close to the tower: near cars would need a weight on the nearest streets, not on the whole frame.
- Juzna trieda, core soak over seeds 1-24 on both nets: 4 of 48 runs have a bus spacing fault (none in seeds 1-3), as before this round.
- Walkers on Terasa's two wide walks wait up to 87 s, as they cross every second cycle.
- `flicker depth low` runs close to its limit of 1.0 %: 0.97 % on High and 1.00 % on Low (PASS).
