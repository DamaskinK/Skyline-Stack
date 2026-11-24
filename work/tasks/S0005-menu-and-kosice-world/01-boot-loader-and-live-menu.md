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
**Status:** ready-for-agent

- [ ] Boot loader with real progress, hints, fades into the menu; no blank or half-built frame is ever shown.
- [ ] Menu cycles through the plots with camera paths; swaps only after the next scene is complete (pop-in check:
      no mesh is added to the visible group during a cycle).
- [ ] Menu frame times at 2560x1440 DPR 2 on High: p95 under 17 ms over 30 s including one swap; Low preset works.
- [ ] Screenshots of the loader and three menu locations at 1280 and 390 px; no console errors; `npm test` passes.

## Comments
