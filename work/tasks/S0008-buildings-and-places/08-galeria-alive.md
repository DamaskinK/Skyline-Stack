# 08: Galeria: a mall that looks open

**What to build:** The mall and its plaza look alive: depth behind the ground floor glass (shop fronts with light and simple displays),
clear entrances with canopies and doors, coloured panels and screens that glow in the evening, people going in and out, benches, flower
boxes, bikes and flags on the plaza. Boards stay free of brands except "GALERIA".

**Blocked by:** 07

**Type:** improve
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` for people and plaza

- [ ] Entrances, shop fronts and plaza match the real layout (references in the comments)
- [ ] People walk to and from the doors and never through walls or cars
- [ ] No holes in the walls (the shell check of 02 passes for this model too)
- [ ] Shots day and night, before and after, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low
