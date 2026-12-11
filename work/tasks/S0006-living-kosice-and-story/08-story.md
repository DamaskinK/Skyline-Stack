# 08: Story between plots and a finale

**What to build:** developer: "a little story between locations: the builder says something at the start and end of each level, and in the finale something
more." A small original arc: Fero's crew builds across Kosice, from Terasa's panel blocks to the old town; each plot has a start line, an end line
(reacting to the result: stars, perfect count), a subtitle line during the flight (05). Finale after the cathedral plot: the crew on the roof at sunset, the
camera over all five towers, credits roll. All text in `js/strings.ts`.

**Blocked by:** 05, 07.

**Type:** feature
**Status:** done

- [x] Script of all lines in Comments; screenshots of a start, an end and the finale.

## Comments
- **What was built**:
  - `js/core/story.ts` & `js/core/finale-path.ts` (`tests/core/story.test.ts` 13 tests): pure story progression rules (`PLOT_ORDER`, `skyline_story_v1` seen list, start/flight/end line selection, `lost | one | two | three` + perfect note, `finaleDue` on won Cathedral run, `flightLineIndex`) and Catmull-Rom eased `buildFinale` camera path clamped above terrain.
  - `js/config.ts`, `js/strings.ts`, `js/settings.ts`: `STORY` timing/camera constants, `S.story` text and `CREDITS.md` credits (including all three required CC-BY 4.0 attributions), and `loadStorySeen` / `saveStorySeen`.
  - `index.html`, `css/style.css`, `js/story-ui.ts`, `js/ui.ts`, `js/game.ts`, `js/main.ts`, `js/assets.ts`, `js/dialogue-ui.ts`, `js/site-life.ts`:
    - Flight subtitles (`#introSub` above the lower letterbox bar in `#sIntro`) wired via `game.intro.onShot` and `flightLineIndex`.
    - Plot start dialogue (`#story`) using `createDialogue` + `loadFreshGltf` (`foreman.glb` live 3D walk-in, hold, typewriter + voice blips, tap-to-finish, dismiss walk-out, skipped during tutorial, suppressed under `navigator.webdriver` unless `?story=1`, disabled with `?story=0`).
    - Plot result story card (`#plotStory` inside `#sPlot`) with responsive phone layout so all action buttons stay in viewport.
    - Settings `#btnStory` (`Replay`) resetting `skyline_story_v1`.
    - Cathedral sunset finale (`#finale`): `STORY.sunsetHour` (`19.3`), clear weather, wide flight shadows, district towers visible, timber observation terrace with `foreman.glb` + `STORY.crew` (`3`) dressed `makePerson` hard-hat crew (`dressWorker`), `Music.finale(true)`/`Music.finale(false)`, three timed Fero lines, scrolling credits, and Skip/Close -> `#sPlot`.

