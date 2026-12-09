# 34: Vehicle agents that drive like in real life

**What to build:** Rework cars, buses and trams (js/core/traffic.ts, junctions.ts, signals.ts, tram-route.ts, js/trams.ts; read ticket 24 first) into small deterministic agents on a lane graph: keep distance, brake for stop lines, obey signal phases, priority (main road, else from the right), no entering a junction without room behind it, no U-turns: leave at the loaded-city edge where unseen and respawn elsewhere; trams leave along their line (turn only on real OSM loops). Fixed step, seeded randomness. Add `tests/browser/s6-34-traffic-soak.mjs`: 5 minutes per plot, counts U-turns, red runs, overlaps, jams > 30 s. See plan section "Round 3".

**Blocked by:** None

**Type:** bugfix
**Status:** ready-for-agent

- [ ] Soak on all 5 plots High and Low: U-turns 0, red runs 0, overlaps 0, jams > 30 s 0.
- [ ] Core unit tests for following, stop line, priority, junction box; `check.mjs all` PASS, phone 60 fps on Low.

## Comments
