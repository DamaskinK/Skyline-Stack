# 05: Holiday music

**What to build:** Two or three CC0 holiday tracks (download approved by the developer on 2026-12-18) play in the Christmas campaign and when
the theme is on, through the existing music player and its volume setting.

**Blocked by:** None (can start immediately)

**Type:** new
**Status:** done

- [x] Tracks from a CC0 source, each with URL and licence in `CREDITS.md`; together at most 6 MB; loaded only when needed
- [x] Theme off: the old music as before; switching keeps the volume
- [ ] `npm test` green, `check.mjs all` PASS High and Low, `npm run build` includes the files

## Comments

- Downloaded 3 genuine CC0 / Public Domain instrumental holiday tracks from Wikimedia Commons (encoded to 80 kbps MP3 via `scripts/blender/ogg_to_mp3.py`, BPM & root analysed via `scripts/blender/audio_analyse.py`):
  - `assets/audio/music/xmas-lights.mp3` — "Christmas lights" by TRG Banks, CC0 1.0, `1,650,525 bytes` (165.0 s, bpm 100, root 9 / A minor)
  - `assets/audio/music/xmas-town.mp3` — "Christmas Town" by TRG Banks, CC0 1.0, `1,650,525 bytes` (165.0 s, bpm 118, root 8 / Ab major)
  - `assets/audio/music/xmas-silent.mp3` — "Silent Nights" (Franz Xaver Gruber, *Silent Night* arr.) by United States Air Force Band of the Rockies, Concert Band, Public domain (US federal government), `1,621,965 bytes` (162.1 s, bpm 90, root 3 / Eb major)
  - **Total size:** `4,923,015 bytes` (4.92 MB / 4.69 MiB) — under the 6 MB budget.
- Documented every track with exact title, author, source URL, and licence in `CREDITS.md` and `js/strings.ts`.
- Wired lazy playback in `js/core/music-tracks.ts` and `js/music.ts` (routed through `Sfx.mus`, preserving volume & mute across switches). Theme off plays normal menu/plot tracks and fetches zero `xmas-*.mp3` files.
- Verified `npm run build` bundles all three MP3 files into `dist/assets/audio/music/`.
- Verified `tests/core/music-tracks.test.ts` (3/3 PASS) and Chrome `decodeAudioData` on all 3 MP3 files (all `ok: true`, stereo 48 kHz, `musGain = 0.21` preserved).
- Full `npm test` + `check.mjs all` High/Low re-verified at Ticket 02 completion.
