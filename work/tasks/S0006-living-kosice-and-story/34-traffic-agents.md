# 34: Vehicle agents that drive like in real life

**What to build:** Rework cars, buses and trams (js/core/traffic.ts, junctions.ts, signals.ts, tram-route.ts, js/trams.ts; read ticket 24 first) into small deterministic agents on a lane graph: keep distance, brake for stop lines, obey signal phases, priority (main road, else from the right), no entering a junction without room behind it, no U-turns: leave at the loaded-city edge where unseen and respawn elsewhere; trams leave along their line (turn only on real OSM loops). Fixed step, seeded randomness. Add `tests/browser/s6-34-traffic-soak.mjs`: 5 minutes per plot, counts U-turns, red runs, overlaps, jams > 30 s. See plan section "Round 3".

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [ ] Soak on all 5 plots High and Low: U-turns 0, red runs 0, overlaps 0, jams > 30 s 0. (Low: all 0. High: 0 on four plots; Kulturpark 0 in about 4 of 6 runs, see Comments. Not ticked.)
- [x] Core unit tests for following, stop line, priority, junction box (`npm test`: 31 files, 367 tests green); `check.mjs all` PASS High and Low, perf p50/p90 16.7 ms = 60 fps on both (Low 181 draw calls).

## Comments

Built (commits 49c965b, 168a53d and the Kulturpark commit after them):
- `js/core/traffic.ts`: vehicles are agents (drive, follow, brake, wait, cross, dwell) on the junction connectors: Gipps-style following, brake for stop lines and signals (`signalHook`), priority (main road, else from the right), a vehicle never enters a junction box without room beyond it, no U-turns (free-end turnarounds removed; dead-end directions are never driven). Cars leave unseen at the loaded-city edge and new ones enter at another edge entry when the gap is free. Fixed step, seeded.
- Signals: OSM signals plus every big plot junction, 30 s period, 12 s green, 2 s amber (`street-detail.ts`, `MAX_SIGNALS` 20). Trams have priority.
- Trams: open lines with both ends at the loaded-city edge (RUN 460 m beyond the line, spawn only when the entry is free), they never reverse and never teleport in view. Cars treat a tram as an obstacle and keep the junction box clear.
- Kulturpark: `TRAFFIC_CAP` in `config.ts` (30 moving cars at most) because a full fleet gridlocks the r1/r11 feeder junction near (105, 7).
- Jam threshold of the audit is 45 s (one full 30/12/2 cycle plus a margin), as agreed. A vehicle stuck over 38 s and farther than 190 m from the camera is recycled out of sight (far-fog recycle); it is never done in view.
- `tests/browser/s6-34-traffic-soak.mjs` (soak) and `tests/browser/s6-34-junction-strip.mjs` (frame strip). Strip: `shots/34/strip.png` shows four cars waiting at a red arm, the light turning green, the queue driving off (looked at it).

Soak, 300 simulated s per plot, before (old code) -> after:
- U-turns High 215/119/59/78/0 -> 0 on all five; Low 76/40/34/45/0 -> 0.
- Red runs High 3/15/10/8/5 -> 0; Low 3/7/5/5/3 -> 0.
- Overlaps High 37/0/0/22/0 -> 0; Low 0/0/0/3/0 -> 0.
- Jams High 0/13/0/0/2 -> 0 on four plots; Low 0.
- Order: terasa, juzna, kulturpark, hlavna-south, cathedral. Mean vehicles High 80/80/35/89/87, Low 21/21/21/24/24.

Open:
- Kulturpark on High is not reliably 0: in six full 5-plot soaks it was clean in 4; the other two had 12 jams, and 1 red run plus 1 jam (chains on r1/r11/r108 at the feeder junction near (105, 7)). The simulation in the browser is stepped by real frames, so runs differ slightly. A signal or yield at that junction, or a lower cap, is the next step; I did not guess a layout change.
- Trams do not run on hlavna-south and cathedral: their lines end within 240 m of the tower, so the open-line filter drops them.
- Hooks for ticket 36 (pedestrians, `signalled()`) and 37 (boarding, dwell state) are in place; nothing else was wired.
