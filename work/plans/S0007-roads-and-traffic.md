# S0007: Roads and traffic that look and behave like a real city

**Type:** improve (size L)
**Status:** approved
**Triage:** ready-for-agent
**Source:** developer playtest notes, 2026-12-13, points 2, 4, 5, 6 and the marking parts of 11 and 12 (see `docs/BRIEF.md`,
"Playtest round 2026-12-13"). Branch `s/S0007-roads-and-traffic` from `main` (S0006 merged). Built with Opus 5.5 at high effort.

## Problem Statement

The developer played every Kosice plot and found traffic and roads to be the weakest part of the game:
- **Cars stand still on running lanes** and do not move. They are not parked: they are vehicles waiting on each other, recycled by
  timers only when the player looks away.
- **Buses run as a snake.** They are spawned mostly on a few routes, always in the rightmost lane, with no spacing, so they queue in
  columns. On Terasa, Kulturpark and Business centre buses should run both ways, each in its own lane. On Juzna trieda the real bus lines
  run on their own streets on either side of Aupark (Juzna trieda on one side, the street past the casino and hotel on the other), and the
  game should show that, not one side only.
- **Crossings are in the wrong places.** Zebras are invented at every junction arm; the real crossings of Kosice (which OpenStreetMap
  marks) are ignored.
- **Markings are crooked and broken everywhere.** Lane dashes and edge lines stop and restart, junction arcs are left as loose
  fragments, bike lanes are cut by obstacles and rejoined with kinks.
- **Traffic is not the same twice.** The game steps the simulation with the real frame time, so a run cannot be reproduced.

## Solution

Rebuild roads and traffic on one clean model instead of patching:
- Each plot gets a **road plan** made from OpenStreetMap data: carriageways with their real lane counts and directions, junctions with
  signal phases, real crossings, bus and tram lines on the real streets in the real directions, parking bays only off the running lanes,
  and continuous marking lines.
- A new **traffic simulation** drives cars, buses and trams on that plan with junction rules that cannot deadlock, buses released on a
  timetable so they keep their spacing, and parked cars that never stand on a lane.
- Roads and markings are drawn from the same plan, so what the player sees and what the vehicles follow are one thing.
- The simulation runs on a fixed step in the game too, so the same seed always gives the same traffic.

## User Stories

1. As a player, I want every moving car to keep moving or wait only at a red light, a give-way line or behind another waiting car, so that the street looks alive.
2. As a player, I want no car to stand still on a running lane for no visible reason, so that the city does not look broken.
3. As a player, I want parked cars only in parking bays and kerb parking, so that parked and moving traffic never mix.
4. As a player, I want buses to run both ways on Terasa, Kulturpark and Business centre streets, each in its own lane, so that it looks like the real city.
5. As a player, I want buses on Juzna trieda plot to run on the real bus streets on both sides of Aupark, so that the plot matches Kosice.
6. As a player, I want buses to come at intervals, not in a column, so that I can see each bus clearly.
7. As a player, I want buses to stop at real bus stops and then pull out again, so that the city feels used.
8. As a player, I want trams on the real tram lines in both directions, so that the tracks are not empty.
9. As a player, I want zebra crossings where the real city has them, so that the streets look like the photos.
10. As a player, I want no zebra where the real city has none, so that junctions are not covered in stripes.
11. As a player, I want lane dashes and edge lines to run straight and unbroken along every road, so that roads look built, not glitched.
12. As a player, I want lane markings to end cleanly at a stop line or a junction mouth, so that there are no loose fragments in the junction.
13. As a player, I want no stray arc pieces of paint inside junctions, so that junctions look clean.
14. As a player, I want bike lanes to be continuous red strips that follow the road with smooth bends, so that they do not kink.
15. As a player, I want bike lanes only where the real streets have them, so that the city is believable.
16. As a player, I want the number of lanes to match the real street, so that wide avenues look wide and side streets narrow.
17. As a player, I want one-way streets to carry traffic only one way, so that cars do not drive against the arrows.
18. As a player, I want traffic signals to change in phases that let every direction through in turn, so that nobody waits forever.
19. As a player, I want cars to give way to pedestrians on zebras and to trams where the rules say so, so that the street feels real.
20. As a player, I want cars to turn into and out of side streets and car parks, so that traffic has sources and sinks that make sense.
21. As a player, I want vehicles never to overlap each other or pass through houses, so that the scene stays solid.
22. As a player, I want vehicles never to pop in or out in view, so that the illusion holds.
23. As a player, I want the amount of traffic to suit the street (busy avenues, quiet lanes), so that the city has rhythm.
24. As a player on a phone (Low), I want traffic to stay cheap, so that the game keeps 60 fps or near.
25. As a player, I want the Galeria and Aupark car parks to have cars in bays and a few driving in and out, so that the malls look open.
26. As a player, I want lit signals to show the phase the cars obey, so that red means stop.
27. As a player, I want the traffic around the plot to look the same each time I play that plot with the same seed, so that a bug I report can be reproduced.
28. As the developer, I want one road plan per plot built from OSM data at build time, so that I can rebuild it when OSM changes.
29. As the developer, I want the road plan to keep the OSM tags it needs (lanes, oneway, busway and bus lanes, cycleway, crossings, parking aisles), so that nothing is guessed that the data already says.
30. As the developer, I want the traffic simulation to be a pure module stepped with a fixed time step, so that it can be tested without a browser.
31. As the developer, I want a soak test of every plot that counts stalls, jams, red-light runs, overlaps and bus spacing, so that regressions are caught.
32. As the developer, I want markings to be checked by a test for gaps and kinks, so that broken paint never ships again.
33. As the developer, I want crossings to be checked against the OSM crossing nodes, so that misplaced zebras are caught.
34. As the developer, I want the old traffic code removed once the new one is in, so that there is one system to maintain.
35. As the developer, I want a debug overlay of lanes, junction phases and vehicle states, so that I can see why a car waits.
36. As the developer, I want each plot's traffic shown in before/after screenshots from fixed cameras, so that I can judge the look.

