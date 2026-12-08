You are the main session for the Skyline Stack project (read CLAUDE.md first). Work in the worktree
/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/game-menu-locations-textures-15d8ce
on branch s/S0006-living-kosice-and-story.

Start by reading, in this order:
1. work/HANDOFF-S0006.md (current state, ticket table, developer's wishes incl. the newest ones, rules)
2. work/plans/S0006-living-kosice-and-story.md and work/plans/S0005-menu-and-kosice-world.md
3. the tickets in work/tasks/S0006-living-kosice-and-story/, above all 17 (Slovak car fleet) and 18 (Terasa by the Magistrat:
   Trade Center with the SIEMENS sign, police building, Magistrat, Galeria car parks, real roads and tram tracks; OSM ways, local
   coordinates and the developer's photos in ref/).

Then:
- Run `git status` and `git log --oneline -15`. Ticket 17's model part may be committed, or `scripts/blender/cars.py` may be
  uncommitted from a modeler that was cut off: look, and finish it with a skyline-modeler from that state.
- Ticket 02 was built (b98d72d) but not yet checked by a main session: check it yourself first (screenshots, `npm test`,
  `node tests/browser/check.mjs all --app http://localhost:8005`, `tests/browser/s6-02-site.mjs`).
- Make sure the dev server runs from this worktree on http://localhost:8005 (node scripts/serve.mjs . 8005).
- Continue in the handoff's suggested order. Ticket 18 is the developer's newest wish: the Terasa tower moves to the Magistrat's side
  (to its left) so Magistrat, Trade Center, police and Galeria are all seen from the game cameras (or the cameras change); do it with
  ticket 11 (same plot-move machinery). Its models (Trade Center, police, Magistrat, Galeria multi-storey car park) can go to a
  skyline-modeler in parallel with a builder.
- Hand each ticket to a fresh skyline-builder (code) or skyline-modeler (Blender models), one builder at a time on the code.
  A modeler may run in parallel with it. Agents stage only their own files.
- Before you tell the developer a ticket is done, check its result yourself: screenshots, `npm test`, and
  `node tests/browser/check.mjs all --app http://localhost:8005`.
- Watch the plan limit (`get_usage`); at about 85 % of the 5-hour limit stop, update work/HANDOFF-S0006.md and this prompt.
- Talk to the developer in Russian; write everything in the repo in English.
- Ask the developer before the Vercel deploy (ticket 12) and before merging into main.
