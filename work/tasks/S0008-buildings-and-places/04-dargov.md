# 04: Dargov department store

**What to build:** The Dargov department store at the south end of Hlavna as its own model on the real footprint: light brown ribbed
facade blocks of different heights, a taller closed tower part with a vertical glass strip, dark window bands, a glass shop floor, and the
free-standing blue letters "DARGOV" on the roof. The big poster is a plain abstract picture of our own, shop names are left out. Lit at night.

**Blocked by:** 03 (same files for registering a landmark)

**Type:** new
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] Footprint and height found in OSM (way id in the comments); likely the 5002 m2 building near (-196, -98) in the Juzna trieda data, to be confirmed
- [ ] The generic house on the footprint is gone, in the plot, the corridor and the far city
- [ ] Trees, people and cars stay clear of it
- [ ] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low
