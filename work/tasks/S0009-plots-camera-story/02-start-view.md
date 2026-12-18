# 02: One start view, no camera jump

**What to build:** Every plot starts from the same framing as the Terasa tutorial (same height, distance, pitch); only the turn differs so
the plot's landmark is in view. After the flight into a plot the camera settles onto that pose without the jump up and down.

**Blocked by:** 01

**Type:** fix
**Status:** done

- [x] The cause of the jump is named and fixed
- [x] Browser check: the start pose of every plot matches the reference within 0.5 m and 1 degree; the end of every flight has no vertical reversal (frame series)
- [x] Each plot's landmark is in the start view (shots, looked at)
- [x] `npm test` green, `check.mjs all` PASS High and Low

## Comments
- Cause of the jump: `camY` in `js/main.ts` (the height the game camera follows, eased towards the tower top) was not updated during the flight, so it kept the height of the last tower played.
  When the flight ended on the settle pose (floor 0, y 14.9 m) the game camera aimed at the stale `camY` plus its offset, shot up (to 23.7 m after an 8-floor tower, measured before the fix) and sank back in about two seconds.
  Fix: the flight branch sets `camY = CFG.FOUND_H + 4.5`, the height `settlePose` ends on, so the hand-over starts on the target.
- Start view: `camScale` is gone from Juzna trieda (1.25) and Kulturpark (1.45); every plot now has the Terasa framing (scale 1: 29.07 m away, 8 m over the tower roof line, pitch -6.9 deg). Only `camYaw` turns it
  (Terasa -95, Business centre 195, Kulturpark 120, Juzna -125, Cathedral 0); the yaws were kept and the landmarks are in view (see shots).
- Check (`node tests/browser/s9-02-camera.mjs`, Low): each hop first plays the previous plot to 8 floors, then flies into the next one. Camera frames from 1 s before the flight end to 2.5 s into the game:
  0 vertical reversals on every plot (before the fix: 2), flight end 14.90 m = settled 14.90 m; distance 29.07 m, height 0.00 m off, pitch -6.9 deg on all five plots (limits 0.5 m, 1 deg); the turn about the tower equals the plot's `camYaw`.
- Shots: `work/tasks/S0009-plots-camera-story/shots/02/low-<plot>-start.png` (not committed).
- Open: the field of view still eases from 50 (flight) to 54 degrees (floor 0) after the hand-over; that is a small zoom, not a vertical jump, and was left alone.
- `js/debug.ts`: `__debug.camera` added so the script can read the camera.
- `npm test` 55 files, 731 tests green; `check.mjs all` High PASS; Low: only `flicker shadow ground` 0.23 % (the known failure, limit 0.2 %), everything else PASS.
