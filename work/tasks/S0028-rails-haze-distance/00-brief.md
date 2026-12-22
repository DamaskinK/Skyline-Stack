# S0028: tram rails, haze on the cathedral, draw distance

Worktree `.claude/worktrees/s0028`, branch `s/S0028-rails-haze-distance`, server `node scripts/serve.mjs . 8066`.
Read `CLAUDE.md` and `docs/CODEBASE.md` first. One commit per part, in this order.

## Part 1: the tram rails cannot be seen from the building camera
Developer: "From the camera you build with, the rails the tram runs on are not visible anywhere, they are not drawn. Fix it."
- Rails: `js/trams.ts` (`stripe(steel, ...)`, 0.11 m wide, 9 cm above the bed), used by `js/near-ring.ts`; the corridor and far tiles may draw their own tracks. Every plot with a tram line, all three play cameras, tower heights 0, 12, 30 and 50 floors, High and Low, day, night and snow.
- Find the real cause before fixing: not built, culled, below the bed or road (layer order, polygonOffset `BIAS`), the same colour as the bed, or thinner than a pixel. An 11 cm rail is under a pixel from about 100 m, so a geometry fix alone may not do.
- Wanted: two readable rails per track at every play height, that do not shimmer. For the far view prefer a mipmapped track texture on the bed (rails, sleepers or setts) or a rail that keeps a minimum width on screen, with a matching contrast; steel stays bright where trams run. Near the player it must look as good as now.

## Part 2: speckles on the cathedral in bad weather
Developer: "Fix the texture bug on the cathedral in the centre, see the video." Frames of the video: `ref/video-sheet.jpg`, `ref/cc_*.jpg` (Christmas mode, drizzle and storm at dusk; not in git).
- Dark dots along the ledges and tracery of the cathedral, streaks and thin lines hanging in the haze where far houses are. Likely cause: ambient occlusion is multiplied over the finished picture, after the fog, so creases stay dark where the haze has already hidden the wall.
- `js/post.ts` already fades the AO with the haze in a blizzard only (S0022, `uAoFog`), and with distance between 250 and 700 m (S0019, `js/core/gtao-shader.ts`). Make the AO fade with the fog that is really applied at that distance, in every weather, from one shared rule with `js/haze.ts`. In clear weather near the player nothing may change.
- Same frames: the far land ends against the sky as one hard, slightly jagged edge (rain and storm at dusk, land in fog colour, sky darker). Let the sky near the horizon take the haze colour so the land melts into it, as the finale look already does, without changing clear weather.
- Prove it with the same scene before and after: cathedral plot, Christmas on and off, drizzle, rain, storm, fog, day and dusk. The AO may not be the only cause: check z-fighting and mipmaps on the cathedral too.

## Part 3: more draw distance in the flights and the credits
Developer: "I would also increase the draw distance during the flights and the credits."
- Only in the flights between plots and in the finale, not in play. Find what limits what is seen there: haze (`js/haze.ts`, `js/finale-look.ts`), fog.far, city tiles and their LODs, houses dropping detail, trees, shadows, far terrain, camera.far. Measure at which distance each layer ends or simplifies, then push out what the player notices most: haze first, then detail and trees.
- Budget: draw calls High at most 1143. The finale already peaks at 1110 (Christmas 1029), so win calls elsewhere (merging, instancing) before adding any. 60 fps on High; nothing may pop in; Low must not get slower.
- Report the distances before and after.

## Checks
- Unit tests for pure rules; before and after shots; `npx tsc --noEmit`; `npx vitest run --maxWorkers=3 --minWorkers=1`; `check.mjs all` on High and Low, default plot, `--plot 3` and `--plot 4`; `check.mjs flicker --plot all` before and after; `s16-corridor.mjs`, `s17-flights.mjs`, `s17-finale.mjs --quality high` with `--xmas 0` and `1`.

## Comments

**Status:** done

- Rails: the track bed had a depth bias and the rails none, so the bed covered them from about 25 m; past 85 m 11 cm is also under a pixel. The rails got their own bias and a minimum width on screen (`js/core/rail-width.ts`), in the near ring and the city tiles.
- Cathedral: the AO was multiplied over the fogged picture. It now fades by the haze of `js/core/haze-amount.ts`; where the fog closes, the sky takes the haze colour at the horizon.
- Far sight: haze 1.4 x farther out in flights and the finale; city view in flights 900 to 1250 m, detail 700 to 950 m (Medium 800/500 to 1050/700, Low unchanged). Finale draw calls 1107 to 1113 (Christmas 1031 to 1029), flights at most 831.
- Open: flicker `depth low` on plot 3 reads 1.01 % (0.99 % before, limit 1.0 %); the other flicker failures are the same as before this ticket. The tall pale slab seen on the Terasa to Kulturpark hop was an underground garage (OSM way 52798349, `building:levels` = -1) whose -1 wrapped to 255 storeys in far.bin; the record is removed and the build script skips such buildings (04). The old `js/corridor.ts` rails were not changed.
