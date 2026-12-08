# 16: Fallen blocks get in the way, and the tower keeps swaying after a collapse

**What to build:** developer: "blocks that fall when the building was unstable do not disappear, so if the house falls quickly they get in the way of
building; and after the fall it must be stable, not swaying." Bug, high priority.

Found in the code (main session, 2026-12-08):
- `js/game.ts` `stepDebris`: fallen floors (collapse) and missed blocks become debris that drops to `y = CFG.H / 2` (ground level of the pad,
  right round the tower base) and lies there for 9 s (`d.t < 9`). With a quick collapse the pile sits where the next floors go and hides the base and
  the drop. Debris must fall *away* (outward push off the pad / site), fade and sink quickly (e.g. gone in about 2.5 s, scale/opacity out after landing,
  never resting on the tower footprint or the camera line), and be cleared at once when the next block is released over the footprint.
- `js/physics.ts` `checkCollapse`: after `this.f.splice(k + 1)` the sway state `this.s` / `this.v` and `unstableT` stay as they were at the moment of
  the collapse, so the shorter tower keeps swinging hard (its frequency rises with fewer floors). After a collapse the remaining tower must settle:
  reset the sway to the new equilibrium (or damp it hard for a short calm period, like the golden-block calm), reset `unstableT`, and check that the remaining
  floors are statically stable (if the new top is still over the edge, drop those floors in the same collapse rather than a second collapse a moment later).
- Keep physics deterministic (same input, same result): tests in `tests/core`.

**Blocked by:** None (can start immediately). Do before the other S0006 tickets after 01.

**Type:** bugfix
**Status:** done

- [x] Core test: after a collapse the remaining tower's sway amplitude is below a small limit within 1 s and no second collapse follows from the old sway.
- [x] Browser: force a collapse (debug) at floor 8; within 3 s no debris within the tower footprint + 2 m or in the camera's view of the base; screenshot strip.
- [x] Missed blocks behave the same (fall away, vanish).

## Comments
- `js/physics.ts`: a collapse now also drops floors whose top would still be over an edge at rest (same collapse, items sorted by floor), then `settle()` zeroes the sway velocity, `unstableT`, quake and anchor, puts the sway at the new equilibrium and calms it for `CFG.collapseCalm` = 2.5 s. Test `tests/core/collapse-settle.test.ts` (sway speed < 0.05 within 1 s, no second collapse).
- `js/game.ts`: debris gets at least 5 m/s outward speed from the tower axis, lies 1.2 s after landing, then shrinks and sinks; a block release (`drop`) makes landed debris on the pad (3 m from the base + 2 m) vanish in 0.25 s. Hard cap 12 s.
- Browser (collapse at floor 8 forced by pushing floor 3 sideways): no landed debris near the pad at any 250 ms sample, all gone after 2 s, sway speed 0.000; a missed block landed 7 m out and was gone 2.4 s later. Screenshots in the scratchpad (not committed).
- Open: unrelated failing tests in district / menu-path / placement come from other agents' half-done work in the same worktree.

