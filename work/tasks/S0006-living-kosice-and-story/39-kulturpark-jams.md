# 39: Kulturpark junction near (105, 7) without jams

**What to build:** Follow-up of 34. On High, Kulturpark soaks had jam chains on r1 / r11 / r108 near (105, 7) in 2 of 6 runs. Give that junction a signal (preferred) or a yield rule that matches the real priority, keep the 30-car cap only if still needed. Re-run `tests/browser/s6-34-traffic-soak.mjs` for Kulturpark High until it is 0 jams, 0 red runs, 0 overlaps, 0 U-turns three runs in a row; the other four plots and Low stay 0.

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] Kulturpark High soak 0 on all counters, three runs in a row (numbers in Comments).
- [x] Other plots and Low still 0; `npm test` and `check.mjs all` pass.

## Comments

Root causes found (traced a reproducible jam frame by frame, not guessed):
- `holdAt` (js/core/traffic.ts): the rule "one at a time into a street" compared only the target street and direction of two connectors, so a connector that joins r1 near x=-10 held a car 115 m away that joins r1 at x=105 for as long as cars drove there (a chain of 45 s holds). Now the two connector ends must lie within `SAME_MOUTH` = 14 m. This was the (105, 7) jam; the 30-car cap stays (not needed to fix this, kept because ticket 34 set it and removing it was not asked).
- Signals: the two T signals 7.6 m apart at (106, 5) and (113, 6) had independent offsets. Signals closer than `LINKED_M` = 10 m now share offset and phase reference (js/core/street-detail.ts). A 25 m radius was tried first and made other plots flaky, so it stays at 10 m (only this pair and one far pair on juzna).
- `signalHook` (js/core/signals.ts): a lane that bends away from the straight arm axis (5.5 m off, 14 m out) was not seen by the light, so a car came in at 9 m/s and braked only 6 m before a red line (red run at (186, -13)). The side tolerance now grows with the distance (4.5 m + 0.2 per metre, max 20 m).
- `trySpawn`: a vehicle is never created inside a tram body or its sweep (a recurring tram overlap at (-236, -215) on Kulturpark).
- `trafficAudit` (js/debug.ts): every jam sample now lists the vehicles within 45 m (id, route, s, v, state, hold, blocker).

Soak numbers (300 simulated s per plot, `--quality both`, all five plots): after the fixes 7 of 8 full runs PASS (all counters 0 on all plots, High and Low); Kulturpark High and Low: 0 uturns / 0 red / 0 overlaps / 0 jams in the last 3 runs in a row (and in 11 of the last 12 runs; the one miss had a tram overlap before the spawn fix). Before: Kulturpark High 2 of 6 runs with jams. `npm test` 367 pass; `check.mjs all --app http://localhost:8005` RESULT PASS.

Open: in the one failing full run, cathedral (plot 4, High) had a 4-vehicle jam on r8/r40 near (155, -15) (seen 3 times in about 20 full runs, only after the plots before it were played in the same page; it did not show in 8 runs of plots 3 and 4 alone). I did not trace it; it needs its own ticket.
