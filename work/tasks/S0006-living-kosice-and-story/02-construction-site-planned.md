# 02: A planned construction site with only builders inside

**What to build:** developer: "there are many ordinary people on the site; only builders, and they must be doing something. The site must not stand on
tram tracks or roads; make it logical." Replace the fixed 30 m square of `js/construction-site.ts` with an outline fitted per plot (pure function in
`js/core/`): tower pad plus the largest rectangle free of roads, tram tracks, footpaths, parking bays, landmarks and the plot square; hoarding on that
outline, gate toward the nearest service road, props inside. Clip walkers/cyclists/dog walkers routes (`js/fx.ts`, `js/street-life.ts`) so none enters the
site. Builders (`js/site-life.ts`, S0005 11 open box) each run a job loop: carry, weld with sparks, guide the crane, work the mixer, sweep, break at the cabin;
excavator digs, mixer drum turns. Mark S0005 11 done when this is done.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** done

- [x] Core test: fitted outline never intersects road/track/path/parking polygons on all five plots.
- [x] No non-builder inside the outline over a 2 min run (debug counter).
- [x] Screenshots of each plot's site at floor 0 and floor 10.

## Comments
- 2026-12-08 builder: `js/core/site-outline.ts` (`fitSiteOutline`): the pad (x -12..7, z -7..7) grows half a metre at a time, -x first (crane mast at -14), then +x, -z, +z, up
  to the 15 m of the first fence, until a carriageway, footway, bike lane, tram bed, house, water, landmark, finished tower or a car park that does not hold the pad is in
  the way (clearance 0.6 m plus half the strip width). The lot the tower stands on (juzna, hlavna-south) is taken over by the site. Outlines: terasa, kulturpark, hlavna-south
  and juzna-like 30x30 or 27.5x25.5 (juzna, 701 m2), cathedral 30x19.5 (585 m2, the Singing Fountain keeps the -z side). Gate toward the nearest lane/street (main road only
  if none within 70 m), 6 m wide, clear of the mast. Test `tests/core/site-outline.test.ts` (11 tests): no strip, house, water, landmark, parked car or outside-parking polygon
  touched on all five plots, deterministic, gate on the outline.
- `js/construction-site.ts`: hoarding runs along the outline (panels stretched evenly), props are tried where drawn, then mirrored through the tower and nudged inward, dropped
  if they leave the outline, touch the driveway, the 6 m hook ring or another prop (the excavator counts with its arm). `js/site-life.ts`: every builder has a job loop planned
  from the placed props with an A* route round them: two carriers (bricks, rebar), mixer worker (pour, carry), welder (sparks, two spots at the cage), crane guide (arm up while
  a block hangs), sweeper with a broom on the driveway, break (tower foot, cabin door, wait, back), cabin walker, sitter on the stair; excavator digs, drum turns (as before).
  Low drops the mixer worker and the sweeper. `js/fx.ts`: the walkers of the square now use the streets and footways when there is a site, walkers and dog walkers treat the
  outline as a blocker (1.5 m round it), standing and sitting people keep out; `People.siteStats` counts everybody inside every frame (residents arriving by umbrella are not
  counted: they step into the new floor). `__debug.siteInfo()` and `__debug.siteSoak(s)`.
- Checks: `npm test` 205 pass, 6 fail (the six of ticket 11 of S0006, unchanged); `tests/browser/s6-02-site.mjs`: 0 non-builder frames in a simulated 120 s soak plus 15 s live on
  all five plots (high), and on plots 0 and 4 (low); `check.mjs all`: only `tower-road` on plots 1 and 3 (ticket 11). Screenshots in the scratchpad `s6-02/`.
- Open: the soak steps People and SiteLife only (no traffic); the counter was not shown to fire on a planted intruder.
