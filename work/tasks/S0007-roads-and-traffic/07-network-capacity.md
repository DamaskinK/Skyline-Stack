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
**Status:** ready-for-agent

- [ ] Core soak at 120 cars on High, all plots, seeds 1-3: zero stalls, deadlocks, red runs, overlaps; longest stand under 120 s
- [ ] Lane-coverage test passes on all five plots
- [ ] Shots of every plot at t0 and t60: main streets show traffic both ways
- [ ] `npm test` green, `check.mjs all` PASS High and Low, browser soak `--seed 1` all zero
