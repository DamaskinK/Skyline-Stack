# 48: Kulturpark camera 0 shows the tie canopy

**What to build:** Finding of 32. In the game camera of floor 0 and floor 2 (`shots/32/cam0/kulturpark-start.png`, `-f2.png`, local) the tie canopy is a strip about 270 px wide and 50 px high at the right screen edge, 86 m from the tower, the ties are not readable, and the barracks hall covers most of the view; the developer asked for the canopy to be the landmark of this plot (ticket 44, 42). Everything else on the plot checks out (square, court with kids, halls, woods: `shots/32/kp/compare.png`). Make camera 0 show the canopy properly, by whichever of these gives the better picture (try them with `tests/browser/s6-42-shots.mjs --yaw kulturpark=.. --scale kulturpark=..`, then pick one and say why in Comments):
- move the tower site to the free lawn east of the canopy square (about plot (-25, -60) to (+10, -45), south of the Mlynarska road, about 35-45 m from the canopy; the lawn seen in `shots/32/kp/rail-old-top.png`), 600 m2 or more, clean audit, outside the paved squares; or
- keep the site and give the plot a camera 0 look-at bias towards the canopy (a new optional plot field) with a yaw that keeps the hall out of the way.
Check floor 0 and floor 20 (camera follows the top); the canopy must stay in frame at floor 20 or at least at floor 10.

**Blocked by:** None (one builder at a time; traffic ticket 36 touches other files)

**Type:** feature
**Status:** ready-for-agent

- [ ] Camera 0 at floor 0 shows the canopy with its pillars and hanging ties readable, at least a sixth of the screen width (screenshot looked at, `shots/48`, local).
- [ ] Floor 20 shot: canopy still in frame or the reason noted.
- [ ] Site at least 600 m2, `placementAudit` 0, traffic soak (`s6-34-traffic-soak.mjs --plots 2`) 0 on High and Low for yaws 0, 90, 180, 270; `npm test`, `check.mjs all` pass.

## Comments