## Implementation Decisions

- **Road plan per plot (build time).** The OSM level build script is extended to keep: `lanes`, `lanes:forward/backward`, `oneway`,
  `busway`, `bus:lanes`, `cycleway*`, `highway=crossing` nodes (with `crossing=*`), `highway=traffic_signals` nodes, `amenity=parking`
  polygons with `parking` and `parking_space`/aisle ways where present, and `route=bus` and `route=tram` relations with their member
  ways and directions. Output stays the per-plot level JSON (new fields), so assets stay one file per plot.
- **Road plan module (runtime, pure).** One deep module turns the plot JSON into the road plan: carriageway centre lines with lane
  lists (direction, kind: general, bus, bike), junction areas with arms and signal phases, crossings, stop lines, parking bays (lot and
  kerb), bus and tram lines as ordered lane paths in each direction, bus stops on those paths, and marking polylines (centre dashes,
  lane dashes, edge lines, stop lines, zebra rectangles, bike-lane strips). Everything later (drawing, simulation, placement of props)
  reads this plan. It replaces the current crossing, junction-fill, marking and bike-lane planning.
- **Markings** are built per carriageway as continuous offset polylines, smoothed at bends, cut only at junction mouths and stop lines.
  Junction areas get no lane paint except stop lines, zebras and, where OSM marks them, guide lines.
- **Crossings** come only from OSM crossing nodes on the carriageway (`crossing=marked`/`zebra`/`traffic_signals` drawn as zebras;
  `unmarked` not drawn). A crossing node near a signalised junction joins that junction's phases.
- **Bus lines** follow the OSM route relations, both directions where the relation has both. On Juzna trieda the two real lines on the
  two sides of Aupark are kept as they are. Buses use a bus lane where OSM has one, else the right lane.
- **Traffic simulation** is a new pure module with a fixed step (the game accumulates frame time and steps it in fixed slices). Vehicles
  follow lane paths; junctions use reservations (a vehicle enters a junction only when its whole path through it is free and its phase
  is green or it has priority), which removes the mutual-wait deadlocks; there are no despawn timers for stuck vehicles in view.
  Vehicles enter and leave at plot edges and car parks, outside the camera view.
- **Buses** are released per line on a timetable with a fixed headway and wait at stops; they never queue behind another bus of the
  same line for more than one stop. **Trams** run on their lines in both directions with the same reservation rules.
- **Parked cars** are static instances in bays from the road plan; a few lot cars per car park drive in and out through the lot exits.
- **Seeded and fixed step.** One seed per plot; the same seed and the same sequence of plot loads give the same traffic. Frame rate
  does not change the result.
- **Drawing** keeps the current look (asphalt, kerbs, colours, car and bus models, signal heads) and instancing; only the data source
  changes. Low quality keeps its vehicle counts and draw-call budget.
- **Debug overlay** behind a URL flag draws lanes, junction phases and vehicle states.
- **Removal.** The old traffic sim, junction linking, crossing planner and marking planner are removed when the new ones pass, with
  their tests replaced by the new ones.

## Testing Decisions

- A good test checks what the player would see or what the rules promise (no stall, no gap in a line, bus spacing), never internal
  data shapes or private helpers.
- **Seam 1, road plan:** build the plan from each real plot JSON and assert: marking lines have no gaps over a small tolerance and no
  kinks over a set angle outside junctions; every zebra sits on an OSM crossing node and every marked OSM crossing on a carriageway
  has a zebra; no parking bay overlaps a running lane; every bus line with both directions in OSM has lanes both ways; lane counts
  match the OSM tags. Small synthetic OSM fixtures cover edge cases (one-way, bus lane, crossing near a signal, roundabout).
- **Seam 2, traffic simulation:** the existing soak style (`new` sim from a plot's road plan, fixed step, no view) for 10 game minutes
  on every plot and seed set: zero vehicles stopped over 20 s away from a red light or a queue behind one; zero junction deadlocks;
  zero red-light runs; zero overlaps; no two buses of a line closer than half the headway; trams and buses run in every direction their
  lines have. Same seed twice gives the same vehicle positions.
- Prior art: the current traffic soak and agent tests in the core tests, the browser traffic soak and strip screenshot scripts; the
  browser checks (`check.mjs` High and Low) stay as the frame and draw-call guard.
- Browser: before/after screenshots of every plot from fixed cameras (crossings, a junction, a bus line, a car park), looked at by the
  builder and the main session.

## Out of Scope

- New vehicle models (cars, buses, trams keep their current models), lit trams and buses for Christmas (S0012).
- Pedestrian life beyond crossing behaviour (people walking and sitting stay as they are).
- Buildings, parking-lot surroundings and plazas (S0008), camera and story (S0009), picture quality and far-distance loading (S0010).
- Traffic in the far city and the flight corridor (stays decorative).

## Further Notes

- Google satellite and Street View may be used only as a visual check of the result, never as data. The developer offers photos for
  doubtful places.
- Ticket comments of S0006 01, 17, 24, 34-40, 46, 51 list the known traffic edge cases (one-way streets ending in car parks,
  Kulturpark jams, the cathedral jam, hlavna-south without Hlavna in OSM); the new soak must cover them.
- Brake lights are always lit today (S0006 17); the new sim exposes braking so the lights can follow it.
