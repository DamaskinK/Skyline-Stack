# 07: Galeria: a working car park

**What to build:** The surface car park of Galeria belongs to the road plan: white bay lines, aisles with arrows, entrances and exits to the
real streets, trees and lamps on their islands, separate parked cars of different models, and a few cars that drive in, park, stand for a
while and leave. The cars that are part of the mall model go.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** ready-for-agent
**Model:** opus (traffic, as in S0007)

- [ ] Bays, aisles and entrances come from OSM where it has them; what is filled in is listed in the comments
- [ ] No car stands on an aisle or a bay line; moving cars never pass through parked ones, trees or lamps
- [ ] Cars are seen to enter and leave within 2 minutes of game time
- [ ] Terasa traffic soak clean on High and Low for seeds 1-3, no limit loosened; other plots unchanged
- [ ] Shots from the car park, the game camera and above, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low
