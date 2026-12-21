# 03: Festive Christmas music

**Type:** feature
**Status:** done
**Source:** developer's playtest of 2026-12-20: "more festive Christmas music for the whole Christmas mode". Download of CC0 / public-domain tracks approved.

## What to build
- [x] Three public-domain recordings from Wikimedia Commons (licence checked on each file page: `PD-USGov-Military-Air Force`, compositions PD-old), encoded to 80 kbps MP3 with `scripts/blender/ogg_to_mp3.py`, kept in an empty scratch folder until checked:
  - `xmas-jingle.mp3` "Jingle Bells" (2020), Starlifter and Roots in Blue, USAF Band of Mid-America, 133 s: the finale (most upbeat) and Kulturpark;
  - `xmas-deck.mp3` "Deck the Halls", USAF Band, 151 s: the menu and Cathedral square;
  - `xmas-ring.mp3` "Ring the Bells" (Carol of the Bells), Starlifter and Roots in Blue, 147 s: Terasa and Juzna trieda.
- [x] "Christmas lights" (TRG Banks, CC0) stays for the Business centre; the calm "Silent Nights" and "Christmas Town" are removed, so the holiday set stays under its 6 MB budget (5.97 MB).
- [x] Tempo and key for the tension layer measured with `scripts/blender/audio_analyse.py` (jingle 159 bpm C, deck 108 bpm F, ring 132 bpm C#).
- [x] `CREDITS.md`, `assets/audio/SOURCES.md` and the credits roll list the new tracks.

## Comments
- `tests/core/music-tracks.test.ts` passes (sizes, tempo, key, every plot has a holiday track, set <= 6 MB). The menu in Christmas mode requests `xmas-deck.mp3` (s17-xmas-shots.mjs).
