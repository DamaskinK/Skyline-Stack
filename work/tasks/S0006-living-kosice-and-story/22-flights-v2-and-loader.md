# 22: Flights v2: short, smooth, show the plots; a nicer loader

**What to build:** Developer after testing 05: the plots are close, so the flight must show the locations themselves, be smooth (today the path is abrupt and jerky) and not show the towers we built. Rework js/core/flight-path.ts: 10-12 s total; a short look at the departure plot, one smooth glide (no sharp turns: tighter yaw/pitch and curvature limits, continuous acceleration, test it), then an orbit/reveal of the arrival plot with its points of interest, settling on the start pose. All built towers (game towers on every plot, also the grey placeholder boxes) are hidden during the flight. Replace the plain veil between plots with a nicer loader: plot name, district, a still or blurred shot of the next plot, progress, a short hint; same style as the boot loader. Keep the `game.intro.onShot` hook for ticket 08.

**Blocked by:** 19

**Type:** change
**Status:** ready-for-agent

- [ ] Core test: limits on angular speed, acceleration and jerk; 10-12 s; no built tower visible during flights.
- [ ] Frame strips of two flights and screenshots of the loader.

## Comments
- 2026-12-08 (main session, from the ticket 19 builder): after a result screen the flight still uses the old run's day arc and weather (`game.state` is 'over',
  not 'menu'), so flights look dusky, and the camera starts inside or next to the finished tower's glowing crown. The first second after "Next plot" is a plain dark screen
  before the flight. Fix both here (clear sky/time for the flight, start the departure look outside the tower, the new loader covers the gap).
