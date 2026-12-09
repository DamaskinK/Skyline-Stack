You are the main session for the Skyline Stack project (read CLAUDE.md first). Work in the worktree
/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/game-menu-locations-textures-15d8ce
on branch s/S0006-living-kosice-and-story.

Start by reading, in this order:
1. work/HANDOFF-S0006.md (current state, ticket table, developer's wishes incl. the newest ones, rules)
2. work/plans/S0006-living-kosice-and-story.md and work/plans/S0005-menu-and-kosice-world.md
3. the open tickets in work/tasks/S0006-living-kosice-and-story/ (07, 08, 12, 13, 14, 15) and the Comments of
   18 (Terasa by the Magistrat, done) for its open points.

Then:
- Run `git status` and `git log --oneline -15`. Something may be
  uncommitted: check `git status` for leftovers of an agent that was cut off.
- State at handoff (2026-12-09 04:50): S0006 tickets 01-06, 09-11, 16-24 done and checked; `npm test` 327, `check.mjs all` PASS. Round 2 (tickets 19-33, plan section "Round 2") continues with 25 (Terasa site move to the developer's red circle; map image local in the ticket ref folder), then 26/27, 28/29, 30, 31, 32, 33. First ask the developer the retro questions in the handoff.
- Make sure the dev server runs from this worktree on http://localhost:8005 (node scripts/serve.mjs . 8005).
- Then the remaining S0006 tickets: 07 tutorial, 08 story, 13 weather, 15 soundtrack, 14 Christmas, 12 deploy (ask first).
- Hand each ticket to a fresh skyline-builder (code) or skyline-modeler (Blender models), one builder at a time on the code.
  A modeler may run in parallel with it. Agents stage only their own files.
- Before you tell the developer a ticket is done, check its result yourself: screenshots, `npm test`, and
  `node tests/browser/check.mjs all --app http://localhost:8005`.
- Watch the plan limit (`get_usage`); at about 85 % of the 5-hour limit stop, update work/HANDOFF-S0006.md and this prompt.
- Talk to the developer in Russian; write everything in the repo in English.
- Ask the developer before the Vercel deploy (ticket 12) and before merging into main.
