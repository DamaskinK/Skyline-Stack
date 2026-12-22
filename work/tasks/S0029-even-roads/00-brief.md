# S0029: roads, pavements, kerbs and cycleways are even within 1 km of every site

Worktree `.claude/worktrees/s0029`, branch `s/S0029-even-roads`, server `node scripts/serve.mjs . 8067`.
Read `CLAUDE.md` and `docs/CODEBASE.md` first. One commit per part.

Developer: "At the very end, look through the roads, pavements, kerbs and cycleways about 1 km around the building sites, so that they are even."

## What even means here
For every way within 1 km of each of the five building sites, in every layer that draws it (near ring, outer ring, corridor, city tiles):
- an edge is a straight line or a smooth curve: no teeth, spikes, steps or kinks where two OSM ways of one street meet;
- a width stays the same along a street or changes in a taper, never in a jump;
- no gap showing lawn or earth between carriageway, kerb, pavement and cycleway where they touch, no overlap where one surface cuts into another, no loose slivers;
- kerbs run on without breaks except at crossings, driveways and junctions, at one height, on the edge and not beside it; corners are rounded;
- cycleways and pavements keep a level surface, do not end in the middle of nothing where OSM goes on, and cross a carriageway at a marked place;
- lines on the road lie parallel to the edge and stop cleanly at junctions;
- **seams**: where one layer hands over to the next (edge of the near ring, corridor to tile, tile to tile, LOD change) position, width, height, colour and kerb go on without a visible step. The developer complained earlier that roads and tram tracks differ between these layers.

## Seen already (examples, not the full list)
- Hlavna south, top camera, 12 and 50 floors: in the courtyards north of the site service ways are drawn as loose stubs with square ends in the middle of bare earth, and one dark rectangle of asphalt lies on its own.
- Hlavna south, front camera, 30 floors: the tram junction beside the Business Centre has asphalt triangles with sharp points between the paved track beds.
- Terasa, top camera, 12 floors: a small triangle of lawn lies in the pavement beside the bus stop.
- Reproduce with `node tests/browser/s28-rails.mjs --app http://localhost:8067 --floors 0,12,30,50 --modes 0,1,2 --out <scratch dir>` (all play cameras; it skips plot 4, which has no tram line).

## Part 1: find and measure
- The near ring already has an audit (`js/placement-audit.ts`, `js/core/geometry-audit.ts`, `check.mjs audit`). It does not cover the area outside it out to 1 km. Write a measurement for the whole circle that lists defects by kind, plot and position (edge kinks, width jumps, gaps, overlaps, kerb breaks, seam offsets). Work on the plan data and on the built geometry; a rule that only sees the plan misses the seams.
- Look as well: top views and low oblique views along the main streets of each plot, plus the three play cameras and the flight frames. A number that says "0 defects" while the picture shows teeth means the rule is wrong.
- Write the table of defects with positions into `01-findings.md` before fixing anything.

## Part 2: fix by cause
- Fix the rule that makes the defect (joints, tapers, offsets, junction fills, clipping), not single coordinates. Hand-placed exceptions only where the OSM data itself is wrong, and named as such.
- Sources: `js/core/road-plan.ts`, `js/core/road-ends.ts`, `js/core/street-detail.ts`, `js/core/ground-plan.ts`, `js/near-ring.ts`, `js/street-detail.ts`, `js/city-tiles.ts`, `js/core/city-tiles.ts`, the corridor files.
- The traffic, buses, trams and walkers run on the same plan. A changed line must not put a wheel on a kerb or a walker on a carriageway: `tests/core/road-traffic.test.ts` and `road-transit.test.ts` must pass unchanged in what they demand.
- Keep: streets, cycleways and track beds are never cut by the site pad; the rails and their width rule from S0028; near plane and TAA from S0026.
- Do not lower visual quality or draw distance, do not add automatic scaling of the render resolution, do not raise a limit of a check to make it pass.

## Part 3: guard
- Unit tests for the new rules and the measurement as part of `check.mjs audit`, so the state stays.

## Checks
- `npx tsc --noEmit`; vitest in two shards (`--shard=1/2`, `--shard=2/2`, 3 workers each). A lost `road-traffic.test.ts` with `Timeout calling "onTaskUpdate"` is load, not a failure: run that file alone.
- `check.mjs all` High and Low on every plot; `check.mjs audit`; `check.mjs flicker --plot all` before and after; `s16-corridor.mjs`, `s17-flights.mjs`, `s17-finale.mjs --quality high` with `--xmas 0` and `1`.
- Budget: draw calls High at most 1143, Low at most 265 in play, 60 fps, p90 at most 18 ms, no console errors. Load time and memory: report before and after.
- Before and after pictures from the same cameras for every kind of defect, in `shots/` (not committed).

## Rules
Never `git add -A`; never commit `node_modules`, `ref*/`, `shots/`, `HANDOFF-*.md`; no bare `git stash`; do not touch `CLAUDE.md`, `GLOSSARY.md`, `.claude/launch.json` in the root folder; stop only processes you started; do not push.
Report: defects before and after per plot, what caused each kind, what is left and why, the numbers of all checks.
