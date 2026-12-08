# 05: Cinematic flights between plots

**What to build:** developer: "flights between locations are crooked; make the camera fly logically, in order from one location to the next, a beautiful
cinematic that shows what is interesting at the location." Rework `js/core/flight-path.ts`: a shot list from the previous plot to the next: lift off
the tower, glide along the real route (streets, river, landmarks between the two plots, in story order Terasa -> Juzna -> Kulturpark -> Business centre ->
Cathedral), arrive with a reveal past the new plot's named highlights (2-3 points of interest per plot in level data), settle into the start pose.
One smooth spline, look-ahead target, eased speed, no roll; letterbox bars and the plot title during the flight.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** done

- [x] Core test: max yaw/pitch angular velocity and acceleration under limits for all 4 consecutive flights and menu flights; camera never below
  ground or inside buildings (sample check against the extract).
- [x] Recorded frame strips of two flights in Comments.

## Comments

Built (commits c5abe8b claim, e5134ce build, plus the final commit).
- `js/core/flight-path.ts` rewritten: `buildFlight` = lift-off, route, one reveal per point of interest, settle; one Hermite curve (chord-length parametrised) through all control points, eased speed
  (slow at lift-off, at every vantage and into the end), look-ahead target, yaw/pitch smoothed (Gaussian plus a local limiter), no roll. `chooseStart` cuts a flight longer than `FLIGHT.maxRoute`
  (1250 m of street) to start over the street (the veil hides the cut); `settlePose(camMode, camYaw)` is the exact gameplay pose of floor 0 (checked in the browser: the camera at the end of the flight
  equals the camera 3.5 s into play, Terasa with camYaw -70: (-25.4, 14.95, 14.2)). Hook for ticket 08: `game.intro.onShot(shot, index)` fires when a shot starts; shots are
  `{kind: liftoff|route|reveal|settle, id, t0, t1}` (id = street name or point-of-interest id); the lower letterbox bar already uses it to name the point of interest. No story text yet.
- `js/core/flight-data.ts`: the street legs (Terasa -> Juzna: Trieda SNP, Laborecka, Sturova; Juzna -> Kulturpark: Zizkova, Sturova, Zborovska; Kulturpark -> Business centre: Sturova;
  Business centre -> Cathedral: Sturova, Tajovskeho, Timonova, Bocna, Alzbetina; read off the OpenStreetMap extracts, backwards for the other direction, Kulturpark's spur skipped when passing) and the
  points of interest per plot (city frame): Terasa Galeria, Trade Center (SIEMENS), Magistrat; Juzna Steel Arena, Zizkova street; Kulturpark the old barracks, the court; Business centre BCK, regional court,
  Steel Arena; Cathedral St Elisabeth, the singing fountain, State Theatre. Names in `S.poiNames`. The Hornad is not on any route (it lies east/north of the old town, off these streets): not shown.
- Letterbox bars (`.intro-bar`), plot title card kept, point-of-interest name in the lower bar. Numbers in `FLIGHT` (js/config.ts): flights last 18-24 s (skippable), cruise 85 m over the ground, up to 95 m/s.
- Limits (rad/s, rad/s^2): yaw 0.5 / 0.45, pitch 0.22 / 0.30. Measured over the 6 flights (first entry, 4 consecutive, Cathedral -> Terasa): yaw speed 0.375-0.413, yaw accel 0.29-0.34, pitch speed 0.046-0.165,
  pitch accel 0.06-0.21. Menu shots (15, wide and phone): yaw 0.05 / 0.000, pitch 0.006 / 0.001. Ground: at least 12 m over the real relief (dem.bin) along every flight; at least 10 m from every building
  of all five extracts and landmark hulls (tests/core/flight-path.test.ts, 39 tests). `npm test` 284/284, `check.mjs all` PASS high and low, audit 0 findings.
- `tests/browser/s5-02.mjs` updated (duration 9-24 s, ten frames per flight, `--plots a,b`, bus-stop passengers with umbrellas are not counted as scene pop-in: they come and go with the buses, which showed up in
  flights now 18-24 s long). Pop-in check on all hops PASS (0 added, 0 removed), no texture uploads during a flight, frame p95 16.8 ms.
- Recorded strips (10 frames each, not in git): `/private/tmp/claude-501/s/792968016112/scratchpad/s6-05/sheet-terasa-juzna.png` (Terasa -> Juzna) and
  `/private/tmp/claude-501/s/792968016112/scratchpad/s6-05/sheet-business-cathedral.png` (Business centre -> Cathedral); single frames `high-1-juzna-N.png`, `high-4-cathedral-N.png` in the same folder.
- Open: flights are long (18-24 s); the developer may want shorter (`FLIGHT.vmax`, `maxDur`) or fewer points of interest. Juzna has no named landmark in `landmarksInView`, so Steel Arena and Zizkova street were picked.
- 2026-12-08 (developer, after the first look, Russian, summarised): the plots are not far apart, but the flight must show the locations themselves so it is fun: the departure plot and the arrival plot (its tower site and highlights) should be shown properly during the transition, not only streets. Developer is play-testing on http://localhost:8005; wait for their notes on length and content before rework.
