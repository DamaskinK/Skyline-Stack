# Handoff: S0006 (living Kosice, flights, foreman, story, deploy)

Written 2026-12-08 by the main session (Opus) for the next main session; updated the same evening after tickets 03, 04, 10 and 05 (stopped at 81 % of the 5-hour limit).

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

## FIRST: bug and wish from the developer's play test (2026-12-08 late)

- **Bug (blocker): "Next plot" hangs.** After finishing a plot, the result screen's "Next plot" button (`#btnPlotNext`, js/ui.ts:335 ->
  `startGame('plot', game.diffKey, nextRef.cityId, nextRef.plotId)`) leaves a dark blue empty screen while the music keeps playing (seen in
  Chrome on http://localhost:8005, HEAD 46617fb). Not reproduced or diagnosed yet. Suspect ticket 05 (e5134ce changed js/main.ts, js/game.ts,
  js/ui.ts, js/core/flight-path.ts): `tests/browser/s5-02.mjs` only starts plots from the district map (`[data-play]`), never through the result
  screen, so this path is untested. Reproduce (finish Terasa, press Next plot), read the console, fix, and add the result-screen path to a browser check.
- **Wish: a nicer loader between plots** ("make the loader between plots prettier so it is fun"), plus the flight note in ticket 05 Comments:
  the flight must show the locations themselves (departure and arrival plot), not only streets. Make this a ticket (or fold it into 05 rework)
  after the bug fix; ask the developer how long flights should be (now 18-24 s).

## Night run 2026-12-09 (round 2, tickets 19-33; plan section "Round 2")

| # | Ticket | State |
|---|---|---|
| 19 | Next plot hang | **done** (e88b50c), checked: `menuWorld.warm()` waited on `compileAsync`, which threw inside a timer on disposed materials; own `linkPrograms()`; `tests/browser/s6-19-next.mjs` (4 hops via button and Enter). |
| 20 | Weather notice | **done** (2f5ee87), checked: card was hidden under the landing popups; new `weatherAhead` event, notice a floor ahead and at the change, card at top 150px; `tests/browser/s6-20.mjs`. |
| 21 | Site off roads/bike lanes, paving, walkers | **done** (7c55184..46fca03), checked: `planPad` keeps hard ways, `auditSite`, paved mask `PAVED`, `chainRoutes` for cyclists (0 teleports). Side effect: smaller sites (cathedral 28 x 9 m) -> ticket 33. |
| 22 | Flights v2 and loader | **done** (1d7e3f5, d7118a9), checked: 11-12 s, jerk-limited look, towers hidden (`hideBuilt`), clear day sky in flights, `#plotLoader` with stills (`js/plot-stills.ts`). Flight speed (up to 171 m/s over 800-1500 m, 11-12 s): the developer decided 2026-12-09 to keep it as is. |
| 23 | Shadows and graphics settings | **done** (6af7a58, facda96), checked: `js/core/gfx.ts`, Custom preset (shadow distance 24-96 m, shadow detail, AA off/FXAA/SMAA/MSAA x4, render scale, draw distance); High 72 m shadows at 4096, flights 180 m; texel-snapped shadow box. Open for the developer: Low has no shadows (cheap short shadow?); only the near ring casts shadows; AO and bloom not in Custom. |
| 24 | Traffic | **done** (ca65473, 9f37deb), checked (tests, bus waits at the stop line on red): every OSM street was an isolated route; new `js/core/junctions.ts` connectors (straight on / turn at free ends, buses take corners on bus streets), no one-way traps, trams are obstacles, fog counts as hidden. In-view jumps over 300 s: 259/659/453/287 -> 0. Open: a few vehicles stand > 20 s in view on plots 0-2 (U-turn queues, run-on past the extract edge); corner turns for cars were dropped (queues). |
| 33 | Full-size sites after 21 | new, ready. |

Night run ended at 04:50 at 88 % of the 5-hour limit (resets 07:00); the hourly cron job was cancelled. Next: 25 Terasa site move, then 26 (modeler, parallel) / 27, 28/29, 30, 31, 32, 33.

### Retro (night 2026-12-08/09)

