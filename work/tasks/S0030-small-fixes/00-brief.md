# S0030: crane cables on High, texts of the plot loader

Worktree `.claude/worktrees/s0030`, branch `s/S0030-small-fixes`, server `node scripts/serve.mjs . 8068`.
Read `CLAUDE.md` and `docs/CODEBASE.md` first. One commit per part.

## Part 1: crane cables go pale and double when they move (High)
- On High the temporal anti-aliasing (`js/taa.ts`) leaves a ghost behind the thin cables of the crane while the hook or trolley moves: the cable looks pale and there are two of it. Older than S0026, but S0026 changed the TAA ("shimmer memory" for sub-pixel details from 55-75 m), so read that first (`work/tasks/S0026-flicker-and-aupark-night/`).
- Find out why: no motion of the cable in the reprojection (depth only, camera motion only), history clamp too wide, cable thinner than a pixel. Prove the cause with frames of a moving hook, block hanging and swinging, day, night and snow.
- Wanted: one cable, as dark and as thick as when it stands still, during swing, drop and slewing, in play, in the menu and in the finale. The hanging block and the hook must not smear either.
- Must stay: the flicker values S0026 reached (measure before and after with `check.mjs flicker --plot all` and `s26-burst.mjs`). No limit is raised. Low and Medium look the same as before.

## Part 2: texts of the plot loader
- `plotLoadGoal` in `js/strings.ts` says "Goal: 12 residents", but `plot.target` is a number of floors. Say floors. Check every other place that uses `target` or `goal` for the same mistake (the docs in `docs/` too: report, do not edit the PDFs).
- `loadPlotBehindLoader` in `js/ui.ts`: the message "Some files did not load" or "load failed" can be replaced by the next tip of the interval timer (2.6 s) before it is read. The message must stay for the whole time it is shown for.
- In Christmas mode a plot without a saved still shows a plain dark blue background. Give it a picture or a drawn winter background of the game's own, light enough for the loader; the normal season keeps what it has.

## Checks
- `npx tsc --noEmit`; vitest in two shards run at the same time (`npx vitest run --shard=1/2 --maxWorkers=2 --minWorkers=1`, and `2/2`). `road-traffic.test.ts` lost with `Timeout calling "onTaskUpdate"` is load, not a failure: run that file alone.
- `check.mjs all` High and Low; `s27-loaders.mjs`; before and after pictures of the cables and loaders in `shots/` (not committed). Budget: draw calls High at most 1143, Low at most 265 in play, 60 fps, p90 at most 18 ms, no console errors. Another builder renders on this Mac too: repeat a run with a bad p90 before believing it.

## Rules
Never `git add -A`; never commit `node_modules`, `ref*/`, `shots/`, `HANDOFF-*.md`; no bare `git stash`; do not touch files outside this worktree; stop only processes you started; do not push. No automatic scaling of the render resolution, no loss of quality or draw distance.
Report: cause and fix of each part, numbers before and after, what is left.
