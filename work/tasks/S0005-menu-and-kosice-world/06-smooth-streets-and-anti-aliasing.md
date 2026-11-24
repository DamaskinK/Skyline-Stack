# 06: Smooth roads and kerbs, no shimmer in the distance

**What to build:** developer (`ref/game-roads-kerbs.webp`): "roads do not always have an even texture, kerbs are not
even, make it all smoother so there are no such skews, and in the distance you can see aliasing ripple."
1. Kerbs and road edges: offset polylines with mitred/rounded joins and arcs at corners, no zig-zag or overlapping
   segments; kerb pieces continuous along a street; road and sidewalk UVs continuous along the street (no texture
   jumps at segment joins); paving pattern aligned with the street direction.
2. Distance: every ground texture with mipmaps and anisotropy = renderer max; add SMAA (Medium/High) or FXAA (Low)
   at the end of the post chain; check far facades and road markings for moire and fix with mip bias or LOD.

**Blocked by:** None (can start immediately).

**Type:** change
**Status:** ready-for-agent

- [ ] Close-ups of five street corners on every plot: no zig-zag kerbs, no texture jumps (before/after shots).
- [ ] A moving-camera shot at the horizon without visible shimmer; fps budget kept (`check.mjs all` High and Low).

## Comments
