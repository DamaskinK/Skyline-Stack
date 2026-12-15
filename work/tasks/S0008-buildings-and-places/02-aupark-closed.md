# 02: Aupark without holes

**What to build:** Aupark is a closed building. The developer saw "very many holes in the building" on the Juzna trieda plot. Find every
place where one sees through a wall, roof or upper block, from street level, from the game camera and from above, by day and night and on
every LOD, and close it in the model script. The look of the facade stays.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** ready-for-agent
**Model:** opus (3D model, `skyline-modeler`)

- [ ] The holes are listed with their cause (missing face, inward face, transparent material, LOD decimation) in the comments
- [ ] A check in the model script fails on open edges or inward faces of the shell
- [ ] No hole on any LOD in shots from all four sides and above, day and night, before and after
- [ ] Draw calls and file size do not grow by more than 10 %
- [ ] `npm test` green, `check.mjs all` PASS High and Low
