# 22: Flights v2: short, smooth, show the plots; a nicer loader

**What to build:** Developer after testing 05: the plots are close, so the flight must show the locations themselves, be smooth (today the path is abrupt and jerky) and not show the towers we built. Rework js/core/flight-path.ts: 10-12 s total; a short look at the departure plot, one smooth glide (no sharp turns: tighter yaw/pitch and curvature limits, continuous acceleration, test it), then an orbit/reveal of the arrival plot with its points of interest, settling on the start pose. All built towers (game towers on every plot, also the grey placeholder boxes) are hidden during the flight. Replace the plain veil between plots with a nicer loader: plot name, district, a still or blurred shot of the next plot, progress, a short hint; same style as the boot loader. Keep the `game.intro.onShot` hook for ticket 08.

**Blocked by:** 19

**Type:** change
**Status:** done

- [x] Core test: limits on angular speed, acceleration and jerk; 10-12 s; no built tower visible during flights.
- [x] Frame strips of two flights and screenshots of the loader.

## Comments
- 2026-12-08 (main session, from the ticket 19 builder): after a result screen the flight still uses the old run's day arc and weather (`game.state` is 'over',
  not 'menu'), so flights look dusky, and the camera starts inside or next to the finished tower's glowing crown. The first second after "Next plot" is a plain dark screen
  before the flight. Fix both here (clear sky/time for the flight, start the departure look outside the tower, the new loader covers the gap).

- 2026-12-09 (builder): flights v2 and the plot loader.
  **Flight** (js/core/flight-path.ts, `FLIGHT` in js/config.ts): 11 s planned (10-12 s; a very long way is flown faster up to `vmax`, then up to 12 s). Departure: the gameplay camera is put on the far side of the finished
  tower from where the flight goes, 40 m further out and 14 m higher (`departFrom`), looking at the plot it leaves; it starts at rest (quintic ease in, 3.0 s) and flies away over it. Glide: one wide bend
  (the street route cut to 2 waypoints, then the curve Gaussian-smoothed over 110 m, ends pinned), the camera looks at where it is going (the tower site), not along its bends. Arrival: up to 2 points of interest
  (`maxPois`), the look-at dwells on each and then turns to the look direction of the end pose; the camera flies the last 250 m along that direction and eases out over 4 s (quintic), so it settles exactly on the start pose.
  The look direction goes through a jerk-limited tracker (angular speed, acceleration and jerk clamped at every 60 Hz step, so the limits hold by construction); which points of interest are shown is chosen by
  simulating the look (all ordered picks of 2, then 1, then none; the first set that is back on the end direction in time) - Terasa from the title shows the Galeria only, Juzna/Kulturpark two, Cathedral the fountain and St Elisabeth.
  Hops that need a half turn about the site go round it on the shorter side. Max over the 6 flights (tests/core/flight-path.test.ts, 39 tests): yaw 0.37 rad/s (limit 0.5), 0.22 rad/s2 (0.3), jerk 0.52 rad/s3 (0.6);
  pitch 0.13 rad/s (0.18), 0.10 rad/s2 (0.14), jerk 0.26 rad/s3 (0.3); the camera itself up to 171 m/s, 210 m/s2 (limit 250), 1320 m/s3 (limit 1500), speed and acceleration continuous (a test would catch a jump).
  Old limits were yaw 0.5 / 0.45, pitch 0.22 / 0.30, no jerk limit. Durations: terasa->juzna 11.0, juzna->kulturpark 11.0, kulturpark->business centre 12.0, business centre->cathedral 11.0, first entry and cathedral->terasa 12.0 s.
  Camera never under 12 m over the ground, never within 10 m of a building (the old test still runs, all 5 extracts). `maxRoute` is 600 m now: a longer street (first entry, cathedral->terasa) starts over the street.
  **Built towers hidden** (js/main.ts `hideBuilt`, js/district-towers.ts `setDistrictTowersVisible`): while `game.intro` is set, `visible=false` on the finished tower's floors, foundation, debris and hanging block (`game.floorMeshes`, `objects`,
  `debris`, `blockView`) and on the whole `district-towers` group (real towers and the grey far boxes); only `visible` is switched, so nothing is added to or removed from the scene (s5-02 pop-in check still 0/0).
  **Sky**: during a flight `ph = phaseAt(0)`, calm wind, and the default clear day hour (the old run's day arc and weather are not used; no rain or snow); the fog colour in the check is the same clear blue in every flight.
  **Loader** (index.html `#plotLoader`, css/style.css, js/ui.ts `plotLoaderOn/Off`, js/strings.ts `plotLoad*`): replaces the veil for every plot start (Next plot, Retry, map Play): kicker "Kosice · Slovakia · plot N of 5", plot name,
  goal, a blurred still of the plot, an amber progress bar (fetch 0-66 %, warm-up 70-88 %, take-off 100 %), a rotating hint (`S.bootHints`). It is up 0.38 s after the press (was a plain dark screen for about a second), and fades
  out as the flight starts. Stills (js/plot-stills.ts): the live canvas is read after a frame (menu location on show, and the last frame of every flight), 480x270 JPEG kept in memory and localStorage `skyline_still_v1_<plot>`; a plot that was never on
  screen has no still yet and gets the dark sky gradient (the first Juzna/Kulturpark load of a fresh browser). Hook for ticket 08 unchanged: `game.intro.onShot(shot, index)`; shots are now liftoff, route, reveal (one per shown point of interest), settle.
  **Checks**: `npm test` 314 passed; `s6-19-next.mjs`, `s5-02.mjs` ALL PASSED (flights 11-12 s, p95 16.8 ms, 0 added/removed, 0 texture uploads); `check.mjs all` RESULT PASS high and low; new `tests/browser/s6-22.mjs` (duration, no built tower in any of 660 frames,
  largest camera step 1.9-2.3 m per frame, loader contents, loader gone at run start) passes high and low. Strips (10 frames, not in git): `/private/tmp/claude-501/s/792968016112/scratchpad/s6-22/sheet-terasa-juzna.png`,
  `/private/tmp/claude-501/s/792968016112/scratchpad/s6-22/sheet-business-cathedral.png`; loader: `/private/tmp/claude-501/s/792968016112/scratchpad/s6-22/high-hlavna-south-to-cathedral-loader-1.png` (and -0, -2; terasa->juzna loader without a still: `high-terasa-to-juzna-loader-0.png`).
  Open: the flights cover 800-1500 m in 11-12 s (up to 171 m/s at 120-180 m height), the developer may want them even shorter in distance (fewer route bends) or slower (a longer duration); the points of interest are only shown when the look can reach them in time.
