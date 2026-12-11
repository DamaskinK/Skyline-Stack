# 52: Foreman dialogue like an indie game: big Fero, typing text, voice blips, right panel in the tutorial

**What to build:** Developer (2026-12-11, after testing 07): Fero is too small. Make him 2-3x bigger on screen: the foreman model itself (live 3D render of `assets/models/foreman.glb` with his talk/point/cheer clips, not a flat portrait) stands large at the lower left, and the text panel sits to his right (name plate, text, "tap to continue"), like dialogue scenes in 2D indie games (layout only; own art and style, nothing copied).
- Text types in letter by letter (smooth, ~40-60 chars/s, punctuation pauses); a tap while typing shows the whole line, the next tap goes on.
- Each letter (or every 2nd) plays a short voice blip, original and procedural (WebAudio, pitch slightly varied per letter, Fero's own pitch), respects the SFX volume and mute, no downloads.
- New tutorial steps for the right panel: Stability bar, Slow-mo (Shift / button), Anchor (A, its charges) and the Next block type with its kinds (Normal, Heavy, Light, etc. from `BLOCK_KINDS`), each with a highlight ring.
- The same dialogue component is used by ticket 08 (story lines and finale), so keep it reusable (`js/dialogue-ui.ts` or extend `js/tutorial-ui.ts`).
- Phone (375x812): Fero smaller (about 40 % of the screen height) at the bottom left, panel to his right or above; must not cover the tower top or the drop button. Low keeps 60 fps (render Fero in a small overlay canvas or the main scene layer, at most a few extra draw calls; pause the overlay render when no dialogue is open).

**Blocked by:** 07 (done)

**Type:** improve
**Status:** done

- [x] Fero 2-3x bigger, model on the left, text panel on the right; typing text with blips; tap to finish/continue.
- [x] Tutorial steps for Stability, Slow-mo, Anchor and Next block type; core tests updated.
- [x] Screenshot strip desktop and phone (`shots/52`, local), looked at; `npm test`, `check.mjs all` PASS; Low 60 fps with the dialogue open.

## Comments

Built (agent, 2026-12-11):
- `js/dialogue-ui.ts` is the reusable component for ticket 08: `createDialogue({canvas, line})` with `open/close/say(text, clip, onDone)/show/finish/typing/update`. Fero is the live `foreman.glb` (his clips: talk while a line types, idle after) in an overlay canvas of his own (second small WebGLRenderer, alpha); `update` renders it only while a dialogue is open, so nothing is drawn otherwise. Low: pixel ratio 1.
- Pure rules in `js/core/typewriter.ts` (schedule, shownCount, blips, blipPitch; Vitest `tests/core/typewriter.test.ts`). Numbers in `DIALOGUE` (config.ts): 48 chars/s, pauses 110/260/150 ms, a blip on every 2nd letter. Voice: `Sfx.blip` (square, 150 Hz times a per-letter factor of +-18 %, 55 ms), through the SFX bus so volume and mute apply; no downloads.
- Tutorial: 13 steps now; Stability, Slow-mo, Anchor and Next block (it lists the kinds from `BTYPES`) follow the wind step, each with a ring on its HUD element. Fero no longer stands on the site; the world figure code is gone (`foremanDist` etc. removed from `TUTORIAL`).
- Layout: desktop Fero 58 % of the screen height (max 500 px) at the lower left, panel to his right at the bottom. Phone: Fero 34 %, panel to his right; for steps about the right-hand panel the panel moves to the top so the ring stays visible. Slow-mo button and the tower top stay clear.
- Tap while typing shows the whole line, the next tap goes on; Space and Enter do the same. `?tutorial=1` unchanged.
- Checks: `npm test` green; `tests/browser/s6-07-tutorial.mjs` PASS desktop, phone, `--quality low` desktop and phone (frame p90 16.7 ms in headless, vsync-limited); `check.mjs all` PASS. Shots in `shots/52/` (local).
- Open: the headless frame time is capped by vsync, so Low 60 fps on a real phone is not measured here.
