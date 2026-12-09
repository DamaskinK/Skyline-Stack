# 24: Traffic works on every plot

**What to build:** Developer: "traffic does not work correctly everywhere" (Business centre named). Soak every plot (cars, buses, trams, signals) with the s6-01 check and by eye from the game cameras: stuck vehicles, overlaps, cars driving through buildings or off roads, missing traffic on visible roads, jams. Fix root causes in js/core traffic code / extracts.

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] s6-01 soak PASS on all 5 plots (0 overlaps, 0 stuck on screen).
- [x] List of fixed cases with before/after in Comments.

## Comments

Root cause of "traffic does not work everywhere": every OSM street was an isolated route with no junction graph. Before: a two-way vehicle at a street end reversed on the spot (a 3.4-7 m jump in view), a one-way vehicle ran on and was clamped back after 93 m (teleport), cars stood for ever at dead one-way ends, cars ignored trams.

Fixed (soak in the browser, 300 s per pose, 3 cameras x floors 0 and 10, 90 vehicles; jumps = vehicle moved more than 1.2 m in a frame; before = legacy mode, after = now):
- Jumps in view (turn-on-the-spot, run-on clamp): plot 0 terasa 259 -> 0, plot 1 juzna 659 -> 0, plot 2 kulturpark 453 -> 0, plot 3 hlavna-south (Business centre) 287 -> 0, plot 4 cathedral not run before -> 0. Cause and fix: `js/core/junctions.ts` builds connectors (lane tail + curve or U-turn + lane head) between street ends; vehicles drive on through them, straight on for cars, corners for buses (bus streets only), a turn-round at free ends.
- Cars sent onto one-way streets that lead nowhere (and cars spawned on one-way streets only a bus can leave): trap fixpoints, no spawn, no connector into them (this also caused 2 overlaps on kulturpark at 60 vehicles, now 0).
- Buses meeting a connector of a neighbouring junction (two U-turns touching on kulturpark, stuck 300 s): connector conflicts now cover the whole path, not only the curve.
- Cars drove through trams: trams are obstacles (bodies and swept track); tram hits 0 on all plots.
- Vehicles popping in or out at the fog distance (320 m): hidden test includes the fog; appear/gone in view 0 on all plots.
Checks: `npm test` 28 files / 327 tests green (new tests/core/junctions.test.ts, 8 tests); s6-01 soak PASS on all 5 plots (0 overlaps, 0 stuck on screen, 0 popInView, buses seen); `check.mjs all` RESULT PASS high and low; screenshots in the scratchpad (s6-24/s601/*.png), checked by eye.
Open: in the 300 s s6-24 soak a few vehicles still stand more than 20 s in view on plots 0, 1 and 2 (queues at U-turns and at the edge run-on beyond the extract, 5 to 14 samples per pose; legacy had the same on plots 0 and 2). Not a jump or overlap; to look at in a later ticket. Corner turns for cars were tried and dropped (queues of 30 to 60 cars).
