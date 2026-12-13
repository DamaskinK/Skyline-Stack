# 02: New roads on Business centre, Kulturpark, Juzna trieda and Cathedral square

**What to build:** Move the other four plots onto the road plan from ticket 01, so every plot has real lane counts, real crossings,
continuous markings and smooth bike lanes. Fix whatever each plot's data reveals (hlavna-south without Hlavna in OSM, tram beds with
tan slivers on Hlavna and Terasa, one-way streets ending in car parks). Then the old crossing, junction-fill and marking planners are
no longer used for drawing.

**Blocked by:** 01

**Type:** improve
**Status:** ready-for-agent

- [ ] All five plots' level data rebuilt; road-plan tests run on all five
- [ ] Gap, kink, crossing and lane-count tests pass on all five plots
- [ ] Before/after shots per plot (a junction, a crossing, a bike lane, a bus street), looked at; no tan slivers between track beds
- [ ] `npm test` green, `check.mjs all` PASS High and Low, no console errors
