# Handoff: S0006 (living Kosice, flights, foreman, story, deploy)

Written 2026-12-08 by the main session (Opus) for the next main session.

## Where things are

- **Worktree:** `/Users/damaskin/Projects/Tower Bloxx Game/.claude/worktrees/game-menu-locations-textures-15d8ce`
- **Branch:** `s/S0006-living-kosice-and-story`, stacked on `s/S0005-menu-and-kosice-world` (S0005 HEAD cd719b4). Nothing is pushed,
  no pull request exists, `main` has neither S0005 nor S0006.
- **Dev server:** `node scripts/serve.mjs . 8005` → http://localhost:8005/index.html (serves this worktree, no cache).
  Port 8000 serves the main checkout on the OLD branch `s/S0001-visual-overhaul`. That is why the developer saw "no bus,
  old cars". Always test on 8005 (or start the server from this worktree).
- **Plan:** `work/plans/S0006-living-kosice-and-story.md`. **Tickets:** `work/tasks/S0006-living-kosice-and-story/01..16`.
  The S0005 plan (`work/plans/S0005-menu-and-kosice-world.md`) must be finished too. Its open tickets (08 bus lines,
  10 Galeria, 11 site, 12 Kulturpark, 13 business centre) were moved into S0006 tickets 01, 09, 02, 10 and 11.

## Ticket status

