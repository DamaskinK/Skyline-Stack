# 02: One start view, no camera jump

**What to build:** Every plot starts from the same framing as the Terasa tutorial (same height, distance, pitch); only the turn differs so
the plot's landmark is in view. After the flight into a plot the camera settles onto that pose without the jump up and down.

**Blocked by:** 01

**Type:** fix
**Status:** ready-for-agent

- [ ] The cause of the jump is named and fixed
- [ ] Browser check: the start pose of every plot matches the reference within 0.5 m and 1 degree; the end of every flight has no vertical reversal (frame series)
- [ ] Each plot's landmark is in the start view (shots, looked at)
- [ ] `npm test` green, `check.mjs all` PASS High and Low
