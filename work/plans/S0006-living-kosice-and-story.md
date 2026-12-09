# S0006: A living, tidy Kosice, cinematic flights, a foreman who teaches and tells a story, and a public build

**Type:** improve (size L)
**Status:** approved
**Triage:** ready-for-agent
**Source:** developer playtest notes, 2026-12-08 (Russian, summarised below). Builds on branch `s/S0005-menu-and-kosice-world`
(stacked: branch `s/S0006-living-kosice-and-story` starts at S0005 HEAD cd719b4).

## Problem Statement

The developer played the build and found:
- **Transport regressed.** "Our bus is gone, cars are old, they barely drive, jams form; it worked on S0005." Cause found:
  the main checkout serves `s/S0001-visual-overhaul` (port 8000), which never got S0005 (DPMK buses, traffic core). The
  S0005 build itself has only ~12 cars per plot, buses that ignore real lines and stops, and traffic lights that are
  decoration for trams and buses.
- **Construction site.** Ordinary pedestrians walk through the site; only builders should be there, and they should be
  doing something. The site is a fixed 30 m square that lands on footpaths, car-park bays, the Hlavna square and next to
  tram tracks. It must never stand on roads, tram tracks or paths and should look planned.
- **Ground.** Grass and earth are empty and flat.
- **Geometry bugs.** Kerbs, roads, buildings on roads, paths through buildings, crooked and uneven pieces.
- **Flights.** Camera moves crookedly between locations. It should fly logically and in order from one location to the
  next, like a film shot, and show what is interesting at the arrival location.
- **Kosice only.** All work is on the Kosice district.
- **Tutorial and story.** A tutorial at the start and a little story between locations: a builder character (foreman)
  who talks, teaches, points at and highlights things at the start and end of each level, and something special in the finale.
- **Public build.** When done, deploy to Vercel.

## Solution

1. **Traffic that obeys signals.** Every OSM junction with `highway=traffic_signals` (or a generated one on main-road
   crossings) runs a signal cycle shared by cars, buses and trams; vehicles stop at the stop line on red and amber,
   pedestrians cross on their green. DPMK buses run on real OSM bus lines through each plot and dwell at stops.
   Car density per quality preset raised (Low still runs on a phone); jam guard: a vehicle stuck > 20 s off-screen is
   recycled, never on-screen.
2. **A planned construction site.** The site outline is computed per plot from free land: the tower pad plus the largest
   rectangle that does not touch roads, tram tracks, footpaths, parking, landmarks or the plot square; the hoarding
   follows that outline, the gate faces the nearest service road. Walkers' routes are clipped by the outline; only
   builders inside, each with a job loop (carry, weld, guide the crane, mix, sweep, break), the excavator digging, the
   mixer drum turning.
3. **Living ground.** Grass with tiled CC0 textures and colour variation from noise, mowed strips and tall-grass
   clumps, flower beds, shrubs, worn paths, leaves under trees, gentle micro relief on lawns; instanced, LOD'd, cheap on Low.
4. **Geometry sweep.** Extend `placementAudit` with checks for kerbs (gaps, zig-zag, height steps), buildings or props
   over road / track / path polygons, paths through buildings, floating or sunk objects; fix every finding on the five plots.
5. **Cinematic flights.** A flight is a shot list from the previous plot to the next: lift off from the tower, glide
   along the real route (streets and landmarks between the two plots in story order), arrive with a reveal of the new
   plot's highlights (named points of interest per plot), settle into the start pose. No roll, no yaw jerks: one smooth
   spline with look-ahead and eased speed, tested for max angular velocity.
6. **Foreman character.** A Blender figure (helmet, hi-vis vest, clipboard) with a few animations (idle, talk, point,
   wave, cheer) shown as a 3D figure in the scene and as a portrait in a speech bubble.
7. **Tutorial.** First play: the foreman walks the player through dropping a block, timing, perfect drops, combos,
   wind and the population count, with highlights on the relevant UI and world objects. Skippable, replayable from settings.
8. **Story.** A short line of dialogue at each plot's start and end and during the flight between plots (subtitles),
   telling a small arc from Terasa's first panel block to the old-town finale; a finale scene after the last plot.
   All text in `js/strings.ts`.
9. **Carried over from S0005:** Galeria on Terasa (S0005 10), Kulturpark as it is (S0005 12), Business centre among
   the court, BCK and Steel Arena (S0005 13), bus lines and stops (S0005 08 open box). Their S0005 tickets point here.
10. **Varied weather** (ticket 13): always clear up to floor 10, then worsens at random; harder plots have more bad weather; deterministic per seed.
11. **Own soundtrack per plot** (ticket 15), crossfade on flights.
11b. **Christmas Kosice** (ticket 14, last, only if time is left): seasonal theme with the market on Hlavna.
12. **Vercel deploy.** Static deploy of `dist/` with cache headers for hashed assets and the large `.bin` / `.glb` files.

## Decisions made without asking (developer can veto)

- S0005 is the canonical line. S0001-only commits are either already ported (tower, house kit, tram) or replaced by
  S0005 (its own menu); the comment trim and the "tooling local only" `.gitignore` are applied when S0005/S0006 are
  merged into `main`.
- The story is original (no characters from existing games); the foreman has an own name ("Majster Fero").
- Traffic signals are timed, not adaptive.

