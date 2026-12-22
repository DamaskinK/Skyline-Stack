# S0027: Christmas loading screens and trees

Worktree `.claude/worktrees/s0027`, branch `s/S0027-xmas-loaders-and-trees`, server `node scripts/serve.mjs . 8065`.
Read `CLAUDE.md` and `docs/CODEBASE.md` first.

## Part 1: the loading screens show the wrong season
Developer: "If I was in Christmas mode before, or the other way round, the loading screens are sometimes wrong. In normal mode it must be the normal picture, in Christmas mode the winter one."
- Known cause: `js/plot-stills.ts` stores a still of each plot in memory and in localStorage (`skyline_still_v1_<plotId>`) without the mode. After switching, the plot loader shows the still of the other mode.
- Key the stills by the mode the still was really rendered in (decided per level: `js/christmas.ts`, `xmasActive`). Drop the old keys, their mode is unknown. Watch the localStorage size: two sets now.
- No still yet in the current mode: the existing no-still look in the right season, never the other mode's picture.
- Look for the same mistake elsewhere: `#boot`, `#plotLoader`, `#menuBg`, the veil, map cards, the menu's first location, the `xmas` body class set too late or not removed, anything cached or drawn before the mode is known. Check both directions of the switch, a reload, Auto by date, `?xmas=1|0`.

## Part 2: too many decorated trees at Christmas
Developer: "Why are there so many decorated trees? Most should be plain firs, then trees without leaves, and only then decorated ones. The main thing is that there are a couple of them in the frame, 2 or 3."
- See `js/vegetation.ts`, `assets/models/winter-trees.glb`, `js/core/christmas.ts`, `CHRISTMAS` in `js/config.ts`.
- By number: plain snowy firs most, bare trees second, decorated few. About 2 to 3 decorated trees in the play view of every plot, not side by side, where the player sees them; a few along the flights. The big market tree stays and does not count.
- Deterministic by position or seed; a pure function in `js/core/` with unit tests (shares, spacing, 2 or 3 near every site).
- Positions stay; no new overlaps (a fir has another crown than a bare tree). Normal mode must not change at all. Night scenes must still feel like Christmas; add no lights beyond this ticket.

## Checks
- Unit tests for both parts; `tests/browser/s27-loaders.mjs` (under a minute) switches the mode both ways and proves the loader's picture belongs to the current mode.
- Before and after shots of all 5 plots at Christmas, day and night, with the count of decorated trees in view.
- `npx tsc --noEmit`; `npx vitest run --maxWorkers=3 --minWorkers=1`; `check.mjs all` on High and Low; `s17-finale.mjs --quality high --xmas 1`.

**Status:** done

## Comments
- Loaders: stills are keyed by season (`js/core/still-keys.ts`), old keys are dropped, the boot screen has its season before the modules load, the fallback picture is hidden at Christmas, a snowbound frame is never kept as a normal still.
- Trees: `winterPick` (`js/core/winter-trees.ts`) - decorated trees in the play view per plot (before -> after): Terasa 9 -> 3, Business centre 3 -> 2, Kulturpark 13 -> 3, Juzna 16 -> 3, Cathedral 6 -> 2. Firs are drawn slimmer and on a longer trunk (`WINTER_TREES.fir*`).
- Open: the few decorated trees along the flights were not checked in a flight shot; the counts hold for the floor-0 camera of mode 0 at 16:9.
