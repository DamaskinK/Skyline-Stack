# 02: Power "Steady"

**What to build:** Five perfect landings in a row earn one Steady (at most one held). Pressing S (or a HUD button on a phone) calms the
hook swing for about 8 s, eased in and out. The HUD shows when Steady is ready and how long it lasts.

**Blocked by:** 01 (both change the swing)

**Type:** new
**Status:** ready-for-agent

- [ ] Earned, held, used and lost by the rules above; a miss breaks the streak; the streak and the held power reset with the run
- [ ] The calm is part of the deterministic simulation (replay of the same inputs gives the same run), unit tests for streak and calm
- [ ] Key S and a phone button; neither clashes with existing keys or HUD buttons; text in `js/strings.ts`; the help lists it
- [ ] Shots of the HUD ready and active on High, Low and phone portrait, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low
