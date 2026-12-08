# 07: Tutorial with the foreman

**What to build:** developer: "add a tutorial at the start: a builder character talks, teaches, shows, tells, highlights." On first play of Terasa the
foreman (06) appears in a speech bubble (portrait + text, tap to continue) and as a 3D figure on the site, and walks the player through: drop a block,
timing the swing, a perfect drop, a combo, wind, population count, losing a life. Each step highlights its UI element or world object (pulse ring /
spotlight) and waits for the player's action. State machine in `js/core/tutorial.ts` (tested), state in localStorage, Skip button, Replay in settings.
Text in `js/strings.ts`.

**Blocked by:** 06 (a placeholder figure and portrait are fine until 06 lands).

**Type:** feature
**Status:** ready-for-agent

- [ ] Core test of the step machine (advance, skip, replay).
- [ ] Screenshot strip of all steps.

## Comments
