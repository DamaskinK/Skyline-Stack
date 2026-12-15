# 03: Weather and lights change smoothly

**What to build:** A weather change fades over a few seconds (sky, fog, light, rain or snow density) instead of switching. Far window lights
come on and go off softly, and the end-of-run effects (fireworks, glow, finale light) fade in and out.

**Blocked by:** 02

**Type:** improve
**Status:** ready-for-agent

- [ ] Frame series of a weather change and of the end of a run show no step in brightness over a set amount between frames
- [ ] Unit test of the fade rule
- [ ] `npm test` green, `check.mjs all` PASS High and Low
