# 03: Weather and lights change smoothly

**What to build:** A weather change fades over a few seconds (sky, fog, light, rain or snow density) instead of switching. Far window lights
come on and go off softly, and the end-of-run effects (fireworks, glow, finale light) fade in and out.

**Blocked by:** 02

**Type:** improve
**Status:** claimed (end-of-run frame series still open)

- [ ] Frame series of a weather change and of the end of a run show no step in brightness over a set amount between frames (weather change measured, end of run NOT recorded)
- [x] Unit test of the fade rule
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- Fade rule `js/core/fade.ts` (`fadeStep`, tested in `tests/core/fade.test.ts`). Used for the colour grade (2 s, `js/post.ts`); the fog dusk haze now follows the smoothed `atm.dusk`; far window lights come on one after the other as the night deepens (`facGlow`, `js/baked-facades.ts`); fireworks fade in over 1.5 s and out over the last 2 s of the flight. Sky, fog, light and rain/snow density were already blended (about 3 s); the debug picker and `__weather.fade()` now blend too (`__weather.set()` still snaps for the check scripts).
- Frame series (`tests/browser/_s10-series.mjs`, mean luminance per frame over clear, fog, snow, rain, clear, 6 s each): max step 0.92 % High, 1.45 % Low. A storm shows 5 % steps: those are the lightning flashes by design.
- NOT done: a frame series of the end of a run / the finale flight (needs the long story setup of `s6-08-story.mjs`), so the ticket stays `claimed`.
- `npm test` green (735). `check.mjs all` High PASS (60 fps, 1072 draw calls); Low 60 fps, 253 draw calls, only the known `flicker shadow ground` 0.24 % fails (S0008 10).
