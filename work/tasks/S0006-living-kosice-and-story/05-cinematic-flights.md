# 05: Cinematic flights between plots

**What to build:** developer: "flights between locations are crooked; make the camera fly logically, in order from one location to the next, a beautiful
cinematic that shows what is interesting at the location." Rework `js/core/flight-path.ts`: a shot list from the previous plot to the next: lift off
the tower, glide along the real route (streets, river, landmarks between the two plots, in story order Terasa -> Juzna -> Kulturpark -> Business centre ->
Cathedral), arrive with a reveal past the new plot's named highlights (2-3 points of interest per plot in level data), settle into the start pose.
One smooth spline, look-ahead target, eased speed, no roll; letterbox bars and the plot title during the flight.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** ready-for-agent

- [ ] Core test: max yaw/pitch angular velocity and acceleration under limits for all 4 consecutive flights and menu flights; camera never below
  ground or inside buildings (sample check against the extract).
- [ ] Recorded frame strips of two flights in Comments.

## Comments
