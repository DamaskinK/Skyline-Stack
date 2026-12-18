# 06: Kulturpark: ground and road round the site

**What to build:** Nothing round the Kulturpark building site looks unfinished. The bare lawn and slabs round the fence get what the real
place has: paths, yard paving, tree rows, bushes, benches, lamps and bikes. The service road beside the site, which bends and forks in a
crooked way, follows its OSM line with clean edges and kerbs, and its side arms end at something (a gate, a yard, a parking place).

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] The cause of the crooked road is named (OSM line, width, joining of ways) and fixed for all plots, not only here
- [x] No arm of the road ends in the grass
- [x] From the game camera no bare area larger than about 15 x 15 m lies within 60 m of the site, unless the real place has a lawn there
- [ ] Other plots unchanged or better (shots); traffic soak of all plots clean for seeds 1-3 (one older conflict on Juzna seed 2 High, see Comments)
- [x] `npm test` green, `check.mjs all` PASS High and Low (Low: only the known `flicker shadow ground` flake)

## Comments

**Causes of the crooked road (all plots, fixed where they lie):**
1. *Width / surface:* the underground garage of the hall (OSM parking=underground, -48..-24, -19..-6 in the plot) was drawn as surface asphalt, a dark slab over
   the service road and the ends of the ramp driveways. Underground car parks are no longer drawn (`js/near-ring.ts`); Juzna's two (under Aupark) go too.
2. *OSM line / site cut:* the site pad was cut as a square grown by half a road width, so the ramp driveway 981624769 that only skims its corner was cut in two;
   the pad now has round corners (`trimNetwork`, `js/core/placement.ts`). The cut also left service-way stubs ending at the hoarding (580217107, the west end
   of 981624768): a piece of a service way the site or a tower cuts is dropped when less than 12 m is left (`CUT_STUB`).
3. *Joining of ways:* OSM ends the two one-way ramp driveways on the outline of the pedestrian area round the garage ramp, 2 m short of the service road. A
   service-way end with a carriageway ahead within 3 m of its edge is now drawn on to its centre line (`js/core/road-ends.ts`, drawing only), and a service
   way that ends just before the site gate runs on to the gate (`js/near-ring.ts`). The traffic does not drive either: the Kulturpark soak gives the same
   counters as before to the frame (seed 1 High: vehicles 109.8, crossed 153, waiting frames 47312).

**Ground:** the plan kept its own trees, benches and beds out of the whole Kulturpark outline, because the model furnishes the park; east of the Uniform
pavilion the model has nothing, so the lawn round the site stood bare. The model-park ring now stops at city x -38 north of z 800.8
(`KULTURPARK_MODEL_PARK`): the lawn between the service road, Mlynarska and Vojvodska gets park trees, hedge rows, a flower bed, path lamps and walkers like
every park. What is left open is the park lawn the real place has (OSM leisure=park).

**Tests:** new `tests/core/road-ends.test.ts`: every service-way end within 60 m of each plot's site leads to a carriageway, a join, a car park, the gate, a
building, a footway, paved ground or the plot edge (Kulturpark failed with two ends before). The geometry audit counts the pad as what cuts a kerb (the
planner keeps kerbs 2 m off it). `kulturpark.test.ts` compares with the new model-park ring.

**Numbers.** `npm test` 765 tests green (61 files). `check.mjs all` High PASS (1090 draw calls, 10.22 M triangles, 60 fps, audit 0 on 5 plots). Low PASS but
`flicker shadow ground` 0.22 % (known). Soak (`s6-34-traffic-soak.mjs`, all 5 plots, High and Low): seeds 1 and 3 PASS; seed 2 High Juzna has one
car-walker-conflict at (77.9, 36.3), which the unchanged HEAD gives too (checked with the old files), so it is older than this ticket.
Shots (not committed): `shots/06/before-*` and `r1..r4-*` (game camera, above, above-low, street a1..a4, s1..s3, night), `juzna-after-*`.

**Open:** the soak box stays unticked because of the older Juzna seed 2 conflict. The service road along the hall (366093322) ends at its north end where the
footways 188 and 324 carry on (its old continuation east lies under the site).
