# S0036 01: Every weather reviewed, and a sound for every weather

**Type:** task
**Status:** done

## The wish

The developer liked the snow and the blizzard (S0022): "go through all the weather again and add sound for every weather, as you did for the blizzard."

## Which weathers the game really shows

- The levels of Kosice, custom runs and Endless draw from clear, partly, overcast, fog, drizzle, rain, snow and storm; floors 0 to 9 are always clear.
- Christmas Kosice uses the same with its festive snow on top.
- Heat haze, sandstorm and typhoon are used by no level and no choice of the player today, only by the weather picker of the debug panel. They got the same treatment, last.

## Acceptance

- [x] Every weather was looked at from the game camera and the free camera, by day and by night, High and Low, before and after.
- [x] The picture of every weather moves with the wind and its gusts, has depth, and the ground and the light answer to it.
- [x] Weathers fade into each other without a jump; no dark blobs in the night sky.
- [x] The blizzard looks and sounds as before.
- [x] Every weather has its own sound, through the sound-effects volume and mute, silent in a pause, heard in the free camera.
- [x] Measured: loudness, peak, spectrum, no two alike, no click at seams and fades, below the music.
- [x] Rules under unit tests; wind, friction and the draw of the weather unchanged.
- [x] Draw calls and frame times within the limits.

## Picture: before and after

Judged against the blizzard: does it move with the wind, does it read at once, is there depth, do the ground and the light answer.

| Weather | Before | After |
|---|---|---|
| Clear | Nothing moved but leaves and wind lines | Faint cloud shadows cross the city with the wind; night cloud puffs are lighter than the sky, not black |
| Partly cloudy | The light of the whole city went up and down every 14 s; black cloud blobs at night | The sun stays, strong cloud shadows walk over streets and roofs with the wind; no dark blobs |
| Overcast | A blank white sky with the sun shining through | A closed deck with soft folds that drift, faint shadows, trees that bend, leaves in the wind |
| Drizzle | Hardly told from rain by day; no drops in the free camera | Light, thin haze with fine hanging drops, small rings, halos round lamps at night |
| Rain | Same, hardly visible; no drops in the free camera | Darker sky, slanting streaks near and far, sheets that walk with the gusts, rings on ground, roof and hanging block, reflections of lamps |
| Storm | Beige sunlit sky over black ground, a silent white flash of the whole screen, yellow dots as leaves | Dark blue-grey, lightning drawn in the sky, its light on the clouds and the city, thunder after it, spray in the gusts, bent trees |
| Fog | Still; glowed white at night as by day | Banks drift with the wind; a dim grey at night with wide halos |
| Snow | The reference | Unchanged (sheet `blizzard-before-after.png`) |
| Heat haze | Clear weather with another colour | The far streets shimmer (Medium and High; still with "reduce motion") |
| Sandstorm | A pale, still colour | Ochre sheets, dark and light grains that fly with the wind, sand drifting over the ground |
| Typhoon | Drew no rain at all | The heaviest rain, at the steepest slant |

## Sound: layers and measurements

Loudness at the sound-effects bus (before the volume setting) over 22 s with the gusts of the game, by day. dBA: as the ear weighs it. Centroid: how bright. Breath: quiet to loud quarter seconds.

| Weather | Layers | RMS dB | dBA | Peak | Centroid Hz | Breath dB |
|---|---|---|---|---|---|---|
| clear | town, birds (day only), light air | -46 | -48.9 | 0.031 | 2188 | 3.4 |
| partly | soft breeze, few birds, town farther away | -48.9 | -51.7 | 0.018 | 2012 | 4.5 |
| overcast | low, dull wind, muffled town | -42.7 | -53.3 | 0.043 | 587 | 6.3 |
| drizzle | fine high patter | -49.8 | -49.9 | 0.045 | 6038 | 2.5 |
| rain | fuller rain, drops on metal, wood and puddles | -48.8 | -49.2 | 0.034 | 2332 | 2.6 |
| storm | heavy rain, gusts, whistle; thunder near and far | -37.6 | -43 | 0.086 | 1891 | 5.9 |
| typhoon | a roar with whistling gusts, spray | -34.5 | -39.8 | 0.128 | 4398 | 6.1 |
| fog | muffled town, drips, a far locomotive horn | -45.6 | -49.6 | 0.051 | 785 | 14.1 |
| snow | the howl of S0022 as it was, a soft hush in the lulls | -30.9 | -32.2 | 0.249 | 4923 | 18.1 |
| heatHaze | cicadas, a thin shimmer | -50.6 | -50.6 | 0.03 | 4361 | 7.8 |
| sandstorm | dry hiss, grains in the gusts | -43.3 | -44.3 | 0.063 | 6971 | 5.9 |

By night: clear -55.4 dBA (no birds), partly -52.5, heat haze -60.5, fog -49.8. Menu: the quiet town only. Pause: silence, no source runs.

## Comments

- New modules: `weather-air`, `core/weather-air`, `air-shader`, `lightning`, `core/lightning`, `night-lights`, `weather-sound`, `core/weather-sound`, `core/sound-bake` (see `docs/CODEBASE.md`). Look: `AIR`, sound: `SOUND` in `js/config.ts`.
- Existing values changed in `js/config.ts`, colours and haze only: rain `top` 0x46566f to 0x3b4960, `bot` 0x95a3b5 to 0x7b899b, `cloud` 0x8c95a5 to 0x727c8b, `hemi` 0.8 to 0.74; drizzle `top` 0x5f6e82 to 0x6f7c8d, `bot` 0xa6b2bf to 0xb3bcc6, `cloud` 0x98a1ae to 0xa6aeb9, `fog` [50, 190] to [55, 215]; typhoon `precip: 1, wet: 1` added (only the look reads them). `mu`, `base`, `gust` and the rules of the draw are as they were.
- Nearest two by ear: clear and partly cloudy (3.1 dB mean difference over the spectrum, 2.8 dB in loudness). Leaving the game at the default volumes: calm music -54.1 dBA, lively music -47.6; the weathers -53.4 to -57.8, storm -47.5, blizzard -36.7 (as before). Storm at full volume with thunder overhead: peak 0.59.
- Seams: jump at the seam at most 0.90 of the loudest jumps inside the loop (above 1.5 would be a click); the city recording was at 1.41 and is 0.13 now that its ends are joined. Fades between all weathers: at most 1.33 (limit 1.8), pause 0.83.
- Picture fades: the biggest step in brightness from one frame to the next is 0.93 of 255.
- Thunder: the crack in the recording comes 4.35 s after its start, so a strike was heard far too late; near strikes and the strike on the tower now begin at the crack.
- Frames p50 and p90 16.7 ms for every weather, High and Low. Draw calls High at most 618 in the weather shots; Low at most 244 there (main 246), `check.mjs perf` 253 to 258 (main 253 to 256).
- The shader fix in `js/blizzard.ts` (lamps and cars are uploaded in separate frames) keeps the halos of a newly loaded plot; the look is the same.
- `audio-check.mjs` fails one line, "missing level track: synth fallback plays", on main too: it blocks a track the level no longer uses. Not touched.
- Nobody has listened to it: the balance rests on measurements. Levels are one table, `SOUND.mix`.
