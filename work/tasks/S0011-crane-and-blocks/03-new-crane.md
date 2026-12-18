# 03: New crane model

**What to build:** The crane is rebuilt in the style of the house kit and the landmarks: a tower crane with lattice mast, jib and counter-jib,
cab, counterweights, trolley and hook block, original design, no maker's brand. The hook, cable and trolley keep their game behaviour.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] Blender script in the pipeline, three LODs, at most 15k triangles at LOD0, lit cab and warning lights at night
- [ ] The jib, trolley and hook line up with the game's hook position at every height and swing
- [ ] Christmas theme still adds its decorations to the crane, or the new crane gets its own
- [ ] Shots from the game camera, close and far, day and night, before and after, looked at; budget of the plan kept
- [ ] `npm test` green, `check.mjs all` PASS High and Low