- Went well: one builder per ticket with a tight brief (ticket + Comments + the developer's words + exact checks) finished 6 tickets (19-24) in about 2.5 h of quota; every report was re-checked here (screenshots, `npm test`, `check.mjs all`), and the new browser checks (s6-19, s6-20, s6-21, s6-22, s6-23) now guard each fix.
- Went wrong: ticket 05 shipped a hang because its browser check started plots only from the map, never through the result screen; checks must follow the player's real path. Ticket 21's correct rule (keep hard ways) shrank sites to strips without anyone choosing that trade-off (ticket 33). The 5-hour Pro limit, not wall-clock time, bounds a night: about 12-15 % per builder ticket, so plan 5-6 tickets per window; parallel agents do not help.
- Next time: ask builders to view the game cameras themselves (24 skipped that); put the developer's look decisions (flight speed, Low shadows) to them in the morning instead of guessing.
- Decided 2026-12-09: flight speed stays as is.
- Questions for the developer: a cheap short shadow on Low?; traffic queues > 20 s acceptable for now?

## Ticket status

| # | Ticket | State |
|---|---|---|
| 01 | Traffic signals, real bus lines, more cars | **done** (36b4033): `js/core/signals.ts`, 24 s cycle, up to 96 cars, jam guard, DPMK buses on lines with stops; checked on all plots. Audit still reports `tower-road` on plots 1 and 3, and 6 old Vitest failures remain (ticket 11). |
| 02 | Planned construction site, only builders inside | **done** (b98d72d), checked by the main session (screenshots, tests). Small visual notes moved to ticket 03 Comments (bay lines inside the juzna site, a path near the terasa gate, crane mast outside the hoarding on plot 1). |
| 03 | Geometry sweep (kerbs, roads, buildings/paths) | **done** (9658a8c, 8d0aa7d), checked: audit extended (kerb zig-zag/gap, footprints over road/track/path, paths through buildings, z-fight, floating/sunk > 5 cm), 0 findings on all plots; Terasa `camYaw` -70 so camera 0 sees Trade Center over the panel block at floor 0. Things the audit misses are in the ticket Comments (repeated zebras at overlapping junctions, bike lanes over asphalt, sliver at (-99,18) on Terasa, hard road ends at the ring edge). |
| 04 | Living ground (grass, earth) | **done** (45f53d1), checked: ambientCG Grass004 (CC0, in CREDITS), noise colour, mown strips, micro relief, instanced tufts/flowers/shrubs/beds/worn dirt/leaves, `GROUND` in js/config.ts; +5..7 draw calls per plot, Low 60 fps phone size. Tufts are low-poly and spiky (developer may want softer). |
| 05 | Cinematic flights | **done** (e5134ce, 6ca085c), checked (frame strips, tests): `js/core/flight-path.ts` + `js/core/flight-data.ts` (street routes and 2-3 points of interest per plot), letterbox, plot title, POI names in the lower bar; settles on the exact floor-0 game camera; angular limits in `FLIGHT` (js/config.ts). Hook for 08: `game.intro.onShot(shot, index)`, shots `{kind, id, t0, t1}`. **Developer feedback 2026-12-08:** the flight must show the locations themselves (departure and arrival plot) so it is fun; they are play-testing, get their notes before rework. **Also open:** flights now 18-24 s (were 6-12; skippable; knobs `FLIGHT.vmax`, `maxDur`); Juzna POIs Steel Arena + Zizkova street picked by the builder; the first frames over Terasa show the coarse far ring (blurry ground, simple boxes). |
| 06 | Foreman model "Majster Fero" | **done** (44947bf): `assets/models/foreman.glb` (33 bones, LOD0/LOD1, clips idle/talk/point/wave/cheer/facepalm), `assets/ui/foreman.png`. Note: `js/assets.ts` `loadOne` returns only `g.scene` and drops `gltf.animations`. Ticket 07 must keep them (AnimationMixer); skinned meshes need `frustumCulled = false`. |
| 07 | Tutorial with the foreman | ready, needs 06 (done) |
| 08 | Story between plots and finale | ready, needs 05 and 07 |
| 09 | Galeria | **done** (model a710bf5, placement 6dd8e86 with ticket 18): `js/landmarks/galeria.ts` places galeria, galerialot, tradecenter, police, magistrat; hulls in `js/core/landmark-sites.ts`. Open box: people at the Galeria entrances. The cars on the Galeria car park are baked into `galeria.glb` (old style): optional `galeria.py` flag to drop them and use the ticket 17 fleet. |
| 10 | Kulturpark | **done** (model 0b3943b, placement 98cb919, plaza trim a0a9fff), checked: `js/landmarks/kulturpark.ts`, hulls in `js/core/landmark-sites.ts`, `Site.modelParks` keeps procedural trees/benches/props out of the park; the near-ring plaza slab is now cut by landmark hulls (general rule). Open: `check.mjs flicker --plot 2` 1.04 % high / 1.13-1.17 % low vs 1.0 % limit: a pose that a procedural tree used to hide now gets measured; only sub-pixel edge shimmer (fence rails, crane, far facades), accepted by the main session; S0005 12 box left unticked for that and for the skipped photo side-by-side. The old Yenkee spot shows the OSM basin (model has no fountain). |
| 11 | Business centre move | **done** (0afd045), checked: hlavna-south at 48.71611, 21.25159; `npm test` green; how-to for moving a plot in the ticket Comments. |
| 12 | Vercel deploy | last. `vercel` CLI is not installed; the Vercel MCP needs the developer to authorise it via `/mcp`. |
| 13 | Varied weather | ready. Developer rule: floors 0-9 always clear, then it gets worse at random; harder plot = more bad weather. |
| 14 | Christmas Kosice | ready, **only at the very end if time is left** |
| 15 | Own soundtrack per plot | ready (CC0 first, credit everything) |
| 16 | Fallen blocks and settling after collapse | **done** (4448940) |
| 17 | One car fleet after Slovak cars | **done** (models 1a22d34, code 572a00d, snap LOD fix 80b85ef), checked: 7 bodies (`js/cars.ts`, `js/core/car-mix.ts`), box car and KayKit cars gone. Open: brake lights always lit; Low draws all 7 bodies as LOD1. |
| 18 | Terasa by the Magistrat (Trade Center SIEMENS, police, Magistrat, Galeria) | **done** (models 0fea522 `scripts/blender/civic.py`, code 6dd8e86), checked by the main session: Terasa at 48.71489, 21.23433 (lawn north of the Magistrat, its left); no lot sees all four landmarks in one camera, so the plot turns its cameras (`camYaw: -50`): camera 0 east to Trade Center/police/Galeria, camera 1 to the Magistrat. Extract rebuilt (Trieda SNP, tram rails, car parks, bus lines). Fixed later: POLICIA twice (cea32ea, police.glb), Trade Center hidden at floor 0 (camYaw -70 in 03). Open: flights (05) should pass the civic landmarks. |

Suggested order (state 2026-12-08 evening, HEAD after 6ca085c, `npm test` 284/284, `check.mjs all` PASS high and low, audit 0 on all plots): 07 tutorial → 08 story → 13 weather → 15 soundtrack → 14 Christmas (if time) → 12 deploy (ask the developer first).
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

## Morning run 2026-12-09 (07:05-08:15)
Developer: flight speed stays. Done and checked by the main session (screenshots looked at, `npm test` 344, `check.mjs all` PASS, audit 0 on all plots):
| # | Result |
|---|---|
| 25 | Terasa moved to the red-circle lawn (48.71309/21.23482), camYaw -95; cam 0 shows Galeria, Trade Center SIEMENS, police. Magistrat in no game camera (bearing 321), visible via free camera and menu shot. b998bab |
| 30 | Free camera: eye button / F, WASD+QE, touch; pauses the run exactly. e8f5326 |
| 26 | Aupark + Namestie osloboditelov memorial GLBs (not wired; hulls/origins in the ticket Comments). 50543b9 |
| 28 | Themed tower sets per plot + gold floors (`tower-<theme>.glb`, not wired; wiring notes in Comments; gold looks muted, tune in 29). 69faec7 |
| 33 | Cathedral 705 m2, Kulturpark 650 m2 sites; walkers follow kerbs/decks (`walk-height.ts`). Juzna still 468 m2 (fix in 27). 39d6315 |
Next: 27 (Juzna move, wire 26 models, site >= 600 m2), 29 (wire 28 sets), 31, 32, then 07, 08, 13, 15, 14, 12 (ask before deploy). `tests/browser/plot-run.mjs` has stale upper-case regexes (/COUNTED/, /RESIDENTS/) - small fix.
Still open for the developer: cheap short shadow on Low? traffic queues > 20 s OK?

## Evening run 2026-12-09 (Round 3: traffic as in real life)
Developer asked: no mid-street U-turns, cars and trams as small AIs that obey lights and take turns, pedestrians cross at zebras and board buses/trams, level roads everywhere, tram stops beside (not on) the track, the site never on a road. Plan section "Round 3", tickets 34-38. Checked by the main session: `npm test` 367 green, `check.mjs all` PASS (60 fps, 715 draw calls), frame strip looked at.
| # | Result |
|---|---|
| 38 | Level roads: even widths, junction fills (rounded corners, tapers, mitres, fork islands), edge lines, ribbon mitre fix, platforms beside tracks, footways cut off asphalt. Geometry audit 0 on all 5 plots. c01c3ff |
| 34 | Vehicle agents (follow, brake, wait, cross, dwell), signals 30/12/2 s with trams first, priority, clear junction box, no U-turns, unseen edge exit/entry; open tram lines never reverse or teleport in view; Kulturpark cap 30 (`TRAFFIC_CAP`). 5-min soak before -> after: High U-turns 215/119/59/78/0 -> 0, red runs 3/15/10/8/5 -> 0, overlaps 37/0/0/22/0 -> 0; Low all 0. Strip `shots/34/strip.png` (local). cd1f31a |
Open from 34 (do first next session, small builder task):
- High Kulturpark soak is flaky: 2 of 6 runs had jam chains on r1/r11/r108 near (105,7). Add a signal or yield there (preferred over a lower cap), then re-run `tests/browser/s6-34-traffic-soak.mjs` until 0 three times in a row.
- hlavna-south and cathedral have no trams (their lines end within 240 m of the tower). Fine for now; revisit in 37 if boarding needs them.
- A vehicle stuck > 38 s and > 190 m from the camera is recycled out of sight (never in view). Jam threshold 45 s.
Next: Kulturpark fix, then 35 (visible lights), 36 (pedestrians cross), 37 (stops and boarding, plus the Hlavna tram-bed patches), then 27, 29, 31, 32 (incl. Kulturpark railing, modeler), then 07, 08, 13, 15, 14, 12 (ask before deploy).

## Night run 2026-12-09/10 (Round 4, scheduled hourly at :23)
| # | Result |
|---|---|
| 44 (models) | `kulturpark-square.glb` (tie canopy 20 pillars, ~9000 ties, LOD0/1/2; pyramid seats, pallets) and `kulturpark-halls.glb` (Kulturpark hall, mirror pavilion, LitPark). Previews looked at: canopy matches the developer's photo. Not wired; positions in the 44 Comments; the canopy covers the current tower site, so 44 moves the site. 082d94b |
| 41 (note) | No modelling needed: roofs are built in `js/near-ring.ts`; centre roofs are flat because the pitched rule rejects L-shaped and courtyard footprints (41 Comments). |
| 44 | Kulturpark wired (canopy, halls, kids on the court, railing gone, site moved to east lawn 48.713903/21.257332, 900 m2, camYaw 170). Street level and court look good. Round 2 sent back 02:20 CET: canopy invisible from above, noisy square paving, empty lawns (satellite is wooded), no east parking, cam0 shows the canopy too small. 886a7ae, test fix 86e6c14 |
| 43 | Cyclists hold the handlebars (two-bone arms, `js/core/rider-pose.ts`, grips on the bar). Checked: `npm test` 396, check PASS, three-quarter shot looked at. 3d1b755 |
| 41 | Red tiled hip roofs on old-town houses incl. L, U and courtyard footprints (`js/core/roof-wings.ts`); cathedral plot reads mostly red from the air like the satellite. Checked: `npm test` 387, check PASS, Low depth flicker 0.92-0.98 % (limit 1 %, watch it). Open: wing joints are V valleys, visible only close up. 1800d1e |
| 40 | Hlavna cross-section on the cathedral plot (landmarks and fountain in the middle, old unused tracks, bike lane, pedestrian area); walkers never on bike lanes (`walker-on-bikelane` audit 0 on all plots). hlavna-south is Zizkova, no Hlavna there. Checked: `npm test` 379, check PASS, shots looked at. 0a7b652 |
| 39 | Kulturpark jams fixed (connector mouth rule `SAME_MOUTH` 14 m, linked T signals `LINKED_M` 10 m, bent-lane red-run fix, no car spawn inside a tram). Kulturpark High/Low 0 three runs in a row. Checked: `npm test` 367, `check.mjs all` PASS 60 fps. 11d997d |
New: 46 (cathedral jam near (155, -15) after plots 0-3 in one page; soak not reproducible). Queued after 45.
44 round 2 (2e03e3d, 03:40 CET): canopy tie roof visible from above, clean square paving, ~200 park trees, compare tool `tests/browser/s6-44-compare.mjs` (shots/44/game/compare.png), camYaw 140 + camScale 1.6. Main session checked `npm test` 405 and check PASS; compare.png and cam0.png NOT yet looked at by the main session (limit 96 %) - look first next tick. Open: canopy small in cam0 (only free 600 m2 lawn is 86 m away); ARCUS building south of Skladna missing (no OSM); `check.mjs flicker --plot 2` Low depth 1.13 % (> 1 %, predates round 2); latent T-junction jam road 12 near (-76,-106) for some camera yaws (fold into 46).
44 accepted (04:55 CET): main session looked at compare.png (layout close to the satellite: square + court N, halls, wooded park, LitPark strip W, east parking) and cam0.png (tower site with the barracks hall behind; canopy at the right edge, small). Open as listed above.
42 (a3e33c7, checked 05:15 CET): camera 0 shows the landmark on every plot - Terasa Galeria/Trade Center (yaw -95), Juzna Steel Arena (185), Kulturpark canopy + hall (140), hlavna-south Business Centre / BCK III (195), cathedral St Elisabeth + Hlavna (default). Main session looked at cathedral-start and juzna-start; `npm test` 405, check PASS. Open: crane mast crosses the cathedral at floor 20.
45 (8bd3e15, checked 06:30 CET): shop fronts with invented names, awnings, blade signs; 21 cafe terraces with seated guests; 17 alleys (darker floor, arches); about 2x walkers High, 1.5x Low. Main session looked at p4-hlavna (terrace under awnings, bike lane, theatre) and p4-h30 (red roofs, Hlavna with terraces, fountain); `npm test` 423, check PASS (766 draw calls High, Low depth flicker 0.94-1.00 %, close to the limit). Open: OSM has few real house passages; hlavna-south has no pedestrian Hlavna.
46 (6265735, checked 07:50 CET): soak reproducible (`TrafficSim.reset(seed)`, light and tram clocks reset, `--seed`, `--yaw`); vehicle state cleared on spawn (likely cause of the cathedral jam, not proven); spawn asks signals at speed 0 (red-run fix); streets that turn > 149 degrees within 36 m not driven. 12 seeds x 5 plots x High/Low all 0; Kulturpark 12 yaws all 0. Main session checked `npm test` 426, check PASS 60 fps.
35 (930f16f, checked 08:15 CET): visible car heads (pole + mast arm on High/Medium), pedestrian heads at both ends of signalled zebras, tram bar head (unit-tested only: no plot has a signalled tram crossing); all heads instanced (4 meshes), unlit lamps, lamp LOD 150 m (Low 100 m). Main session looked at the plot 0 strip: walker head green while cars wait at red, red when cars go. `npm test` 434, check PASS 762 draw calls. Open: 1-4 arms per plot have no car head (no free pole spot off the bike lane).
36 NOT done (stopped 19:45 CET): the builder claimed it (528d919) and left UNCOMMITTED work in the worktree: js/core/crossings.ts (new), js/core/placement.ts, signals.ts, traffic.ts, js/debug.ts, js/fx.ts, js/level-scene.ts, js/near-ring.ts, tests/browser/s6-34-traffic-soak.mjs, plus scratch tests/browser/tmp36.mjs and tests/core/tmp36.test.ts (delete). Its run died on a network error at about 09:40; a resume at 16:34 made no visible progress. Next session: run `npm test` on that state; continue it with a fresh builder (last step was "add zebraYield to core, change reach, then People integration") or discard it with `git restore` / delete the new files.
Night run stopped 19:45 CET: weekly limit at 90 % (guard set to keep the rest of the week for the developer); cron deleted, caffeinate stopped.
47 + 36 merged (4d455bb, 21:00 CET): developer saw no cars near the tower; cause: route liveness marked every street within 150 m `live=[false,false]` (since 34). Fix b4d6bde: free street ends >= 70 m from the tower count as the city edge. Main session checked in the game (Terasa): cars at 54-111 m, visible in the game camera; `npm test` 451. Ticket 36 merged but NOT done (Status claimed): car-walker-conflict 1-2 on plots 0-1, jams 3-9 on plots 0 and 3 (deadlocks recycled, may pop), Low soak not re-run. Next: finish 36 (junction deadlocks), then 37. Branches s/S0006-36-crossings and wip/S0006-36-crossings can be deleted.

## Parallel run 2026-12-10 evening (developer: "run tasks in parallel if you can")
Each ticket in its own worktree and branch, merged into S0006 after the main session's check.
| # | Result |
|---|---|
| 32 | Review done (b4c04f9, md only). Confirmed: canopy small in cam0, Kulturpark roof colours wrong (ARCUS is in OSM but a flat grey slab; barracks grey not tan; halls near black), sparse Business centre traffic, no tram on Zizkova. Railing near (25,-16) is gone. New tickets 48 (cam0 shows canopy), 49 (roofs and colours), 50 (street edges, parked cars, trees), 51 (Business centre traffic + Zizkova tram; after 36). Small fixes listed in 32 Comments. Main session looked at compare.png and cam0. |
| 15 | Own CC0 track per plot from OpenGameArt (developer approved downloads): terasa, juzna, kulturpark, hlavna-south, cathedral, finale; bpm/root measured (`scripts/blender/audio_analyse.py`), crossfade on flight, finale on a won cathedral run; kosice.mp3 (CC-BY, 7.4 MB) removed. `Music.finale(on)` for ticket 08 credits. Main session checked files, credits, `npm test` 453. Not listened to by ear yet (loop seams, bpm octave). 9f18268 |
| 13 | Seeded weighted weather draw (`js/core/weather.ts`, `WEATHER_PROFILES`), partly cloudy/overcast/drizzle/fog/rain/snow/storm visuals (`js/weather-look.ts`, must stay the first game import), fewer walkers in bad weather, picker `?wxpick` / `__weather.set()`, worst weather on the result screen, `Music.setStorm` wired. Sent back once (orange fog wash, sun glare in puddles, partly cloudy = clear, HUD chip); fixed, main session looked at m0 and m-rs. Low 60 fps in rain/snow/storm. Open: fog is global (no Hornad layer), pitched roofs whiten only partly. 5789a49 |
| 36 | Builder round: walker-off-crossing and car-walker-conflict 0 everywhere (High/Low, seeds 1-3); deadlock recycles remain (plot 0 alley ring, plot 3 left-turn connectors near (-36,-62), merge near (274,64)), 1 red run + 1 overlap on plot 1 seed 2. Status claimed; a fresh builder is on the deadlocks. 3b62a3b |
After merging 15 and 13: `npm test` 468 green, `check.mjs all` PASS (60 fps, 754 draw calls, Low depth flicker 0.94 %).
Running: 36 (deadlocks, S0006 worktree), 07 (tutorial, worktree `.claude/worktrees/s0006-07`, branch s/S0006-07-tutorial).
07 (8931ba9, merged fad8424): tutorial with Foreman Fero on the first Terasa run (9 steps, pure machine `js/core/tutorial.ts`, UI `js/tutorial-ui.ts`, flag `skyline_tutorial_v1`, Replay in Settings, off under webdriver unless `?tutorial=1`). Main session checked `npm test` 482 on its branch and looked at desktop-1-welcome and phone-6-wind. Open: no lip-sync, Terasa only.
Night run set up 22:40 CET (developer: "do not stop, work all night"): hourly cron at :23, caffeinate 10 h. Pause new starts at 5-hour >= 88 %, stop at weekly >= 90 %.
Night run 2026-12-10/11 (stopped 07:50 CET, weekly limit 91 %; cron deleted, caffeinate stopped). Both builders hit the 5-hour limit twice and were resumed.
| # | Result |
|---|---|
| 36 | Still claimed. c4393a1, 966cd3f, 6597ebd: general junction rules with tests in tests/core/fork-wait.test.ts (angled body probe, exit picked before the junction, waiting place clear of crossed lanes, occupied crossing stretch, rings broken by the vehicle that may go, strict spawn near signalled zebras). Soak 300 s seeds 1-3: jams/overlaps/red/uturns/walker-off 0 everywhere; deadlock recycles High 4/1/0/0/0, 7/0/0/0/0, 6/2/0/1/0 (+1 car-walker-conflict plot 1 seed 3, before the strict spawn rule), Low 1/0/0/0/0, 0, 0/0/1/0/0. Builder: npm test 487, check.mjs High PASS. Open: plot 0 sharp fork near (270..282, 63) (mark that exit undriveable before the liveness pass in junctions.ts ~147, or a signal), plot 0 alley ring near (-190,-150), re-run seed 3 plot 1. Shots shots/36/signal-*, zebra-* (local). |
| 08 | Paused on branch s/S0006-08-story (worktree .claude/worktrees/s0006-08, NOT merged): pure core js/core/story.ts + js/core/finale-path.ts (12 tests), all lines and credits in S.story, STORY numbers, seen list `skyline_story_v1`. No UI yet; exact next steps in the 08 Comments. Status claimed. d394aaa, 71e3b78, fbc4122 |
Next session: finish 36 (the plot 0 fork and ring), then 08 UI and finale (merge its branch after), then 37, 48, 49, 50, 51, 27, 29, 31. Side worktrees s0006-07/13/15/32 are merged and can be removed with their branches.
Main session 07:50: `npm test` 487 green, but it took 941 s (tests 4800 s CPU) instead of ~50 s: a slow test arrived with 36, find and fix it first next session.
Main session 07:50: `check.mjs all` PASS (60 fps, 752 draw calls, no console errors).
Correction 10:37: `npm test` 491 green in 52 s on S0006 after merging 53; the 941 s run at 07:50 was machine load (agents and check.mjs running), not a slow test.
53 (models 4eb4c8d, wiring 30359c0, merged c569b3c): winter trees in snow (bare, snowy spruce, festive spruce with lights within 80 m of the site; `js/core/winter-trees.ts`, `WINTER_TREES`, lazy GLB, `_lod` beyond 150 m and on Low). Main session looked at the model previews and the Terasa snow and night shots. Open: festive trees only by distance to the site (no square list), far-ring trees stay green, draw calls in snow not measured.
52 (foreman dialogue: big Fero model, typing text with blips, right-panel tutorial steps) running in worktree s0006-52. Wind question asked to the developer: the HUD m/s is a game value (Clear Easy ~0.6) and the crane swing comes from the pendulum (floor and difficulty), wind only shifts the hook 0.12 m per m/s; options: 1) realistic m/s + visible hook drift, 2) bars instead of m/s.
52 (2d21e08, merged 4f260c1, config conflict with 53 resolved by keeping both blocks): big live Fero at the lower left right of the wind panel (desktop) / above it (phone), text panel to his right, typewriter 48 cps with procedural voice blips (`Sfx.blip`), 13 tutorial steps incl. Stability, Slow-mo, Anchor, Next block; reusable `js/dialogue-ui.ts` for ticket 08. Sent back once (Fero covered the wind panel). Main session looked at desktop/phone 1, 6, 9; after merge `npm test` 497 green, `check.mjs all` PASS (60 fps, 752 draw calls).
Note: `tests/browser/s6-07-tutorial.mjs` on 8005 failed once ("Fero stands beside or above the wind panel") and passed on the re-run: the position check is flaky (probably measured before the layout settles); make it wait for the figure layout.
54 (178546d, 21ed212): hook and cable lean downwind (`windLean` 1.6 m, knee 4, tanh cap, /mass), HUD m/s = game wind x 3.5 (Clear Easy ~2, Normal storm ~25), tutorial wind line explains swing vs drift. Bot completion not worse (Hard a bit easier: good plot 3 .73 -> 1.00; tune `windLeanKnee`/`windLean` if needed). Main session looked at storm-1 (cable clearly leaning), `npm test` 501 green. Open: Beaufort words skipped.
Session end 2026-12-11 13:10 CET: weekly limit 95 % (resets 2026-12-13 05:00). Next main session: read work/PROMPT-next-main-session.md (rewritten with the new queue: 36 -> 08 -> 37 -> 48-51 -> 27, 29, 31).
Session 2026-12-11 17:45 CET (Antigravity): S0006 checks green (npm test 501 in 43 s, check.mjs all PASS 60 fps, 757 draw calls). Status lines of 07 and 54 set to done. Developer on 52-54: "Fero fine in principle"; wants an entrance/exit animation, emotions and pointing at the explained UI element; everything else fine for now. New ticket 55, building in worktree .claude/worktrees/s0006-55 (branch s/S0006-55-fero-acting, port 8013). Ticket 08 builds its UI on the 55 dialogue API, so 08 goes after 55 is merged.
Wave 1 2026-12-11 (56, 55, 36 checked and merged into S0006):
- 56 (30ff1d7, 7b938e9, tuned d8bd6b7): Developer reported Easy and tutorial swing felt too strong. Added `TUTORIAL.ease` (`swingAmp 0.58, swingSpeed 0.56, wind 0.22, sway 0.28, slide 0.40`) + `Run.setTutorialEase` (defers `false` until next `spawn()` so hanging blocks never phase-jump), tuned Easy (`swingAmp 0.66, swingSpeed 0.64, wind 0.38, sway 0.38, slide 0.45, perfect 0.13, good 0.30`) and Hard (`1.25/1.22/1.50/1.08/1.42, 0.058/0.19`). Verified `tests/core/difficulty-balance.test.ts` and `tests/core/balance.test.ts`.
- 55 (6ce535c..561eaee, merged f6727ea): Fero walk-in/walk-out (`enter`, `skipEnter`, `exit(fast)`), new Blender clips (`walk`, `think`, `thumbsup`, `worried`, `surprised`), face mood blending + blinking + blip lip sync (`js/core/foreman-pose.ts`), tutorial reactions (`worried` on risky, `facepalm` on life lost, `thumbsup`/`cheer` on perfect), and world-anchored pointing IK (<= 0.25 deg desktop, <= 0.11 deg phone across all targets; fixed flaky wind-panel layout check in `s6-07-tutorial.mjs`). Main session inspected `shots/55/` and Blender EEVEE `clips_sheet.png`; `check.mjs all` PASS (60 fps, 757 draw calls), `s6-07-tutorial.mjs` PASS desktop & phone.
- 36 (44b77e3, merged a40a767): Fixed plot 0 deadlocks (acute fork < 1.6 m from opposing lane, car edge-reachability liveness, wait-mark skip opposite lane, `Route.merges`, stopped-on-connector guard, 12-hop `chainWaits`, continuous `walkerWants` step-off band). Verified on `:8005`: `npm test` 522/522 (48 files), `check.mjs all` PASS (60 fps, 757 draw calls, Low flicker 0.95%), `s6-34-traffic-soak.mjs --seed 1`: all traffic/crossing/deadlock counters 0 across all 5 plots High & Low (Low plot 1 flags `sparse` only from pre-existing `tram-in-view-samples 0` with `trams=1` outside `camYaw 185`). Shots in `shots/36/` (`signal-03/06`, `zebra-03/06`) looked at.
Next: Wave 2 in parallel — ticket 08 (story UI & finale on `s/S0006-08-story`, using `dialogue-ui.ts` from 55) and ticket 37 (stops beside track, boarding & alighting + Hlavna tram-bed patches in `s0006-37`).
- 08 (964253c, merged e3f9283): Story UI and cathedral sunset finale (`js/core/story.ts`, `js/core/finale-path.ts`, `js/story-ui.ts`, `STORY`, `S.story`, `#story` live 3D Fero start dialogue, `#introSub` flight subtitles, `#plotStory` end reaction card, Settings `#btnStory` Replay, sunset rooftop terrace with `foreman.glb` + 3 dressed crew figures, `Music.finale(true/false)`, scrolling credits with all 3 CC-BY 4.0 lines). Main session inspected `shots/08/` (desktop & phone across flight, start, end, finale); verified on `:8005`: `npm test` 535/535 (49 files), `check.mjs all` PASS (60 fps, 768 draw calls, Low flicker 0.93%), `s6-08-story.mjs` PASS (`finale frame p50/p90 16.7 ms`). Next in Slot 2: ticket 29 (`s0006-29`, `:8018`).
- 29 (cde2355): Wired all 5 Kosice plot themed tower kits (`tower-terasa/juzna/kulturpark/business/oldtown.glb`) + gold blocks + `_lod1` across `manifest.json`, `js/core/tower-kits.ts`, `js/entities.ts`, `js/world.ts`, `js/level-scene.ts`, `js/game.ts`, and `js/district-towers.ts` (Kulturpark brick diffuse+normal maps, warm glowing gold glass `kit_warmglass`, tuned `kit_gold` with HDRI `envScale 3.2`, Endless/other cities on default). Main session inspected `shots/29/` across all 5 plots + gold + endless; verified on `:8005`: `npm test` 539/539 (50 files), `check.mjs all` PASS High (60 fps, 765 draw calls, depth flicker 0.94%) and Low (60 fps, 190 draw calls, depth flicker 1.00%). Next in Slot 2: ticket 57 (`s0006-57`, `:8025`).
- 57 (af1f524): Custom mode replacing Endless on `#sNew` (`js/core/custom.ts`, `js/core/weather.ts` single-segment lock, `skyline_custom_v1` in `js/settings.ts`, `Game.startCustom` in `js/game.ts`, responsive desktop/phone UI): pick any of 5 Kosice plots or Newtown, `Auto` or 8 fixed weathers, target `12/16/20/30/50/∞`, and Difficulty. Preserves `game.start('endless', ...)` compatibility, uses real plot extract + themed tower kits + music without mutating district progress or triggering tutorial/story. Main session inspected `shots/57/`; verified on `:8005`: `npm test` 548/548 (51 files), `check.mjs all` PASS (60 fps), `s6-57-custom.mjs` PASS desktop & phone. Slot 2 clear!
- 37 (93254cb): Bus & tram stops moved beside tracks/kerbs across all 5 plots (`auditPlatforms`/`auditBusStops`/`auditStops` in `js/core/geometry-audit.ts`, `PLATFORM_SPECS`/`stopBays` in `js/core/placement.ts`), animated doors + platform-aligned stops (`js/trams.ts`, `js/buses.ts`, `js/world.ts`), alighting-before-boarding sidewalk/crossing paths (`js/core/stop-life.ts`, `js/stop-life.ts`), Hlavna turnout `bedFills` (`plot 0=138, 1=520, 3=321`) & Terasa `medianFills`. Main session inspected `shots/37/` (before/after stops, Hlavna/Terasa patches, boarding/alighting strips); verified on `:8005`: `npm test` 552/552 (51 files), `check.mjs all` PASS High (60 fps, depth flicker 0.94%) & Low (60 fps, depth flicker 1.00%), `s6-34-traffic-soak.mjs --seed 1` PASS across all 5 plots High & Low (0 on all traffic/crossing/deadlock counters, `sparse` 0). Next in Slot 1: ticket 48 (`s0006-48`, `:8019`).
- 48 (0d91063): Kulturpark tower site moved 5 m W / 33 m N (`48.714199 / 21.257264`, city `-21.00 / 757.09`, 900 m2, 10 m clear of squares, `camYaw 120`, `camScale 1.45`; rebuilt `kulturpark.json`). Main session inspected `shots/48/floor0.png`, `floor10.png`, `floor20.png`: canopy reads clearly at 324 px (25.3% width) on floor 0, 316 px on floor 10, 283 px on floor 20. Verified on `:8005`: `npm test` 552/552, `check.mjs all` High PASS (0 findings, 60 fps, depth flicker 0.93%), Low 0 findings / 60 fps (pre-existing plot 4 cathedral `depth low` hovered 0.97–1.01%). Deferred to 51: pre-existing `crossings.ts` `BODY_MARGIN` mutual wait at unsignalled zebras and `s6-34-traffic-soak.mjs` `tramView` sparse check on edge-only tracks (`z=-235`). Next in Slot 1: ticket 49 (`s0006-49`, `:8020`).
- 49 (007f584): Kulturpark roofs and colours matched to satellite (`wingsFromBoxes` in `js/core/roof-wings.ts`, `KULTURPARK_ROOFS` / `buildingRoofs` in `js/core/landmark-sites.ts`, vertex-tinted `flats` + `mech` boxes in `js/near-ring.ts` & `js/roof-props.ts`, slate blue-grey hall roofs in `js/landmarks/kulturpark.ts`): ARCUS has 6 stepped green standing-seam metal roofs (`#33997d`), THE GREAT has tan flat roof + mechanical boxes, Alfa barracks has warm tan flat roof + central vents, long halls + `BK_ROOF` are dark blue-grey, red roofs west of Rastislavova untouched. Main session inspected `shots/49/compare.png`, `arcus-skladna.png`, `cam0.png`; verified on `:8005`: `npm test` 554/554 (51 files), `check.mjs all` High PASS (0 findings, 60 fps, depth flicker 0.93%), Low 0 findings / 60 fps / 238 draw calls (pre-existing plot 4 `depth low` 1.00%). Next in Slot 1: ticket 50 (`s0006-50`, `:8021`).
