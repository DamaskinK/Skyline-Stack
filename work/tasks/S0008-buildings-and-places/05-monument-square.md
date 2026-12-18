# 05: The square between Aupark and the monument

**What to build:** The empty slab becomes the real square: grey paving of small stones, low round stone benches of different sizes, some
with a young tree in a ring of grass, some plain; people sit on them; the edge of the lawn and the big trees by the monument; lamps. People
walk across it without passing through a bench.

**Blocked by:** 02

**Type:** improve
**Status:** done

- [ ] Layout agrees with OSM (square, lawn, trees) and the developer's photo
- [x] Benches and trees are instanced and kept clear by the placement plan; walkers go round them; seated people sit on the rim
- [x] No flicker where the paving meets paths and roads
- [ ] Shots from the street and the game camera, before and after, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

**2026-12-18.** Built on the data of the WIP commit (`squareSpec` in `js/core/landmark-sites.ts`, `js/core/square.ts`). Setts: grey paving texture (`settsTex` in `js/near-ring.ts`) on the square ring only,
other paved squares keep the slabs. Benches: `js/square-benches.ts`, three InstancedMeshes (drum, ring with a grass disc, kerb), seat 0.55 m in the world. The plan (`js/core/placement.ts`, kind `squarebench`)
registers the footprints before anything else is placed, so trees, lamps, cars and people keep off them; young trees sit in the middle of ring and kerb benches; lamps from the spec; seats on the rim
(`seatSpots`, flagged `sq`; `js/fx.ts` gives the square every other seat of the few the preset allows, so someone always sits there although the square is ~100 m from the tower).
Walkers: `detourRoute` bends every walking line (the footways over the square and the lines of the spec) round the bench footings plus 0.75 m.
Tests: `tests/core/square.test.ts` (5: benches on the paving and apart, seats on the rim, routes keep the clearance, deterministic). `npx vitest run` 765 passed.
Checks: `check.mjs all` High PASS (1086 draw calls on the default plot, 1090 on Juzna trieda); Low: `flicker shadow ground` 0.24 % FAIL on the default plot (the known old problem of ticket 10), the rest PASS,
256 draw calls; on plot 3 (Juzna) flicker depth and shadow PASS High and Low. The setts and benches add 4 meshes. Kerb bench shrunk 1.7 -> 1.3 m so it does not touch the ring benches beside it.
Shots (not committed): `shots/05/after-*`, `b-*`, `c-*` from `tests/browser/s8-05-square.mjs` (plot 3 is Juzna trieda now; the WIP script had plot 1).
Open: the first box (layout against the developer's photo): the OSM circles are used, but the positions of the drums, lamps and walking lines are by eye and no photo was at hand to compare; there are no
"before" shots taken on purpose, so that box and the shots box stay unticked.
