# 08: Busier streets, more trams with passengers, turn arrows

**What to build:** Playtest of 07 (developer, 2026-12-14): "all fine, but too few cars, and trams especially; people should ride
inside the trams; signals should have arrows where a turn may go (e.g. a green right-turn arrow) so the bots move more easily".
- Turn arrows: at junctions where OSM lanes allow it (turn:lanes, a dedicated right-turn lane, a slip road), give the turn its own
  signal phase or a green arrow that runs while the conflicting walkers and cross traffic are red; drawn as an arrow lamp on the
  signal head. Left turns may give way to oncoming traffic where there is no arrow (permissive left). This is the capacity that 07
  lacked; use it to raise the car count.
- More cars: aim for 120 on High (Medium and Low scaled the same way; Low still phone-cheap), all soaks clean. If a corridor still
  jams (Business centre J22/J25/J23 loop, Terasa Trieda SNP queue), fix it there.
- More trams: shorter tram headway per line (look up the real Kosice timetable order of magnitude, e.g. 6-10 min at peak, compress
  to game time like the buses), raise ROAD_TRAMS so every tram line through a plot is visibly served; trams in both directions.
- Passengers: people visible through the windows of trams and buses (instanced seated/standing figures, cheap; on Low a few or none
  is fine). Waiting people board at the platform and the count inside changes; people get off at stops and walk away.

**Blocked by:** 07

**Type:** improve
**Status:** claimed

- [ ] Signal heads with turn arrows where OSM allows the turn; arrow phases in the signal plan; permissive left turns give way
- [ ] 120 cars on High: core soak all plots, seeds 1-3, zero stalls, deadlocks, red runs, overlaps; longest stand under 120 s
- [ ] Tram headway and count raised; every tram line in a plot carries a tram in each direction within 2 minutes of game time
- [ ] Passengers visible in trams and buses; board and alight at stops
- [x] `npm test` green, `check.mjs all` PASS High and Low, browser soak `--seed 1` all zero, fixed-step test passes
- [ ] Shots of all plots at t0 and t60 (junctions with arrows, a tram with people), looked at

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

Open:
- Bus passengers are counted but not drawn: the windows of the bus model are painted on the body (scripts/blender/bus.py), so
  nothing inside shows. Needs see-through glazing in the model (a modeller job); then `Riders` can be added to the bus fleet.
- Turn arrows: built and soaked (turn:lanes parsed, arrow windows, arrow lamps), reverted under the stop rule: Business centre
  kept jamming (196/131 s at 90 cars) even with right-turn arrows only. A 40 s cycle with green waves was also tried and reverted.
- 120 cars: with the committed fixes, 120 cars give longest stands terasa 79/111/107 s, Business centre 191/210/119 s,
  kulturpark 43/28/39 s, juzna 140/88/55 s, cathedral 12/15/8 s (seeds 1/2/3). The Business centre corridor L5 -> L3 -> J17 ->
  L1 (17 m) -> J1 -> M87 is the limit. MAX_CARS stays 96 (90 in the soak). A per-plot car count is the developer's call.
- Trams: headway 75 s with 5 trams and a "spaced at the plot edge" release met 2 min per direction on every plot but terasa
  (131 s, trams held 40-90 s at a signal/yield at track 0, pa 198), and broke the soak (two trams overlapping on joined run-ons
  at terasa, jams on terasa/juzna/Business centre). Tried a tram-priority yield and shared run-on directions; reverted.
- Shots of junctions with arrows: none (no arrows).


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
