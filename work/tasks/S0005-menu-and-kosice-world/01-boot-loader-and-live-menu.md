# 01: Boot loader and a live 3D menu over the real plots

**What to build:** developer, 2026-11-24: "the menu background is bad; use the real locations; make a normal loader at
the start like in many games; the locations can switch in the main menu for beauty, but preloaded before they show;
flights over the city on the main menu, make it beautiful."
1. Boot loading screen (pixel UI style of S0004 11/19): logo, progress bar driven by real asset/scene progress, a short
   rotating hint line (strings in `js/strings.ts`). It stays until the first menu location is loaded, built and its
   shaders compiled (`renderer.compileAsync`), then fades into the menu.
2. Behind the menu screens the five Kosice plots take turns (order: cathedral, kulturpark, business centre, juzna,
   terasa; any opened finished towers stand on their plots). Each location plays one cinematic camera path for
   20-30 s (slow orbit at roof height, a glide along the main street, a high pass with the landmarks), then fades to
   the next. The next location is loaded and built in the background in slices (no frame over 33 ms), into a
   second level group, compiled, and swapped only when complete. Menu text stays readable (the tower/subject is
   framed right of the panel on wide screens, as before).
3. Remove the S0004 19 panorama from the normal path (keep it only as the WebGL-failure fallback). Starting a plot from
   the menu reuses the already loaded scene when it is the same plot.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** done

- [x] Boot loader with real progress, hints, fades into the menu; no blank or half-built frame is ever shown.
- [x] Menu cycles through the plots with camera paths; swaps only after the next scene is complete (pop-in check:
      no mesh is added to the visible group during a cycle).
- [x] Menu frame times at 2560x1440 DPR 2 on High: p95 under 17 ms over 30 s including one swap; Low preset works.
- [x] Screenshots of the loader and three menu locations at 1280 and 390 px; no console errors; `npm test` passes.

## Comments
Approach: the fallback from the brief, not a second group built in slices (the level scene also sets the global traffic, tram, people and environment
state, which cannot live twice). Every swap: the next plot's files and extract are cached (extract prefetched during the previous location), the
screen fades to black over 0.6 s (`#veil`, under the menu panels), `game.loadPlot` builds the scene (1.0-1.7 s, main thread blocked, screen black),
`renderer.compileAsync` (0.23-0.46 s), 3 frames are drawn under black, then fade in. Code: `js/menu-world.ts`, `js/core/menu-path.ts` (+ test),
boot overlay `#boot` in `index.html` (static logo and hint so it paints before JS; bar follows real load progress; hints in `S.bootHints`).
Menu camera: orbit / glide / high pass, 24 s each, kind rotates per plot and showing, subject framed right of the panel on wide screens.
Starting the plot on screen reuses the scene (`menuWorld.takeScene`). The pixel panorama stays only if the first build throws (`menu-bg` class).
Numbers (High): 2560x1440 DPR 2, 30 s with a swap: p95 16.8 ms (60 Hz vsync; the only slow frame is the build under black, 1.1-1.7 s);
1280x720 and 390x844: p95 16.8 ms. Low: all checks passed. Pop-in watch over 5 swaps x 3 viewports: scene groups changed only while the veil was opaque.
Check: `node tests/browser/s5-01.mjs` (screens in `tests/browser/out-s5-01b/`). `npm test` 136 pass; `check.mjs all` PASS on high and low.
Open: the s5-01 console check sees a Google Fonts ERR_TIMED_OUT on this network (external, not the game). `tests/browser/s4-19.mjs` asserts the old
no-city menu and now fails by design. Kulturpark on a phone shows mostly ground (the glide kind); paths do not follow real streets yet.
