# 03: Geometry sweep: kerbs, roads, paths, buildings

**What to build:** developer: "many bugs with ground, kerbs and roads, buildings on roads, paths, or just crooked and uneven." Extend
`__debug.placementAudit` / `tests/browser/check.mjs audit` with: kerb gaps and zig-zags, kerb height steps, building or prop footprints over road,
track or path polygons, paths through buildings, objects floating or sunk > 5 cm against the ground, z-fighting surfaces. Fix every finding on the five plots
(root cause in the extract or generator, not per-object nudges). Walk each plot from the game cameras and list anything crooked the audit misses in Comments.

**Blocked by:** 02 (site outline changes what is placed).

**Type:** bugfix
**Status:** ready-for-agent

- [ ] New audit checks with a test that seeds a known bad case.
- [ ] Audit 0 findings on all plots; flicker PASS.
- [ ] Before/after screenshots of five fixed spots.

## Comments
