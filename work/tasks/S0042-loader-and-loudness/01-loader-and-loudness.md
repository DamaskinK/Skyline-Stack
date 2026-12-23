# S0042 01: a picture behind every plot loader, louder rain and storms

**Status:** done

From the developer's playtest of 23 December.

- [x] The plot loader always shows the place it loads, blurred, in both seasons
- [x] Rain, storm and the other weathers are not lost beside the blizzard

## Comments

- **Loader**: a still is taken from the live game and kept per season, so a plot entered for the first time in Christmas mode (Kulturpark) had none and the drawn winter town came instead.
  Every plot of Kosice and Newtown now has a shipped picture for each season (`assets/ui/stills`, 20 files, about 0.5 MB, made by `scripts/plot-stills.mjs`). The player's own still still wins.
  The drawn town stays as the last resort when the file does not come within half a second.
- **Found on the way**: a skipped flight stored the frame in the middle of the way as the still. Only a whole flight stores its last frame now.
- **Loudness**: `SOUND.loud` in `js/config.ts` raises a whole weather, its layers keep their balance. A-weighted at the bus, before and after: rain -49.2 / -37.6, storm -43.0 / -33.5,
  drizzle -49.9 / -43.0, fog -49.6 / -42.7, clear -48.9 / -44.8, blizzard -32.2 / -32.1 (not changed). Thunder is 2 to 3 dB louder. The old check wanted every weather under the calm music;
  the developer decided otherwise, so `s36-sound.mjs` now checks the distance to the blizzard, and that fair weather stays under the lively music.
