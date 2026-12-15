# 01: No stair edges, no shimmer, longer shadows on High

**What to build:** On High, thin road paint, kerbs, cables and far facades have no stair edges, textures do not shimmer when the camera
moves (Business centre facades in the developer's recording), shadows reach further and the far city is drawn further. Medium gets the
cheap part of it; Low stays as it is.

**Blocked by:** None (can start immediately)

**Type:** improve
**Status:** ready-for-agent

- [ ] Before/after shots at fixed poses (Business centre facades, a junction's paint, a flight view), looked at
- [ ] Anisotropy at the maximum on ground and facade textures on High
- [ ] `check.mjs all` PASS High and Low with frame time in budget at 1280x720 and 2560x1440; draw calls reported
