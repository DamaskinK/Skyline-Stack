# 15: Own soundtrack for every plot

**What to build:** developer: "give every level its own soundtrack that matches it." Today all Kosice plots share `assets/audio/music/kosice.mp3`.
One track per plot that fits the place: Terasa (panel estate, relaxed lo-fi / chill), Juzna trieda (urban, groovy, a bit busier), Kulturpark (young,
creative, indie / electronic), Business centre (sleek modern, driving), Cathedral and old town (warmer, orchestral or folk touch for the finale plot);
plus a finale/credits track. Sources: CC0 first (e.g. OpenGameArt CC0, Pixabay-style free licences only if the licence allows redistribution;
check each), CC-BY only with credit; every track in `CREDITS.md` and `assets/audio/SOURCES.md` with URL and licence. Wire per-plot tracks in
`js/music.ts` (TRACKS bpm/root per track for the tension layer; measure them), crossfade on flights between plots, loop without gaps; keep files
small (mono/stereo ~96-128 kbps, <= 3 MB each). The music director's states (calm, streak, danger, dropout, win) keep working for every track;
weather can lower the filter a bit in storms.

**Blocked by:** None (can start immediately).

**Type:** feature
**Status:** ready-for-agent

- [ ] Six tracks with licences in CREDITS; bpm/root measured; each plot plays its own; crossfade on flight.
- [ ] Short note per track in Comments why it fits the place.

## Comments
