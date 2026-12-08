# 02: A planned construction site with only builders inside

**What to build:** developer: "there are many ordinary people on the site; only builders, and they must be doing something. The site must not stand on
tram tracks or roads; make it logical." Replace the fixed 30 m square of `js/construction-site.ts` with an outline fitted per plot (pure function in
`js/core/`): tower pad plus the largest rectangle free of roads, tram tracks, footpaths, parking bays, landmarks and the plot square; hoarding on that
outline, gate toward the nearest service road, props inside. Clip walkers/cyclists/dog walkers routes (`js/fx.ts`, `js/street-life.ts`) so none enters the
site. Builders (`js/site-life.ts`, S0005 11 open box) each run a job loop: carry, weld with sparks, guide the crane, work the mixer, sweep, break at the cabin;
excavator digs, mixer drum turns. Mark S0005 11 done when this is done.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** ready-for-agent

- [ ] Core test: fitted outline never intersects road/track/path/parking polygons on all five plots.
- [ ] No non-builder inside the outline over a 2 min run (debug counter).
- [ ] Screenshots of each plot's site at floor 0 and floor 10.

## Comments
