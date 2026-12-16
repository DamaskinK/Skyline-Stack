// S0013 01: the walk lamp and the walkers of a signalled zebra obey one rule. On every Kosice plot the walkers of the zebras are stepped with the plot's signals over many
// cycles (no cars: only the lamps hold them): nobody leaves the kerb while a pedestrian lamp of the zebras of the crossing shows red, and the lamps show green whenever the
// walkers may go, so in every cycle in which they may go the lamps are green (S0013 07: and they stay green while the last walkers cross).
import { describe, expect, it } from 'vitest';
import { crossNeed, mayCross, newWalkerPool, onZebra, stepWalkerPool, zebraStates } from '../../js/core/crossings.js';
import type { CarScan, CrossWalker, Crossing } from '../../js/core/crossings.js';
import { litLamp, planHeads } from '../../js/core/signal-heads.js';
import { walkFlash } from '../../js/core/signals.js';
import { PHASE } from '../../js/core/street-detail.js';
import type { Light } from '../../js/core/street-detail.js';
import { planNearRing } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const noCars: CarScan = () => {};
const STEP = 1 / 30, CYCLES = 12;

/** The pedestrian heads that stand at a zebra of crossing c (the lamps a walker on it sees), with their light and arm. */
const pedsOf = (lights: Light[], c: Crossing) => planHeads(lights).filter((h) => {
  const a = lights[h.light].arms[h.arm]; return h.kind === 'ped' && a.zx !== undefined && a.zz !== undefined && onZebra(c, a.zx, a.zz, 0.3);
}).map((h) => ({ l: lights[h.light], a: lights[h.light].arms[h.arm] }));

describe('walk lamps and walkers agree (S0013 01)', () => {
  for (const q of plots) it(`${q.id}: nobody leaves the kerb at red, and the lamps stay green while the walkers cross`, () => {
    const plan = planNearRing(extract(q.id)), lights = plan.detail.lights, zs = zebraStates(plan.crossings);
    const pool = newWalkerPool(zs, 3 * zs.length, 1000);
    const starts = new Map<Crossing, number[]>(); let red = 0;
    for (let t = STEP, n = Math.round(CYCLES * PHASE.period / STEP); n > 0; n--, t += STEP) {
      stepWalkerPool(pool, lights, t, STEP, noCars, (w: CrossWalker) => {
        (starts.get(w.c) ?? starts.set(w.c, []).get(w.c) as number[]).push(t);
        if (pedsOf(lights, w.c).some(({ l, a }) => litLamp('ped', l, a, t) !== 1 || walkFlash(l, a, t))) red++;       // a flashing lamp lets nobody start (S0013 05)
      });
    }
    expect(red).toBe(0);
    for (const z of zs) {
      const peds = pedsOf(lights, z.c), need = crossNeed(z.c);
      expect(z.sig).toBe(peds.length > 0);
      if (!z.sig) continue;
      // the walkers do cross a signalled zebra (only on green), each of its lamps is steady green whenever a walker at the kerb may step out, and (S0013 07)
      // it stays steady green until the walker who started last is nearly over: need (the walk, its margins) less 2 s after the start
      expect((starts.get(z.c) ?? []).length).toBeGreaterThan(0);
      for (let t = 0; t < 2 * PHASE.period; t += 0.25) {
        if (!mayCross(z.c, z.arms ?? [], t, noCars, need)) continue;
        for (let w = 0; w < need - 2; w += 0.25) for (const { l, a } of peds) expect(litLamp('ped', l, a, t + w) === 1 && !walkFlash(l, a, t + w)).toBe(true);
      }
    }
  });
});
