# 04: Santa's sleigh instead of the balloon

**What to build:** With the theme on, a sleigh with Santa and reindeer flies the balloon's route (or a better one over the plot) instead of the
hot-air balloon, with a soft bell sound when near. Original model, three LODs.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** ready-for-agent
**Model:** opus for the model (`skyline-modeler`), then `skyline-builder` wires it in

- [ ] Model in the Blender pipeline, at most 8k triangles at LOD0, simple leg motion of the reindeer, a light at night
- [ ] Never crosses the crane, the tower being built or buildings; theme off shows the balloon as before
- [ ] Shots from the game camera, day and night, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low
