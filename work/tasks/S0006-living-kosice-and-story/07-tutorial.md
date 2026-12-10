# 07: Tutorial with the foreman

**What to build:** developer: "add a tutorial at the start: a builder character talks, teaches, shows, tells, highlights." On first play of Terasa the
foreman (06) appears in a speech bubble (portrait + text, tap to continue) and as a 3D figure on the site, and walks the player through: drop a block,
timing the swing, a perfect drop, a combo, wind, population count, losing a life. Each step highlights its UI element or world object (pulse ring /
spotlight) and waits for the player's action. State machine in `js/core/tutorial.ts` (tested), state in localStorage, Skip button, Replay in settings.
Text in `js/strings.ts`.

**Blocked by:** 06 (a placeholder figure and portrait are fine until 06 lands).

**Type:** feature
**Status:** ready-for-agent

- [x] Core test of the step machine (advance, skip, replay).
- [x] Screenshot strip of all steps.

## Comments
**2026-12-10 (skyline-builder):** built.
- `js/core/tutorial.ts` (pure step machine, 14 Vitest tests in `tests/core/tutorial.test.ts`: advance, wait for the player's action, skip, replay, storage, first-play-of-Terasa rule). Nine steps: welcome, drop, timing, perfect, combo, wind, population, lives, done.
  Tap steps (welcome, wind, population, lives, done) hold the game still; action steps (drop, timing, perfect, combo) let it run and wait for a landing / a perfect / a combo. The two luck steps (perfect after 3 drops, combo after 4) show "Continue" so nobody is stuck. Numbers in `TUTORIAL` (`js/config.ts`), lines in `S.tutorial` (`js/strings.ts`).
- `js/tutorial-ui.ts`: speech bubble with the portrait (`assets/ui/foreman.png`), pulse ring on the HUD element (combo, wind, residents, hearts) or the world object (the hanging block, the top of the tower, the foreman himself), Skip button, tap / Space / Enter to continue. The 3D Majster Fero (`foreman.glb`, loaded with the new `loadGltf` in `js/assets.ts` so the clips survive) stands beside the site, waves, points, talks, cheers; LOD0 within 25 m, LOD1 beyond. He is 1.6 x scaled so he reads among the site workers, and stands left of the tower on a phone, right of it on a wide screen (clear of the HUD). The camera rises with the tower, so he is on screen for the first floors only; the bubble carries the rest.
- State: `skyline_tutorial_v1` = `{"v":1,"done":true}` (done and skipped both count as seen; a run left half way does not). Settings has a "Tutorial with the foreman" row with a Replay button: it clears the flag and starts Terasa. Only Terasa runs it.
- Automation: the tutorial is off when `navigator.webdriver` is set (Playwright), unless the page is opened with `?tutorial=1`; `?tutorial=0` turns it off for anyone. Existing browser scripts need no change.
- Checks: `npm test` 42 files, 482 tests green; `node tests/browser/check.mjs all --app http://localhost:8009` RESULT PASS (perf p90 16.7 ms, 60 fps, high); `node tests/browser/s6-07-tutorial.mjs` (desktop, `--phone 1`, `--quality low`) all PASS: holds during tap steps, runs through all nine steps with real key / tap input, flag stored, no tutorial on the second run, Replay brings it back, Skip stores the flag, off under automation. Low quality with the tutorial on screen: p50 / p90 16.7 ms (60 fps), desktop and phone.
- Screenshot strip (local, not committed): `work/tasks/S0006-living-kosice-and-story/shots/07/{desktop,phone}-1-welcome ... 9-done`, `10-after`, `11-settings`.
- Open: the foreman does not lip-sync (the `talk` clip loops); no tutorial for other plots or cities. The portrait is the Blender render of ticket 06.
