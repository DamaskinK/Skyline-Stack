You are the main session for the Skyline Stack project (read CLAUDE.md first). Talk to the developer in Russian; write everything in the repo in English.

## Where to work

- Worktree: `/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/game-menu-locations-textures-15d8ce`
- Branch: `s/S0006-living-kosice-and-story` (all checked work of S0006 is here). Do not work on `main` or `s/S0001-visual-overhaul`.
- Ticket 36 (pedestrians cross only at zebras) is being finished on its own branch `s/S0006-36-crossings`, in the worktree
  `/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/agent-a28fc97c8bc6f3843` (branched from
  `wip/S0006-36-crossings` = the S0006 branch + one unfinished WIP commit 36c109c).
  - If its ticket file on that branch says `Status: done`: check it yourself (below), then merge it into
    `s/S0006-living-kosice-and-story` (`git merge refs/heads/s/S0006-36-crossings` from the S0006 worktree).
  - If it is unfinished: give it to a fresh `skyline-builder` on that branch (it reads the ticket Comments and continues).
  - After the merge, the branches `wip/S0006-36-crossings` and `s/S0006-36-crossings` can be deleted.
- Dev server for checks: `node scripts/serve.mjs . 8005` from the S0006 worktree -> http://localhost:8005.

## Read first

1. `work/HANDOFF-S0006.md`: state, every ticket's result, open points, the developer's wishes.
   Read the sections "Evening run" and "Night run" at the end.
2. `work/plans/S0006-living-kosice-and-story.md`: Rounds 2-4 hold all decisions.
3. The open tickets in `work/tasks/S0006-living-kosice-and-story/`. Status is in each file; read the Comments.
   - Reference photos are in `ref/`; screenshots go to `shots/`. Both are local and must never be committed.

## State (2026-12-11 07:50 CET)

Done and checked by the main session: 25, 26, 28, 30, 33, 38, 34, 39, 40, 41, 43, 44, 42, 45, 46, 35, 32, 15, 13, 07.
Also merged: 47 and the ticket 36 work (NOT done: walker counters 0, a few deadlock recycles on plot 0; see handoff). 08 core is on its own branch.
Checks: `npm test` 487 green (but the run now takes ~16 min instead of ~1 min: find the slow test, likely from 36), `check.mjs all` PASS 60 fps (main session 07:50, 752 draw calls).

Queue of open tickets, in this order:

| # | Ticket |
|---|---|
| 36 | Pedestrians cross only at zebras; cars yield (only plot 0 deadlocks left, see handoff) |
| 08 | Story UI and finale: continue on branch s/S0006-08-story (core done) |
| 37 | Stops beside the track, boarding and alighting (+ Hlavna tram-bed patches) |
| 27 | Juzna moves by Namestie osloboditelov; wire the Aupark and memorial models; site >= 600 m2 |
| 29 | Themed tower blocks per plot in the game (ticket 28 sets); tune the gold |
| 31 | City detail along the flight corridors |
| 32 | Recheck Kulturpark and Business centre against reality |
| 07 | Tutorial with the foreman |
| 08 | Story between plots and a finale |
| 13 | Varied weather |
| 15 | Own soundtrack per plot |
| 14 | Christmas Kosice (only if time is left) |
| 12 | Vercel deploy. ASK THE DEVELOPER FIRST |

## How to work (CLAUDE.md workflow)

- The main session plans, reviews and checks; it does not build.
  - Each ticket goes to a fresh `skyline-builder` (code) or `skyline-modeler` (Blender models).
  - Only one builder on the code at a time. A modeler may run in parallel with it.
- Agents claim the ticket first (Status `claimed`, commit `S0006 NN: claim`).
  - They commit with `git add <paths>`, never `-A` and never `ref/` or `shots/`.
  - Commit messages read `S0006 NN: summary`, then a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - They commit after each green step, so that a cut-off agent loses nothing.
- Before telling the developer a ticket is done, check it yourself:
  - the FULL `npm test`;
  - `node tests/browser/check.mjs all --app http://localhost:8005`;
  - LOOK at the agent's shots.
  - For traffic changes, also run the seeded soak `node tests/browser/s6-34-traffic-soak.mjs --seed 1` (all counters 0).
- Note each checked ticket in `work/HANDOFF-S0006.md` and update the State line above.
- Limits:
  - Watch the plan limit with `get_usage`. At about 85-90 % of the 5-hour limit, stop and update the handoff and this prompt.
  - The weekly limit was at 90 % on 2026-12-10 and resets 2026-12-15.
- No push. Ask the developer before the Vercel deploy (ticket 12) and before merging into `main`.
  - At the `main` merge, AI tooling, plans and notes stay local (`.gitignore`: `CLAUDE.md`, `.claude/`, `work/`, `docs/`, `GLOSSARY.md`).

Known open points (details in the handoff):
- The Kulturpark canopy is small in camera 0.
- The crane mast crosses the cathedral at floor 20.
- Low depth flicker is 0.94-1.00 % (limit 1 %).
- 1-4 signal arms per plot have no car head.
- `tests/browser/plot-run.mjs` has stale upper-case regexes.
