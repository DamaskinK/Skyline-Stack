# 03: Casino building and hotel tower

**What to build:** The long low building opposite Aupark and the hotel tower that stands on it, as one model on the real footprint. Low
part: two high storeys, dark glass band on top, tall blue glass panels below, a recessed shop floor. Tower: a narrow slab about 12 storeys
high, blue glass on the narrow front, a grey concrete strip beside it, dark horizontal bands on the long sides, a light frame on the roof.
Signs: "CASINO" on the roof edge and "HOTEL" on the tower, no other names; a blank dark screen board on the roof. Lit windows and signs at night.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] Footprint and height found in OSM (way ids in the comments); in the Juzna trieda data the likely low part is the 4497 m2 building near (-90, -165), to be confirmed
- [ ] The generic houses on the footprint are gone, in the plot, the corridor and the far city
- [ ] No real brand on the building
- [ ] Trees, people, cars and bus stops stay clear of it; the buses in front still run
- [ ] Shots from the street, the game camera and above, day and night, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low
