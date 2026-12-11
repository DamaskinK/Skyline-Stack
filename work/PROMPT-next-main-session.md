You are the main session for the Skyline Stack project (read CLAUDE.md first). Talk to the developer in Russian; write everything in the repo in English.

## Where to work

- Worktree: `/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/game-menu-locations-textures-15d8ce`
- Branch: `s/S0006-living-kosice-and-story` (all checked work of S0006 is here). Do not work on `main` or `s/S0001-visual-overhaul`.
- Dev server: `node scripts/serve.mjs . 8005` from the S0006 worktree -> http://localhost:8005 (no cache; the developer tests in the
  built-in browser with `?tutorial=1&wxpick`). Check it is running (`lsof -iTCP:8005 -sTCP:LISTEN`) before starting another.
- Side work runs in its own worktree under `.claude/worktrees/` on its own branch and port (8009-8012 were used), then is merged into S0006
  after your check. Only one builder at a time on the traffic/scene code; independent tickets (UI, story, music, models) may run in parallel.
- Open side branch: `s/S0006-08-story` in `.claude/worktrees/s0006-08` (ticket 08 core, NOT merged). Merged side worktrees
  s0006-07, -13, -15, -32, -52, -53 and branch `s/S0006-36-crossings` (worktree agent-a28fc97c8bc6f3843): the developer said to keep them
  for now; do not delete without asking.

## Read first

1. `work/HANDOFF-S0006.md`: state, every ticket's result, open points, the developer's wishes. Read from
   "Parallel run 2026-12-10 evening" to the end.
2. `work/plans/S0006-living-kosice-and-story.md`: Rounds 2-4 hold all decisions.
3. The open tickets in `work/tasks/S0006-living-kosice-and-story/`. Status is in each file; read the Comments.
   - Reference photos are in `ref/`; screenshots go to `shots/`. Both are local and must never be committed.

## State (2026-12-11 13:10 CET)

Done and checked by the main session: 25, 26, 28, 30, 33, 38, 34, 39, 40, 41, 43, 44, 42, 45, 46, 35, 47, 32, 15, 13, 07, 53, 52, 54.
Checks on S0006 (13:05): `npm test` 501 green (about 50-90 s; slower only when agents or check.mjs run at the same time),
`check.mjs all` PASS 60 fps, 752 draw calls (after 52), `s6-07-tutorial.mjs` PASS (its Fero-position check was flaky once).

Last developer wishes (2026-12-11, after testing): big Fero with typing text and voice blips (52, done), tutorial steps for the right panel
(52, done), winter trees in snow (53, done), wind that matches the crane (54, option 1, done). Ask them how 52-54 feel in play.

Queue of open tickets, in this order:

| # | Ticket |
|---|---|
| 36 | Pedestrians cross only at zebras; cars yield. Claimed; walker counters 0, left: deadlock recycles on plot 0 (sharp fork near (270..282, 63): mark that exit undriveable before the liveness pass in `js/core/junctions.ts` ~147 or give it a signal; alley ring near (-190,-150)); re-run seed 3 plot 1 |
| 08 | Story UI and finale: continue on branch s/S0006-08-story (core, lines and credits done; exact next steps in its Comments). First merge S0006 into it, then build the UI on `js/dialogue-ui.ts` from 52 and `Music.finale(on)` from 15 |
| 37 | Stops beside the track, boarding and alighting (+ Hlavna tram-bed patches) |
| 48 | Kulturpark camera 0 shows the tie canopy |
| 49 | Kulturpark roofs and colours from the satellite (ARCUS, barracks, halls) |
| 50 | Kulturpark street edges: parked cars, street trees, darker wood |
| 51 | Business centre traffic + Zizkova tram (after 36) |
| 27 | Juzna moves by Namestie osloboditelov; wire the Aupark and memorial models; site >= 600 m2 |
| 29 | Themed tower blocks per plot in the game (ticket 28 sets); tune the gold |
| 31 | City detail along the flight corridors |
| 14 | Christmas Kosice (only if time is left; 53 winter trees are a start) |
| 12 | Vercel deploy. ASK THE DEVELOPER FIRST |

## How to work (CLAUDE.md workflow)

- The main session plans, reviews and checks; it does not build.
  - Each ticket goes to a fresh `skyline-builder` (code) or `skyline-modeler` (Blender models), with a brief that names the worktree,
    branch, port, files it must not touch, and what done means.
  - Only one builder on the traffic/scene code at a time. Independent tickets go in their own worktree (create it from the S0006 branch,
    symlink node_modules from the S0006 worktree).
- Agents claim the ticket first (Status `claimed`, commit `S0006 NN: claim`).
  - They commit with `git add <paths>`, never `-A` and never `ref/` or `shots/`.
  - Commit messages read `S0006 NN: summary`, then a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - They commit after each green step, so that a cut-off agent loses nothing.
  - Tell them to stop every background process before the final report (one agent kept re-notifying until stopped).
- Before telling the developer a ticket is done, check it yourself:
  - the FULL `npm test`;
  - `node tests/browser/check.mjs all --app http://localhost:8005`;
  - LOOK at the agent's shots, and send back what looks wrong (this caught the orange fog, sun glare and Fero covering the wind panel).
  - For traffic changes, also run the seeded soak `node tests/browser/s6-34-traffic-soak.mjs --seed 1` (all counters 0).
- Merging a side branch: check `git status` in the S0006 worktree first; merge with `git merge --no-edit refs/heads/<branch>`;
  resolve conflicts by keeping both sides where they are separate blocks (52 and 53 both appended to `js/config.ts`).
- Note each checked ticket in `work/HANDOFF-S0006.md` and update the State line above.
- Limits:
  - Watch the plan limit with `get_usage`. Several parallel agents use the 5-hour limit fast (about 35 % in 30 min with four).
    An agent cut off by the 5-hour limit keeps its work: resume it with SendMessage after the reset.
  - The weekly limit was 95 % on 2026-12-11 13:00 and resets 2026-12-13 05:00 CET. Before that, do only small checks unless the
    developer asks for more.
- No push. Ask the developer before the Vercel deploy (ticket 12) and before merging into `main`.
  - At the `main` merge, AI tooling, plans and notes stay local (`.gitignore`: `CLAUDE.md`, `.claude/`, `work/`, `docs/`, `GLOSSARY.md`).

Known open points (details in the handoff):
- Kulturpark canopy small in camera 0 (ticket 48).
- The crane mast crosses the cathedral at floor 20.
- Low depth flicker is 0.94-1.00 % (limit 1 %).
- 1-4 signal arms per plot have no car head.
- `tests/browser/plot-run.mjs` has stale upper-case regexes.
- `tests/browser/s6-07-tutorial.mjs`: the Fero-position check is flaky (wait for the layout before measuring).
- Weather: fog is global (no Hornad layer), pitched roofs whiten only partly in snow; far-ring trees stay green in snow; festive
  spruces only by distance to the site.
- Music: not yet heard by ear (loop seams, bpm octave).
- Hard is a bit easier after 54 (tune `windLean` / `windLeanKnee` in `js/config.ts` if the developer wants).
