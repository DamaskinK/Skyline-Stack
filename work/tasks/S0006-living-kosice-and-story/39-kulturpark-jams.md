# 39: Kulturpark junction near (105, 7) without jams

**What to build:** Follow-up of 34. On High, Kulturpark soaks had jam chains on r1 / r11 / r108 near (105, 7) in 2 of 6 runs. Give that junction a signal (preferred) or a yield rule that matches the real priority, keep the 30-car cap only if still needed. Re-run `tests/browser/s6-34-traffic-soak.mjs` for Kulturpark High until it is 0 jams, 0 red runs, 0 overlaps, 0 U-turns three runs in a row; the other four plots and Low stay 0.

**Blocked by:** None

**Type:** bugfix
**Status:** ready-for-agent

- [ ] Kulturpark High soak 0 on all counters, three runs in a row (numbers in Comments).
- [ ] Other plots and Low still 0; `npm test` and `check.mjs all` pass.

## Comments
