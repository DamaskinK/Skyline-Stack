# 57: Custom mode replacing Endless (pick location, weather, difficulty, and floor target)

**What to build:** Developer (2026-12-11): "Add a custom mode where you choose the location, weather (or leave it on Auto), difficulty, and how many floors to build (or set Infinite) instead of the Endless mode."

- **Replace the old Endless section on `#sNew`** (`index.html`, `js/ui.ts`, `css/style.css`, `js/strings.ts`), keeping **Districts** (`#districtCards`) and **Difficulty** (`#diffCards`) intact:
  - **Location:** all 5 Kosice plots (`Terasa`, `Juzna trieda`, `Kulturpark`, `Business centre`, `Cathedral square`) plus `Newtown`. Loads the chosen plot's real scene/extract (`loadPlot` for Kosice plots, `start` / Newtown scene for Newtown), `camYaw`/`camScale`, soundtrack, and themed tower blocks (once ticket 29 is wired).
  - **Weather:** `Auto` (uses dynamic seeded weather draw from `WEATHER_PROFILES`) OR fixed weather (`Clear`, `Partly cloudy`, `Overcast`, `Fog`, `Drizzle`, `Rain`, `Snow`, `Storm`), locking the run to that weather with no weather-change countdown.
  - **Floors target:** presets `12`, `16`, `20`, `30`, `50`, and `∞ Endless` (`target: null` = infinite).
  - **Difficulty:** uses the existing `#diffCards` (`Easy`, `Normal`, `Hard`).
  - Persist the player's last custom choice in `localStorage` (`skyline_custom_v1`).
- **Pure rules (`js/core/custom.ts`) & unit tests (`tests/core/custom.test.ts`):**
  - `CustomConfig`, `sanitizeCustom(raw)`, and `buildCustomRunSpec(cfg)` returning the resolved plot/city, fixed vs auto weather segments/profile, target floors (`number | null`), and endless flag.
  - Unit tests verifying fixed vs auto weather, finite target vs infinite, sanitization of invalid inputs, and determinism.
- **`Game.startCustom(cfg)` (`js/game.ts`):**
  - Keep `game.start('endless', ...)` working as a compatible wrapper so existing tests (`check.mjs`, etc.) never break.
  - Custom runs never overwrite district campaign progress and do not trigger the tutorial or story overlays.
  - Finite-target completion shows the result screen cleanly (stars/floors/score without mutating district completion); infinite runs save high scores as before.
- **Browser check (`tests/browser/s6-57-custom.mjs`):**
  - Verify `#sNew` layout on desktop (`1280x720`) and phone (`375x812`): selecting e.g. Kulturpark + Snow + 12 floors vs Infinite, starting the run, and verifying the weather HUD and target HUD.
  - Capture local screenshots in `work/tasks/S0006-living-kosice-and-story/shots/57/` (desktop & phone menu + in-game) and inspect with `read_file`.

**Blocked by:** None (runs cleanly in parallel; themed tower blocks arrive when ticket 29 merges)

**Type:** feature
**Status:** done

- [x] Custom mode UI replaces Endless on `#sNew` (location, weather Auto or fixed, floor target presets + Infinite, difficulty), responsive on desktop and phone, selection persisted in `skyline_custom_v1`.
- [x] `js/core/custom.ts` + `Game.startCustom` + `tests/core/custom.test.ts` pass; finite target completes cleanly without touching district progress; `game.start('endless', ...)` remains compatible.
- [x] `npm test`, `check.mjs all`, and `s6-57-custom.mjs` PASS; local screenshots in `shots/57/` inspected.

## Comments

- Added pure module `js/core/custom.ts` (`CUSTOM_KEY = 'skyline_custom_v1'`, `CUSTOM_LOCATIONS`, `CUSTOM_WEATHERS`, `CUSTOM_TARGETS`, `sanitizeCustom`, `buildCustomRunSpec`) resolving all 5 Kosice plots plus Newtown plaza, `Auto` (`WEATHER_PROFILES`) vs fixed weather lock, and finite target presets (`12`, `16`, `20`, `30`, `50`) vs `Infinite` (`null`).
- Updated `js/core/weather.ts` (`weatherAt`, `nextWeather`) so single-segment fixed weather never loops or returns a next-weather countdown even when `endless` is `true` (Infinite height + fixed weather).
- Added `loadCustomConfig` / `saveCustomConfig` in `js/settings.ts` and `Game.startCustom` in `js/game.ts` while keeping `Game.start('endless', ...)` compatible. Guarded `story-ui.ts` (`maybeStart`), `music.ts` (`finale`), `ui.ts` (`#hReq`), and `game.ts` (`finishPlot`) on `mode === 'plot'` so custom runs use the plot's scene, camera framing, music, and themed blocks without triggering tutorial/story or mutating district progress.
- Replaced `#modeCards` on `#sNew` (`index.html`, `css/style.css`, `js/ui.ts`, `js/strings.ts`) with responsive Custom run controls; verified on desktop `1280x720` and phone `375x812` via `tests/browser/s6-57-custom.mjs`.
