# 11: The cathedral and the tall landmarks are seen from every plot

**What to build:** From the Juzna trieda plot (about 500 m south) the Cathedral of St. Elisabeth cannot be made out: in the developer's
screenshot of 2026-12-18 (game camera, Clear, High) the old town on the left shows red roofs and small spires but not the cathedral's tower
and roof. The developer asked earlier for a much longer draw distance; the cathedral is the one that matters. From every plot the cathedral
(and the other tall landmarks: St. Urban's tower, the theatre) must show at full outline at any distance inside the city, in clear weather.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** ready-for-agent

- [ ] The cause is named (LOD distances, a far cut-off, loading only near plots, fog, the far-city replacing it, the camera's far plane)
- [ ] From the game camera of each plot the cathedral is seen where it really stands, with its tower; shots of each plot, High and Low, looked at
- [ ] Fog and storm may still hide it (S0010 02); clear weather shows it
- [ ] Budget: High at most +6 draw calls, Low at most +2 (the far LOD of the cathedral is cheap)
- [ ] `npm test` green, `check.mjs all` PASS High and Low
