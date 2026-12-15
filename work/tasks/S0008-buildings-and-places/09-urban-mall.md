# 09: Urban shopping centre

**What to build:** The block with the green cone near the Cathedral square is replaced by the Urban shopping centre on its real footprint: a
white box whose facade is a relief of small pyramids, a full glass ground floor with warm light, a tall vertical glass strip on each street
side, a thin dark roof edge, and the lit word "urban" at the corner. No shop names. At night the white relief glows softly from below.

**Blocked by:** 01, 04 (same files for registering a landmark)

**Type:** new
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] The real building found in OSM (way id in the comments). If the block in the developer's screenshot stands elsewhere, the mall goes to its real place, the block becomes an ordinary house, and this is reported
- [ ] The relief is real geometry near and a normal map far, with no shimmer from the game camera
- [ ] Asset id `urban-mall` (`urban` is St. Urban's tower)
- [ ] Generic house gone in the plot, the corridor and the far city; trees, people and cars stay clear
- [ ] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low
