# 13: Varied weather, picked at random by weights

**What to build:** developer: "play with the weather so it is not only rain; show different kinds, random with a percentage. At the start it is
always clear, then after floor 10 it gets worse at random; the harder the level, the higher the chance of bad weather."
Rules (pure, tested, in `js/core/weather.ts`): floors 0-9 are always clear. From floor 10 the weather is re-drawn every few floors by a seeded weighted
draw that only moves toward worse or stays (clear -> sunny with clouds -> overcast -> fog / drizzle / snow -> rain -> thunderstorm), with a small chance to
clear up again. Weights per difficulty in `js/config.ts`: the five Kosice plots get rising difficulty (Terasa easiest, Cathedral hardest) and Endless
grows with floors; harder means more weight on the bad end (e.g. Terasa: thunderstorm 2 %, Cathedral: 15 %). Changes blend over a few seconds with a
warning ("Clouds coming in") a floor ahead. New visuals where missing: snow (falling flakes, white on roofs and ground), fog in the Hornad basin (low
layer, lamps glow), drizzle vs. heavy rain with puddle reflections, thunderstorm with lightning flashes, wind with leaves blowing; people react
(umbrellas in rain, hoods in snow, fewer walkers in storms). Each kind keeps its gameplay values (wind, grip); the result screen shows the worst weather
reached. Deterministic: same seed, same weather. Weather picker in the debug panel for checks.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** done

- [x] Core test: floors 0-9 always clear; weighted draw matches the weights over 10 000 seeds within 1 %; harder level gives more bad weather; same seed, same sequence.
- [x] Screenshots of every weather kind on two plots; Low still 60 fps in rain and snow.

## Comments
- Built (S0006 13). Core: `drawWeather(profile, seed)` in `js/core/weather.ts` (floors 0-9 clear, a draw every 3-5 floors, only same or worse severity, 12 % clear-up chance); weights per plot in `WEATHER_PROFILES` (`js/config.ts`; storm Terasa 2 %, Cathedral 15 %, Endless grows 4 % per floor on fog/drizzle/snow/rain/storm). New kinds: partly cloudy, overcast, drizzle (storm = thunderstorm, fog re-looked grey). `Run` takes `weatherProfile` + `weatherSeed` (game passes a fresh random seed per run); the result shows the worst weather. Tests: `tests/core/weather-draw.test.ts` (11), `npm test` 462 green.
- Visuals: `js/weather-look.ts` patches every material (snow on up-facing faces incl. pitched roofs, wet darkening and puddle reflections, blended over seconds), precipitation amount scales rain/snow particles, visual lightning flashes in storms, leaves in wind (`js/fx.ts`), grey fog (lamps lit). People: umbrellas in rain and winter clothes in snow already existed; new `CROWD_SHARE` hides part of the walkers in rain/snow/fog/storm (crossing walkers always stay).
- Picker: add `?wxpick` to the address for a select box, or `__weather.set('snow')` / `set(null)`. Check: `node tests/browser/s6-13-weather.mjs [--plots 0,4] [--quality low --perf]`; shots in `shots/13/` (local).
- Numbers: `check.mjs all` PASS (60 fps, 752 draw calls High). Low rain/drizzle/snow/storm/clear on plots 0 and 4: p50 16.7 ms = 60 fps (vsync).
- Review fixes: fog is grey-white at any hour (fixed colour, sun hidden), sun dimmed under overcast/drizzle/rain/storm and puddles rougher (no hot spot), partly cloudy has more clouds and drifting softer sun, HUD chip follows the picker. `Music.setStorm` wired from the weather (`MUSIC_STORM`: rain 0.3, storm 1). Merged ticket 15. `npm test` 464, check PASS, Low rain/snow/storm 60 fps.
- Open: partly cloudy is mostly seen as softer light (the game camera looks down); fog is the global fog distance, not a separate low layer over the Hornad basin; the HUD weather chip shows the run's weather, not the picker's; pitched roofs only whiten partly; Newtown plots keep their fixed weather segments.
