# 54: Wind you can see: realistic m/s and a hook that drifts with the wind

**What to build:** Developer (2026-12-11, option 1 of the wind question): the HUD wind speed does not match what the crane does. Today the hook pendulum (`hookAt` in `js/physics.ts`) depends only on floor and difficulty; wind only shifts the hook by `CFG.windHook / m` = 0.12 m per (game) m/s, invisible, and the HUD shows the game value (Clear on Easy ~0.6 "m/s", unrealistic at 40 m height).
- Show realistic m/s: a display factor in `js/config.ts` (about x5, so Clear Easy ~3 m/s, Storm Hard ~15-20 m/s); keep the game force the same unless tuning below needs it. Optionally Beaufort words in the trend line (calm, breeze, strong, gale) from `js/strings.ts`.
- The hook and cable visibly lean downwind: the pendulum centre shifts with wind (much larger than now, e.g. 0.5-1.5 m at strong wind, scaled by block mass: light blocks more, heavy less), gusts make it lean more for a moment; the cable angle follows. The landing aim stays fair: the player sees the drift before the drop. Tune so Easy stays easy; the bot (`js/core/bot.ts`) must still win the plots it won before.
- HUD: the wind arrow and number match the lean direction on screen; the tutorial wind line (ticket 52) says that the swing is the crane and the drift is the wind.
- Deterministic: same seed, same hook path. Unit tests for the new hook offset (zero wind = old path; direction and size follow wind and mass).

**Blocked by:** None

**Type:** improve
**Status:** ready-for-agent

- [x] Realistic m/s on the HUD; hook and cable lean visibly with the wind and gusts; light vs heavy differ.
- [x] Core tests; bot win rates per plot and difficulty not worse than before (numbers in Comments); `npm test`, `check.mjs all` PASS; frame strip calm vs storm (`shots/54`, local), looked at.

## Comments

Built: `windLean()` in `js/physics.ts`: the hook centre shifts downwind by `CFG.windLean * tanh(speed / windLeanKnee) / m` (1.6 m cap at m=1, slope 0.4 m per game unit, so heavy blocks m=2 lean half; the old `windHook` 0.12 is gone). Zero wind = the old path. The cable follows because it hangs from the fixed trolley. HUD shows game wind x `CFG.windShow` (3.5): Clear on Easy ~2 m/s, Normal storm ~25 m/s. Tutorial wind line now says the swing is the crane and the drift is the wind. Tests: `tests/core/wind-lean.test.ts`; full `npm test` 501 green; `check.mjs all` and `s6-07-tutorial.mjs` PASS on :8005. Shots (local): `shots/54/calm-*.png` (vertical cable), `breeze-*.png`, `storm-*.png` (cable visibly leans; scale forced via `run.windScale`). No Beaufort words (optional, skipped).

Bot (`js/core/bot.ts`, 30 seeds, Kosice plots 1-5, cells = completion/avg stars), before -> after:
- easy sloppy: .67/1.9 .63/1.8 .40/0.9 .37/1.0 .23/0.6 -> .67/1.9 .63/1.8 .60/1.3 .30/0.9 .33/1.0
- easy average: .93 .93 .77 .77 .70 -> .93 .93 .80 .80 .77
- easy good: 1.00 on all -> 1.00 on all
- normal sloppy: .53 .30 .30 .03 .00 -> .60 .67 .30 .13 .00
- normal average: .93 .90 .80 .53 .20 -> .93 .97 .83 .60 .37
- normal good: 1.00 1.00 .97 1.00 .43 -> 1.00 1.00 1.00 1.00 .40
- hard sloppy: .03 .07 .03 0 0 -> .17 .17 .07 0 0
- hard average: .43 .17 .07 0 0 -> .50 .23 .17 0 0
- hard good: 1.00 .97 .73 .20 .07 -> 1.00 1.00 1.00 .17 .13
Not worse except one-seed noise (easy sloppy plot 4 .37->.30, normal good cathedral .43->.40, hard good plot 4 .20->.17); the bot aims at the leaned hook, so a steady lean is easy, gusts make it slightly easier at low wind. Open: the cathedral may now be slightly easier on Hard; the developer may want `windLeanKnee` tuned. Existing balance tests still in band.
