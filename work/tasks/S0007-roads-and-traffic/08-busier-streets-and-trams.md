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
**Status:** ready-for-agent

- [ ] Signal heads with turn arrows where OSM allows the turn; arrow phases in the signal plan; permissive left turns give way
- [ ] 120 cars on High: core soak all plots, seeds 1-3, zero stalls, deadlocks, red runs, overlaps; longest stand under 120 s
- [ ] Tram headway and count raised; every tram line in a plot carries a tram in each direction within 2 minutes of game time
- [ ] Passengers visible in trams and buses; board and alight at stops
- [ ] `npm test` green, `check.mjs all` PASS High and Low, browser soak `--seed 1` all zero, fixed-step test passes
- [ ] Shots of all plots at t0 and t60 (junctions with arrows, a tram with people), looked at
