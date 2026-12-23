# Codebase guide: Skyline Stack

A map of the code for presenting it to a teacher. Plain English, short sentences.

How this guide was made: it was written by reading the code after S0009 and brought up to date with the code after S0030
(ticket S0031). Where something was not checked, the text says "not verified".
Names in `code style` are real file, function or class names.

## Contents

1. The game in 5 lines, and the commands
2. Folder map
3. Architecture
4. File table (every `.ts` file in `js/`)
5. Key flows step by step
6. Data and assets
7. Tests
8. Work process and the task list
9. Ten likely teacher questions

---

## 1. The game in 5 lines, and the commands

1. Skyline Stack is a tower-stacking game in the browser. A crane swings a floor block; you drop it on the tower.
2. Wind, weather and tower sway make each floor harder. A tower that leans too far falls.
3. The game is set in real Kosice (Slovakia). Streets and buildings come from OpenStreetMap data.
4. Kosice has five plots (build sites) with a story told by Foreman Fero. After the story a second campaign, Christmas Kosice, opens.
   A fictional city, Newtown, is a bonus.
5. It is a university project, not for sale. Code is TypeScript with Three.js r160, bundled with esbuild.

### Commands (from `package.json`)

| Command | What it really runs | Use |
| --- | --- | --- |
| `npm install` | installs dev tools | once |
| `npm run serve` | `node scripts/serve.mjs . 8000` | dev server at http://localhost:8000 |
| `npm run build` | `node build.mjs` | bundle into `dist/` |
| `npm run preview` | `node scripts/serve.mjs dist 8001` | serve `dist/` at http://localhost:8001 |
| `npm run typecheck` | `tsc --noEmit` | type check only |
| `npm test` | `tsc --noEmit && vitest run` | type check, then unit tests |
| `npm run check` | `node tests/browser/check.mjs` | browser checks (needs the game served) |
| `npm run docs` | `node scripts/docs-listings.mjs && node scripts/build-docs.mjs` | refresh the listings and build the three course documents, `.docx` and `.pdf` (Word for Mac fills the contents and saves the PDF); the texts are in `scripts/docs/` |
| `npm run deploy` | `node scripts/deploy.mjs` | build and upload `dist/` to Vercel |

Notes:

- The game needs a web server. `file://` does not work (ES modules, asset loading).
- The dev server (`scripts/serve.mjs`) compiles `.ts` files on the fly with esbuild. It sends no-cache headers.
- `build.mjs` bundles `js/main.ts` into one minified `dist/game.js`, copies `css/style.css`, `assets/`,
  `vendor/draco/` and `CREDITS.md`, and rewrites `index.html` (removes the import map, points to `game.js`).
- Dev tools in `package.json`: typescript, vitest, esbuild, playwright, `@types/three`.
- Three.js is not an npm dependency. It is vendored in `vendor/three.module.js` (r160).

The perfect windows and all other balance numbers are in `js/config.ts` (`DIFFICULTY`): Easy 0.13, Normal 0.08, Hard 0.058 of the block width.

---

## 2. Folder map

| Folder or file | Purpose |
| --- | --- |
| `index.html` | One page. Holds the HUD and all menu screens (`sTitle`, `sNew`, `sMap`, `sSettings`, `sScores`, `sHelp`, `sIntro`, `sLoading`, `sPause`, `sPlot`, `sOver`). Also the boot loader and plot loader. |
| `css/style.css` | All styling of the page. |
| `js/` | All game code, TypeScript. Entry point is `js/main.ts`. Imports keep `.js` endings; the tools map them to `.ts`. |
| `js/core/` | The pure, deterministic core. No Three.js, no DOM, no audio. Unit-tested with Vitest. |
| `js/landmarks/` | One module per city (Kosice, Newtown) and one per group of Kosice buildings; they place the GLB models of the landmarks. |
| `js/people/` | The low-poly walking figure and clothing styles. |
| `assets/` | Everything loaded at run time: `levels/<city>/` (GLB models, OSM data, heightmaps), `models/` (shared GLBs), `audio/`, `textures/`, `kits/` (KayKit props), `ui/`. About 80 MB in total. |
| `vendor/` | Three.js r160, its addons (`addons/`: loaders, post-processing, shaders), and the Draco decoder (`draco/`). |
| `scripts/` | Node scripts that build data files: OSM extracts, heightmap, far city, land cover, river, the city tiles and street patches, menu picture. Also the dev server, the addon copier, the deploy and the course documentation (`docs-*.mjs`, `build-docs.mjs`). |
| `scripts/blender/` | Python scripts that build 3D models in headless Blender (ADR 0003). One script per model plus shared `lib.py` and `pipeline.py`. |
| `tests/core/` | Vitest unit tests of the core (88 test files, plus `helpers.ts`). |
| `tests/browser/` | Playwright scripts that drive the real game in Chrome: checks, soaks, screenshot tools. Output goes to `tests/browser/out*` (git-ignored). |
| `docs/` | `BRIEF.md` (goals and every decision), `adr/` (hard decisions), `agents/model-routing.md`, `research/music-and-sfx.md`, and `dokumentacia/`: the Slovak course documentation (Word and PDF; its texts, pictures and diagrams are in `scripts/docs/`). |
| `work/` | Process files: `plans/` (specs), `tasks/<ID>-<topic>/NN-*.md` (tickets), plus `STATUS.md`, `HANDOFF*.md`, `instructions/`. |
| `.claude/` | Agent definitions (`agents/skyline-*.md`) and `launch.json`. Tooling for the AI helpers, not part of the game. |
| `dist/` | Build output of `npm run build`. Git-ignored. Can be put on any static host. |
| `build.mjs`, `vitest.config.mjs`, `tsconfig.json` | Build, test and type settings. `tsconfig.json` is `strict: true`. |
| `CLAUDE.md`, `GLOSSARY.md`, `CREDITS.md`, `README.md` | Project rules, vocabulary, licence list, readme. |

---

## 3. Architecture

### 3.1 The big idea: a pure core and a skin

```
            +-------------------------------+
  input --> |  Game (js/game.ts)            |  adapter: turns events into
  (keys,    |   owns one Run                |  meshes, particles, sound, UI
  taps)     +---------------+---------------+
                            | step(dt) / events
                            v
            +-------------------------------+
            |  Run (js/core/run.ts)         |  rules, score, lives, weather,
            |   Tower (js/physics.ts)       |  wind, crane, stability
            +-------------------------------+
              pure data in, pure data out
```

- The core is code that has no idea about screens. It takes numbers in and gives numbers and events out.
  The same input gives the same result.
- I checked it: no file in `js/core/` imports `three`. No file uses `Math.random`. The only DOM word in
  `js/core/` is in a comment of `tutorial.ts`.
- The core also uses a few files that live in `js/` but are equally pure: `config.ts`, `types.ts`,
  `physics.ts`, `building-types.ts` and `levels.ts` (none of them imports Three.js).
  Note: `physics.ts` (the tower, wind and crane maths) is NOT in `js/core/`, but `core/run.ts` imports it.
- Everything else (`world.ts`, `ui.ts`, `fx.ts`, `audio.ts`, ...) is the "skin": it draws, plays and shows.
- Why it matters: unit tests run in Node in seconds, and a balance bot can play thousands of runs.

The rule of one-way knowledge: skin imports core; core never imports skin
(one small exception: `core/custom.ts` imports `levels.ts`, which is plain data).

### 3.2 How one frame runs

The frame loop is `frame()` in `js/main.ts`. It runs on `requestAnimationFrame`.

1. `rdt` = real time since the last frame, capped at 0.1 s.
2. If the game state is `play` or `over` and not paused, the physics is advanced in **fixed steps**:
   - `acc += rdt * timeScale` (slow-mo makes `timeScale` 0.4 via `Run.timeScale`).
   - `while (acc >= CFG.DT && steps < 24)` call `game.step(CFG.DT)`. `CFG.DT = 1/120` s, so 120 Hz.
   - If 24 steps were not enough, the leftover time is dropped (no spiral of death).
3. `game.step(dt)` = `Run.step(dt)`, then every event from `run.drain()` goes to `Game.handle(ev)`, then `stepDebris(dt)`.
4. Then `render(rdt)` runs once per frame (not fixed):
   1. `menuWorld.update` (live menu camera cycle), `game.syncTower` (copy sway and slide onto the meshes).
   2. Hide the built tower during flights (`hideBuilt`), choose the weather to show (`shownWeather`).
   3. Pose the hanging block and the crane (`updateCrane`, `updateMarker`).
   4. Choose the camera: flight (`game.intro`), finale (`game.finale`), live menu, or the gameplay camera that follows the tower top.
   5. Free camera on top (`FreeCam.update`, `FreeCam.apply`), then the near plane by the camera's height (`nearPlane`) and the city tiles
      in sight (`CityTiles.update`).
   6. `updateWorld(...)` in `world.ts`: sky colours, sun, fog, clouds, then `traffic.update(dt)` (cars, buses, trams, signals).
   7. Lightning bolt, weather look (`updateLook`), music storm mix, lightning over the city (`updateLightning`), `updateAir` (rain, mist, sand, leaves, cloud shadows), `updateSnowfall` (snow).
   8. Weakest floor blinks red when stability is low. Vignette.
   9. `FX.update`, `People.update`, `Trams.update`, `StopLife.update`, `SiteLife.update` (life of the city).
   10. `Sfx.weather` (the sound of the weather), `Sfx.blizzard`, `Music.update`.
   11. `renderFrame()` (post-processing chain, `js/post.ts`), then `Stills.grab` and `game.ui.update`.

Two more fixed clocks live inside the world:

| Clock | Step | Where |
| --- | --- | --- |
| Tower physics | 1/120 s (`CFG.DT`) | `main.ts` loop, `Run.step` |
| Road traffic, signals, walkers on zebras | 1/30 s (`STEP` in `js/core/road-traffic.ts`), at most 6 steps per frame | `RoadTraffic.advance`, called from `traffic.update` in `world.ts` |

Both are fixed, so the result does not depend on the frame rate.

### 3.3 How a level (plot) loads

Words: a "level" is a city; a "plot" is one build site of a city (see `GLOSSARY.md`). Kosice has five plots.

At the start of the page:

1. `index.html` shows the boot loader (`#boot`) with a progress bar and hints (`S.bootHints`).
2. `main.ts` calls `menuWorld.boot(game, setP)` (`js/menu-world.ts`). It loads the first menu plot with
   `game.loadPlot('kosice', ...)`, compiles the shaders, draws a few frames, then fades the loader out.
3. If the live 3D menu cannot be built, a pixel picture (`assets/ui/menu-kosice.png`) is the fallback (`body.menu-bg`).
4. Behind the menu the plots of Kosice take turns (`MENU_ORDER`, camera paths from `core/menu-path.ts` and `core/menu-shots.ts`).
   A swap is: fade to black (0.6 s), build, compile shaders, draw 3 frames, fade in. So nothing pops in.

When the player presses Play on a plot, `startGame()` in `js/ui.ts` does:

1. `menuWorld.hold(true)` stops the menu cycling. `menuWorld.takeScene(...)` reuses the scene if the menu already built that plot.
2. Shows the plot loader (`plotLoaderOn`), for story plots only: plot name, goal in floors, a blurred still of the plot in the season
   about to load (`js/plot-stills.ts`; a plot not seen yet in this season has a shipped picture in `assets/ui/stills`; if that fails the plain card, in the Christmas season the drawn `loader-xmas.svg`), progress bar, hint.
   A custom run loads behind a plain fade and starts without a flight.
