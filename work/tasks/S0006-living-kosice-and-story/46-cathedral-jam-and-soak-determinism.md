# 46: Cathedral jam near (155, -15) and a reproducible soak

**What to build:** Follow-up of 39. Cathedral (plot 4, High) showed a 4-vehicle jam on r8 / r40 near (155, -15) in about 3 of 20 full five-plot soaks, only after plots 0-3 were played in the same page (never in 8 runs of plots 3-4 alone), so some state leaks between plots. Also the soak is not reproducible: the simulation steps by real frames before the audit starts. Make the soak start from a fixed simulation state (fixed step from plot load, seeded), find what leaks between plots, fix the jam. Also: after ticket 40, one red-light run on plot 3 (hlavna-south) High at (216, 195) in 2 of 4 soaks.

**Blocked by:** None (one builder at a time)

**Type:** bugfix
**Status:** done

- [x] Two full five-plot soaks with the same seed give identical counters.
- [x] Cathedral High 0 on all counters in 5 full five-plot runs; other plots still 0; `npm test`, `check.mjs all` pass.

## Comments

Built (builder, Opus):
- Reproducible soak: `TrafficSim.reset(seed)` (every vehicle cleared, random stream back to the seed, stats at zero) runs in `setRoutes` (every plot load) and at the start of `__debug.trafficAudit(..., seed)`, which also resets the signal clock and the tram clock (`traffic.resetSim`, `LightsHandle.reset`, `Trams.reset`). Steps are the fixed 1/30 s, so real frame timing before the audit no longer matters. The soak takes `--seed N` and `--yaw DEG` (camera yaw override for every plot).
- Leaks between plots: the sim (one instance) kept its random stream running across plots and the per-vehicle state of the last trip (`yieldT`, `waitFor`, `holdBy`, `blockWhy`, `touchId` ... only part of it was reset on spawn), and the light and tram clocks ran on real frames. Now `Veh.clear()` runs on every spawn and in `reset`. I did not find one single field that makes the old cathedral jam; the old jam cannot be provoked any more because a plot now starts from the same state whatever was played before (cathedral High is 0 in all runs below, after plots 0-3 in the same page). A stale `yieldT` (>= GO_AFTER) made a respawned vehicle skip the yield at a junction, which is the likeliest cause of such a jam.
- Two new root causes found by the seed sweep (they were hidden behind the one lucky default run): (1) a street that turns a vehicle round by more than 149 degrees within 36 m (two corners 20 m apart, a loop road, Low plot 0 seed 5, route r73 -> U-turn flagged by the audit) is not driven (`Route.wide`, `WIDE_TURN`; the old HAIRPIN test looked only 18 m); (2) `trySpawn` asked the signals with speed 9 m/s: an amber arm let that pass, but a vehicle appears at 0.6 of its cruise speed (5 m/s) and ran the red 2 s later (High plot 0 seed 2, (-108.7, -214.1)). It now asks with speed 0 (any amber or red arm within 45 m ahead refuses the spawn). That is also the start-up red run of Kulturpark Low (t = 0.7 s) and likely the hlavna-south (216, 195) run: same mechanism (a spawn near an amber arm); with fixed seeds I could not make that one appear again before the fix, so it is not proven.
- Yaw: spawning only needs a spot out of view. With the clean state, Kulturpark has 0 on every counter for yaws 0, 60, 90, 120, 150, 170, 180, 210, 240, 270, 300, 330 (High and Low, 300 s). The old T-junction jam on road 12 (-76, -106) did not show for any yaw or seed; its cause was the same stale per-vehicle state, I have not traced it separately.
- Tests: `tests/core/traffic-agents.test.ts` (reset equals a fresh sim after an earlier plot, U-shaped street dropped, no spawn before an arm that would stop a creeping vehicle). Plus `traffic-agents` 12 tests.

Numbers: two full five-plot soaks (High and Low, default seed, 300 s) give identical counters and vehicle means (diff of the output empty); all counters 0 (uturns, red runs, overlaps, jams, jumps) on all plots. 12 seeds x High and Low x 5 plots, 300 s each: all 0 (before the last two fixes one run in 5 showed 1 u-turn or 1 red run, each traced and fixed). Kulturpark 12 yaws High and Low: all 0. `npm test`: 36 files, 426 tests green. `check.mjs all --app http://localhost:8005`: RESULT PASS, 60 fps, 768 draw calls High.
Open: the hlavna-south red run at (216, 195) was not reproduced with the seeded runs (see above); if it comes back, `--seed N` will reproduce it exactly.
