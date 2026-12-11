# 08: Story between plots and a finale

**What to build:** developer: "a little story between locations: the builder says something at the start and end of each level, and in the finale something
more." A small original arc: Fero's crew builds across Kosice, from Terasa's panel blocks to the old town; each plot has a start line, an end line
(reacting to the result: stars, perfect count), a subtitle line during the flight (05). Finale after the cathedral plot: the crew on the roof at sunset, the
camera over all five towers, credits roll. All text in `js/strings.ts`.

**Blocked by:** 05, 07.

**Type:** feature
**Status:** claimed

- [ ] Script of all lines in Comments; screenshots of a start, an end and the finale.

## Comments
**2026-12-11 (skyline-builder) PAUSED, work in progress, Status stays claimed.**
Done and committed (typecheck green, `tests/core/story.test.ts` 12 tests green):
- `js/core/story.ts`: pure rules (PLOT_ORDER, seen list `skyline_story_v1`, start/end/flight line choice, end variants lost/one/two/three plus perfect note, `finaleDue` after a won cathedral run, `flightLineIndex`).
- `js/core/finale-path.ts`: `buildFinale(waypoints, dur, ground, minAbove)`, Catmull-Rom camera path with eased legs, height kept above the ground.
- `STORY` numbers in `js/config.ts`; `S.story` in `js/strings.ts` (start, end per plot and variant, perfect note, two flight subtitles per plot, three finale lines, credits incl. the three required CC-BY lines); `loadStorySeen/saveStorySeen` in `js/settings.ts`; string keys `set.story`, `set.storyReplay`.
Next steps (nothing of this exists yet):
1. `index.html` + `css/style.css`: start bubble `#story` (same look as `#tutBox`), `#plotStory` card inside `#sPlot`, `#introSub` subtitle above the lower bar in `#sIntro`, `#finale` overlay (bubble with Fero, scrolling credits, Skip/Close), settings row `#btnStory` (Replay).
2. `js/story-ui.ts`: draw start line at `showHud` (skip when `tutorial.active()`; hold the game like the tutorial), end line in `plotDone`, subtitles via `game.intro.onShot` using `flightLineIndex`; off under `navigator.webdriver` unless `?story=1` (`?story=0` off), same as `tutorialAllowed`.
3. Finale: in `ui.plotDone`, when `finaleDue`, run it before the result screen: `game.finale = {t, path}` and a branch in `js/main.ts` camera (like `game.intro`), clear weather and `hour: STORY.sunsetHour`, towers visible; waypoints = roof of the live tower, overview behind the cathedral, then low past each counted tower in story order (positions from `plotOffset` as in `showDistrictTowers`), legs weighted by length, back to the roof; crew on the roof = foreman.glb plus `STORY.crew` `makePerson` figures with hard hats; `Music.finale(true)` while credits roll, `Music.finale(false)` on Skip/Close, then show `sPlot`.
4. `tests/browser/s6-08-story.mjs` (seed district progress, run to the cathedral) and screenshots in `shots/08/` (start, end, flight subtitle, finale, desktop and phone); `npm test`, `check.mjs all`; full line script in these Comments; tick the box, Status done.
Open: crew figures are the game's generic site figures, not new models; towers 1.5 km away are small in the overview (be honest in the final Comments).
