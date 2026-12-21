# 05: Many more fireworks in the Christmas finale

**Type:** feature
**Status:** done
**Source:** S0017 round 2 review: "at the 75 s crescendo there is only one peony and one ring"; aim for 3-6 shells in view through the flyover and 10 or more at once in the crescendo, bigger shells, some low over the roofs and some high, still one draw call.

## What to build
- [x] More shells: salvos of 1-3 about every 0.6 s, never more than 1.6 s of dark sky; a 12 s crescendo of a shell every 0.13 s on average.
- [x] Each shell is placed in the camera's frame: along the camera's look over the shell's life, narrower while the camera turns, further out by what the camera flies towards it, and left of the credits panel.
- [x] Two tiers: two in five open low (50-95 m over the ground, 200-380 m away, the whole shell in the frame), the rest high in the top band of the frame (480-1000 m away).
- [x] Shells about 40 % larger (spark speeds 100-155 m/s, point size 12); still one `Points` draw call.
- [x] `framedAt` (shells open in the frame at t) in the core; core tests for a straight and a circling camera; `s17-finale.mjs` checks the real finale path.

## Comments
- Real finale on High, shells with their middle in the frame: 3-7 in 87 % of the seconds from 6 s to the crescendo, crescendo peak 24 (it was 2). Draw calls max 1017 (budget 1143), p90 16.7 ms.
- Open: 53-59 s, the low swoop past Terasa (camera 55-80 m over the ground, looking down steeply), has 0-2 shells: no sky is in the frame there.
- Because the finale camera looks down on the towers, "high" shells stand in the top band of the frame and cannot be much higher than about 150 m over the ground and still be in view.
- Shots: `shots/r2d-high-xmas-finale-20s/40s/60s/75s.png`.