## Testing Decisions

- Core logic (signal cycle, site outline fitting, shot-list spline, tutorial state machine) gets Vitest tests.
- Browser checks per ticket with screenshots; `check.mjs all` (audit 0 findings, flicker PASS) stays green; perf on Low.

## Out of Scope

Other cities, new game modes, multiplayer, translations.

## Round 2: play test 2026-12-08 night (tickets 19-32)

Developer's second play test (Russian, summarised): "Next plot" hangs; the weather notice is gone; flights must be short, smooth and show the
plots themselves, without the built towers, with a nicer loader; a free camera; outside the plot rings the city is poor (at least along flights);
traffic not right everywhere; Terasa site must stand across the junction from the Magistrat so Galeria, Trade Center (SIEMENS) and the police
are in view; Juzna must start at Namestie osloboditelov (monument, Aupark); themed blocks and gold blocks per plot; centre: earth through the paving,
the church blocks walkers and cyclists (they vanish or sink), sites stand on roads or bike lanes; shadows too short, more graphics settings incl. AA.

Decisions (grilling 2026-12-08, all recommendations accepted unless noted):
- Tickets 19-32 in S0006 on the same branch (no S0007).
- Free camera: HUD button and key F during play, game paused, bounded flight.
- Flights: 10-12 s, departure look, smooth glide, arrival reveal; all built towers hidden; new loader between plots.
- Terasa: "TC" is the Galeria mall; the site goes to the corner diagonally opposite the Magistrat at the west end of the long panel block
  (developer's map with a red circle, kept locally in the ticket ref folder).
- Juzna: free lot at the start of Juzna trieda by Namestie osloboditelov; Aupark and the monument as Blender models.
- Block themes: Terasa panel, Juzna 1950-60s city house, Kulturpark brick loft, Business centre glass and steel, Cathedral old town; gold variants each.
- Graphics: Low/Medium/High plus Custom (shadow distance and quality, AA off/FXAA/SMAA/MSAA, render scale, draw distance).
- City detail only along flight corridors (about 150 m each side).
- Order: 19, 20, 21, 22, 23, 24, 25, (26 modeler), 27, (28 modeler), 29, 30, 31, 32. Work through the night to 07:00, local commits only,
  no push, no merge, no deploy.


## Round 3: traffic as in real life (developer, 2026-12-09)
Developer: cars and trams turn around in the middle of the street; script them properly, like small AIs that obey lights and take turns; people cross at crossings and get on and off buses and trams; roads and lanes are not level; tram stops stand on the track (Terasa); the site must never stand on a road. All grilling answers accepted:
- Every car, bus and tram is a small deterministic agent (drive, keep distance, brake for the stop line, wait for green or a gap, turn, dwell at a stop). Lanes; signal phases; without lights the main road has priority, else the vehicle from the right; nobody enters a junction without room behind it.
- No U-turns anywhere. Vehicles leave at the loaded-city edge where unseen and new ones enter elsewhere; trams leave along their line, others come on the other track; turning only on real OSM tram loops.
- Lights: OSM `traffic_signals` plus every big junction on the plots; visible car and pedestrian lights showing their phase; 20-30 s phases; tram priority.
- Pedestrians walk on sidewalks only and cross only at zebras: on green at lights, on unsignalled zebras when cars have stopped; cars yield at zebras.
- Stops: vehicle stops, doors open, people get off first, waiting people get on, 8-15 s dwell; people walk to stops and wait; tram platforms beside the track, never on it.
- Full behaviour in the near rings of all 5 plots; flight corridors only simple lane driving; fewer agents on Low (phone 60 fps).
- Fixed step, seeded randomness; a 5-minute soak per plot counts U-turns, red-light runs, overlaps, pedestrians off crossings, jams > 30 s: all 0.
- Roads: level surfaces, lanes and markings aligned, kerbs, no bumps or z-fight; the site never overlaps a road, cycleway or track on any plot.
Tickets 34-38.

## Round 4: centre and Kulturpark as in real life (developer, 2026-12-09 evening)

Developer feedback with satellite and street photos (`work/tasks/S0006-living-kosice-and-story/ref/`, local): Kulturpark must be rebuilt hard (tie canopy square, basketball court with kids, barracks halls, roads as on the satellite); centre roofs are mostly red; the centre is the main location and needs more work; the default camera shows the landmarks; cafe signs, passages, more people; walkers never on bike lanes; Hlavna order: landmarks in the middle, old unused tram tracks, bike lane, pedestrian area; cyclists hold the handlebars. Work runs overnight on a schedule.

Decisions made without asking (developer can veto): the old Hlavna tracks carry no trams; Kulturpark site stays where ticket 33 put it unless it overlaps the square or court; shop and cafe names are invented.

Tickets: 39 Kulturpark jams (34 follow-up), 40 Hlavna cross-section and no walkers on bike lanes, 41 red roofs, 42 default camera on landmarks, 43 cyclist hands, 44 Kulturpark rebuild, 45 cafes, passages, people. Order: 39, 40 (modeler on 41 and 44 models in parallel), 41, 43, 44, 42, 45, then 35, 36, 37, then 27, 29, 31, 32, 07, 08, 13, 15, 14, 12 (ask before deploy).