3. `Game.loadPlot(cityId, plotId, onProgress, beforeApply)`:
   - `loadLevelAssets(cityId)` from `js/assets.ts` reads `assets/levels/<city>/manifest.json` and loads the files (GLB, HDRI, binary data).
   - `loadPlotExtract(cityId, plotId)` loads `assets/levels/kosice/plots/<plotId>.json` (the OSM map of the plot). Newtown has none (procedural).
   - `applyLevelAssets(...)` in `js/level-scene.ts` builds the scene (see below).
   - `showDistrictTowers(...)` draws the finished towers of other plots. `traffic.warmUp()` runs the traffic before the first frame.
4. `menuWorld.warm()` compiles shaders and uploads textures, so nothing is built during the flight.
5. `runIntro()` builds the cinematic flight (`buildFlight` in `core/flight-path.ts`) and builds the city tiles it can see
   (`CityTiles.need`, then `CityTiles.ensure`, `js/city-tiles.ts`), still behind the loader.
   The camera flies along the real street route (`core/flight-data.ts`), passing points of interest. Space, Enter, Esc or a click skips it.
6. `game.startPlot(...)` creates the `Run` and the foundation. `ui.showHud()` shows the HUD and starts the story and tutorial.

What `applyLevelAssets` (`js/level-scene.ts`) adds to the scene, in order:

- disposes the old level group; `initFacades`, `setTowerKit`, sky HDRI as image-based light (`PMREMGenerator`);
- `buildNearRing(osm, ...)` (`js/near-ring.ts`): streets, houses, parks, water from the plot's OSM map;
- `buildMiddleFar(...)` (`js/far-ring.ts`): real terrain from the heightmap, the river, the far city, land cover;
- `buildLandmarks(id, assets)` (`js/landmarks/index.ts`): cathedral, theatre, Aupark, Galeria, Kulturpark, casino and hotel, Dargov, DUETT, Urban, ...;
- `buildConstructionSite(...)`: fence, cabins, machines round the tower; `Trams.use`, `traffic.setRoadPlan`, `Christmas.use`, birds, benches.

### 3.4 Settings and quality presets

- `js/settings.ts` keeps player settings and progress in `localStorage`. Keys: `skyline_settings_v2`,
  `skyline_progress_v3`, `skyline_district_v1`, `skyline_last_city_v1`, `skyline_story_v1` (story), tutorial and custom keys, and separate
  Christmas keys (`js/core/xmas-campaign.ts`).
  Old `tb3d_*` keys are copied once (`migrateOldKeys`). Defaults: Normal difficulty, Medium quality.
- Quality is Low, Medium or High. The numbers are in `js/core/gfx.ts` (`PRESETS`):

| Field | Low | Medium | High |
| --- | --- | --- | --- |
| `shadowDist` (m) | 24 | 36 | 84 |
| `shadowSize` (texels) | 0 (no shadows) | 2048 | 4096 |
| `aa` (anti-aliasing) | fxaa | smaa | msaa4 (drawn by the TAA pass) |
| `scale` (render scale %) | 100 | 125 | 150 |
| `draw` (draw distance) | 12000 | 30000 | 30000 |

