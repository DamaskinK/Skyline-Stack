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
**Status:** done

- [x] Bike route in the centre follows OSM tags and looks like the real street (before/after shots of Hlavna and the cathedral)
- [x] Tram tracks flush in the paving, continuous, real gauge; no bed stripe on squares
- [x] Other plots unchanged or better (shots), `npm test` green, `check.mjs all` PASS High and Low

## Comments

OSM (Overpass, 2026-12-14): the Hlavna bike lanes are highway=cycleway, oneway=yes, width=2 (asphalt); the side streets are
highway=pedestrian with bicycle=yes (no lane drawn, as before). The old tracks are two ways railway=disused + disused:railway=tram
(28210333, 28290202) along the whole of Hlavna, 2.5-2.9 m inboard of the bike lanes. Cathedral square has no running tram line.

Built:
- `scripts/build-osm-level.mjs` keeps `ow` on one-way cycleways and the disused tram ways as `oldRails`. Rebuilt only cathedral
  and hlavna-south and diffed against the old data: in cathedral.json only the 5 cycleways gained `ow: 1` and `oldRails` was added
  (buildings, roads, plot bounds unchanged; the rebuild also dropped `busStops`/`busLines`, so the old file was kept and only those two
  changes were merged in). hlavna-south.json: nothing new (no disused tracks, its cycleway has no oneway tag), old file kept.
- Old tracks are the OSM ways (`clipOldTracks`: cut at houses, landmarks, carriageways and the site like before), not the ones
  invented 4 m inboard of the lanes. Drawn flush: a 1.9 m band of setts and two 7 cm rail heads at 1.435 m, ribbons (smooth bends),
  no bed, dull colours (fainter than a running line).
- One-way cycleways: the strip runs the way OSM does, no centre dashes. Fixed the red strip that vanished on the long east lane of
  Hlavna (folds dropped on both sides at different vertices paired the wrong edge points; the strip now falls back to the mitred offset).

Checks: `npm test` 55 files / 695 green; `check.mjs all` PASS High (1059 draw calls) and Low (249); shots `shots/09/before-*`,
`after-*` (all plots) and `low-cathedral-*`, looked at; the other plots only differ by moving traffic.

Open:
- Cyclists still turn round at the end of a route (S0006 21), so on a one-way lane they ride back against it half the time. Turning
  them onto the opposite lane, or letting them leave at the end, is the developer's call.
- The east lane swings out about 2 m near (10, 40): that is the OSM geometry, kept.
