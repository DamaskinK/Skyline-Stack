# 52: Foreman dialogue like an indie game: big Fero, typing text, voice blips, right panel in the tutorial

**What to build:** Developer (2026-12-11, after testing 07): Fero is too small. Make him 2-3x bigger on screen: the foreman model itself (live 3D render of `assets/models/foreman.glb` with his talk/point/cheer clips, not a flat portrait) stands large at the lower left, and the text panel sits to his right (name plate, text, "tap to continue"), like dialogue scenes in 2D indie games (layout only; own art and style, nothing copied).
- Text types in letter by letter (smooth, ~40-60 chars/s, punctuation pauses); a tap while typing shows the whole line, the next tap goes on.
- Each letter (or every 2nd) plays a short voice blip, original and procedural (WebAudio, pitch slightly varied per letter, Fero's own pitch), respects the SFX volume and mute, no downloads.
- New tutorial steps for the right panel: Stability bar, Slow-mo (Shift / button), Anchor (A, its charges) and the Next block type with its kinds (Normal, Heavy, Light, etc. from `BLOCK_KINDS`), each with a highlight ring.
- The same dialogue component is used by ticket 08 (story lines and finale), so keep it reusable (`js/dialogue-ui.ts` or extend `js/tutorial-ui.ts`).
- Phone (375x812): Fero smaller (about 40 % of the screen height) at the bottom left, panel to his right or above; must not cover the tower top or the drop button. Low keeps 60 fps (render Fero in a small overlay canvas or the main scene layer, at most a few extra draw calls; pause the overlay render when no dialogue is open).

**Blocked by:** 07 (done)

**Type:** improve
**Status:** ready-for-agent

- [ ] Fero 2-3x bigger, model on the left, text panel on the right; typing text with blips; tap to finish/continue.
- [ ] Tutorial steps for Stability, Slow-mo, Anchor and Next block type; core tests updated.
- [ ] Screenshot strip desktop and phone (`shots/52`, local), looked at; `npm test`, `check.mjs all` PASS; Low 60 fps with the dialogue open.

## Comments
