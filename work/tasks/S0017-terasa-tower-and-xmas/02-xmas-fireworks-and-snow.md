# 02: New Year fireworks through the Christmas finale, and a festive snowfall

**Type:** feature
**Status:** done
**Source:** developer's playtest of 2026-12-20: "in the final credits in Christmas mode I would add many more fireworks, a New Year vibe ... for the whole
Christmas mode, because right now it does not feel like it much".

## What to build
- [x] Fireworks planned along the finale camera path (`js/core/fireworks.ts` `planShow`): every shell opens in view, salvos through the whole flyover from 2.5 s, a crescendo in the last 11 s (one shell every ~0.2 s, packed in the middle of the frame).
- [x] Four kinds (peony, ring, willow, crackle), eight colours, rocket trails, an opening flash, sparkle fade, gold willows sinking to ember, white crackle; a boom per shell (and a sizzle for crackles) timed by distance.
- [x] One Points draw call, motion on the GPU (fixed start, velocity and time per particle; the shader moves it); Low has 44 sparks and 3 trail points per shell (High 110 and 8) and bigger, brighter points (no bloom there).
- [x] A festive snowfall in Christmas Kosice (`js/xmas-snow.ts`): big soft flakes round the camera in the menu, on the plots, in flights and the finale; a look only (no friction or wind); it gives way to rain and to the weather's own snow. One draw call, GPU motion.
- [x] The title in Christmas Kosice: snow caps on the logo tiles and the tagline "Merry Christmas and a happy New Year from Kosice!".
- [x] Core tests (`tests/core/christmas.test.ts`): the show is deterministic, fills the flyover (no gap over 4 s), has a crescendo (last 10 s >= 3x any 10 s before), all kinds and >= 5 colours, opens ahead of the camera, Low costs less than half; the snowfall rule.

## Comments
- `tests/browser/s17-finale.mjs` (High): sparks lit in 100 % of the seconds after 5 s; peak 1877 lit sparks in the crescendo vs 550 in the middle; draw calls max 1011 (budget 1143; 1003 before S0017); p90 16.7 ms. Low: 449 max (440 before; the Low finale was over 265 before this task too).
- Menu with the snowfall: about 670-690 draw calls as before (+1).
- `tests/browser/s6-14-christmas.mjs` reads the show through `userData.lit` / `userData.middle` now (the sparks are not in a CPU buffer any more). Its bot run times out waiting for the finale on main (2646a7f) as well; not caused here.
