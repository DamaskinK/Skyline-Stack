# 03: Geometry sweep: kerbs, roads, paths, buildings

**What to build:** developer: "many bugs with ground, kerbs and roads, buildings on roads, paths, or just crooked and uneven." Extend
`__debug.placementAudit` / `tests/browser/check.mjs audit` with: kerb gaps and zig-zags, kerb height steps, building or prop footprints over road,
track or path polygons, paths through buildings, objects floating or sunk > 5 cm against the ground, z-fighting surfaces. Fix every finding on the five plots
(root cause in the extract or generator, not per-object nudges). Walk each plot from the game cameras and list anything crooked the audit misses in Comments.

**Blocked by:** 02 (site outline changes what is placed).

**Type:** bugfix
**Status:** done

- [x] New audit checks with a test that seeds a known bad case.
- [x] Audit 0 findings on all plots; flicker PASS.
- [x] Before/after screenshots of five fixed spots.

## Comments
- 2026-12-08 (main session, from the ticket 02 check): on plot 1 (juzna) the site took over the car park the tower stands on, but the white bay
  lines of that car park still show inside the hoarding (`js/near-ring.ts` bays): clip bay lines by the site outline. On plot 0 (terasa) a
  footpath on the west side seems to run up to / under the hoarding near the gate: check the path vs the outline. Plot 1: the crane mast
  stands just outside the hoarding (builder's note).

### Built (agent, 2026-12-08)
- New audit (`js/core/geometry-audit.ts`, scene part in `js/placement-audit.ts`, reported by `__debug.placementAudit` and `check.mjs audit`): `kerb-zigzag`, `kerb-gap`, `over-road`/`over-track`/`over-path` (footprints over drawn ground), `path-in-house`, `prop-on-*`, `road-overlap` (a street laid twice), `z-fight` (flat layers and landmark roofs), `floating`/`sunk` (> 5 cm; drains and manholes 8 cm). 15 seeded-bad-case tests in `tests/core/geometry-audit.test.ts`.
- Findings per plot before -> after (plan checks): over-path 81-290 -> 0, kerb-gap 52-318 -> 0, kerb-zigzag 6-22 -> 0, over-road 0-10 -> 0. Scene: bay lines against street paint (terasa) and paved against grass tram beds (plots 1 and 3) z-fought -> 0.
- Root causes: `offsetLine` made loops and reversed spikes (now `cutLoops`, `thinPoints`, `dropReversed`); `trimNetwork`/`clipNetwork` left short hooks and jogs (`trimHooks`); footways ran under walls (clip gap now half width + 0.15); kerbs were cut along bike lanes (rule `kerb.bike` -0.04); paved tram beds shared the grass bed plane (+0.004); juzna bay lines ran inside the site (clipped by `fitSiteOutline`).
- Hoarding: the box of the L-shaped Magistrat took the Terasa west panels away over 10 m; now tested against its ring, and the crane mast leaves a gap only as wide as the mast. Plot 1 mast was inside the outline already.
- Trade Center camera (ticket 18): Terasa `camYaw` -50 -> -70. Camera 0 now sees Trade Center and police past the panel block (ray test: no block over 8 m height), camera 1 still shows the whole Magistrat. Before/after shots in `cams/`.
- Results: `npm test` 235/235; `check.mjs all` high and low RESULT PASS (flicker depth max 0.61%/0.99%, 60 fps, 0 geometry findings).
- Screenshots (`/private/tmp/claude-501/s/792968016112/scratchpad/s6-03/ba/`, before = commit 3f0419e on another port): A kerb at a bike lane, B juzna bay lines in the site, C Terasa hoarding, D hook kerb on plot 1, F footway at a wall.

### What the audit misses (from a walk through the cameras, floors 0/6/12)
- Kerb height is one constant (0.15), so a vertical step is not measured.
- Bike lane drawn over asphalt, and zebra crossings repeated three times at overlapping-road junctions, are layer-legal but look messy.
- Merged-street flares, a sliver of asphalt at (-99, 18) on Terasa, sand and sidewalk texture patches.
- Roads end in a hard cut at the ring edge.
- Plot 1 outline vs crane: only a visual check was possible.
