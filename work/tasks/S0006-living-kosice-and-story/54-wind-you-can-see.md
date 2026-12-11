# 54: Wind you can see: realistic m/s and a hook that drifts with the wind

**What to build:** Developer (2026-12-11, option 1 of the wind question): the HUD wind speed does not match what the crane does. Today the hook pendulum (`hookAt` in `js/physics.ts`) depends only on floor and difficulty; wind only shifts the hook by `CFG.windHook / m` = 0.12 m per (game) m/s, invisible, and the HUD shows the game value (Clear on Easy ~0.6 "m/s", unrealistic at 40 m height).
- Show realistic m/s: a display factor in `js/config.ts` (about x5, so Clear Easy ~3 m/s, Storm Hard ~15-20 m/s); keep the game force the same unless tuning below needs it. Optionally Beaufort words in the trend line (calm, breeze, strong, gale) from `js/strings.ts`.
- The hook and cable visibly lean downwind: the pendulum centre shifts with wind (much larger than now, e.g. 0.5-1.5 m at strong wind, scaled by block mass: light blocks more, heavy less), gusts make it lean more for a moment; the cable angle follows. The landing aim stays fair: the player sees the drift before the drop. Tune so Easy stays easy; the bot (`js/core/bot.ts`) must still win the plots it won before.
- HUD: the wind arrow and number match the lean direction on screen; the tutorial wind line (ticket 52) says that the swing is the crane and the drift is the wind.
- Deterministic: same seed, same hook path. Unit tests for the new hook offset (zero wind = old path; direction and size follow wind and mass).

**Blocked by:** None

**Type:** improve
**Status:** ready-for-agent

- [ ] Realistic m/s on the HUD; hook and cable lean visibly with the wind and gusts; light vs heavy differ.
- [ ] Core tests; bot win rates per plot and difficulty not worse than before (numbers in Comments); `npm test`, `check.mjs all` PASS; frame strip calm vs storm (`shots/54`, local), looked at.

## Comments
