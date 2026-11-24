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
**Status:** done

- [x] Close-ups of five street corners on every plot: no zig-zag kerbs, no texture jumps (before/after shots).
- [x] A moving-camera shot at the horizon without visible shimmer; fps budget kept (`check.mjs all` High and Low).

## Comments
Built: one rounded street line per road (`roadLine` in `js/core/geometry2d.ts`, the same `smoothLine` and deviation the car routes use), mitred `offsetLine` (no pinch or kink, folds dropped),
road, path, tram bed and bike lane drawn as continuous mitred strips (no hexagon patches, no wedge gaps), kerbs, lanes, sidewalks and dashes planned from that line, kerb pieces with closed overlapping ends.
Anisotropy 16 (8 on Low) via `js/aniso.ts`; SMAA at the end of the Medium and High chain, FXAA on Low (Low now runs a small composer: render, output, FXAA). SMAAPass and FXAAShader vendored (`scripts/vendor-addons.mjs`).
Numbers (2560x1440 DPR 2): High 60 fps / 610 draws, Medium 60 fps, Low 60 fps / 155 draws; flicker and audit 0 findings; `npm test` 178 passed.
Shots: `tests/browser/out-s5-06/{before,after}-high-p<N>-corner<K>.png` and `-horizon<S>.png` (`tests/browser/s5-06-streets.mjs`; `__debug.snap` skips the post chain, so SMAA/FXAA are judged on `check.mjs` shots).
Open: paving UVs stay world-space (street-aligned UVs would z-fight where streets overlap at junctions); `js/baked-facades.ts` and `js/far-ring.ts` anisotropy left to ticket 05.
