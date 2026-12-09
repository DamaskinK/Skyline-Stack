# 37: Stops beside the track, boarding and alighting

**What to build:** Developer: tram stops stand on the track (Terasa for sure). Audit every bus and tram stop on all plots: platform and shelter beside the track/kerb, never on it (add a placement-audit check). Vehicles of ticket 34 stop at the platform, doors open, people get off first, waiting people get on, 8-15 s dwell; people walk to stops and wait; those who got off walk away on sidewalks (ticket 36). See js/stop-life.ts.

**Blocked by:** 34, 36

**Type:** bugfix
**Status:** ready-for-agent

- [ ] Audit: 0 stops on a track or carriageway on all plots; screenshots of a tram stop at Terasa before/after.
- [ ] Screenshots of people getting off and on.

## Comments

- From 38 (main session): the Hlavna tram junction (plot 3, junctions 0/1) still shows tan patches between overlapping tram beds at the OSM turnouts, and Terasa junction 1 has two thin slivers along the paved bed: fill the bed gaps here.
