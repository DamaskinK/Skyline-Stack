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

**Status:** done

## Comments
**Part 1, cause.** A cable is one pixel wide and the history had no motion of its own (depth and camera only). With the hook moving about 1 px a frame, the clamp box of a
3x3 neighbourhood with three cable pixels still allows the plain background, so the new place got only the 0.14 of the current frame (pale), and the old place kept the
dark history next to the line (second cable). The hook block and the carried block smeared for the same reason.

**Fix.** On High the cables are left out of the scene picture and the last TAA pass draws them from their place in this frame (one pixel of ink, depth tested, same haze).
The hook and the block of the turn get their own motion in the reprojection (a box per object). Low and Medium do not run this code.

Cable while moving / held still (share of full black at its darkest, and ink in px of width), before -> after:

| scene, weather | darkest before | darkest after | ink before | ink after |
|---|---|---|---|---|
| swing, clear | 0.35 / 0.81 | 0.77 / 0.77 | 0.59 / 1.03 | 0.99 / 0.99 |
| swing, snow | 0.33 / 0.79 | 0.79 / 0.79 | 0.53 / 1.02 | 0.95 / 0.95 |
| swing, storm (night) | 0.35 / 0.66 | 0.71 / 0.72 | 0.57 / 0.88 | 0.87 / 0.91 |
| drop, clear | 0.54 / 0.81 | 0.72 / 0.72 | 0.94 / 1.22 | 1.03 / 1.04 |
| menu, clear | 0.34 / 0.76 | 0.81 / 0.81 | 0.64 / 0.96 | 0.92 / 0.92 |

Flicker: `check.mjs flicker --plot all` High within 0.02 points of the base, the same six poses over the limit as before. `s26-burst.mjs` before -> after (%): play 0-4
0.65/0.79/0.72/0.93/0.55 -> 0.60/0.73/0.66/0.87/0.53-0.58, menu 0.10 -> 0.07, flight 0.48 -> 0.48-0.50, finale 2.26 -> 2.22 (the base is far above the 0.19 % of the S0026
ticket: open, not looked into). 60 fps, p90 16.7 ms, High 570-633 draw calls, Low 253, no console errors.

**Part 2.** "Goal: N floors"; a loader error stays for its whole 1.8 / 2.2 s (measured 0.5 s before, 1.83 s after); a plot without a still at Christmas shows
`assets/ui/loader-xmas.svg`. No other place mixed up floors and residents. The PDFs were not searched as text; their HTML sources are correct.

## Review
- After S0028 was merged in: the cables fade by the shared haze rule (`js/core/haze-amount.ts`, with the far sight of flights and finale) instead of a copy of the old one; the church tower of the winter picture goes down to the ground.
- The finale burst of 2.3 % (`s26-burst.mjs`, 5.5 % and 12.4 % at 60 and 68 s) is no shimmer: the camera sweeps between two towers at about 130 m/s there, so even 20 times slower whole details pass a pixel. With `--slow 200` it is 0.2 to 0.4 %, with a still camera 0.4 to 0.7 %.
