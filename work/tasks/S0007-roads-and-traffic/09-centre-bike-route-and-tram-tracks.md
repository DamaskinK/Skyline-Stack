# 09: Centre bike route and old tram tracks

**What to build:** Playtest of 07 (developer, 2026-12-14, screenshots of the Cathedral square plot): the wide red bike lanes and the
old tram tracks along Hlavna ulica and round the cathedral look bad. Rework them so the centre looks right:
- Check in OSM how cycling is tagged in the centre (pedestrian zone with bicycle=yes/designated, a cycleway line, shared path).
  A shared pedestrian zone gets no red lane: at most a subtle paved strip or small bike symbols, matching the paving. A real
  separated cycleway keeps a narrow red surface with clean continuous edges, never cutting across squares in loose curves.
- Tram tracks in the centre (Hlavna has tram lines): rails set flush into the paving or stone sets, two rails per track at the real
  gauge, smooth joins at curves and junctions, no grey bed stripe over the square. Check which tracks are in use in OSM
  (railway=tram vs abandoned/disused) and draw disused ones only if OSM has them, the same way but fainter.
- Google satellite / Street View only as a visual check, never as data.

**Blocked by:** none (touches road plan drawing, not the simulation; build after 08 in the same worktree)

**Type:** improve
**Status:** ready-for-agent

- [ ] Bike route in the centre follows OSM tags and looks like the real street (before/after shots of Hlavna and the cathedral)
- [ ] Tram tracks flush in the paving, continuous, real gauge; no bed stripe on squares
- [ ] Other plots unchanged or better (shots), `npm test` green, `check.mjs all` PASS High and Low
