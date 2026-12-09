# 40: Hlavna as in real life: landmarks in the middle, old tracks, bike lane, sidewalk

**What to build:** Developer (2026-12-09, satellite `ref/centre-satellite.webp`): the centre is the main location and must look like Hlavna. Cross-section from the middle outwards: the middle strip holds the landmarks (St Elisabeth cathedral, the singing fountain, the theatre, Urban tower, parks and lawns); next to it on each side the OLD tram tracks set in the paving (not used: no trams run on them, no tram stops there); then the bike lane; then the pedestrian area along the house fronts. Apply this to the centre plots (cathedral and hlavna-south) where OSM has Hlavna. Walkers never use the bike lane (they cross it only at marked crossings) on every plot; add an audit counter `walker-on-bikelane` (0 required). Keep cars off the pedestrian Hlavna (only the real access streets).

**Blocked by:** 39 (one builder at a time)

**Type:** feature
**Status:** ready-for-agent

- [ ] Top-down and 1.7 m shots of Hlavna on both centre plots match the order middle / old tracks / bike lane / pedestrian area (`shots/40`, local); compared with `ref/centre-satellite.webp`.
- [ ] No tram drives on the old Hlavna tracks; no tram stop there.
- [ ] `walker-on-bikelane` 0 on all 5 plots, High and Low; geometry audit 0.
- [ ] `npm test`, `check.mjs all` pass, fps as before.

## Comments
