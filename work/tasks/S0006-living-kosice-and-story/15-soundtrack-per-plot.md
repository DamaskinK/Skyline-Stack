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
**Status:** done

- [x] Six tracks with licences in CREDITS; bpm/root measured; each plot plays its own; crossfade on flight.
- [x] Short note per track in Comments why it fits the place.

## Comments

Built: six CC0 tracks from OpenGameArt (licence read on each page), files in `assets/audio/music/`, listed in `CREDITS.md`, `assets/audio/SOURCES.md` and `docs/research/music-and-sfx.md` (with the measuring method: onset autocorrelation for bpm, chroma against key profiles for root; `scripts/blender/audio_analyse.py`).
Encoded with Blender (`scripts/blender/ogg_to_mp3.py`, new optional max-seconds argument), 96-112 kbps stereo, all under 2.7 MB.
Wiring (`js/music.ts`, data in `js/core/music-tracks.ts`): the director fetches the plot's own file on first need (a plot downloads only its track, nothing before a plot starts); during the flight to a plot its track fades in over the menu track (same crossfade as before, `old tracks 1` in the log) and the current track keeps playing until the new one is decoded; the loop is the old gapless overlapped pass scheduler. States calm/streak/danger/dropout/win unchanged and checked on the cathedral track by `audio-check.mjs`.
Old `kosice.mp3` (Kevin MacLeod, CC-BY, 7.4 MB) removed, with its manifest entry and credit line; the chiptune fallback covers a missing file (test blocks cathedral.mp3). `prague.mp3` and `tokyo.mp3` stay (not wired).
Finale: plays automatically on the result screen of a won cathedral run, and `Music.finale(true/false)` forces it for the story or credits screen (ticket 08 can call it). Storms: `Music.setStorm(0..1)` closes the filter (12000 -> 5159 Hz at 1); weather (ticket 13) still has to call it, not wired here.
audio-check.mjs: now blocks cathedral.mp3; "calm quieter than streak" compares the duck gain (the track rms is noisy on sparse tracks); a lost-life event is sent by hand when the bot did not collapse.
Checks: `npm test` 453 passed; `check.mjs all --app :8008` PASS; `audio-check.mjs` PASS; `tests/browser/s6-15-soundtrack.mjs` PASS (per plot: request for its mp3, trackId, played from file, menu track fading during the flight).

Tracks (bpm / root, 0 = C), why they fit:
- Terasa: Lofi Hip Hop Loop, omfgdude, 60 / 0 (C major). Soft, slow lo-fi beat for a quiet panel estate at dusk; leaves room for the stacking.
- Juzna trieda: Midnight Cruiser, Zane Little Music, 101 / 5 (F minor). Jazz-funk groove, busier, like the avenue with trams and traffic.
- Kulturpark: AlphaTron (first 3:12), DST, 130 / 4 (E minor). Mellow techno, young and electronic, fits the former barracks turned arts park.
- Business centre: Space City, MintoDog, 115 / 3 (Eb minor). Sleek synthwave with a driving pulse for glass offices.
- Cathedral square and old town: Medieval: Minstrel Dance, RandomMind, 87 / 8 (Ab major). Lute and viola dance, warm and old-town.
- Finale / credits: "the town where i got the magic bottle", Ragnar Random, 110 / 4 (E minor). Warm orchestral town theme for the last plot's result and the credits.
Open: tempo octave is ambiguous for Terasa (60 or 120), Kulturpark (65 or 130) and the finale (73 or 110); the beat grid is in time either way. Loop points are not trimmed to bars (the overlap crossfade hides them); judge by ear.
