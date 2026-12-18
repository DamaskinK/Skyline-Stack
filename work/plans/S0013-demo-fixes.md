# S0013: Fixes before the demo

**Type:** fix (size M)
**Status:** approved (developer, 2026-12-15 evening, with two screen recordings; the demo to the teacher is on 2026-12-16)
**Triage:** ready-for-agent
**Source:** developer's notes of 2026-12-15 17:45. Branch `s/S0013-demo-fixes` from `cbd4006` (end of S0007 08). Comes before S0009, S0010 and S0008.

## Problem Statement

- **Walk lamps and walkers disagree.** On Juzna trieda and Terasa the walk lamp at a zebra often does not turn green, and people cross at red.
  Cars that have green then wait for them and queues form.
- **Walkers use one zebra.** Mostly one crossing per junction has people; the same few people walk back and forth over it, which looks scripted.
- **Walkers stand inside each other** at the kerb and on the zebra.
- **Walkers miss real gaps.** In the recording, people could have crossed behind the cars coming from the left but kept standing.
- **The Christmas theme loads during play.** Switched on or off, it shows up late in the running level, and after the next plot the theme can
  be gone (or back). It must be fully loaded before the level is shown, the same on every plot, and switching it during a run must restart
  the level cleanly, after a warning.
- **Clouds swing back and forth.** With wind, and most in snow, storm and rain, the clouds race and jump like a loop. Cause found in the code:
  the sky shader shifts the clouds by `wind * time` (time since start), so every change of the wind jumps the whole sky; the 3D clouds wrap
  at +-230 m and pop to the other side.

The developer is happy with the cars and their logic: car rules stay as they are.

## Decisions

- **One truth for the lamp.** What a walker obeys and what the lamp shows come from the same function of signal time. A walker never steps
  onto a signalled zebra at red and finishes the crossing if the lamp changes while on it. The lamp shows green in every cycle in which cars
  of that arm stop (the S0007 08 rule "every second cycle" on Terasa's two wide walks stays, but the lamp must then show it).
- **Walkers come from the pavement.** People who walk along streets choose a zebra on their way, cross it and walk on; they are not a fixed
  group bound to one zebra. Every zebra in the plot sees people over a few minutes. The plot keeps its walker budget (Low cheap).
- **Spacing.** Walkers keep a body radius from each other at the kerb (a small queue that spreads along the kerb) and on the zebra (lanes
  across the stripes, passing in opposite directions).
- **Unsignalled zebras:** a walker steps out when the nearest car in each direction is far enough or stopping, as a careful person would;
  cars still give way to people on the zebra (S0007 rules).
- **Christmas theme:** decided once, before a level starts, and the loading screen waits for every part of it (market, garlands, winter
  trees, snow look). Changing the setting during a run asks "Restart this level to apply? Progress of this run is lost." and restarts the same
  level with the loading screen; in the menu it applies to the next level. No loading in the middle of play. UI text in the string table.
- **Clouds:** the sky offset is a sum over time (offset += wind * dt), eased toward the new wind, and the 3D clouds fade out before they wrap.
  Speed in game is about real cloud speed seen from the ground: slow.

## Testing

Pure rules get unit tests (lamp and walker agree over many cycles; spacing; the cloud offset changes by at most a set amount per second
when the wind changes). The traffic soaks of all plots stay clean (they count car-walker conflicts and walkers off crossings). The
Christmas switch is checked in the browser in every combination (on/off at start, toggled in the menu, toggled during a run, then two
plot changes), with shots and frame-time records showing no loading after the level appears.
