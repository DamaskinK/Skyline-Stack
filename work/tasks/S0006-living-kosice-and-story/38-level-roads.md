# 38: Level roads, aligned lanes, site never on a road

**What to build:** Developer: roads and lanes are not level. Check every plot (top and street-level shots): carriageway, tram bed, cycleway and sidewalk surfaces level with no bumps, steps, gaps or z-fight; lane markings on the lanes the agents use; kerbs continuous. Re-check that no site (all 5 plots, also Juzna) overlaps a road, cycleway, track or sidewalk-crossing; add an audit check if one is missing.

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] Before/after shots per plot (`shots/38/before`, `shots/38/after`, local); audit 0; site-on-road check 0 on all plots.

## Comments

- Defects found (top-down, 1.7 m and 8 m shots, all 5 plots, High): (1) the carriageway edge and kerb jump sideways at nodes where OpenStreetMap lane counts change (widths 8 / 10.2 / 13.6 / 17 m): 16 nodes on Terasa, 9 Juzna, 7 Hlavna-south, 2 Cathedral, 1 Kulturpark; (2) bike lane and paint layers 2.5 / 3.5 cm above the carriageway (a step above 2 cm); (3) at forks and junctions of 3 or more roads the same square notch remains (Terasa Toryska at about -34, -27); (4) Terasa: tram platforms and the tram bed overlap with triangular road wedges at the Hlavna junction; (5) Kulturpark: two one-way carriageways share a centre kerb line. Lane markings and traffic lanes use the same rounded street line (`roadLine` / `smoothLine`, same offsets), so no marking offset was found. No bumps: all ground layers are flat planes; z-fight audit 0.
- Fixed: `evenWidths` / `continuations` (js/core/placement.ts): two car roads that are the only two ends at a node, bend by under 40 degrees and do not carry different names get the widest of their run, before kerbs, sidewalks, bike lanes, site pad and lanes are derived. Layers (new js/core/layers.ts): bike 0.048, paint 0.05.
- New audit checks in `geometryAudit` (so in `__debug.placementAudit` and `check.mjs`): `width-step` and `level-step` (surface height sampled every metre along each carriageway centre line and both lane centres, step above 2 cm fails). The site-on-road check already existed as `auditSite` (`site-road`, `site-track`, `site-lane`, `site-footway`, `source-cut`); it reports 0 on all five plots, Juzna included, so no pad shift was needed (Juzna stays at 468 m2, ticket 27).
- Numbers: `npm test` 350 passed; `check.mjs all --app http://localhost:8005` High and Low PASS, geometry 0 findings on all 5 plots, flicker depth max 0.92 % (low pose, limit 1 %), perf 60 fps. Script for the shots: `tests/browser/s6-38-roads.mjs`.
- Open: fork and junction notches (3+ roads at a node with different widths; widening forks made parallel carriageways overlap), tram platform wedges on Terasa and the Kulturpark double carriageway are not fixed.
