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
**Status:** ready-for-agent

- [ ] Core test: floors 0-9 always clear; weighted draw matches the weights over 10 000 seeds within 1 %; harder level gives more bad weather; same seed, same sequence.
- [ ] Screenshots of every weather kind on two plots; Low still 60 fps in rain and snow.

## Comments
