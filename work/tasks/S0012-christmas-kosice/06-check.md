# 06: Check of S0012

**What to build:** A review by someone who did not build it: play the Christmas campaign from unlock to its epilogue, the normal game with
the theme on and off, High and Low, phone.

**Blocked by:** 01 to 05

**Type:** chore
**Status:** done

- [x] Budget of the plan kept; no brand marks; every asset in `CREDITS.md`
- [x] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` works

## Comments

Independent final review completed on 2026-12-19 against `http://localhost:8034` (branch `s/S0012-christmas-kosice`).

### Fixes made during review
- `CREDITS.md`: added the missing project-asset row for `assets/models/sleigh.glb` (`scripts/blender/sleigh.py`, zero brand marks) so every asset added in S0012 is recorded alongside the other winter/Christmas GLBs and holiday tracks.
- `js/strings.ts`: moved the two Wikimedia Commons holiday track credit lines right below `'OpenGameArt (CC0)'` in `S.story.credits` so the OpenGameArt CC0 tracks and Wikimedia Commons CC0/PD tracks are grouped accurately on the credits roll.

### End-to-end Playwright verification (`work/tasks/S0012-christmas-kosice/shots/06/`)
- **Christmas Kosice campaign (High, 1280x720):**
  - Fresh profile (`xmas: 'off'`): `[data-enter-xmas]` shows locked with hint (`01-menu-locked.png`).
  - After normal epilogue seen (`skyline_story_v1`): card unlocks (`goal 1300 residents`, `02-menu-unlocked.png`).
  - Entering campaign reloads with `sessionStorage.skyline_campaign = 'xmas'`, opens `#sMap` directly (`03-xmas-map.png`), forces Christmas theme ON while leaving `settings.xmas = 'off'`, sets targets `[18, 20, 24, 28, 32]` and stricter stars (`twoMaxLivesLost: 0`, `threeMinPerfect: 0.6`), writes `skyline_xmas_unlock_v1 = true`, and leaves `skyline_district_v1` untouched.
  - Terasa prologue + briefing (`?story=1`, also verified with `?story=1&tutorial=1` and unseen tutorial): single Fero in Santa hat, `#tut` stays hidden, 3-line prologue flows into 3-line Terasa Advent briefing (`04-xmas-prologue.png`, `05-xmas-terasa-briefing.png`), plays `xmas-town.mp3`.
  - Cathedral briefing + gameplay: 3-line Fairytale Christmas briefing (`06-xmas-cathedral-briefing.png`), `Target 0 / 32`, `xmas-silent.mp3`, snow on all pitched tile roofs (near houses, Cathedral, St. Urban's tower, far city; zero orange tile roofs), lit Hlavna garlands (`christmasClear().bad === 0`), Santa's sleigh orbiting with live gallop (`legDelta = 0.644`), hidden hot-air balloon, day `draws = 5`, night `draws = 7` with lantern + Rudolph nose glow sprites (`07-xmas-cathedral-day.png`, `08-xmas-cathedral-night.png`, `09-xmas-sleigh-day.png`, `09b-xmas-sleigh-night.png`, `09c-xmas-hlavna-garlands-night.png`, plus `shots/04/game-day.png` and `shots/04/game-closeup-night.png`).
  - Cathedral win -> 3-line New Year's Eve epilogue (`10-xmas-nye-epilogue.png`) -> New Year's Eve fireworks finale (`11-xmas-nye-fireworks-finale.png`, `Fireworks` particles blooming, rooftop crew, `xmas-lights.mp3`, updated credits) -> festive end card (`Happy holidays from the whole crew!`). Zero console/page errors.
- **Normal game with Christmas theme ON (`xmas: 'on'`, `?story=1&tutorial=1`):**
  - Unified One Fero greeting + tutorial on Terasa (`#tut` only, `#story` hidden, Santa hat on, `Target 0 / 12`, balloon hidden, sleigh active, `12-normal-xmas-on-one-fero.png`). Skipping marks `prologue` and `start:terasa` seen so no second Fero appears; `xmas-town.mp3` plays. Zero errors.
- **Normal game with Christmas theme OFF (`xmas: 'off'`):**
  - Zero `xmas-*.mp3` requests and zero `sleigh.glb` requests; hot-air balloon visible (`sleighInfo().loaded === false`), normal `cathedral.mp3` music, normal target `22`, normal orange tile roofs (`13-normal-xmas-off-cathedral.png`). Zero errors.
- **Low preset (`1280x720`) & Phone portrait (`390x844`, `dpr: 2`, `isMobile: true`, Low):**
  - Low Cathedral ON: snowy roofs, garlands (`auditBad = 0`), sleigh LOD2, day & night clean (`14-low-xmas-cathedral-day.png`, `15-low-xmas-cathedral-night.png`), `258` draw calls (`<= 265`), `p50/p90 = 16.7/16.7 ms` (vs Low OFF `243`).
  - Phone 390x844: zero horizontal overflow across New Game menu (`16-phone-menu-new.png`), Christmas district map (`17-phone-xmas-map.png`), prologue dialogue (`18-phone-xmas-prologue.png`), and Terasa gameplay HUD (`19-phone-xmas-gameplay.png`, `Target 0 / 18`, `217` draw calls, `p50/p90 = 16.7/16.7 ms`, 0 errors).

### Budget, brands, credits & draft lines
- **Draw calls:**
  - `check.mjs all` High: **1090** draw calls (`<= 1143`, `p50 16.7 ms / p90 16.7 ms`, 60 fps, 0 audit findings on plots 0–4, all flicker checks PASS).
  - `check.mjs all` Low: **254** draw calls (`<= 265`, `p50 16.7 ms / p90 16.7 ms`, 60 fps, 0 audit findings on plots 0–4, all flicker checks PASS).
  - S0012 delta over S0013 baseline: snow-on-roofs is shader-only (`+0` draws), garlands reuse existing instanced meshes (`+0` new meshes), Santa's sleigh is `5` meshes by day (`+2` net over the `3`-draw-call hot-air balloon it replaces, `7` at night with glow sprites) — well within High `<= +20` and Low `<= +5`.
- **Holiday music size:** `xmas-lights.mp3` (1,650,525 B) + `xmas-town.mp3` (1,650,525 B) + `xmas-silent.mp3` (1,621,965 B) = **4,923,015 bytes (4.92 MB)** (`<= 6 MB`), lazy-loaded only when Christmas is active.
- **Brand marks & credits:** Zero foreign brand marks in `scripts/blender/sleigh.py`, `assets/models/sleigh.glb`, or S0012 UI/strings; all 3 external holiday tracks (Wikimedia Commons URLs + CC0 1.0 / Public domain licences) and `sleigh.glb` are documented in `CREDITS.md`.
- **Draft story lines (approval pending):** Fero's draft English Christmas lines in `js/strings.ts` (`S.xmas.normalPrologue`, `S.xmas.prologue`, `S.xmas.campaignStart`, `S.xmas.epilogue`) remain explicitly marked as **DRAFT awaiting the developer's approval before shipping**.

### Automated checks & build
- `npx tsc --noEmit && npx vitest run`: PASS (60/60 test files, 768/768 tests).
- `node tests/browser/check.mjs all --app http://localhost:8034 --quality high`: PASS (1090 draw calls, 0 console errors).
- `node tests/browser/check.mjs all --app http://localhost:8034 --quality low`: PASS (254 draw calls, 0 console errors).
- `npm run build`: PASS (`built dist/ (1512 KB of JS)`; confirmed `dist/assets/models/sleigh.glb` and `dist/assets/audio/music/xmas-{lights,silent,town}.mp3` bundled).
