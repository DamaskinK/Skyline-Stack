# 13: Varied weather, picked at random by weights

**What to build:** developer: "play with the weather so it is not only rain; show different kinds, random with a percentage." Each Kosice plot run gets
its weather by a seeded weighted draw (weights in `js/config.ts`, e.g. clear 30 %, sunny with clouds 20 %, overcast 15 %, rain 12 %, fog in the Hornad basin 8 %,
snow 8 %, thunderstorm 5 %, golden-hour sunset 2 %), may change once or twice during the run with a smooth transition. New visuals where missing: snow
(falling flakes, white on roofs and ground, footprints optional), morning fog (low volumetric layer, lamps glow), drizzle vs. heavy rain with puddle
reflections, thunderstorm with lightning flashes, wind with leaves blowing; people react (umbrellas in rain, hoods in snow, fewer walkers in storms). Each
kind keeps its gameplay values (wind, grip) and the result screen shows it. Deterministic: same seed, same weather (simulation rule). Weather picker in
the debug panel for checks.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** ready-for-agent

- [ ] Core test: weighted draw matches the weights over 10 000 seeds within 1 %; same seed, same sequence.
- [ ] Screenshots of every weather kind on two plots; Low still 60 fps in rain and snow.

## Comments