- `gfx()` in `settings.ts` gives the numbers in force (preset or the player's Custom values). Changing a single row switches to Custom (`setGfx`).
- `applyQuality()` in `world.ts` applies pixel ratio, shadows and far plane. `applyPostQuality()` in `post.ts` builds the pass chain
  (ambient occlusion on High, bloom on Medium and High, grade, anti-aliasing at the end). High also uses three cascaded shadow maps
  (`js/csm.ts`) and temporal anti-aliasing (`js/taa.ts`) in place of MSAA.
- Quality also changes the number of people, cars and props (`lifeCount` in `js/fx.ts`, `MAX_LIFE` per preset) and level of detail.
  I did not check every use; the exact Low numbers are in `js/fx.ts`.

### 3.5 Where the numbers and the text live

- All balance numbers: `js/config.ts`. `CFG` (block size `W 4 x H 2.8`, gravity, perfect/good/risky, sway, quake, lightning ...),
  `DIFFICULTY` (Easy, Normal, Hard), `PHASES` and `WEATHER` (all weather kinds), `WEATHER_PROFILES` (per plot),
  `BTYPES` (heavy, light, bouncy, golden), `CAM_OFFSETS`, `GROUND`, `FLIGHT`, `FREECAM`, `TUTORIAL`, `CHRISTMAS`, `STORY`,
  `PLOT_CARS`, `ROAD_TRAMS`, and more. Plot targets and star requirements are data in `js/levels.ts`.
- All UI text: `js/lang/en.ts`, `sk.ts` and `ru.ts`, one file per language. English gives the shape (`Texts`), so a missing key in another language is a type error.
  `js/strings.ts` hands out the texts of the chosen language as `S` and `UI`; `useLanguage()` swaps them and calls the `onLanguage` listeners, which write again what was
  written once. Static texts in `index.html` carry `data-t="key"` (or `data-t-aria`); `applyStrings()` fills them. Names of places, weather, blocks and buildings are
  looked up by id in `S.names`; a shown text is never compared or saved. Lettering on models of the city is not translated.

---

## 4. File table

Columns: file, what it does, main exports, who uses it ("used by" comes from a scan of the `import` lines, so it is reliable;
`t:` means a test file in `tests/core`). Lists with "..." are shortened.

Paths are relative to `js/`.

### 4.1 Game loop and state

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `main.ts` | Entry point. Makes `Game` and the UI, runs `frame()` (fixed 120 Hz steps) and `render()`, camera choice, boot loader. | (no exports; sets `window.__game` etc. for tests) | `index.html` |
| `game.ts` | Adapter between the core and the screen. Owns the `Run`, turns events into meshes, particles, sound, UI. Starts plots, custom runs, saves results. | `Game`, `buildDemo`, `clearDemo`, types `GameState`, `GameMode`, `PlotGameResult` | main, ui, menu-world, music, story-ui, freecam, tutorial-ui |
| `core/run.ts` | The rules of one run: spawn, drop, land, score, lives, weather, events, stars, end. Pure. | `Run`, `CALM_WIND` | game, music, ui, core/bot, tests |
| `physics.ts` | Wind, crane swing (`hookAt`), tower sway as a damped spring, stability rule, block flight and landing. Pure but lives outside `core/`. | `gustAt`, `windAt`, `windLean`, `hookAt`, `ratios`, `Tower` | core/run, game, tests |
| `config.ts` | All balance numbers and tables (see 3.5). | `CFG`, `DIFFICULTY`, `PHASES`, `WEATHER`, `WEATHER_PROFILES`, `BTYPES`, `CHRISTMAS`, `STORY`, `phaseAt`, `specialFor`, `camOffset`, `gameFrame` ... | almost everything |
| `types.ts` | Shared types of the core and the game data (no runtime code). | `Level`, `Plot`, `District`, `Run*`, `Weather*`, `Settings`, `Osm*` ... | most files |
| `levels.ts` | Level data: Kosice (five plots, targets 12/14/16/20/22, building types, weather, camera yaw) and Newtown. | `LEVELS`, `levelById`, `nextLevel`, `NEWTOWN`, `DISTRICT_CITIES`, `cityById` | game, ui, settings, level-scene, tests |
| `building-types.ts` | Building types as data: a facade plus trait multipliers (perfect window, mass, slide, wind). | `BUILDING_TYPES`, `PLAIN_TRAIT`, `buildingTypeById`, `applyTrait` | core/run, game, entities, ui |
| `settings.ts` | Settings and progress in `localStorage`, graphics preset logic, listeners. | `settings`, `onSettings`, `setSetting`, `gfx`, `pickPreset`, `saveDistrictResult`, `loadDistrictProgress`, `loadStorySeen`, `loadScores` ... | about 30 files |
| `strings.ts` | The texts of the chosen language, and the switch (S0037). | `UI`, `S`, `LANGS`, `useLanguage`, `onLanguage`, `language`, `SHOP_NAMES`, `applyStrings` | ui, game, settings, story-ui, tutorial-ui, district-map, shopfronts |
| `lang/en.ts`, `lang/sk.ts`, `lang/ru.ts` | Every UI text in English, Slovak and Russian; `en.ts` defines the shape. | `en`, `sk`, `ru`, `Texts` | strings |
| `lang/plural.ts`, `lang/credits.ts` | Plural forms and number format of Slovak and Russian; the credit lines that are the same in all languages. | `skForm`, `ruForm`, `comma`, `group`, `capital`, `MUSIC`, `SOUNDS`, `FONTS` | lang |
| `assets.ts` | Loads a level's assets from its manifest (GLB with Draco, HDRI, textures, audio, JSON), with caching and progress. | `loadLevelAssets`, `loadPlotExtract`, `loadGltf`, `loadFreshGltf`, `loadManifest` | game, ui, menu-world, audio, birds, christmas |
| `level-scene.ts` | Builds the scene of a loaded plot (section 3.3). | `applyLevelAssets`, `plotOffset`, `landmarkSpots`, `levelKit`, `level` | game, ui, menu-world, story-ui, district-towers |
| `menu-world.ts` | The live 3D menu: plots take turns behind the menu, fade swaps, shader warm-up, boot. | `menuWorld` | main, ui |
| `plot-stills.ts` | Small pictures of each plot for the plot loader, one per season (memory and localStorage), else the shipped one (`scripts/plot-stills.mjs` makes them). | `Stills` | main, ui, menu-world |
| `core/stars.ts` | Star rating of a run (1 reached, +1 at most one life lost, +1 at least 50 % perfect). NOT the stars in the sky. | `starsFor`, `PERFECT_SHARE`, `recordLevel`, `sanitize` | core/run, core/district, settings |
| `core/district.ts` | District rules: plot requirements, residents per floor, view and skyline bonuses, totals, goal. | `resultCounts`, `plotStars`, `towerResidents`, `towerBonuses`, `districtTotals`, `nextPlot`, `goalReached` | game, district-map, district-towers, core/bot |
| `core/district-progress.ts` | Saved progress per city and plot as pure functions. | `sanitizeDistrict`, `recordCityPlot`, `cityProgress`, `migrateFromLevels` | settings, game, ui, story-ui |
| `core/custom.ts` | Custom mode: chosen plot, weather, floor target; makes the run spec. | `sanitizeCustom`, `buildCustomRunSpec`, `CUSTOM_LOCATIONS` | game, settings, ui |
| `core/confirm.ts` | When the menus ask before something is lost: a run with floors, an unsaved Endless score, Custom graphics values. | `runAtStake`, `scoreAtStake`, `customAtStake` | ui |
| `campaign.ts` | Which campaign this page runs: the normal one or Christmas Kosice. A switch is kept in `sessionStorage` and reloads the page. | `campaign`, `inXmasCampaign`, `switchCampaign`, `takeGo` | levels, settings, christmas, ui, story-ui, tutorial-ui |
| `core/xmas-campaign.ts` | Rules of the Christmas campaign: targets 18/20/24/28/32, stricter stars, own storage keys, unlock after the epilogue. | `XMAS_TARGETS`, `UNLOCK_KEY`, `CampaignId` | levels, settings, campaign, ui |
| `core/still-keys.ts` | Storage keys of the plot stills, one set per season. | `stillKey`, `shippedStill`, `staleStillKeys`, `stillAllowed` | plot-stills |
| `core/tower-shape.ts` | The tower a plot keeps: what the player really built in the best run, for the finished towers. | `shapeOf`, `sanitizeShape`, `floorLook` | game, district-towers, core/district-progress |
| `core/bot.ts` | A seeded balance bot that plays a run through public input only. Tests only. | `playPlot`, `playDistrict`, `mulberry32` | balance tests |

### 4.2 Physics and blocks, crane and input

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `entities.ts` | The meshes of floors, foundation, roof, crown and the tower crane. `updateCrane` poses the jib, rope and hook; `updateMarker` draws the landing marker. | `makeBlockMesh`, `makeFoundation`, `makeCrown`, `makeRoof`, `updateCrane`, `updateMarker`, `setTowerKit` | game, main, level-scene, district-towers |
| `core/tower-kits.ts` | Maps plot ids to the themed tower GLB (`tower-terasa.glb` ...) and node names. | `PLOT_KIT_IDS`, `kitIdForPlot`, `floorNodeName`, `kitMaterialKind` | entities |
| `textures.ts` | Procedural canvas textures (facades, roofs, shop signs, paving, grass). | `facade`, `roofTex`, `lobbyTexture`, `shopTex`, `pavingTex`, `grassTex`, `toTex` ... | entities, near-ring, world, fx, corridor |
| `surfaces.ts` | CC0 relief maps (normal and roughness) for paving, asphalt, plaster, tiles, stone. | `surface`, `SURFACES` | near-ring, world, house-kit, corridor |
| `core/wind-cap.ts` | The wind never leans the hook out of reach of the perfect window. | `softCap`, `capLean`, `leanReach` | physics |
| `core/menu-crane.ts` | Where the crane stands behind the main menu, clear of every tower. | `menuCrane`, `MAST` | main, district-towers, core/winter-trees |
| `aniso.ts` | Anisotropic filter level (8 on Low, else 16). | `aniso` | textures, near-ring, trams ... |

Crane and input (no own file): the crane motion is `hookAt` in `physics.ts` (a pendulum, wider and faster with height).
Input handlers are in `ui.ts`: `keydown` (Space drop, A anchor, P/Esc pause, S steady, C camera, F free camera, M mute, Shift slow-mo held via `game.keys.focus`),
`pointerdown` on the canvas (tap drops). `Game.drop()` calls `Run.drop()`.

### 4.3 Camera

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `core/flight-path.ts` | The cinematic flight between plots as a shot list on one smooth curve. | `buildFlight`, `shotAt`, `chooseStart`, `settlePose`, `departFrom`, `toFrame` | ui, main, game |
| `core/flight-data.ts` | Real street routes and points of interest per plot. | `flightRoute`, `POIS`, `STORY_ORDER` | ui |
| `core/intro-path.ts` | Smooth camera path maths (splines, poses). | `introPose`, `splinePose`, `viewOf`, `Pose` | flight-path, menu-path, ui |
| `core/menu-path.ts` | Camera paths behind the main menu. | `menuShots`, `menuPose`, `frameRight`, `MENU_ORDER` | menu-world |
| `core/menu-shots.ts` | Hand-made menu shots, three per plot. | `MENU_SHOTS` | core/menu-path |
| `core/menu-clear.ts` | How close the menu camera may come to buildings; safety lift. | `plotBoxes`, `clearance`, `lifted`, `MIN_CLEAR` | menu-world, ui, flight-path |
| `core/finale-path.ts` | The finale camera path from the roof, over all towers, back. | `buildFinale`, `FinalePath` | story-ui, game |
| `core/freecam.ts` | Pure maths of the free fly camera: keys to velocity, ground, ceiling and wall limits. | `moveFree`, `clampFree`, `freeObstacles`, `lookDir` | freecam |
| `freecam.ts` | The free camera: key F pauses the game and lets you fly (mouse, WASD, touch). | `FreeCam` | main, ui |
| `core/corridor.ts` | The first corridor maths (S0005). Of it only the outer ring (`inOuterRing`) is still used. | `corridorOf`, `visibleChunks`, `chunkAt`, `splitByChunk` | far-ring, corridor |
| `corridor.ts` | The first corridor builder. No module imports it any more: `city-tiles.ts` replaced it in S0016. | `Corridor`, `corridorState` | nothing |
| `city-tiles.ts` | The detailed city between the plots: loads the baked tiles, builds the chunks a camera path sees, shows them by mode (play, flight, finale). | `CityTiles` | level-scene, main, ui, story-ui |
| `core/city-tiles.ts` | Tile and chunk grid of the story zone, chunks of a camera path, triangle clipping. | `ZONE`, `GRID`, `chunkCount`, `chunkAt`, `clipTris` | city-tiles, scripts/corridor-bake |
| `core/near-plane.ts` | The near plane by the camera's height, so far surfaces do not flicker. | `nearPlane` | main |
| `core/far-sight.ts` | How much farther flights and the finale draw than play. | `FAR_SIGHT`, `farEase`, `farReach` | main, city-tiles, world |
| `core/draw-range.ts`, `draw-ranges.ts` | How far everything small is drawn: one table per quality, how far the levels of the landmark models and the blades of the lawns stretch, and which row the "Draw distance" of Custom picks; then the same at work on LODs and shader uniforms, live when a setting changes. A new thing with a range takes it from here. | `RANGES`, `LOD_STRETCH`, `rangeLevel`, `fadeOut`, `drawRange`, `goesAt`, `stretchLevels`, `rangeUniform` | landmarks, city-tiles, city-furniture, street-detail, ground-life |
| `city-furniture.ts` | Lamps, benches, bins, bikes, shelters, signs, traffic lights, hedges and parked cars of the streets beyond the plot: one instanced mesh per kind for the whole city, cut to its range on the CPU when the camera moves. Not on Low. | `CityFurniture` | city-tiles |
| `finale-look.ts` | The light of the finale as data: golden hour, or a blue winter evening at Christmas. | `FINALE_LOOKS` | main, world |

The gameplay camera itself is inside `render()` in `main.ts`. It rides at `tower top + 4.5 m` and takes its offset
from `camOffset(mode, plot.camYaw, plot.camScale)` in `config.ts`. Three modes (key C): front, side, top (`CAM_OFFSETS`).
Since S0009 02 every plot has the same distance, height and pitch; only the yaw turns.

### 4.4 World, rendering core and ground

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `world.ts` | Renderer, scene, sky shader, sun, fog, clouds, hills, the whole traffic orchestration (`traffic`), day and night. `updateWorld` is called once per frame. | `renderer`, `scene`, `camera`, `updateWorld`, `applyQuality`, `traffic`, `roadTraffic`, `setEnvironment`, `aimSun` ... | about 25 files |
| `post.ts` | Post-processing chain: ambient occlusion, bloom, colour grade, anti-aliasing. | `renderFrame`, `applyPostQuality`, `resizePost`, `setGrade`, `post` | main |
| `taa.ts` | Temporal anti-aliasing on High: reprojects the last picture by depth, clips it, draws the crane cables over the result. | `TAAPass`, `halton` | post, entities |
| `csm.ts` | Three cascaded shadow maps on High. | `isCsmActive`, `csmCascades`, `snapShadowCamera` | world, weather-look |
| `core/gtao-shader.ts` | The ambient occlusion shader of three.js, corrected for half resolution and faded by the haze. | `patchGtaoShader`, `aoKeep` | post |
| `haze.ts` | One haze rule in every material. | `patchHaze`, `aimHaze`, `hazeU` | world, post, taa, weather-look, baked-facades |
| `core/haze-amount.ts` | The haze rule itself: how much air lies over a point at a given depth. | `hazeAmount`, `hazeMurk`, `HAZE_AMOUNT_GLSL` | haze, taa, world, core/gtao-shader |
| `core/fade.ts` | A value moves to its goal at a fixed pace. | `fadeStep`, `fadeRate` | post, core/blizzard |
| `core/gfx.ts` | Graphics presets and rules (pure data). | `PRESETS`, `sanitizeGfx`, `effectiveGfx`, `flightShadowDist` | settings, world, post, ui |
| `core/layers.ts` | Heights of flat ground layers (road, bike lane, paint ...) so surfaces never fight. | `LAYER_Y` | near-ring |
| `ground-life.ts` | The living lawn: grass relief, tall grass, flowers, shrubs, worn earth, leaves. All instanced. The colour of a lawn is one rule for the near ring and the tiles (on Low a tint of the tiles' ground, `lawnOnEarth`). | `LivingGround`, `addLivingGround`, `lawnMaterial`, `lawnOnEarth` | near-ring, corridor, city-tiles |
| `core/ground-plan.ts` | Seeded plan for the living ground (no `Math.random`). | `planGround`, `pavedField`, `vnoise` | ground-life, near-ring |
| `vegetation.ts` | Trees, hedges, flower beds with wind sway in the vertex shader; winter tree swap. | `addTrees`, `addHedges`, `addFlowerBeds`, `updateWinterTrees`, `tickWind` | near-ring, far-land, main |

### 4.5 City and map (OSM data, near and far ring, landmarks, house kit)

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `near-ring.ts` | The near ring: real streets, footprints, parks, water from the plot's OSM JSON, with kit props. | `buildNearRing`, `fillPoly`, `ribbon`, `pitchedRoof` ... | level-scene, corridor, debug |
| `core/placement.ts` | Where things may stand. One `Site` holds every obstacle by real size. Builds the plan and audits it. Largest core file (1576 lines). | `makeSite`, `planNearRing`, `auditPlan`, `auditObjects`, `towerCircles`, `newtownSite` | near-ring, level-scene, many core files |
| `core/geometry2d.ts` | Plain 2D geometry: polygons, lines with width, circles, boxes, offsets. | `pointInRing`, `ringRing`, `offsetLine`, `overlapArea`, `roadLine` ... | about 20 files |
| `core/geometry-audit.ts` | Geometry sweep of a finished ring: kerbs, overlaps, layers, markings. | `geometryAudit`, `auditKerbs`, `auditLayers` ... | placement-audit, tests |
| `placement-audit.ts` | Scene side of the audit: reads placed objects back from the scene and compares with the plan. | `auditScene`, `auditMiddle`, `auditGround` | debug |
| `core/landmark-sites.ts` | Footprints of the hand-built Kosice landmarks, so nothing is placed on them. | `KOSICE_LANDMARKS`, `landmarkRings`, `buildingRoofs`, `KULTURPARK_*` | level-scene, near-ring, far-ring, menu-world |
| `core/junction-fill.ts` | Fills asphalt notches where roads of different width meet. | `junctionFills`, `medianFills` | placement, geometry-audit |
| `core/path-clip.ts` | Keeps footways off carriageways. | `clipPath`, `asphaltTester` | placement, geometry-audit |
| `core/passages.ts` | Alleys and passages through old houses. | `carvePassages`, `planAlleys` | placement |
| `core/shopfronts.ts` | Plans shop units on ground floors of old houses. | `planShopfronts`, `SHOP_KINDS`, `isCentre` | placement, shopfronts |
| `shopfronts.ts` | Draws shop fronts (fascia, window, awning, signs). Three draw calls per plot. | `buildShopfronts`, `Shopfronts` | street-life |
| `core/roof-wings.ts` | Cuts L, U and courtyard footprints into rectangular roof wings. | `roofWings`, `wingsFromBoxes` | near-ring, corridor |
| `roof-props.ts` | Chimneys, vents, dishes on roofs and roof textures. Instanced. | `buildRoofProps`, `membraneMaterial`, `tileMaterial` | near-ring, corridor |
| `house-kit.ts` | The Blender house kit assembled along OSM footprints: wall bays as instances. | `addHouse`, `addDormers`, `HouseKit`, `BAY` | near-ring, corridor, far-city |
| `baked-facades.ts` | Baked facade atlas for far houses (flat wall quads). | `initFacades`, `addFacadeWall`, `facadesReady` | near-ring, far-ring, far-city, corridor |
| `far-ring.ts` | Middle and far ring: real terrain from heightmaps, the Hornad river, ground texture. | `buildMiddleFar`, `setDem`, `setRiver`, `terrainY`, `rebuildFarCity` | level-scene, ui, corridor, story-ui |
| `far-city.ts` | Every OSM building within 6 km as two meshes (baked facades and plain). | `buildFarCity`, `setFarCity`, `farCity`, `urbanAt` | far-ring, level-scene, corridor |
| `far-land.ts` | Land cover (parks, woods, fields) painted into the ground texture; far trees. | `setLand`, `paintLand`, `buildFarTrees` | far-ring, level-scene, corridor |
| `construction-site.ts` | The construction site round the tower (fence, cabins, machines). | `buildConstructionSite` | level-scene |
| `core/site-outline.ts` | Where the site outline stands, grown over free ground. | `fitSiteOutline`, `inSite`, `SiteOutline` | construction-site, placement, fx |
| `district-towers.ts` | Finished towers of other plots, seen from the plot being played. | `showDistrictTowers`, `clearDistrictTowers`, `setDistrictTowersVisible` | game, main, ui |
| `district-map.ts` | The map screen of the five plots with cards and the residents bar. | `createDistrictMap`, `requirementText` | ui |
| `landmarks/index.ts` | Picks the landmark module of a city. | `buildLandmarks`, `landmarkHide`, `landmarkClear` | level-scene |
| `landmarks/kosice.ts` | Cathedral, theatre, chapel, Immaculata column, Singing Fountain; calls the other Kosice modules. | `hide`, `clearance`, `build` | landmarks/index |
| `landmarks/aupark.ts` | Aupark, Aupark Tower and the monument (GLB). | `buildAupark`, `ORIGIN`, `landmarkFootprints` | landmarks/kosice, far-ring |
| `landmarks/galeria.ts` | OC Galeria, Trade Center, police, Magistrat (GLB). | `buildGaleria`, `ORIGIN` | landmarks/kosice, far-ring |
| `landmarks/sturova.ts` | Business Centre Kosice, Regional Court, Steel Arena (GLB). | `buildSturova`, `ORIGIN` | landmarks/kosice, far-ring |
| `landmarks/kulturpark.ts` | Kulturpark halls, court, decks, trees; kids playing basketball. | `buildKulturpark`, `buildKulturparkExtras`, `CANOPY`, `COURT` | landmarks/kosice, far-ring |
| `landmarks/casinohotel.ts` | The casino building and the hotel tower opposite Aupark (GLB). | `buildCasinoHotel`, `DOOR` | landmarks/kosice, far-ring, casino-entry |
| `landmarks/dargov.ts` | The Dargov department store (GLB). | `buildDargov` | landmarks/kosice, far-ring |
| `landmarks/duettcsob.ts` | DUETT I and II and the leasing building by Aupark (GLB). | `buildDuettCsob` | landmarks/kosice, far-ring |
| `landmarks/urbanmall.ts` | The Urban shopping centre (GLB). | `buildUrbanMall` | landmarks/kosice, far-ring |
| `core/galeria-plaza.ts` | Furniture and shoppers of the Galeria plaza, as data and a deterministic simulation. | `PlazaBench`, `uwToCity` | landmarks/galeria |
| `core/square.ts`, `square-benches.ts` | The round stone benches of the square between Aupark and the monument: data, then instanced meshes. | `benchRings`, `buildSquareBenches` | near-ring, core/placement, core/landmark-sites |
| `core/spire.ts` | Which buildings of the far city carry a spire. | `hasSpire` | far-city, corridor |
| `landmarks/fountain-jets.ts` | Animated water jets of the Singing Fountain. | `fountainJets` | landmarks/kosice |
| `landmarks/newtown.ts` | Two invented landmarks of the fictional city (clock tower, lantern bridge), plain geometry. | `hide`, `clearance`, `build` | landmarks/index |
| `landmarks/style.ts` | Shared look and builder helpers for hand-built landmarks. | `Parts`, `box`, `cyl`, `lathe`, `extrude`, `landmarkMaterials` | landmarks/kosice |

### 4.6 Roads and traffic (lanes, signals, crossings, walkers, trams, buses)

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `core/road-plan.ts` | The road plan of a plot read from OSM tags: carriageways, lanes, junctions, crossings, stop lines, markings, bike strips, bus and tram lines. | `buildRoadPlan`, `roadLanes`, `RoadPlan`, `dashPieces` | placement, parking, road-traffic, road-transit, world |
| `core/road-traffic.ts` | The traffic simulation on the lane graph: car following, junction rules, signals, zebra yielding, parking, bus and tram bodies. Fixed step 1/30 s. | `RoadTraffic`, `buildNet`, `STEP`, `tramBodies` | world, traffic-debug, tests |
| `core/road-transit.ts` | Bus and tram lines as paths on the lane network, stops, timetable. | `busLines`, `transitOf`, `tramTracks`, `tramMeets` | world, level-scene |
| `core/bus-pose.ts` | Pose of a bus on its path (axles, joint of the articulated bus). | `busPose`, `busBodies` | world, buses, road-traffic |
| `core/boxes.ts` | Oriented boxes of vehicles for overlap audits. | `bodyRects`, `rectsOverlap` | world, parking, debug |
| `core/car-mix.ts` | Which car body and colour a vehicle index gets (seeded). | `carLook`, `BODIES`, `PALETTE` | cars, world |
| `core/parking.ts` | Parking bays and car-park rows that never touch a running lane. | `planParking`, `Bay`, `BAY_W` | placement, road-plan |
| `core/street-detail.ts` | Street detail as data: kerbs, zebras, stop lines, markings, traffic lights and their phases. `lightState` is the clock of every signal. | `lightState`, `PHASE`, `planCrossings`, `kerbPieces`, `planMarkings` | placement, road-traffic, signals, fx, world |
| `street-detail.ts` | Draws that street detail (kerbs, zebra paint, lights, name plates). | `buildStreetDetail`, `LightsHandle` | near-ring |
| `core/street-surface.ts` | Everything drawn on the ground of the streets as one list (`plan.surface`): carriageways, junction fills, rounded corners, car parks, bays, track beds, footways, patches, street kerbs, lawn kerbs. The near ring and the tile bake both draw from it. | `streetSurface`, `roundCorners`, `cutBehindSite`, `dropStubs`, `openTo` | placement, near-ring, corridor-bake |
| `core/street-outline.ts` | The outline of a set of overlapping street shapes; kerbs and rounded corners follow it. | `outline`, `ribbonShape`, `ringShape`, `wayEnds` | street-surface, road-even |
| `core/walk-ends.ts` | No pavement ends in the middle of a lawn: joins the ends of sidewalks and footways to the next pavement, street or wall, or leaves the strip out. Runs before anything is placed, for the near ring and the city tiles. | `joinPavements`, `endOf`, `SITE_CUT` | placement, road-even, road-layers |
| `core/crossing-lines.ts` | One straight crossing per arm: strings the crossing nodes of one footway together, gives them one direction and one row of stripes cut at kerbs and islands, and the stop line parallel to it. | `crossingLines`, `lineOf`, `pieces`, `stripesOf` | road-plan, street-detail |
| `core/courts.ts` | The ground of a landmark (plaza of Galeria, square of the Magistrat) as a layer of the game: footways, car parks and squares are cut off at its edge. The models bring no ground of their own. The rings are `KOSICE_COURTS` in `core/landmark-sites.ts`. | `clearCourts`, `withoutAll`, `walled` | street-surface, placement |
| `core/surface-patches.ts` | Closes slits narrower than 0.8 m between ground surfaces. Too slow for the browser, so `scripts/road-patches.mjs` bakes the patches into the plot files; a slit that crosses the line where the near ring hands over to the tiles comes from the tiles. | `surfacePatches` | road-patches, corridor-bake |
| `core/tram-beds.ts` | The track beds as data: paved and grass runs, aprons. | `buildTramBeds` | street-surface, trams |
| `core/road-even.ts`, `core/road-layers.ts` | Measures uneven streets (gaps, slivers, corners, kerb breaks, loose ends, seams) on a plan or a city tile. | `measureEven`, `seams`, `layersOfPlan` | placement-audit, tests |
| `core/road-ends.ts` | Joins a service way to the road it leads to when the map ends it short. | `laneJoins` | core/street-surface |
| `core/rail-width.ts`, `rail-width.ts` | A tram rail keeps a minimum width on screen: the rule, then the vertex shader. | `railScale`, `keepRailWidth` | trams, city-tiles |
| `core/signals.ts` | Signal rules for trams and walkers: `walkOpen` is the "walk" lamp. | `walkOpen`, `stopAhead`, `walkNeed`, `walkerHold` | crossings, road-traffic, fx, trams |
| `core/signal-heads.ts` | Which lamp of which head shows what, from the same functions the traffic obeys. | `planHeads`, `litLamp`, `arrowHeads` | street-detail, world |
| `core/crossings.ts` | Zebra rules and the crossing walker state machine; cars yield to walkers. | `mayCross`, `stepCrossWalker`, `newCrossWalker`, `zebraYield`, `planCrossWalks` | fx, placement, road-traffic users |
| `core/tram-route.ts` | Tram lines from OSM ways: chain, snap stops, timetable. | `makeRoute`, `snapStops`, `makeSchedule`, `pointAt` | trams, road-transit, placement |
| `core/stops.ts` | One constant: where a stopped bus stands relative to the stop post. | `BUS_DOOR` | world |
| `core/hlavna.ts` | Hlavna street as in real life: old tram tracks in paving, bike lane, pedestrian area. | `planHlavna`, `onBikeLane`, `clipOldTracks` | placement, debug |
| `cars.ts` | The Slovak car fleet (seven bodies, two levels of detail) drawn instanced; parked cars. | `CarFleet`, `ParkedCars`, `lodAt` | world, near-ring, fx |
| `buses.ts` | DPMK buses (18 m articulated, 12 m solo), instanced, wheels roll. | `BusFleet`, `BUS`, `busTail` | world |
| `trams.ts` | Tram track beds, rails, wire, platforms and the tram model. | `buildTramLine`, `Trams`, `buildOldTracks` | level-scene, main, fx, near-ring |
| `street-life.ts` | Street furniture, bike lanes and the spots where people sit, stand, ride. | `buildStreetLife`, `LifeRoute`, `Spot` | near-ring, fx |
| `traffic-debug.ts` | Debug overlay of lanes, moves and car states, with URL flag `?traffic=debug`. | `makeTrafficDebug`, `trafficDebugOn` | world |

### 4.7 People and life

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `fx.ts` | Particles (`FX`), the lightning that hits the tower, people who move into each new floor, and `People`: walkers, cyclists, dogs, crossing walkers, parked cars. | `FX`, `People`, `strikeBolt`, `makePerson`, `lifeCount` | main, game, level-scene, ui |
| `low-batch.ts` | Many small moving meshes of one material drawn as one: on Low people, dogs, bicycles, umbrellas, floors, finished towers and machines, and the particles; on High only in the finale, and only the people, dogs and bicycles (with their shadows). The meshes stay in the scene; matrices go through a float texture. | `LiveBatch`, `drawTogether`, `setFinaleBatches`, `SpriteBatch`, `installLowBatches` | fx, entities, construction-site, district-towers |
| `people/figure.ts` | A low-poly person as one merged mesh; limbs swing in the vertex shader. | `buildFigure`, `makeFigureMaterial` | fx, passengers, landmarks/kulturpark |
| `people/styles.ts` | Clothing styles per city (pure data). | `STYLES`, `styleFor`, `skinFor`, `dressForCold` | fx, passengers, figure |
| `core/walker-steer.ts` | Steering of walkers: keep right, overtake, personal space. | `SteerNeighbor`, `SteerResult`, `LANE_OFFSET` | fx |
| `passengers.ts` | Passengers seen through tram windows. | `Riders`, `riding` | buses, stop-life, trams |
| `core/passengers.ts` | Seat and standing places in each vehicle and how many ride. | `Passengers`, `PLACES`, `capOf`, `setBusSeats` | buses, passengers, stop-life |
| `stop-life.ts` | People at bus and tram stops; passengers get off first, then board. | `StopLife`, `BusShelter` | main, near-ring, debug |
| `core/stop-life.ts` | Pure turn-taking and sidewalk paths for stop life. | `planStopVisit`, `buildStopPaths` | stop-life |
| `site-life.ts` | Workers on the construction site, excavator, mixer drum. | `SiteLife`, `dressWorker` | main, construction-site |
| `birds.ts` | Pigeons, swifts, crows (instanced, morph targets); they flee the crane. | `updateBirds`, `setCraneHint`, `setPerchSources` | world, level-scene, entities |
| `core/walk-height.ts` | How high feet stand (kerbs, steps, decks). | `WalkHeight`, `footY` | fx, stop-life, walk-height |
| `walk-height.ts` | Reads walkable tops from meshes into `WalkHeight`. | `bakeWalkHeights` | level-scene |
| `core/court-play.ts` | Fixed basketball script of the Kulturpark kids, a pure function of time. | `kidsAt`, `ballsAt` | landmarks/kulturpark |
| `core/rider-pose.ts` | A cyclist's arm maths (shoulder to handlebar). | `armPose`, `shoulderOf`, `gripOf` | fx |
| `pixel-icons.ts` | Pixel-art icons drawn as SVG rects. | `pixelIcon`, `heartIcon`, `weatherIcon` | ui, district-map |

### 4.8 Weather and sky

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `core/weather.ts` | Weather by floor: which weather at floor n, the next change, the seeded random draw of a run. | `weatherAt`, `nextWeather`, `drawWeather`, `drawNext`, `weightAt`, `worstWeather` | core/run, tests |
| `weather-look.ts` | What weather does to looks: snow on upward faces, wet ground, precipitation. Patches materials; must be the first game import in `main.ts`. | `updateLook`, `shownWeather`, `forceWeather`, `stormFlash`, `installWeatherPicker` | main, ui |
| `blizzard.ts` | All falling snow in one draw call, moved on the GPU: the calm festive snow of Christmas Kosice and the blizzard of `snow` weather, snow blown off roofs, halos of lamps and cars. A look only. | `updateSnowfall`, `stormNow` | main |
| `storm-shader.ts` | Shared uniforms of the blizzard and the haze curtains added to every lit material and the sky. | `stormU`, `STORM_GLSL`, `patchStorm` | blizzard, weather-look, world, post, vegetation |
| `core/cable-screen.ts` | Places a crane cable in pixels for High's anti-aliasing (`js/taa.ts`), which draws the cables over its accumulated picture; the hook and the carried block get their own motion there (`setMovers`). | `screenSegment` | taa |
| `core/blizzard.ts` | Pure rules: how much snow falls per weather and mode (`SNOWFALL` in `config.ts`), the gust level, the state of the storm. | `snowGoal`, `gustLevel`, `stepStorm`, `roofEdges` | blizzard |
| `weather-air.ts` | Everything the weather has in the air but snow, in one draw call moved on the GPU: rain near and far, splash rings on ground, tower and hanging block, sand, leaves, lines of the wind, halos and reflections of lamps and cars. A look only. Look per kind: `AIR` in `config.ts`. | `updateAir`, `airNow` | main, post |
| `core/weather-air.ts` | Pure rules of it: how one weather blends into the next, how far the wind carried the drops, what shows at which wind and light. | `stepAir`, `airWind`, `airShows` | weather-air |
| `air-shader.ts` | Added to every lit material and the sky: sheets of rain, banks of mist, drifting sand, cloud shadows on the city, rings and spray on wet ground, trees that bend. | `airU`, `AIR_GLSL`, `patchAir` | weather-air, weather-look, world, vegetation, lightning |
| `lightning.ts`, `core/lightning.ts` | Strikes in the sky of a storm, their light on the scene, their thunder after the time the sound needs; the pure rules. | `updateLightning`; `nextStrike`, `boltLight`, `thunderDelay` | main |
| `night-lights.ts` | The lamps and car lights near the camera, for halos. | `lampSpots`, `carSpots` | blizzard, weather-air |
| `core/cloud-drift.ts` | How the clouds move with the wind without a jump. | `newDrift`, `stepDrift`, `edgeFade` | world |
| `core/dayarc.ts` | Time of day as data: from start hour to end hour over the floors of a level. | `dayAt`, `arcProgress`, `DEFAULT_ARC` | main |
| (inside `world.ts`) | Sky shader, sun, fog, clouds, night glow, hills; eases towards the weather's values. | `updateWorld`, `aimSun` | main |

Sky stars are not a separate file (the sky shader draws them). Do not confuse with `core/stars.ts` (star rating).

### 4.9 Christmas

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `core/christmas.ts` | Pure rules: is the season on, where market stalls, big tree, rink, garlands, lamp lights go. | `xmasActive`, `inSeason`, `parseFlag`, `planMarket`, `planGarlands`, `sanitizeMode` | christmas, settings |
| `christmas.ts` | Loads the Blender kits and puts them in the scene; Santa hat on Fero. | `xmasOn`, `Christmas`, `xmasLights`, `dressFero` | main, level-scene, world, story-ui, ui |
| `core/winter-trees.ts` | Which winter tree replaces a green tree (by position and by what the camera sees). | `winterPick`, `winterShown` | vegetation |
| `core/fireworks.ts` | Fireworks as a pure function of time (seeded). | `planShow`, `sparkAt`, `litAt` | fireworks |
| `fireworks.ts` | One `Points` object drawing the fireworks of the finale. | `Fireworks` | story-ui |

### 4.10 Story, tutorial and UI

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `ui.ts` | All menus, HUD, settings, scores, keyboard and pointer input (classes `body.ptr` for hover and `body.kbd` for the focus mark, S0039), game start (`startGame`), flight, loader. Big file (816 lines). | `createUI`, `WX_ICONS` | main |
| `story-ui.ts` | Story with Fero: prologue, briefing, flight subtitles, end-of-plot card, epilogue, sunset finale with credits. | `createStory`, `storyAllowed` | ui |
| `core/story.ts` | Story rules: which line when, what was seen, when the finale runs. | `startLine`, `endLine`, `epilogueDue`, `finaleDue`, `PLOT_ORDER`, `markSeen` | story-ui, settings |
| `dialogue-ui.ts` | Fero as a live 3D figure with moods, pointing, lip sync and typing. | `createDialogue`, `Dialogue` | story-ui, tutorial-ui |
| `core/foreman-pose.ts` | Pure pose maths for Fero (arm pointing IK, look-at, face moods, blinking, lip sync). | `solvePointArm`, `dampFace`, `stepBlink`, `stepLip` | dialogue-ui, core/tutorial |
| `core/typewriter.ts` | Timing of typed text and voice blips. | `schedule`, `shownCount`, `blips` | dialogue-ui, story-ui |
| `tutorial-ui.ts` | Draws the tutorial steps: bubble, pulse ring, Fero on site. | `createTutorial`, `tutorialAllowed` | ui |
| `core/tutorial.ts` | The tutorial as a pure step machine. | `STEPS`, `begin`, `onEvent`, `canContinue`, `next`, `skip` | tutorial-ui, settings |

### 4.11 Audio

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `audio.ts` | Sound effects: recorded files first, synthesised fallback; the howl of the blizzard; hands the sound of the weather to `weather-sound.ts`. | `Sfx` | game, main, music, ui, story-ui |
| `weather-sound.ts` | The sound of every weather: one source, filter and gain per layer into the sound-effects bus, made when first heard, asleep in silence; thunder near and far. Levels: `SOUND` in `config.ts`. | `WeatherSound` | audio |
| `core/weather-sound.ts` | Pure rules: which layers a kind has, their loudness and filter from wind, gust, night and snow, the fade between kinds. | `stepSound`, `LAYERS`, `thunderFrom` | weather-sound, main |
| `core/sound-bake.ts` | Computed loops without a seam (patter, drops, grains, drips, birds, cicadas, horn, noise), seeded; joins the ends of a recording. | `bake`, `BAKE`, `crossSeam` | weather-sound |
| `music.ts` | Music director: menu, calm, streak, danger, dropout, win states; gap-free loops, storm low-pass, finale. | `Music`, `STATES` | game, main, story-ui |
| `core/music-tracks.ts` | Tempo and key of each track (pure data). | `TRACKS`, `OWN_TRACKS`, `FALLBACK_TRACK` | music |

### 4.12 The hidden slot (Easter egg, S0014)

Play money only, nothing can be bought. In the free camera on Juzna trieda, near the casino, the typed word `zeus` starts it.

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `core/zeus-slot.ts` | The rules, pure and seeded. | `COLS`, `BETS`, `START_BALANCE` | zeus-slot-ui, zeus-art, zeus-audio |
| `zeus-slot-ui.ts` | The overlay. | `installZeus` | main |
| `zeus-art.ts`, `zeus-audio.ts`, `zeus-fx.ts` | Symbols as SVG, synthesised sounds, canvas effects. | `symbolSvg`, `ZeusSfx`, `ZeusFX` | zeus-slot-ui |
| `core/casino-trip.ts`, `casino-entry.ts` | The camera's way through the casino door: maths, then the script. | `APPROACH`, `CasinoTrip` | casino-entry; main, zeus-slot-ui |

### 4.13 Debug (only used by checks)

| File | What it does | Main exports | Used by |
| --- | --- | --- | --- |
| `debug.ts` | `window.__debug` hooks for browser checks: load plot, audits, flicker test, traffic audit. Nothing runs unless a script calls it. | `installDebug` | main |
| `traffic-debug.ts` | See 4.6. | `makeTrafficDebug` | world |
| `placement-audit.ts` | See 4.5. | `auditScene` | debug |

Count: the tables cover all 196 `.ts` files under `js/` (81 directly in `js/`, 95 in `js/core/`, 13 in `js/landmarks/`, 5 in `js/lang/`, 2 in `js/people/`; about 39 000 lines).

---

## 5. Key flows step by step

### 5.1 Dropping a block: stability and score

1. **Input.** `ui.ts` handles Space (or a tap on the canvas) and calls `game.drop()`.
   `Game.drop()` only works in state `play`, not paused, with a `run`. It calls `Run.drop()`.
2. **Release.** `Run.drop()` needs a block in state `hang`. It sets the block to `fall`, copies the hook speed
   (`vx`, `vz`), calls `tower.release(b)` (keeps `CFG.inherit` = 35 % of that speed), counts the drop and emits `drop`.
3. **Flight.** On every fixed step `Run.step(dt)` calls `Tower.fly(b, dt, wind)` (`physics.ts`):
   gravity `CFG.G`, wind drift, then a check whether the block bottom meets the tower top.
   - Too far (`dist >= 0.98 * W`): result `miss` ("wide"). Below -3 m: `miss` ("lost").
   - Bouncy block: bounces once if over the middle half of the roof.
   - Otherwise a `land` result with the offset `dx, dz` plus a slide on wet or icy roofs
     (`slideK * diff.slide * relative speed^2 / mu`, capped by `slideCap`; `mu` is the friction of the weather).
4. **Judging.** `Run.onBlockEvent` computes `offset = max(|dx|, |dz|) / CFG.W`.
   - `offset > CFG.risky` (0.5): the block slips off. Event `slip`, a life is lost (`loseLife('SLIPPED OFF')`).
   - `perfect` if `offset <= diff.perfect`, `good` if `offset <= diff.good`, otherwise `risky`.
5. **Placing.** `Tower.place(b, dx, dz, perfect)` pushes a new floor. A perfect snaps to the centre (`dx = dz = 0`)
   and damps the sway (`CFG.perfectDamp`). A non-perfect kicks the sway by `swayImpulse * sway * mass * (1 + n/25)`.
   A golden block calms the tower for `goldenCalm` seconds.
6. **Score.** `Run.scoreLanding`: a perfect adds to `combo` and `perfects`; any other landing resets `combo`.
   `mult = min(5, 1 + 0.5 * combo)`; golden doubles. `score += round((10 + 15 if perfect) * mult * golden * diff.score)`.
   Population `pop` gets `(25 if perfect else 10) * mult * ...`. A `land` event is emitted.
7. **Extras.** Every `CFG.goldenEvery` (5) perfects in a row the next block is golden. A new height record on every 25th floor gives an anchor.
   Quake events are only possible if the level allows them (`allowedEvents`).
8. **Target.** If a level target exists and `n >= target`, `completeLevel()` computes `starsFor` and ends the run with `completed`.
9. **Stability (every step).** `Tower.step` moves the sway as a damped spring. `Tower.checkCollapse` calls `ratios`:
   for each floor `k`, the combined centre of mass of everything above `k` is compared with the centre of floor `k`.
   `r = offset / (W/2)`; the worst `r` is shown by the stability bar (`1 - T.dyn.r`) and the weakest floor blinks red when below 30 %.
   If `r > 1` for longer than `CFG.collapseDelay` (0.3 s), the floors above fall: items with positions and speeds are returned,
   `settle()` stops the sway, event `collapse`, and `loseLife(null)`.
10. **Skin.** `Game.handle(ev)` reacts: `land` goes to `onLand` (squash, dust, sparks, `Sfx.land`, residents arrive, popup text);
    `collapse`, `slip`, `miss` become flying debris (`addDebris`, `stepDebris`). Life lost with 0 left calls `Run.end` and the `over` event.
11. **End of a plot run.** `Game.gameOver` -> `finishPlot`: `resultCounts` (plot requirement from `levels.ts`), `plotStars`,
    `saveDistrictResult` (to `localStorage`), residents and bonuses (`towerResidents`, view +20 %, skyline +15 %), then `ui.plotDone` after 1.4 s.

The real numbers (Normal): block `4 x 2.8 x 4`, perfect 8 %, good 25 %, risky 50 % of the width, 3 lives, collapse delay 0.3 s.
Easy has 5 lives and a 13 % perfect window; Hard has 3 lives and 5.8 %.

### 5.2 One traffic step: signals, then cars, then walkers

Where: `traffic.update(dt)` in `world.ts` (called inside `updateWorld`) -> `updateRoutes(dt)` -> `road.advance(dt, tick)`.
`RoadTraffic.advance` collects frame time and runs whole steps of 1/30 s (max 6 per frame). After each step it calls `tick`.

Inside one step, `RoadTraffic.step()` does, in this order:

1. Sort the vehicles onto their lane segments and find the first car on each.
2. `plan(v, t)` for every active vehicle. Each one picks its target speed from: curves, the car in front (`leader`, `safeSpeed`),
   the junction ahead (a car must be granted a move before the stop line), signal stop lines (`lightState` at time `t`, amber lets
   a car pass only if it cannot stop), zebras with walkers (`YieldQuery`/`zebraYield`), tram tracks and buses at stops.
3. `move(v)` for every vehicle: accelerate or brake (`ACCEL`, `B_MAX`), advance along the lane, switch segment.
4. `lots()` (car parks), `transit.step(...)` (bus and tram timetables), `spawn()` (new vehicles enter at the plot edge).
5. After the step, `tick` runs: `lightsNow.update(STEP)` advances the signal-head clock, and `traffic.onRoadTick(STEP)`
   is `People.stepCrossers(STEP)` (set in `level-scene.ts`), which moves the walkers on zebras with `stepCrossWalker`.

The signals: `lightState(light, group, t)` in `core/street-detail.ts`. Cycle `PHASE = { period: 34, green: 14, amber: 2 }`;
group 1 runs half a period later, so two crossing approaches never show green together (about 1 s of all-red between).
The walk lamp is `walkOpen` in `core/signals.ts`: the arm's cars are at red and enough red is left to cross (`WALK_TIME` 7 s).
The signal heads you see are planned in `core/signal-heads.ts` from the same functions, so a lamp cannot disagree with the cars.

Walkers: `stepCrossWalker` (`core/crossings.ts`) walks to the kerb wait line, waits until `mayCross` says yes
(signalled: walk lamp lit and no car on the stripes; unsignalled: cars stopped or far enough), crosses, rests, turns back.
Cars see waiting or crossing walkers through `zebraYield`.

Drawing: after the steps, `updateRoutes` places each car between its last two steps (`alpha`) and writes instance matrices (`putCar`, `flushCars`).
The game state frame (`main.ts`) then calls `People.update`, which draws all walkers at their positions.

Determinism: the same seed and the same steps give the same traffic at any frame rate (a test, `road-traffic.test.ts`, covers this idea;
exact test content: not verified line by line). The state the walkers get at plot load is warmed up by `traffic.warmUp()`.

### 5.3 A weather change

1. **Plan at run start.** `Game.startPlot` passes `weatherProfile: WEATHER_PROFILES[plot.id]` and a random `weatherSeed`
   (`newWeatherSeed`, from `Math.random`) to `new Run(...)`. The `Run` constructor replaces the level's weather list with
   `drawWeather(profile, seed)` (`core/weather.ts`): floors 0 to 9 are always clear, then a new weather is drawn every 3 to 5 floors by weights.
   It can stay or get worse, with a 12 % chance to clear up. The function is pure: same seed, same weather.
   Note: the seed comes from `Math.random`, so each run differs; the draw itself is deterministic.
2. **Every step.** `Run.step` calls `weatherAt(level, n, endless)`. The result is a row of `WEATHER` in `config.ts` plus an index and strength.
   If the segment number changed, the event `weather` is emitted. One floor before a change, `nextWeather` triggers `weatherAhead` once.
3. **Physics effect.** `windAt` uses the weather's `base`, `gust`, `mult`. The sliding on roofs uses its friction `mu`.
   Lightning needs `ph.lightning` and a level that allows the event (every level has `events: []`, in the story and in a custom run,
   so lightning and earthquakes are in the code but do not happen in the game today).
4. **Skin.** `Game.handle`: `weatherAhead` shows a warning card (`ui.weather(..., true)`), `weather` shows the change card and plays `Sfx.whoosh`.
5. **Visuals each frame.** In `main.ts`: `ph = shownWeather(game.run.wx)`. `updateWorld` eases sky, sun, fog and cloud cover toward the new values
   (`k = min(1, dt * 1.2)`). `updateLook` blends snow and wet looks. `updateAir` (`weather-air.ts`) drives rain, mist, sand and cloud shadows, `updateSnowfall` (`blizzard.ts`) the snow, `Sfx.weather` the sound.
   `Music.setStorm` closes the music low-pass in storms. `CROWD_SHARE` lowers how many walkers stay out.
6. **Debug.** `window.__weather.set(kind)` forces a weather for screenshots (`installWeatherPicker`).

The clouds never jump when the wind changes (`core/cloud-drift.ts`), and the lights fade at a fixed pace (`core/fade.ts`).

### 5.4 The Christmas theme

1. **Switch.** Two ways lead to it. The Christmas Kosice campaign (`js/campaign.ts`) always has the theme; it opens after the epilogue of the
   story, with higher towers and its own progress. The setting "Christmas Kosice" (Off by default, or On) puts the theme on the normal game.
   The URL flag `?xmas=1|0` beats the setting. Both changes reload the page, so a scene never changes its season while it is shown (`xmasWouldBe`, `xmasOn`).
2. **Plan (pure).** `core/christmas.ts`: `planMarket` (stalls, big tree, rink, hut), `planGarlands` (spans over streets), `pickBalconies`, `pickPosts`.
   They use the plot's `Plan` and keep clear of houses, routes, lanes, tracks and the build site. No random numbers.
3. **Build.** `Christmas.use(near, plotId)` is called by `applyLevelAssets`. `sync()` loads the Blender kits
   (`christmas-market.glb`, `christmas-rink.glb`, `christmas-garlands.glb`) and builds the group once per level, as instanced meshes.
   The kits load before the level is shown.
4. **Look.** Lit materials glow at night (`xmasLights`, set in `updateWorld`). Snow on roofs and stalls comes from the weather look.
   `updateWinterTrees(look.snow)` swaps green trees for winter trees (`core/winter-trees.ts`, `winter-trees.glb`).
5. **Story.** Fero gets a Santa hat (`dressFero`). `story-ui.ts` uses the festive lines `S.xmas.*` and, in the finale, `Fireworks` (`core/fireworks.ts`).
6. **Settings.** The setting row is "Christmas Kosice: Off / On". During a run the game asks first, because the reload ends the run.

### 5.5 The story and the finale

1. **Rules (pure).** `core/story.ts`. `PLOT_ORDER = terasa, hlavna-south (Business centre), kulturpark, juzna, cathedral`.
   Every shown line has a key (`start:<plot>`, `end:won:<plot>`, `fly:<plot>`, `prologue`, `epilogue`, `finale`). Seen keys are saved
   in `localStorage` (`skyline_story_v1`), so each line plays once until Replay in settings.
2. **Flight subtitles.** In `runIntro` (`ui.ts`): `story.beginFlight(...)` returns a hook; the first line shows until the first reveal shot, then the second
   (`flightLineIndex`).
3. **Briefing.** `ui.showHud()` calls `story.maybeStart(...)`. It plays the prologue once before Terasa, then the plot briefing (3 to 5 lines).
   `Dialogue` (`dialogue-ui.ts`) shows Fero as a 3D figure, typing text with voice blips (`core/typewriter.ts`). On a first Terasa run the tutorial follows
   (`core/tutorial.ts` steps: swing, timing, perfect, combo, wind, stability, slow-mo, anchor, ...).
4. **End line.** `ui.plotDone` -> `story.showPlotEnd(...)`: `endLine` picks a variant (`lost`, `one`, `two`, `three` stars). With `perfects >= STORY.perfectNote` (8) an extra
   sentence about steady hands follows.
5. **Epilogue and finale.** After a won run on the last plot (Cathedral square): `story.maybeEpilogue` plays the epilogue, then
   `shouldRunFinale` -> `runFinale`. `buildFinalePath` (`core/finale-path.ts`) makes a camera path: from the roof, up to an overview of all towers,
   low past each one in story order, back to the roof. It is set as `game.finale`; `main.ts` moves the camera along `fn.path.pose(t)`.
   Sunset light (`STORY.sunsetHour`), roof crew, three finale lines, scrolling credits (`S.story.credits`), `Music.finale(true)`, fireworks if Christmas is on.
6. **Skip.** Buttons skip or close. Under browser automation the story is off unless `?story=1` (`storyAllowed`).

The story lines are in `js/strings.ts` (`S.story`, `S.xmas`). According to the brief they were written in English and approved by the developer
(I did not verify who wrote the final text).

---

## 6. Data and assets

### 6.1 OSM-derived data (`assets/levels/kosice/`)

All map data is (c) OpenStreetMap contributors, ODbL. It is built by scripts in `scripts/` and committed as files.

| File or folder | Built by | What it holds | Used by |
| --- | --- | --- | --- |
| `plots/<plotId>.json` (5 files) | `scripts/build-osm-level.mjs <id> plots`, then `build-osm-transit.mjs` | Near-ring map of one plot: roads (tags, lanes), footprints with heights and levels, parks, water, tram lines, bus stops and lines, car parks. Frame: metres, x east, z south, origin = plot site. | `loadPlotExtract`, `buildNearRing`, `buildRoadPlan` |
| `far.bin` | `scripts/build-far-city.mjs` | Every OSM building within 6 km: class, height, simplified footprint (binary `FAR1`). | `far-city.ts` |
| `land.bin` | `scripts/build-far-land.mjs` | Land cover polygons and streets (binary `LND1`). | `far-land.ts` |
| `corridor/` (tiles, `index.json`, `furniture.json`) | `build-osm-level.mjs kosice corridor` (`corridor-bake.mjs`), then `scripts/road-patches.mjs kosice` | The streets, houses, greenery and street furniture between the plots, planned per tile. | `city-tiles.ts`, `city-furniture.ts` |
| `dem.bin`, `dem.json`, `dem2.bin`, `dem2.json` | `scripts/build-dem.mjs` | Heightmaps (14 km detailed, 40 km coarse) from AWS Terrain Tiles (NASA SRTM and others). | `far-ring.ts` |
| `river.json` | `scripts/build-river.mjs` | The Hornad centre line and width. | `far-ring.ts` |
| `manifest.json` | by hand | The list of files of the level, with type and size. | `loadLevelAssets` |

How the real city is used: plots are real places (latitude and longitude in `levels.ts`). A plot's OSM extract becomes the streets,
houses and parks around the tower. The lane counts, one-ways, bus lines, tram stops and crossings drive the traffic simulation.
Real relief and the whole city to 6 km make the horizon. Landmarks stand at their real spots. Data is not invented: Google imagery is only
used as a visual check (`docs/BRIEF.md`, S0007), never as data.

### 6.2 3D models

- Per-city GLB files in `assets/levels/kosice/` (cathedral, theatre, chapel, Aupark, Galeria, Kulturpark, buses, cars, tram, house kit,
  site kit, towers `tower-*.glb`, ...) and shared ones in `assets/models/` (birds, foreman, Christmas kits, winter trees).
  All are the project's own work (see `CREDITS.md`).
- Made by the **Blender pipeline** (ADR 0003): Python scripts in `scripts/blender/`, run headless:
  `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/blender/cathedral.py -- <out.glb> --stage full ...`.
  `pipeline.py` does the shared work: closed shells, Exact boolean union and cuts, a material role per face, UV unwrap, one baked atlas
  (colour, ambient occlusion in the red channel of the ORM map, emission, roughness), LOD decimation, Draco GLB, preview renders.
  Tiling roof tiles and stone are separate materials. Procedural fallback `?cathedral=procedural` exists.
- When to use Blender (ADR 0003): landmarks, tower crowns, lobbies, kit modules (few instances, rich, seen close). Stay procedural for the OSM city,
  vegetation and anything that changes at run time.
- The game loads GLB with `GLTFLoader` and `DRACOLoader` (decoder in `vendor/draco/`). The models are committed; previews are not.
- Procedural code models still exist: Newtown landmarks and the hand-built parts in `js/landmarks/style.ts` helpers.
- Two ADR facts that changed later: ADR 0004 (three cities) was replaced by ADR 0005 (one real city). Prague and Tokyo are gone from the menu;
  `assets/audio/music/prague.mp3` and `tokyo.mp3` still lie in the folder (reserved tracks; CREDITS says "not wired yet").

### 6.3 Textures, audio, UI assets

- `assets/textures/`: CC0 relief maps (normal and roughness, 512 px, Poly Haven) for asphalt, cobblestone, grass, roof tiles, sandstone, plaster.
  Colours come from procedural canvas textures (`textures.ts`) and vertex colours.
- `assets/levels/kosice/housefacade_*.webp`, `roof_*.webp`: own baked atlases (`housebake.py`) and roof textures.
- `assets/audio/music/*.mp3`: one track per plot plus menu, finale and Newtown (CC0), and four Christmas tracks (`xmas-*.mp3`; sources and licences in `CREDITS.md`).
  Two CC-BY tracks by Kevin MacLeod (`prague.mp3`, `tokyo.mp3`) lie there unused.
  `assets/audio/sfx/*.mp3`: drop, land, thunder, wind, rain, city loop. `assets/audio/SOURCES.md` lists sources.
- `assets/kits/kaykit-city/`: bench, bush, streetlight (KayKit, CC0). `assets/ui/`: foreman portrait, menu picture, the winter loading picture and `stills/`, the pictures of all plots for the plot loader.

### 6.4 `CREDITS.md`

One table: Asset, Author, Source, Licence, Used for. The rule (CLAUDE.md): every external file is listed with URL and licence; CC0 first;
CC-BY only with credit text; OSM data is ODbL. The second half lists the exact CC-BY credit lines to show on the credits screen
(e.g. "Dvorak Polka", Kevin MacLeod, CC-BY 4.0). The credits screen also names the author, Kostiantyn Damaskin (S0009 04).
The two fonts of the UI, Press Start 2P (headings, numbers) and VT323 (text), are listed there too (OFL, loaded from Google Fonts).

---

## 7. The tests

### 7.1 Unit tests (Vitest) — `tests/core/`

- Run with `npm test` (type check first, then `vitest run`). Config: `vitest.config.mjs`. It includes `tests/core/**/*.test.{js,ts}`.
  A small plugin maps `.js` import endings to the `.ts` files.
- 97 test files with 1133 tests, all passing (run 2026-12-23 for S0034; about 4 minutes).
- They test the pure core in Node, with no browser:

| Test file | What it proves |
| --- | --- |
| `run.test.ts` | The `Run` through its public input only: `drop`, events, state. Includes determinism (same input, same events). |
| `collapse-settle.test.ts` | After a collapse the short tower stands still; no second collapse from old sway. |
| `wind-lean.test.ts` | The hook leans downwind with a soft cap; a storm cannot throw it off. |
| `weather.test.ts`, `weather-draw.test.ts` | Weather by floor; the seeded draw: floors 0 to 9 clear, harder plots worse, same seed same weather. |
| `balance.test.ts`, `difficulty-balance.test.ts` | The balance bot (`core/bot.ts`, seeded) plays the district: completion rates per plot stay in wide bands; Easy, Normal, Hard tiers; tutorial ease. |
| `district.test.ts`, `district-progress.test.ts`, `levels.test.ts` | Plot requirements, stars, residents, saved progress, level data (plot order, targets). |
| `road-plan.test.ts`, `road-traffic.test.ts`, `road-transit.test.ts`, `lane-coverage.test.ts`, `parking.test.ts` | Road plan from real plot data; traffic stepped with a fixed step; buses and trams; every reachable lane gets traffic; parking bays never touch a lane. |
| `crossings.test.ts`, `signals.test.ts`, `signal-heads.test.ts` | Zebra rules, walk lamps, signal heads agree with the cars. |
| `lang.test.ts` | The three languages: same keys, no empty text, same numbers and names, plurals, letters the fonts have, the switch. |
| `placement.test.ts`, `geometry-audit.test.ts`, `bed-gaps.test.ts`, `smooth-streets.test.ts` | Nothing stands where it cannot; kerbs, layers, overlaps; no gaps in beds. |
| `even-roads.test.ts` | Rules of the street surface, and unevenness per plot, tile and seam against `tests/even-limits.json` (numbers may only go down). After a change of the street rules run `node scripts/build-osm-level.mjs kosice corridor`, then `node scripts/road-patches.mjs kosice` (a slit on the line where a near ring hands over is taken from the tiles, so they come first). |
| `crossing-lines.test.ts`, `courts.test.ts`, `draw-range.test.ts` | One straight crossing per arm; one owner for the ground of the landmarks; no draw distance below what plot, free camera and approach need. |
| `flight-path.test.ts`, `intro-path.test.ts`, `menu-path.test.ts`, `freecam.test.ts`, `corridor.test.ts` | Camera paths are smooth, clear of buildings, and the same every time. |
| `story.test.ts`, `tutorial.test.ts`, `typewriter.test.ts`, `foreman-pose.test.ts` | Story and tutorial rules and timing; Fero pose maths. |
| `christmas.test.ts`, `winter-trees.test.ts` | Season rules, plan of stalls and garlands clear of obstacles. |
| `near-plane.test.ts`, `still-keys.test.ts`, ... | One small file per small rule of the picture and the loader. |
| `gfx.test.ts`, `building-types.test.ts`, `custom.test.ts`, `dayarc.test.ts`, `music-tracks.test.ts`, ... | Presets, building-type traits, custom mode, time of day, track data. |

(The descriptions above come from the files' first comment lines and names; I did not read every test body.)

### 7.2 Browser checks (Playwright + system Chrome) — `tests/browser/`

Need the game served (`npm run serve`, or `npm run preview` with `--app http://localhost:8001`). They use `window.__debug` hooks (`js/debug.ts`).

`tests/browser/check.mjs` (the one in `npm run check`) has commands `all`, `shots`, `perf`, `flicker`, `audit`:

| Command | What it proves |
| --- | --- |
| `audit` | For each plot: every placed object (trees, benches, shops, stalls ...) against real sizes of houses, roads, lanes, tracks, water, plaza; plan against built scene; geometry sweep. Any finding fails. |
| `flicker` | Z-fighting test: two frames with a 4 mm camera move (`depth`) or a 4 cm sun move (`shadow`); the share of changed pixels must stay below a limit (1 % and 0.2 %). |
| `perf` | Frame time over 360 frames: p90 must be within the budget (default 18 ms); prints fps, draw calls, triangles. |
| `shots` | Screenshots of the start and a mid-run state. A simple bot drops blocks when they are over the tower top. |
| (always) | Fails if the page logged console errors. `--quality all` runs Low, Medium and High in turn. |

Other scripts (by file header; one-off or topic checks, many named after tickets such as `s6-34-...` = S0006 ticket 34):

| Script | What it proves |
| --- | --- |
| `s6-34-traffic-soak.mjs` | Soak of vehicles: simulated minutes per plot; counts U-turns, red-light runs, overlaps, walkers on asphalt outside zebras. |
| `s6-24-traffic.mjs`, `s5-07-traffic.mjs` | Traffic from the game cameras: jumps, vehicles in houses, standing too long, pop-in. |
| `s6-36-crossing-strip.mjs`, `s6-35-signal-strip.mjs` | Frame strips: walkers wait and cross, cars stand before the stripes; signal heads and queues. |
| `draw-calls.mjs`, `gpu-leak.mjs` | Draw calls with a full district; GPU memory over plot changes (details of limits: not verified). |
| `audio-check.mjs` | Music director states (menu, calm, streak, danger, dropout, win), mute, sliders, synth fallback. |
| `s6-07-tutorial.mjs`, `s6-08-story.mjs` | Tutorial steps and Fero pointing; story, subtitles, finale and credits. |
| `s6-13-weather.mjs`, `s6-14-christmas.mjs`, `s6-53-winter.mjs` | A shot of every weather and its frame time; Christmas setting, market clear of traffic, finale; winter trees. |
| `s6-23-settings.mjs`, `s6-30-freecam.mjs` | Graphics rows and presets survive reload; free camera limits and exact resume. |
| `s16-corridor.mjs`, `s28-far.mjs`, `s28-rails.mjs` | City tiles on flights and in the finale; draw distance; rails that stay visible far away. |
| `s40-terasa-places.mjs` | The places at Terasa reported in S0040, near and far, and that the ground of the courts has one owner. |
| `s26-burst.mjs`, `s26-attribute.mjs` | What flickers in the distance and which surface causes it. |
| `s22-blizzard.mjs`, `s27-loaders.mjs` | The blizzard; the loading screens per season. |
| `s36-weather.mjs`, `s36-sound.mjs` | Shots and frame times of every weather, day and night, game and free camera; the sound of every weather measured (loudness, spectrum, seams, fades, live game). |
| `s24-pause-confirm.mjs` | The pause asks before Restart and Quit to menu throw a run away: mouse, keyboard, touch, Cancel, Esc, no block placed, pause opened again. |
| `s37-languages.mjs` | Every screen in the three languages at four window sizes: cut or overlapping text, leftover English, fonts, the switch in a paused run. `--lang`, `--size`, `--css`. |
| `s39-settings-focus.mjs` | Hover, leave, click, keys, keys after the mouse and touch in Settings; the focus mark is not covered and no control moves; the same mark on title, new game, high scores and pause. |
| `s35-hud-panel.mjs` | The Anchor and Steady buttons are as wide as the bars above them at five screen sizes, nothing cut, clear of the target line; `--lang en,sk,ru`. |
| `plot-run.mjs`, `newtown-run.mjs`, `district-life.mjs` | Scripted district runs, result screen, finished towers on the next plot. |
| others (`s5-*`, `s6-*`, `*-shots.mjs`) | Screenshot and review tools for tickets. Not all are checks. |

Soak = a long run (simulated minutes) that counts errors; here mostly of traffic.

Screenshots go to `tests/browser/out*` (git-ignored). The 125 scripts there are a mix of checks and tools; I did not read all of them.

---

## 8. Work process and the task list

### 8.1 Process (from `CLAUDE.md` and `work/`)

1. **Brief.** `docs/BRIEF.md` holds goals and every decision from the grilling rounds (questions that settle a plan), including playtest rounds.
2. **Terms and decisions.** New words go to `GLOSSARY.md`. Hard decisions go to `docs/adr/` (0001 folder build, 0002 remove City mode,
   0003 Blender pipeline, 0004 three cities (superseded), 0005 one real city).
3. **Plan.** `work/plans/<ID>-<topic>.md`: problem, decisions, testing. Lines `**Type:**` and `**Status:**`.
4. **Tickets.** `work/tasks/<ID>-<topic>/NN-*.md`. Status: `ready-for-agent` -> `claimed` -> `done`. Acceptance criteria are checkboxes. A "Comments" part keeps notes.
5. **One task = one branch `s/<ID>-<topic>` = one pull request into `main`.** Commit message: `<ID> <NN>: summary`.
6. **Agents.** `.claude/agents/` has helper definitions (builder, modeler, reviewer, runner, scout); `docs/agents/model-routing.md`
   says which model does which job. This is a process for working with AI tools, copied from another repo ("Alium").
7. **Rules** (`CLAUDE.md`): deterministic physics; every external asset in `CREDITS.md`; original work only (no copied name, art, music, levels, rules);
   quality presets stay (Low must run on a phone); UI text English, in one place.

### 8.2 Tasks S0001 to S0041

Plans are in `work/plans/`, tickets in `work/tasks/`. Later tasks are small and have tickets only; S0015, S0016 (plan only), S0019, S0021 and S0022
have no ticket folder, their record is the commits. Everything below is merged into `main`, except S0034, which is this refresh of the documents.

| ID | One line |
| --- | --- |
| S0001 | Visual overhaul: folder build with per-level assets, post-processing and light, floor flicker fix, taller floors, levels with stars, OSM near ring for Kosice, landmarks, music. Later also Blender pipeline pilot. (40 tickets; most other cities were dropped.) |
| S0002 | District mode: five plots per city, plot progress and residents, district map screen, and the fictional city Newtown. |
| S0003 | TypeScript: tooling, then core, UI, audio, rendering and all remaining modules converted, `strict` everywhere (5 tickets). |
| S0004 | Kosice polish: placement audit, Blender landmarks and house kit, trams, baked far facades, birds, street life, pixel UI, Business centre plot (20 tickets). |
| S0005 | Live 3D menu with boot loader, plot flights, real relief from elevation data, the far city from OSM, DPMK buses, stops with people, the construction site (15 tickets). |
| S0006 | A living, tidy Kosice: signals and bus lines, foreman Fero (model, tutorial, story), weather variety, Christmas Kosice, soundtrack per plot, graphics settings, free camera, pedestrians, Kulturpark rebuild, public build (about 57 tickets). |
| S0007 | Roads and traffic: road plan from OSM lanes, new traffic simulation, buses and trams, parking, all plots, network capacity, bike route and old tram tracks (9 tickets; ticket 08, busier streets, still says `claimed`). |
| S0008 | Kosice buildings and places: Galeria car park and life, closed Aupark, casino and hotel, Dargov, monument square, Kulturpark ground, Urban mall (11 tickets). |
| S0009 | Plots, camera and story: new plot order Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral (targets 12/14/16/20/22), one start view and no camera jump, Fero's story, Prague and Tokyo out, author in credits. 5 tickets. |
| S0010 | Picture and weather: sharper picture, longer shadows on High, fog hides the crane and far city, smooth changes, whole city loaded for the finale (4 tickets; in 03 one series of screenshots at the end of a run is still open). |
| S0011 | Crane and blocks: the wind never takes the hook out of reach, the power "Steady", a new crane model, textures of the special blocks. |
| S0012 | Christmas Kosice campaign: opens after the epilogue, its own story lines, snow on roofs, Santa's sleigh, holiday music. |
| S0013 | Demo fixes: walk lamps agree with walkers, people on every crossing, Christmas loads before play, calm clouds. |
| S0014 | The hidden "Thunder of Zeus" slot in the casino (play money). |
| S0015 | Polish and speed: cascaded shadows and temporal anti-aliasing on High, walkers that avoid each other, faster start, fewer draw calls. |
| S0016 | The detailed city between the plots, baked into tiles, for flights and the finale. |
| S0017 | The finale and flights show the towers the player really built; fireworks and a snowy city at Christmas. |
| S0018 | The Slovak documentation for the course (three PDFs). |
| S0019 | Ambient occlusion without bands or ghosts; special blocks in the style of the plot. |
| S0020 | DUETT I and II and the leasing building by Aupark. |
| S0021 | One haze for every material, light of the finale, the crane behind the menu clear of the tower. |
| S0022 | One snow system: calm festive snow and a gusting blizzard. |
| S0023 | Review of the hand-made landmarks against photos (9 tickets). |
| S0024 | The pause asks before it throws a run away. |
| S0025 | The course documentation brought up to date (the screenshots were taken again in S0034). |
| S0026 | Less flicker in the distance (depth for the temporal anti-aliasing, near plane by height); Aupark's shops at night. |
| S0027 | Loading screens and trees of the right season. |
| S0028 | Tram rails visible from far away, haze on the cathedral, longer draw distance on flights and in the finale. |
| S0029 | Even streets: one street surface for the plots and the city tiles, measured by tests. |
| S0030 | Crane cables on High; texts of the plot loader. |
| S0031 | Course documentation and this guide after S0026 to S0030. |
| S0033 | At most 265 draw calls on Low: people, bicycles, floors and particles are drawn together; walkers keep off the asphalt; no loose pavement ends. |
| S0034 | Course documentation and this guide after S0033 to S0041: texts, all screenshots, counts, PDFs. |
| S0035 | The Anchor and Steady buttons are as wide as the bars above them. |
| S0036 | Every weather reviewed: air, ground and light answer to the wind; a sound for every weather. |
| S0037 | Slovak and Russian in the settings and in the whole game. |
| S0038 | A browser without Web Audio plays without sound instead of failing. |
| S0039 | Settings: hover for the mouse, a whole focus mark for the keyboard, filled sliders. |
| S0040 | The places at Terasa: straight crossings, one owner for the ground of Galeria and the Magistrat, longer draw distances and street furniture beyond the plot. |
| S0041 | The finale on High draws people and bicycles together; no house in the yard of a landmark; no line and no other green along the tile borders. |

---

## 9. Ten likely teacher questions

**1. Why Three.js, and not a game engine?**
It runs in any browser with no install, which is good for sharing a university project. It is plain JavaScript and gives
full control: custom shaders, instancing, post-processing. A big engine would be heavy to load and hide the code I want to show.
The version is pinned (r160) and vendored in `vendor/`, so the build does not change under me.

**2. Why TypeScript?**
The code grew to about 39 000 lines. Strict types catch mistakes when I change shared data (`types.ts`, `levels.ts`).
`npm test` runs the type check before the unit tests. The migration was task S0003 (5 tickets).

**3. Why a deterministic core?**
So the same input gives the same result. That makes tests simple (run in Node, no browser) and fair (a balance bot can measure how hard a plot is).
The physics runs on a fixed step (1/120 s), not on frame time, so a slow computer plays the same game.
Honest detail: the weather seed of a run is random (`Math.random` in `game.ts`), but given a seed the weather is fully determined.

**4. How is the tower stability computed?**
For every floor, the combined centre of mass of all floors above it is compared with the floor below (`ratios` in `physics.ts`).
If it stays outside the half-width for 0.3 s, that part falls. The sway is a damped spring, so wind and bad landings also push the tower.

**5. How do you keep performance good, including on phones?**
- Three quality presets (`core/gfx.ts`): Low has no shadows, cheap FXAA, 100 % render scale and fewer people, cars and props.
- Instancing: houses, trees, props, cars and fences are `InstancedMesh`, so draw calls stay low (the walls of every house are instances of a few modules).
- Levels of detail: cars, buses, models and far facades have simpler versions; far houses are flat quads using a baked atlas (`baked-facades.ts`).
- Work is done behind a loader (build, compile shaders, upload textures) so nothing is built during play or flights.
- Checks: `check.mjs perf` (frame time budget), `draw-calls.mjs`, `gpu-leak.mjs`. The brief sets goals (60 fps on High on a laptop, Low playable on a phone, about 300 draw calls);
  I did not measure a phone myself, so be careful to say "designed for" rather than "proved on a phone".

**6. How is real city data used?**
OpenStreetMap is downloaded by scripts (`scripts/build-*.mjs`) into compact JSON and binary files committed in `assets/levels/kosice/`.
The game builds streets, houses, parks, water, lanes, bus lines, tram stops and crossings from them. Terrain comes from open elevation data (AWS Terrain Tiles).
Landmarks stand at real positions. The data is ODbL, so it is credited in `CREDITS.md`.

**7. What about licences and originality?**
Every external file is listed in `CREDITS.md` with source and licence (CC0 first; CC-BY with the exact credit lines; OSM is ODbL with attribution).
Models are my own work built by Blender scripts. The brief says the project must be original: no name, art, music or rules copied
from existing tower-stacking games. That is why City mode was removed (ADR 0002). The old working title is still in a few places (the repository folder, the old storage keys `tb3d_*`, a made-up brand on a billboard in `textures.ts`).

**8. How do you test?**
Unit tests (Vitest, 97 files) on the pure core, plus the type check, with `npm test`.
Browser checks (Playwright) on the real game: audit of object placement, z-fighting (flicker) test, frame-time budget, traffic soaks, screenshot reviews.
The audits fail the check if a house stands on a bike lane or surfaces overlap. I cannot claim that every check passes today, because I did not run them for this guide.

**9. How did you organise the work?**
Brief, then grilling rounds, then a plan per task, then small tickets, one branch per task (section 8). Decisions are in ADRs.
The repo also has agent definitions and a model-routing note: be ready to say honestly how you used AI tools in the work and what you reviewed yourself.

**10. What is not finished, and what would you do next?**
All planned tasks are built (section 8.2). Open by its ticket is a last point of S0007 08 (left-turn arrows and permissive left turns); a final playtest on a phone
(S0001 31) is the developer's. Some old tickets still say open although later tasks covered them (birds, buses, Galeria, Kulturpark, deploy).
Other cities (Prague, Tokyo) were dropped on purpose (ADR 0005).
Known weak points to expect questions about: some streets are still uneven where the map data is (`tests/even-limits.json` holds the numbers),
detail outside the plots exists only between them, `physics.ts` sits outside `core/` although it is pure, and `js/corridor.ts` is no longer used.
