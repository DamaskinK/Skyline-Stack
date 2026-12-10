# 35: Visible traffic lights

**What to build:** Car and pedestrian light models (procedural, cheap, instanced) at every signalled junction of ticket 34 (OSM `traffic_signals` + big plot junctions), showing the live phase (red/amber/green, walk/stop); tram priority signal. LOD and Low preset.

**Blocked by:** 34

**Type:** feature
**Status:** done

- [x] Screenshots of lights changing with cars waiting; draw calls within budget (local `shots/35/plot0` and `plot3`, `strip.png` in each; High 756 draw calls, Low 189).

## Comments

Built (builder, Sonnet):
- `js/core/signal-heads.ts` (pure, tested): `planHeads` lists car heads (pole at the stop line, facing the approaching traffic), mast heads (arm over the lane, not on Low), pedestrian heads at both ends of every zebra of a signalled arm, tram priority heads (white bar across = stop, along = go); `litLamp` gives the lit lamp from `lightState` / `walkOpen` (new in `signals.ts`, `walkerHold` uses it, so a "walk" lamp is exactly the moment walkers are let in). Plan additions in `js/core/street-detail.ts`: `LightArm.mx`, `peds`, `post`.
- `js/street-detail.ts`: four InstancedMeshes in all (poles, bodies, round lamps, bar lamps), lamps unlit with per-instance colour, repainted only when a head changes. LOD in the vertex shader: lamps beyond 150 m (100 m on Low) drop out, bodies stay. No CPU work and it follows whatever camera draws.
- Tests: `tests/core/signal-heads.test.ts` (each head maps to its arm, facing, phase, ped = walkerHold, tram bars, Low without mast); `npm test` 37 files, 434 tests green.
- Numbers: `check.mjs all --app http://localhost:8005` PASS 60 fps, High 756 draw calls (before about 768 in the ticket-46 run; the old head used 4, now 4 for all heads), Low 189; geometry audit 0 on all plots (`placement-audit.ts` skips the `signal-*` meshes, their parts hang above the ground on purpose). Seeded soak `--seed 1 --quality both`: all counters 0 on all plots High and Low.
- Shots: `tests/browser/s6-35-signal-strip.mjs` (left: the car heads from behind the queue, right: the pedestrian head of the same arm). Plots 0 and 3: cars stand at a red head with the walker head green, then green for cars with the walker head red, queue drives off. Queues are 1-2 cars (traffic on those arms is thin).

Open:
- 1-4 arms per plot ("bare" arms, no free spot for a pole) show no car head; every extra pole position tried landed on a bike lane in some plot (tests failed), so I left them. They keep their pedestrian heads. A mast pole on the far kerb would need the bike planner to know it.
- No plot has a tram signal in its data (`planTramSignals` finds none on the 5 plots), so the tram priority head is unit-tested only, not seen in a shot.