| # | Ticket | State |
|---|---|---|
| 01 | Traffic signals, real bus lines, more cars | **done** (36b4033): `js/core/signals.ts`, 24 s cycle, up to 96 cars, jam guard, DPMK buses on lines with stops; checked on all plots. Audit still reports `tower-road` on plots 1 and 3, and 6 old Vitest failures remain (ticket 11). |
| 02 | Planned construction site, only builders inside | **built** (b98d72d, builder's report): `js/core/site-outline.ts` `fitSiteOutline`, hoarding on the outline, builders with job loops (`js/site-life.ts`), walkers kept out (`__debug.siteInfo()`, `__debug.siteSoak(s)`); `npm test` 205 pass / 6 old fails. **Not yet checked by the main session**: look at `/private/tmp/claude-501/s/956536711998/scratchpad/s6-02/high-pN-*.png` (scratchpad may be gone: rerun `tests/browser/s6-02-site.mjs`). Builder's open points: plot 1 crane mast just outside the hoarding; soak did not step traffic. |
| 03 | Geometry sweep (kerbs, roads, buildings/paths) | ready, blocked by 02 |
| 04 | Living ground (grass, earth) | ready |
| 05 | Cinematic flights | ready |
| 06 | Foreman model "Majster Fero" | **done** (44947bf): `assets/models/foreman.glb` (33 bones, LOD0/LOD1, clips idle/talk/point/wave/cheer/facepalm), `assets/ui/foreman.png`. Note: `js/assets.ts` `loadOne` returns only `g.scene` and drops `gltf.animations`. Ticket 07 must keep them (AnimationMixer); skinned meshes need `frustumCulled = false`. |
| 07 | Tutorial with the foreman | ready, needs 06 (done) |
| 08 | Story between plots and finale | ready, needs 05 and 07 |
| 09 | Galeria | **model done** (a710bf5: `galeria.glb`, `galerialot.glb`). Placement code open (`js/landmarks/galeria.ts`). Real mall is ~564 m SSE of the Terasa tower (middle ring), not the car park in front; told the developer. Placement data in ticket Comments. |
| 10 | Kulturpark | **model done** (0b3943b: `kulturpark.glb`). Placement code open; origin, hulls and LOD distances in ticket Comments. Model already has OSM benches and trees; the game must not add its own there. |
| 11 | Business centre move | ready. **`npm test` has 6 failing tests at HEAD** from the interrupted S0005 13 move (100b140): district order, hlavna-south menu shots, placement on juzna and hlavna-south. This ticket must turn them green. |
| 12 | Vercel deploy | last. `vercel` CLI is not installed; the Vercel MCP needs the developer to authorise it via `/mcp`. |
| 13 | Varied weather | ready. Developer rule: floors 0-9 always clear, then it gets worse at random; harder plot = more bad weather. |
| 14 | Christmas Kosice | ready, **only at the very end if time is left** |
| 15 | Own soundtrack per plot | ready (CC0 first, credit everything) |
| 16 | Fallen blocks and settling after collapse | **done** (4448940) |
| 17 | One car fleet after Slovak cars | **model part running/finished by a skyline-modeler** (`scripts/blender/cars.py` -> `assets/levels/kosice/cars.glb`; check `git log` and the ticket Comments; if `cars.py` is uncommitted and no commit exists, the modeler was cut off: rerun it). Code part (replace the box cars of `js/world.ts` and the KayKit parked cars of `js/near-ring.ts`) goes to a builder after the model. Developer: old box cars out, one style, cars like Skoda/VW/Audi/Kia/Hyundai, need not be 1:1. |
| 18 | **Terasa by the Magistrat: Trade Center (SIEMENS), police, Magistrat, Galeria car parks, real roads and tram tracks** | ready. Developer's new wish, read the ticket: it has the OSM ways, local coordinates and the reference photos in `ref/`. The Terasa tower moves to the Magistrat's side (to its left) so all of it is seen, or the cameras change. Do with or right after 11 (same plot-move machinery). Models can start now (modeler). |

Suggested order: verify 02 → 17 code part (after model) → 11 together with 18 (plot moves; models for 18 in parallel by a modeler) → 03 and 04 → 09, 10, 11 placement → 05 → 07 → 08 → 13 → 15 → 14 (if time) → 12 deploy.
Modeler-only work (no code) can run in parallel with a builder.

## Developer's wishes (2026-12-08, Russian, summarised)

- **Newest (2026-12-08 evening):** (a) remove the old box cars, one car style everywhere, cars after the most popular in Slovakia
  (Skoda Octavia/Fabia, Kia Ceed/Sportage, Hyundai i30/Tucson, VW, Audi, Toyota), not 1:1 but recognisable from afar: ticket 17.
  (b) Terasa: next to Galeria build the Siemens office (Trade Center Kosice) and the police building, plus the Magistrat of Kosice; put the
  tower on the Magistrat's side, to its left, so everything is visible (or change the camera); the car park by the mall as in reality and the
  same roads and tram tracks as in reality: ticket 18 (all OSM data and photos are there).
- The developer asked the main session to stop at about 85 % of the 5-hour plan limit and leave this handoff plus a start prompt
  (`work/PROMPT-next-main-session.md`).

- Transport must work as on S0005: DPMK bus visible, modern cars, enough traffic, no jams; traffic lights obeyed by cars, trams, buses.
- Construction site: only builders inside, each doing work; never on roads, tram tracks or paths; logical placement.
- Grass and ground not empty and flat.
- Review all bugs: ground, kerbs, roads, buildings on roads, paths, crooked or uneven geometry.
- Flights: not crooked; logical, in order from one location to the next, cinematic, showing what is interesting.
- Kosice only.
- Tutorial at the start and a little story with a builder character who talks, teaches, shows and highlights, at level start and end, plus a finale.
- Weather variety (see 13), a soundtrack per plot (15), Christmas Kosice at the end if time (14).
- Fallen blocks must not get in the way; tower stable after a collapse (16, done).
- At the end: deploy to Vercel.

## Rules to keep

- CLAUDE.md workflow: main session plans, reviews and picks; builds go to `skyline-builder` (Sonnet), models to `skyline-modeler`
  (Opus), reviews to `skyline-reviewer`, recipes to `skyline-runner`. One ticket at a time per builder.
- Several agents share one worktree: each stages only its own files (`git add <paths>`, never `-A`), commits `S0006 NN: summary`
  with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Screenshots go to the scratchpad, never into git.
- Check agents' results yourself (screenshots, `npm test`, `node tests/browser/check.mjs all --app http://localhost:8005`) before
  telling the developer something is done.
- Talk to the developer in Russian; everything in the repo is in English.
- Open question to the developer, unanswered: self-host the Press Start 2P font (Google Fonts today).
- When S0005/S0006 go to `main`: the S0001 branch decided that AI tooling, plans and notes are local only (`.gitignore` ignores
  `CLAUDE.md`, `.claude/`, `work/`, `docs/`, `GLOSSARY.md`). Apply that at merge time; ask the developer before.