- **Full line script** (`Foreman Fero`, `js/strings.ts`):
  - **1. Terasa (`terasa`)**
    - *Flight 0*: `Back to where it all began.`
    - *Flight 1*: `Terasa, the panel blocks. Almost home.`
    - *Start*: `Back on Terasa, where I laid my first panel. Every road to the old town starts at these blocks.`
    - *End (lost)*: `That one fell over, but panels always do on the first try. The crew is laughing with you, not at you. Try again.`
    - *End (1 star)*: `A tower stands on Terasa! A bit wobbly, but it stands. The road to the old town is open.`
    - *End (2 stars)*: `Neat work on Terasa. My granddad would nod at that tower. On to Juzna trieda!`
    - *End (3 stars)*: `Three stars on the first plot! The crew wants to carry you on their shoulders. Almost.`
  - **2. Juzna trieda (`juzna`)**
    - *Flight 0*: `Off we go, along the tram lines of Trieda SNP.`
    - *Flight 1*: `Juzna trieda ahead. See how wide the street is?`
    - *Start*: `Juzna trieda. Wide street, tall plans. The crew is ready, so keep the crane steady.`
    - *End (lost)*: `The street gave us a hard time. Shake it off, have a coffee, and we go again.`
    - *End (1 star)*: `Juzna trieda has a new tower. It is not pretty yet, but it is ours. Next stop: Kulturpark!`
    - *End (2 stars)*: `Good, solid floors. The tram drivers are waving at us. On we go!`
    - *End (3 stars)*: `Perfect work. Even the Steel Arena looks a bit jealous. Kulturpark next!`
  - **3. Kulturpark (`kulturpark`)**
    - *Flight 0*: `Along Sturova and Zizkova. Kosice is a city of long streets.`
    - *Flight 1*: `Kulturpark, the old barracks. Now a park.`
    - *Start*: `Kulturpark, the old barracks. Soldiers marched here once. We only march up: floor after floor.`
    - *End (lost)*: `The old barracks held its ground this time. We learn from it. One more go?`
    - *End (1 star)*: `Standing in the park, and the kids from the court are cheering. Business centre next.`
    - *End (2 stars)*: `Fine work. The park has a proper tower now, and the crew took the tie canopy for a rest stop.`
    - *End (3 stars)*: `A star-studded tower in Kulturpark! The soldiers would have saluted. Business centre is next.`
  - **4. Business centre (`hlavna-south`)**
    - *Flight 0*: `Straight down Sturova, to the business centre.`
    - *Flight 1*: `Glass towers! Ours will be taller. Almost.`
    - *Start*: `The business centre. Glass and steel, and not one crooked floor. Our tower must keep up with them.`
    - *End (lost)*: `The glass towers laughed, just a little. Let us show them next time.`
    - *End (1 star)*: `It stands among the offices. Not the tallest, but nobody here has built one like it. Cathedral next!`
    - *End (2 stars)*: `Steady, sharp and tidy. The office people stop and watch the crane. One plot left!`
    - *End (3 stars)*: `Best tower on Sturova street, and it is ours! Only the cathedral is left now.`
  - **5. Cathedral square (`cathedral`)**
    - *Flight 0*: `Through the old streets, to the heart of the city.`
    - *Flight 1*: `There is St Elisabeth. Our last plot lies right below her.`
    - *Start*: `Cathedral square, the last plot. St Elisabeth is watching us from here. Make this one a tower to remember.`
    - *End (lost)*: `So close to the end, and the tower lost its nerve. Breathe. The cathedral can wait for us.`
    - *End (1 star)*: `We did it! The tower stands beside St Elisabeth. Come up to the roof with us.`
    - *End (2 stars)*: `A tower worthy of the old town! Come up to the roof, the sunset is waiting.`
    - *End (3 stars)*: `Three stars at the cathedral! Nobody in Kosice will forget this one. Up to the roof with us!`
  - **Perfect note** (`>= 8` perfects on any won plot): `{n} perfect drops! Even the crane driver is proud of your hands.`
  - **Finale** (3 lines, `9 s` each):
    1. `We did it! Look: five towers, and one road from the panel blocks to the old town.`
    2. `My granddad laid panels in Terasa. He would have loved this view.`
    3. `Thank you, builder. The crane is yours whenever you want it.`
  - **Credits**: `Skyline Stack — A tower for every part of Kosice` + sections (`The project`, `Foreman Fero and the crew`, `Music` incl. Kevin MacLeod CC-BY 4.0 lines for *Dvorak Polka* and *Neon Laser Horizon*, `Sounds` incl. knufds *City Ambiance (New York)* CC-BY 4.0, `Models, textures and sky`, `Maps and relief`, `Fonts and code`, `Thank you for playing`).

- **Honest visual notes / open limitations**:
  - The 3 additional rooftop crew members next to `foreman.glb` are the game's generic `makePerson` site figures dressed with hard hats and vests (`dressWorker`), not bespoke character models.
  - Towers ~1.5 km+ away (e.g. Terasa) appear small in the high sunset overview over the Kosice basin, and beyond `800 m` (`REAL_M`) are rendered as simplified far-tower silhouettes rather than full floor-by-floor geometry.

- **Checks**:
  - `npm test` (`tsc --noEmit && vitest run`): `49` test files, `535` tests `PASS` (incl. `tests/core/story.test.ts` (13)).
  - `node tests/browser/s6-08-story.mjs --app http://localhost:8016`: `PASS` on desktop (`1280x720`, finale frame `p50 16.7 ms`, `p90 16.7 ms`) and `--phone 1` (`375x812`, finale frame `p50 16.7 ms`, `p90 16.7 ms`), 0 console errors.
  - `node tests/browser/check.mjs all --app http://localhost:8016`: `PASS` on `high` (`p50 16.7 ms`, `p90 16.7 ms`, 60 fps) and `--quality low` (`p50 16.7 ms`, `p90 16.7 ms`, 60 fps), 0 console errors.
  - `node tests/browser/s6-07-tutorial.mjs --app http://localhost:8016`: `PASS` (regression check for `dialogue-ui.ts` `loadFreshGltf`).
  - Visually inspected all 16 screenshots in `work/tasks/S0006-living-kosice-and-story/shots/08/` (`desktop-*` and `phone-*` across `0a-flight-sub0`, `0b-flight-sub1`, `1-start`, `2-end-win`, `3a-finale-roof`, `3b-finale-overview`, `3c-finale-towers`, `4-end-cathedral`).
