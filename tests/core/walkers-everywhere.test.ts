// S0013 02: people on every crossing, walking like people. The zebra walkers of each Kosice plot step with the plot's road traffic (the cars of High, the trams, the
// signals) for 5 game minutes after the warm-up, as js/fx.ts and js/world.ts step them: every zebra sees at least 3 different people cross, no two walkers come closer than a
// body width at the kerb or on the zebra, and no car brakes harder than it plans to (FOLLOW.b) for a walker at an unsignalled zebra.
import { describe, expect, it } from 'vitest';
import { BODY_W, newWalkerPool, stepWalkerPool, walkerAt, walkerOn, walkerWants, zebraStates, zebraYield } from '../../js/core/crossings.js';
import type { CrossWalker, Crossing } from '../../js/core/crossings.js';
import { FOLLOW, RoadTraffic, STEP, WARM_S } from '../../js/core/road-traffic.js';
import type { CarSpec } from '../../js/core/road-traffic.js';
import { transitOf, tramTracks } from '../../js/core/road-transit.js';
import { planNearRing } from '../../js/core/placement.js';
import type { OsmExtract } from '../../js/types.js';
import { PLOT_CARS, plotView, ROAD_TRAMS } from '../../js/config.js';
import { LEVELS } from '../../js/levels.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const specs = (n: number): CarSpec[] => [
  ...Array.from({ length: n }, (_, i): CarSpec => (i % 9 === 0 ? { len: i % 18 === 0 ? 18.75 : 12.1, wid: 2.55, kind: 'bus' } : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] })),
  ...Array.from({ length: ROAD_TRAMS }, (): CarSpec => ({ len: 26.6, wid: 2.65, kind: 'tram' })),
];
const CROSSERS = Number(process.env.CROSSERS ?? 0);
const BRAKE_N = Math.round(1 / STEP);       // steps: the braking of a car is its mean over a second

interface Run { seen: Map<Crossing, Set<number>>; close: string[]; hard: string[]; crossings: Crossing[] }
/** 5 game minutes of plot `id` after the warm-up: the people who crossed each zebra, the walkers that came closer than BODY_W at a kerb or on a zebra, the cars that braked
 *  harder than they plan to for walkers at an unsignalled zebra. `crossers`: the walkers of the zebras (js/fx.ts setWalkers). */
function run(id: string, seed: number, crossers: (zebras: number) => number): Run {
  const plan = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract), roads = plan.roads!, lights = plan.detail.lights;
  const t = new RoadTraffic(roads, specs(PLOT_CARS[id]), { half: plan.osm.half, lights, seed, transit: transitOf(roads, { stops: plan.busStops, tracks: tramTracks(plan) }), rails: plan.tramLines.map((r) => r.p), view: plotView(LEVELS[0].district!.plots.find((p) => p.id === id)) });
  t.setTarget(PLOT_CARS[id]); t.setTramTarget(ROAD_TRAMS);
  const zs = zebraStates(plan.crossings), pool = newWalkerPool(zs, crossers(zs.length), seed);
  t.setYield((x, z, hx, hz, reach, probe, strict) => zebraYield(zs, x, z, hx, hz, reach, probe, strict));
  const scan = t.scan.bind(t), seen = new Map(plan.crossings.map((c) => [c, new Set<number>()])), close: string[] = [], hard: string[] = [];
  const last = new Map<CrossWalker, number>(), a: number[] = [0, 0, 0, 1], b: number[] = [0, 0, 0, 1], hist = new Map<number, number[]>();
  let minD = Infinity;
  const atKerbOrOn = (w: CrossWalker): boolean => w.state === 'wait' || walkerOn(w) || walkerWants(w);
  for (let k = 1; k <= (WARM_S + 300) / STEP; k++) {
    t.step(); stepWalkerPool(pool, lights, t.time, STEP, scan);
    if (k * STEP <= WARM_S) continue;
    for (const w of pool.walkers) { if (w.state !== 'gone' && w.crossed !== (last.get(w) ?? 0)) seen.get(w.c)?.add(w.id); last.set(w, w.crossed); }
    for (const w of pool.walkers) if (atKerbOrOn(w)) for (const o of pool.walkers) {
      if (o === w || o.state === 'gone' || o.c !== w.c || !atKerbOrOn(o)) continue;
      walkerAt(w, a); walkerAt(o, b); const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d < minD) minD = d;
      if (d < BODY_W - 1e-6 && close.length < 20) close.push(`${t.time.toFixed(1)}s @${w.c.x.toFixed(0)},${w.c.z.toFixed(0)} ${w.id}/${o.id} ${d.toFixed(2)} m`);
    }
    for (const c of t.cars) {
      // the braking of a car over the last BRAKE_S (the simulation brakes in steps of up to B_MAX and holds in between: what a driver feels is the mean); hard: more than the braking it plans for (FOLLOW.b, the curve it brakes on for walkers)
      const h = hist.get(c.id) ?? hist.set(c.id, []).get(c.id) as number[]; h.push(c.active ? c.v : NaN); if (h.length > BRAKE_N + 1) h.shift();
      const v0 = h[0], dec = (v0 - c.v) / (BRAKE_N * STEP);
      if (c.active && h.length > BRAKE_N && c.why === 'zebra' && dec > FOLLOW.b + 1e-6 && hard.length < 20 && !zs.some((z) => z.sig && Math.hypot(z.c.x - c.x, z.c.z - c.z) < 40)) hard.push(`${t.time.toFixed(1)}s car ${c.id} ${c.kind} ${dec.toFixed(1)} m/s2 from ${v0.toFixed(1)} m/s @${c.x.toFixed(0)},${c.z.toFixed(0)}`);
    }
  }
  if (process.env.DBG) console.log('MIN', id, seed, minD.toFixed(2));
  return { seen, close, hard, crossings: plan.crossings };
}

const PLOTS = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
describe('walkers on every crossing (S0013 02)', () => {
  // the walkers of the zebras on the first plot of a game on High (js/fx.ts: 40 % of lifeCount('walkers', 0) = 11, the fewest High has) on seeds 1 to 3, and on seed 1 as many as on
  // a centre plot of High (40 % of 22: more walkers at one zebra at a time)
  for (const id of PLOTS) it(`${id}: every zebra sees 3 people cross in 5 game minutes, walkers keep a body width apart, no car brakes hard for them`, () => {
    for (const [seed, n] of process.env.SEED ? [[Number(process.env.SEED), CROSSERS || 4]] : [[1, 4], [2, 4], [3, 4], [1, 9]]) {
      const r = run(id, seed, (z) => Math.min(z * 3, n));
      const few = r.crossings.filter((c) => (r.seen.get(c) as Set<number>).size < 3).map((c) => `seed ${seed} n ${n} @${c.x.toFixed(0)},${c.z.toFixed(0)}: ${(r.seen.get(c) as Set<number>).size}`);
      if (process.env.DBG) console.log('EVERY', id, seed, n, r.crossings.map((c) => (r.seen.get(c) as Set<number>).size).join(' '), 'close', r.close.length, 'hard', r.hard.length, r.hard.length ? '\n  ' + r.hard.join('\n  ') : '');
      expect(few).toEqual([]);
      expect(r.close).toEqual([]);
      expect(r.hard).toEqual([]);
    }
  }, 240000);
});
