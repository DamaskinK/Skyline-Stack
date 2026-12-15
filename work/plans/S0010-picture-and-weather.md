# S0010: Picture and weather

**Type:** improve (size M)
**Status:** approved (playtest round 2026-12-13, `docs/BRIEF.md`); built the night of 2026-12-15 for the demo
**Triage:** ready-for-agent
**Source:** `docs/BRIEF.md`, "S0010 Picture and weather". Branch `s/S0010-picture-and-weather`, from the tip of `s/S0009-plots-camera-story`.
The cloud motion moved to S0013 04.

## Problem Statement
- Thin lines show stair edges and textures shimmer (Business centre most), even with the current anti-aliasing.
- Shadows and the far city end too close on High, most visible in flights and on Juzna trieda.
- Fog and blizzard do not hide the crane and the far city, so bad weather does not look bad.
- Weather changes, far window lights and the end-of-run effects switch on and off at once.
- In the final flight over the city, parts of the map are not loaded.

## Decisions
- High gets stronger anti-aliasing (MSAA 4x on the render target plus SMAA, or the best pair that holds 60 fps on the test machine) and the
  maximum anisotropic filtering on every ground and facade texture; Medium gains anisotropy; Low unchanged.
- High: longer shadow distance (cascades or a fitted shadow camera) and a longer far plane; Low unchanged and phone-cheap.
- Fog and snowstorm fog reach the crane and the far city; the block being placed and the top of the tower stay readable.
- Weather, far lights and end-of-run effects fade over 1 to 3 seconds.
- The rest of the district loads in parts during play, in idle time, so the finale flight shows the whole city; no frame over 50 ms from it.

## Testing
`check.mjs` stays the guard (frame time, draw calls, flicker); before/after shots at fixed poses for aliasing and shimmer (thin road paint,
Business centre facades), weather sequences recorded as frame series, and a frame-time record of a full run including the finale flight.
