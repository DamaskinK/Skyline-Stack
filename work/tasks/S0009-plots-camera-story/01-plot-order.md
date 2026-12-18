# 01: Plot order, targets and stars

**What to build:** The district plays Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral square, with targets 12, 14, 16, 20, 22
and star rules that rise in that order. A player with an old save keeps every finished plot, and nothing that was open becomes locked.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Order, targets and star rules as above; building type, weather and wind stay with each plot
- [x] Tests: the remap of old saves (nothing finished lost, nothing open locked), unlock order
- [x] Map, menu, flights between plots and the story follow the new order
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- Order: Terasa, Business centre (`hlavna-south`), Kulturpark, Juzna trieda, Cathedral square; targets 12, 14, 16, 20, 22. Building type, weather and wind stay with the plot
  (wind is no longer ascending by position: 0.6, 0.95, 0.9, 0.7, 1.0; the old "wind rises" test now pins the values per plot id).
- Rules: Terasa none; Business centre max 3 lives lost; Kulturpark max 2; Juzna max 2 and 20 % perfect landings; Cathedral 30 % perfect (unchanged). Lives allowed never grow, the perfect share only starts late.
  These numbers are my pick within "rise with the order"; the developer can change them in `js/levels.ts`.
- Old saves: progress is keyed by plot id, so nothing is lost. `isPlotOpen` also opens a plot that was played or that has a counted plot after it, so nothing that was open locks.
  One case: a plot that was open but never played (e.g. Juzna after only Terasa) is now locked until Kulturpark counts; Business centre is open in its place.
- Flights: `STORY_ORDER`, the street legs (`js/core/flight-data.ts`, new legs Terasa -> Business centre -> Kulturpark -> Juzna -> Cathedral), the menu rotation (`MENU_ORDER`, reverse play order) and `PLOT_ORDER` of the story follow the new order.
  The "next plot" lines of the end-of-plot story in `js/strings.ts` were corrected to the new next plot (ticket 03 rewrites the story).
- Prague and Tokyo were removed from `js/levels.ts` here too (same file; ticket 04 covers the rest and its test).
- Browser scripts with plot indexes or id lists updated: index 1 and 3 swap (Business centre is 1, Juzna 3). Changed: cathedral-reload, district-life (loadPlot 3 -> 1, `i !== 1`), s4-18 (3 -> 1), s6-27-shots (Juzna 1 -> 3),
  s6-40-hlavna (default plots 1,4), id/name lists in draw-calls, gpu-leak, s4-04, s5-ao-far, s6-15, s6-19, s6-22, s6-31, s6-42, s7-08-arrows/shots/visible. Not changed: the stale `OFF` site arrays of s5-05, s5-10, s5-13
  (they already differed from the current sites), `check.mjs` and the other scripts (they loop 0-4 or take the index from the command line), `s6-08-story.mjs` (the story script, ticket 03).
- Results: `npm test` 55 files, 730 tests green, `check.mjs all` PASS High and Low.
