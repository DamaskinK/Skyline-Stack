# 09: S0020 leftovers, menu heights and the leasing portal

**Type:** fix
**Status:** done
**Source:** Leftovers of S0020 in the task.

## What to build
- [x] `LM_HEIGHTS` in `js/core/menu-clear.ts`: one entry per landmark, in the order of `KOSICE_LANDMARKS` up to the leasing building, then the rings of `js/landmarks/sturova.ts`. From the 25th entry on the old list
      was out of step (the casino hotel had the height of the monument).
- [x] The two trees that hid the portal of the leasing building are gone: a keep-clear strip `csob-view` in `js/core/landmark-sites.ts`, the mechanism of `aupark-canopy` and `casino-canopy`.

## Comments
- Compared plan with and without the strip: on Juzna 461 to 459 trees, no road changed; on the other plots only the landmark list grew. The five hashes of `near-ring-snapshot.test.ts` are updated for this.
- The corridor tile `9_3.json` (seen in flights only) still has its trees there; it was not baked again.
