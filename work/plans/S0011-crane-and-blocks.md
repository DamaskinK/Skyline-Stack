# S0011: Crane and blocks

**Type:** feature (size M)
**Status:** approved (developer, 2026-12-18: "делай всё, что запланировали"; scope from docs/BRIEF.md)
**Triage:** ready-for-agent
**Source:** docs/BRIEF.md, S0011. Branch `s/S0011-crane-and-blocks` from `main` 1910a4a.

## Problem Statement

- In strong wind the hook swings so far that a perfect landing is luck, not skill. Wind should stay a pressure, not a lottery.
- Long perfect streaks have no reward beyond score.
- The crane is the oldest model in the game and does not match the new Kosice look.
- The special blocks (light, heavy, bouncy) still use the old textures.

## Decisions

- **Wind cap per plot.** For each plot and difficulty the steady wind is capped so the largest hook swing still leaves the perfect window
  reachable with good timing. Gusts stay, short and visible (the HUD wind shows them). The cap is computed in the pure core and tested
  against the swing model, not tuned by eye.
- **Power "Steady".** Five perfect landings in a row earn one Steady (at most one held). The player uses it with its own key (S) or a HUD
  button on phones; for about 8 s the swing calms (amplitude and wind lean eased in and out, no snap). It is deterministic: the same inputs
  give the same run. Shown in the HUD with the other powers, text in `js/strings.ts`.
- **New crane model** in the style of the house kit and landmarks (Blender script pipeline, three LODs, original design, no maker's brand).
- **New block textures** for light, heavy and bouncy blocks, readable at a glance and in the same style as the normal blocks.

## Budget

High at most +10 draw calls, Low at most +3 over the count at the start. Crane up to 15k triangles at LOD0. Physics stays deterministic.

## Out of Scope

Plot order and targets (S0009), Christmas (S0012), new block types.
