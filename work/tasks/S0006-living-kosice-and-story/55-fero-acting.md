# 55: Fero acts: he walks in and out, shows emotions and points at what he explains

**What to build:** Developer (2026-12-11, after testing 52): "Fero is fine in principle, but give him an entrance and exit animation, different emotions, and make him point with his hand not to the side but at the part of the interface he explains." Everything else from 52-54 is fine.

- **Entrance and exit.** When the dialogue opens, Fero walks in from the left screen edge to his place (a short walk cycle, about 1 s), stops and turns to the player; the text panel appears when he has arrived (the first line starts typing then). When the dialogue closes (tutorial done or skipped, later the story of ticket 08), he waves or nods, turns and walks out to the left; the panel fades first. Skip makes the exit quicker (about 0.5 s). Nothing may block input longer than that: a tap during the entrance skips to the arrived state.
- **Emotions.** Each line has a mood, shown by the body clip and by the face (brows, eyes, mouth via the rig bones `brow.L/R`, `eye.L/R`, `mouth`; see the header of `scripts/blender/foreman.py`). At least: happy, proud, thinking, worried, surprised, stern; moods blend smoothly (no pops). Add a simple lip sync: the mouth opens on the voice blips of `js/core/typewriter.ts` while a line types, closes at rest; he blinks now and then.
  - New body clips are built in `scripts/blender/foreman.py` (headless Blender, see CLAUDE.md; keep the existing clips and bone names, all clips loop, Draco GLB, EEVEE preview looked at): at least `walk` (entrance/exit), `think` (hand to chin or helmet), `thumbsup`, `worried` (scratches the helmet or hands up a little), `surprised`. Model quality matters: compare the previews with the current clips.
  - Reactions in the tutorial: a perfect landing gives a short cheer or thumbs-up, a risky landing or a lost life a short worried or facepalm reaction, then back to the line's mood (do not restart the typing).
  - Moods per tutorial step (a first proposal, the developer may change it): welcome happy (wave), drop focused, timing thinking, perfect surprised then happy, combo proud (thumbs-up), wind worried, stability stern, slowmo calm, anchor proud, nextblock thinking, population proud, lives worried (facepalm), done happy (cheer) then exit. The mood and clip of a step live in `js/core/tutorial.ts` (`StepDef`), core tests updated.
- **Pointing at the real target.** For every step with a target (block, marker, combo, wind, stability, slowmo, anchor, next, residents, lives) Fero points with his free hand (index finger, bone `index.R`, or the clipboard hand when that reads better) AT the target's centre on screen, not sideways: the HUD element's rect centre (`getBoundingClientRect`) or the world point projected through the game camera (as the ring does in `js/tutorial-ui.ts`). Solve it in code each frame (two-bone IK of the arm, on top of the `point` clip or a held point pose), so it follows layout changes, window resizes, the phone layout and the moving block; head and eyes look at the target too, and the body turns a little toward it. Targets behind or below him (the wind panel at his left) and on the far right (the right panel) both read clearly; the arm may leave his current canvas framing, so widen the overlay canvas or the framing if needed (keep the panel and the ring unobstructed, never cover the tower top, the drop or slow-mo buttons).
- **Reusable for ticket 08.** Extend `js/dialogue-ui.ts`: `enter()` / `exit(fast?)` (promises), `say(text, { clip, mood, point })` where `point` returns a screen point or null, `react(kind)`. Ticket 08 (branch s/S0006-08-story, not merged) builds its story UI on this API after 55 is merged.
- Performance: the overlay renders only while a dialogue is open or he walks out; Low keeps 60 fps; the IK and face are a few bone writes per frame. UI only: the game physics stay deterministic and untouched.

**Blocked by:** 52 (done)

**Type:** improve
**Status:** ready-for-agent

- [ ] Entrance walk-in and exit walk-out (normal and fast on skip); a tap during the entrance skips it; panel timing as described.
- [ ] New clips in `foreman.py` (walk, think, thumbsup, worried, surprised), GLB rebuilt (Draco), EEVEE previews looked at; face moods, blinking and lip sync in code.
- [ ] Each tutorial step has a mood; reactions to perfect / risky landings and lost lives; core tests (`tests/core/tutorial*.test.ts`) updated.
- [ ] Pointing: for each target step, desktop 1280x720 and phone 375x812, the finger ray (hand to index tip, projected to the page) passes within 10 degrees of the target centre; measured in the browser script (`tests/browser/s6-07-tutorial.mjs` or a new one), numbers in Comments.
- [ ] `dialogue-ui.ts` API for ticket 08 (enter, exit, say with mood and point, react) with a short note in Comments.
- [ ] `npm test` green, `check.mjs all` PASS, `s6-07-tutorial.mjs` PASS desktop and phone, also `--quality low`; screenshot strip (`shots/55`, local, never committed): entrance frames, each target step, two reactions, exit frames; looked at.

## Comments
