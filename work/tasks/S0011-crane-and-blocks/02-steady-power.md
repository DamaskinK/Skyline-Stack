# 02: Power "Steady"

**What to build:** Five perfect landings in a row earn one Steady (at most one held). Pressing S (or a HUD button on a phone) calms the
hook swing for about 8 s, eased in and out. The HUD shows when Steady is ready and how long it lasts.

**Blocked by:** 01 (both change the swing)

**Type:** new
**Status:** done

- [x] Earned, held, used and lost by the rules above; a miss breaks the streak; the streak and the held power reset with the run
- [x] The calm is part of the deterministic simulation (replay of the same inputs gives the same run), unit tests for streak and calm
- [x] Key S and a phone button; neither clashes with existing keys or HUD buttons; text in `js/strings.ts`; the help lists it
- [x] Shots of the HUD ready and active on High, Low and phone portrait, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments

- Added `CFG.steadyEvery = 5`, `CFG.steadyMax = 1`, `CFG.steadyTime = 8`, `CFG.steadyEase = 1`, `CFG.steadyAmpScale = 0.35`, `CFG.steadyLeanScale = 0.25`, `CFG.features.steady = true` in `js/config.ts`.
- Added `steadyFactor(steadyT)` in `js/physics.ts` (smoothstep ease-in and ease-out over 1 s each, zero snap at activation or expiry) and wired it into `hookAt` to calm both swing amplitude and wind lean deterministically.
- Wired `steadyStreak`, `steadyCharges`, `steadyT`, and `useSteady()` into `Run` (`js/core/run.ts`), emitting `steadyGained` and `steady` events (`js/types.ts`). Non-perfect landings, slips, misses, and collapses reset the streak; new runs reset streak, held charge, and timer.
- Wired HUD button `#steadyBtn` + pixel icon `steady` (`index.html`, `css/style.css`, `js/pixel-icons.ts`), `KeyS` shortcut (`js/ui.ts`, ignored while FreeCam is flying), sound effect (`js/audio.ts`), strings and Help screen entry (`js/strings.ts`), and `Game` adapter (`js/game.ts`). Raised `#touch` bottom offset so Slow-mo never overlaps `#steadyBtn` on phone portrait.
- Added `tests/core/steady.test.ts` (7 tests covering streak earning, hold cap, streak breaks, activation/expiry, smooth easing, amplitude+lean reduction, and determinism).
- Visually verified all 6 shots in `work/tasks/S0011-crane-and-blocks/shots/02/hud-{high,low,phone}-{ready,active}.png` and confirmed `KeyS` does not clash with FreeCam.
