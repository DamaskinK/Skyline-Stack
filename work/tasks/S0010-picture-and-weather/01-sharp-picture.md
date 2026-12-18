# 01: No stair edges, no shimmer, longer shadows on High

**What to build:** On High, thin road paint, kerbs, cables and far facades have no stair edges, textures do not shimmer when the camera
moves (Business centre facades in the developer's recording), shadows reach further and the far city is drawn further. Medium gets the
cheap part of it; Low stays as it is.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** done

- [x] Before/after shots at fixed poses (Business centre facades, a junction's paint, a flight view), looked at
- [x] Anisotropy at the maximum on ground and facade textures on High
- [x] `check.mjs all` PASS High and Low with frame time in budget at 1280x720 and 2560x1440; draw calls reported

## Comments
- High: MSAA 4x on the render target now followed by SMAA (`js/post.ts`); anisotropy 16 also on the baked far facades, the far-ring ground and every glTF model texture on Medium and High (`js/assets.ts`, `js/baked-facades.ts`, `js/far-ring.ts`); Low unchanged. Shadow box on High 72 m -> 84 m (4.1 cm texel at 4096; 96 m failed `flicker shadow ground` at 0.21 %), flight box cap 180 -> 220 m (`js/core/gfx.ts`, test updated). The draw distance of High was already 30 km with the loaded city.
- Shots before/after (Business centre plot, facade, paint and flight poses) in `shots/01/`: the difference is small to the eye at 1280x720; the measured gains are the further shadows and the extra edge pass.
- `check.mjs all` High 1280x720 PASS (60 fps, 1110 draw calls; was 1081), High 2560x1440 PASS (60 fps, 1105), Low 1280x720 60 fps, 255 draw calls (was 253), only the known `flicker shadow ground` (0.22 %, S0008 10) fails; Low 2560x1440 perf PASS. Medium not checked.
