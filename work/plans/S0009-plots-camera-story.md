# S0009: Plots, camera and story

**Type:** improve (size M)
**Status:** approved (playtest round 2026-12-13, `docs/BRIEF.md`); the developer asked to build it the night of 2026-12-15 for the demo on 2026-12-16
**Triage:** ready-for-agent
**Source:** `docs/BRIEF.md`, "S0009 Plots, camera, story"; ADR 0005. Branch `s/S0009-plots-camera-story`, from the tip of `s/S0013-demo-fixes`.

## Problem Statement
- The plots come in an order that does not rise from simple to grand.
- Every plot starts from its own camera angle, so the game jumps between views; after the flight into a plot the camera jumps up and down.
- Fero says one line when a new plot opens: no story, no reason for the next contract, nothing special at the end.
- Prague still sits in the level list, and the credits do not name the author.

## Decisions
- **Order:** Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral square. Targets 12, 14, 16, 20, 22; star rules rise with the order
  (the strictest stay on the last plots). Building type stays with its plot. Saved progress is remapped by plot id, so a player who
  finished plots keeps them and nothing already open locks.
- **Start view:** one framing for all plots, the one the tutorial uses on Terasa: same height, distance and pitch; only the yaw turns per
  plot so that the plot's landmark is in view (`camYaw` stays). The camera arrives from the flight onto exactly that pose: no overshoot.
- **Story:** a prologue before the first plot, a briefing of 3-5 lines when each plot opens (praise for the last job and the new contract,
  one true fact about the place, the task), an epilogue at the cathedral before the credits. Lines live in the string table. Draft lines are
  in ticket 03; the developer approves or edits them before they are final (`docs/BRIEF.md`: lines are approved before they ship).
- **Menu:** Prague and Tokyo leave the level data (ADR 0005). The credits name the author: Kostiantyn Damaskin.

## Testing
Unit tests for the order, targets, star rules and the progress remap (old saves in, nothing locked out). Browser: the start pose of every
plot matches the reference framing within a small tolerance; a frame series of the end of each flight shows no vertical jump (camera y
changes monotonically into the pose). Story screens checked with keyboard and touch, and skippable.
