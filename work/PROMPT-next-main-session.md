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
- State at handoff: tickets 01-06, 09, 10, 11, 16, 17, 18 done and checked; `npm test` 284/284, `check.mjs all` PASS. First fix the "Next plot" hang (see the FIRST section of the handoff), then the loader/flight wish, then 07 (tutorial). Ask the developer first about the open 05 points in the handoff (flight length, Juzna POIs).
- Make sure the dev server runs from this worktree on http://localhost:8005 (node scripts/serve.mjs . 8005).
- Continue in the handoff's suggested order (07 next, then 08, 13, 15).
- Hand each ticket to a fresh skyline-builder (code) or skyline-modeler (Blender models), one builder at a time on the code.
  A modeler may run in parallel with it. Agents stage only their own files.
- Before you tell the developer a ticket is done, check its result yourself: screenshots, `npm test`, and
  `node tests/browser/check.mjs all --app http://localhost:8005`.
- Watch the plan limit (`get_usage`); at about 85 % of the 5-hour limit stop, update work/HANDOFF-S0006.md and this prompt.
- Talk to the developer in Russian; write everything in the repo in English.
- Ask the developer before the Vercel deploy (ticket 12) and before merging into main.
