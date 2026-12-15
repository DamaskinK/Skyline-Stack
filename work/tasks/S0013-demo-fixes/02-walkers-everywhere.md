# 02: People on every crossing, walking like people

**What to build:** Every zebra of a plot has people from time to time. They come along the pavement, cross and walk on, so it is not the same
few people going back and forth. At the kerb they wait side by side and a step apart, never inside each other, and on the zebra they pass
each other. At a zebra without lights they cross in a real gap in the traffic, like a careful person, instead of standing while the road is free.

**Blocked by:** 01

**Type:** improve
**Status:** ready-for-agent
**Model:** opus (traffic and signals, as in S0007)

- [ ] Over 5 game minutes every zebra in a plot sees at least 3 different people cross (test, all plots)
- [ ] No two walkers closer than their body width at the kerb or on the zebra (test and browser counter)
- [ ] At an unsignalled zebra, people step out when the cars are far or stopping and never force a car to brake hard (test)
- [ ] Walker count and draw calls of each preset unchanged; Low stays cheap
- [ ] Browser soak of all plots, seeds 1-3, High and Low, every counter 0; a short shot series of Terasa and Juzna trieda zebras, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low
