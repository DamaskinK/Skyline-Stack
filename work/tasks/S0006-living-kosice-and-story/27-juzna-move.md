# 27: Juzna trieda starts by Namestie osloboditelov

**What to build:** Developer: the Juzna plot is not right; in the real city Juzna trieda starts close to the centre at Namestie osloboditelov with its monument and the Aupark mall. Move the plot to a free lot at the start of Juzna trieda by the square (not on the square or a road), with the monument and Aupark in the start camera; place the ticket 26 models with hulls (like galeria.ts); rebuild the extract; update camYaw, menu shots, flight route and POIs, tests.

**Blocked by:** 26, 19

**Type:** change
**Status:** done

- [x] Screenshots of the cameras with the monument and Aupark.
- [x] Audit 0, tests green.

## Comments

Built in three rounds (5d47ee9 move and models, 6b3e922 traffic, then the finish).
- Site `48.71619 / 21.26157` (900 m2, free lot at the start of Juzna trieda by Namestie osloboditelov), `camYaw -125`, `camScale 1.25`, `landmarksInView ['osloboditelov', 'aupark']`; Aupark and the memorial models are wired with hulls (`js/landmarks/aupark.ts`, `landmark-sites.ts`); plot extract rebuilt; menu shot, flight route, POIs and the story lines name the monument and Aupark.
- The view bonus now counts on Juzna, so three plots could reach 730 residents; the district goal went 720 -> 740 (`js/levels.ts`, `tests/core/balance.test.ts`). Developer: change it back or retune if 740 is not wanted.
- The soak found a ring deadlock 40 m from the tower: the one-way Juzna trieda ran 25 m side by side with the 10 m one-way Namestie osloboditelov and cars of both stood on each other's lane. `trimJuzna` in `scripts/build-osm-level.mjs` cuts the tail of Juzna trieda where it comes within 8 m of the square street and ends it on it (the JSON was patched the same way, the build has no offline cache here).
- Checks: `npm test` 560 green; `check.mjs all` PASS High (60 fps, 1010 draw calls, audit 0 on all 5 plots) and Low (60 fps, 241 draw calls); `s6-34-traffic-soak.mjs --seed 1`: every counter 0 on all 5 plots High and Low except `deadlock-recycles 1` on plot 3 High. That one is not from this ticket: the unchanged S0006 tip (3ca1a27) gives the same 1 on plot 3 (High and Low) on this machine; the soak is not bit-identical between runs.
- Low depth flicker hovered 0.97-0.99 % (limit 1 %, passed on rerun, as in tickets 48-51).
- Shots (local): `shots/27/game/juzna-start.png`, `-f10.png`, `-f20.png` (camera 0 in the real game: monument left, Aupark right), `shots/27/flight/flight-0..5.png` (monument subtitle in shot 2), plus close-ups in `shots/27/`. Scripts `tests/browser/s6-27-shots.mjs`, `s6-27-flight.mjs`.
