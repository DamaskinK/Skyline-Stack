# 09: Bus and tram stops with waiting people

**What to build:** developer: "make stops with people for buses and trams so it is clear at once." At the real stops
of the OSM extracts (public_transport=platform / highway=bus_stop / railway=tram_stop) place a Kosice-style shelter
(glass, metal frame, a bench, a stop sign with the DPMK colours, a timetable post), a raised platform for trams, and
2-6 waiting people (standing, looking at phones, sitting). People board when a bus or tram stops and a few get off.

**Blocked by:** 08 for the bus stopping (the stop props can start immediately).

**Type:** feature
**Status:** done

- [x] Shelters at every real stop on all plots, nothing on roads or tracks (audit 0 findings). (14 of the 15 OSM bus stops; one in Kulturpark found no free spot, see Comments)
- [x] Boarding seen in a screenshot sequence on Terasa (tram) and the business centre (bus).

## Comments

## Comments

**2026-11-25, S0005 09 (builder).**
- Data: `scripts/build-osm-transit.mjs` reads each plot box from the OSM API (Overpass was at capacity; the script needs only the API) and adds `busStops` (platforms, 15 in all: Terasa 1, Juzna 2, Kulturpark 5, Business centre 4, Cathedral 0) and `busLines` (ways of the `route=bus` relations, with the line numbers) to the five plot JSONs; nothing else in them changed (checked key by key). `build-osm-level.mjs` itself is untouched, so a full regeneration would drop the two fields: run the transit script after it.
- Shelters: `js/core/placement.ts` places one at every real stop (centre 1.25 m + half width from the street axis, front to the street, slides up to 6 m along and 1.6 m out when taken); the three made-up stops stay only for extracts without `busStops`. Kosice shelter in `js/street-life.ts` (`stop`): dark frame, glass back and left side, bench, lit timetable case, blue-white DPMK sign on a pole, timetable post. Tram platforms (`js/trams.ts`) got the same sign and a timetable post. 14 of 15 shelters stand; one stop of Kulturpark found no free spot (footprint 4.6 x 1.8 m with the sign pole).
- Buses: the car routes now also include the streets of the bus lines and of the stops (`planRoutes`, up to 16 more, 30-34 routes per plot). `js/core/stops.ts` marks the routes that lie on a bus line (`Route.line`, on Juzna 13, Kulturpark 14, Business centre 27 routes) and puts the stops onto the routes (`snapBusStops`: a mark per stop and direction; the right-hand side of the street decides the direction). Buses spawn only on routes of a bus line (a street with a stop counts 4 times), keep to the right-hand lane and stop with the front axle 3 m past the post for 8-15 s (`js/core/traffic.ts`, `stopSpeed`), the doors open after 1 s. 9 of the 14 shelters are served by buses (Juzna 2, Kulturpark 4, Business centre 3, Terasa 0: no bus line in its extract) (a stop beside a street under 6 m or a sharp corner, or at the very end of a street piece, gets no bus; the shelter stays). Tests: `tests/core/stops.test.ts` (marks, dwell 8-15 s at under 0.7 m/s, lines, the stops of every plot).
- Trams already stood at the OSM tram stops (`makeSchedule`); the dwell is now 10 s. Open: a bus still drives one OSM way and turns round at its end, it does not follow a whole line through junctions (the sim has no route graph).
- People: `js/stop-life.ts` (figures of `js/fx.ts`): 2-6 wait at every stop (Low: 3): standing, phone (leaning forward), leaning on the post, sitting on the bench, swaying a little; in rain umbrellas. A vehicle with open doors: 1-3 waiting people (never all) walk to the door and fade away, 0-3 get off and walk away along the pavement, new ones walk in. Tram platforms: people stand at 0.3 m (platform height). Debug: `__debug.stopInfo()`; browser pass: `node tests/browser/s5-09-stops.mjs --app <url> [--plots 0,3] [--kind bus|tram]`.
- Checks: `npm test` 188 pass; `check.mjs all --quality high`: audit 0 findings on all 5 plots, flicker PASS, perf 60 fps / 728 calls (was 583 before the people), Low 60 fps / 180 calls (console FAIL only for the `land.bin` 404 of ticket 15); `s5-07-traffic.mjs` 70 s on Juzna and Kulturpark: overlaps 0, popInView 0 (Business centre crashed in `setLand` of ticket 15's unfinished `js/far-land.ts`, not in this ticket; `s5-09` on the same plot ran with 0 overlaps). Screenshots (not committed): `tests/browser/out-s5-09/high-p3-board-bus-{0_3,2,4,6,8}s.png` (articulated bus at a Business centre stop), `high-p0-board-tram-{0_3,2,4,6,8}s.png` (Terasa tram), `high-p3-stop0.png` (shelter).
