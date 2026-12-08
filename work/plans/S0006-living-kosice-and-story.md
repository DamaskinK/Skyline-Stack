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
