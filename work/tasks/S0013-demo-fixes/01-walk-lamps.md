# 01: Walk lamps and walkers agree

**What to build:** At every signalled zebra the walk lamp turns green when the cars of that arm stop and people cross only then. Nobody
starts at red; someone caught by the change finishes. Cars with green are never held by people who started at red. First on Juzna trieda
and Terasa (the developer's recording: Terasa, the zebras at the tram junction by Galeria), then every plot.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** done
**Model:** opus (traffic and signals, as in S0007)

- [x] The cause is named: where the lamp and the walkers use different rules (lamp state, `walkOpen`, the hold of the turning cars, the wide-walk rule of S0007 08)
- [x] A test steps signals and walkers over many cycles on every plot: no walker leaves the kerb at red; every lamp shows green in every cycle in which its walkers may go
- [x] The browser soak counts walkers that start at red (new counter, must be 0) on all plots, seeds 1-3, High and Low, with all other counters 0
- [x] Shots of the junctions from the recording at walk green and at red, looked at
- [x] `npm test` green, `check.mjs all` PASS High and Low (the known `flicker shadow ground` line on Low aside)

## Comments

**Cause.** The lamp and the walkers did use the same function (`walkOpen`), but the walkers did not use it in the game. Each zebra walker
carried its own `arm`, set in `People.update()` only when the signals changed (`armsFor`). `setWalkers()` makes new walkers with `arm: null`
and did not reset `armsFor`. Every game start calls `setWalkers()` after the intro flight, when the arms were already bound, and so does every
change of the district progress. From then on every zebra walker obeyed the rule of an unsignalled zebra at a signalled one: it stepped out
when the cars near it stood, that is at red, and the cars that then got green waited for it. In the browser: Terasa and Juzna after a start
had 2 of 2 walkers with an arm; after one progress change 0 of 6 had one. The soaks did not see it because `reseedCross` re-armed the walkers.

**Fix.** The zebra holds its signals, not the walker: `js/core/crossings.ts` `crossArms` (every arm whose zebra lies on the crossing, both
halves of a divided road), `bindZebras`, `stepZebraWalkers` (binds the zebras to the lights it gets, steps every walker with its zebra's arms,
counts `on` / `want` for the cars). `js/fx.ts` steps through it, so warm-up steps and new walkers obey the lamps too. `CrossWalker.arm` is gone.

**Checks.** New test `tests/core/walk-lamps.test.ts`: every plot, 12 signal cycles, 3 walkers per crossing. Nobody leaves the kerb while a
pedestrian lamp of the crossing shows red, and on every signalled crossing the lamps show walk exactly when a walker may step out. The test
fails (67 / 280 / 209 starts at red on Terasa / Juzna / Business centre) when the walkers step without their zebra's arms. `npm test`: 57
files, 738 tests green. Browser soak counter `redStarts` (walkers that leave the kerb while a walk lamp of their crossing is red, read from the
drawn heads with `litLamp`): 0 on every plot, seeds 1-3, High and Low, and Terasa seeds 6, 8, 9, every other counter 0 (Terasa 15-30 starts per
run, Juzna 60-159, Kulturpark 102-230, Business centre 136-297, Cathedral 63-66). `check.mjs all` PASS on High (1083 draw calls) and Low (256
draw calls; flicker shadow ground 0.19 %). Shots: `shots/01/before`, `shots/01/after`, `shots/01/after-lamps` (Terasa and Juzna at walk green,
4 s, 10 s and 25 s later; not committed).

**Open.** Terasa's two wide walks (two zebras of a divided road, 19 m and 21 m, walked as one, S0007 08) need 15.4 s and 16.2 s; the red of the
cars is 16 s, so their walk lamp is green only 1 s, in every second cycle. It is the truth now, but it is hard to see, the walkers wait up to a
minute and then cross under a red lamp. Making it visible needs a choice by the developer: a longer green (the cars of that arm wait up to a
few seconds into their green every second cycle), a flashing green while they clear, or two stages over the median.
