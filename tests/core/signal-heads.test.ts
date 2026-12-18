// Signal heads (S0006 35): every head belongs to a real arm of its light, faces the right way and shows the phase the vehicles and walkers obey.
import { describe, expect, it } from 'vitest';
import { LAMPS, litLamp, planHeads } from '../../js/core/signal-heads.js';
import { walkerHold, walkFlash } from '../../js/core/signals.js';
import { lightState, PHASE } from '../../js/core/street-detail.js';
import type { Light } from '../../js/core/street-detail.js';
import { planNearRing } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;

describe('signal heads', () => {
  for (const q of plots) it(`${q.id}: heads map to their arm, facing and phase`, () => {
    const lights = planNearRing(extract(q.id)).detail.lights, heads = planHeads(lights);
    expect(heads.length > 0).toBe(lights.length > 0);       // (S0007 02: the cathedral square has no signal in OSM, so no light)
    for (const h of heads) {
      const l = lights[h.light], a = l.arms[h.arm]; expect(a).toBeTruthy();
      if (h.kind === 'car' || h.kind === 'mast') {
        expect(Math.sin(h.rot)).toBeCloseTo(a.tx, 6); expect(Math.cos(h.rot)).toBeCloseTo(a.tz, 6);       // faces the approaching traffic
        expect(a.tram).toBeFalsy();
      }
      for (let t = 0; t < PHASE.period * 2; t += 0.5) {
        const lit = litLamp(h.kind, l, a, t); expect(lit).toBeGreaterThanOrEqual(h.kind === 'ped' ? -1 : 0); expect(lit).toBeLessThan(LAMPS[h.kind]);       // (S0013 07: -1, the dark beat of a flashing walk lamp)
        if (h.kind === 'car' || h.kind === 'mast') expect(lit).toBe([2, 1, 0][lightState(l, a.group, t)]);      // green lamp 2 / amber 1 / red 0
        if (h.kind === 'ped') {      // a walker stepping onto the zebra is let in only at steady "walk" (S0013 07: the lamp stays green after the last may start, while they cross)
          const hold = walkerHold([l], t, a.zx! - 3 * a.tx, a.zz! - 3 * a.tz, a.zx!, a.zz!);
          if (hold === null && lightState(l, a.group, t) === 2) expect(lit === 1 && !walkFlash(l, a, t)).toBe(true);       // a flashing lamp lets nobody in (S0013 05)
          if (walkFlash(l, a, t)) expect(lit).toBe(Math.floor(t * 2) % 2 === 0 ? 1 : -1);       // the green blinks, the red stays dark: never green and red by turns
        }
      }
    }
  });
  it('every zebra of a signalled arm with a pole has pedestrian heads, pedestrians and cars never both go', () => {
    const lights = planNearRing(extract(plots[0].id)).detail.lights, heads = planHeads(lights);
    expect(heads.some((h) => h.kind === 'ped')).toBe(true);
    for (const h of heads.filter((x) => x.kind === 'ped')) for (let t = 0; t < PHASE.period; t += 0.5) {
      const l = lights[h.light], a = l.arms[h.arm]; if (litLamp('ped', l, a, t) === 1) expect(lightState(l, a.group, t)).toBe(2);
    }
  });
  it('a tram priority signal shows the bar along for a tram that may go and across otherwise', () => {
    const l: Light = { x: 0, z: 0, offset: 0, arms: [
      { x: 0, z: 5, rot: 0, tx: 0, tz: 1, group: 0, stop: 5, bare: true }, { x: 6, z: 0, rot: Math.PI / 2, tx: 1, tz: 0, group: 1, stop: 6, bare: true, tram: true, post: { x: 6, z: 2.5, rot: Math.PI / 2 } },
    ] };
    const heads = planHeads([l]); expect(heads.map((h) => h.kind)).toEqual(['tram']);
    for (let t = 0; t < PHASE.period; t += 0.5) expect(litLamp('tram', l, l.arms[1], t)).toBe(lightState(l, 1, t) === 0 ? 1 : 0);
  });
  it('Low draws no mast heads', () => {
    const lights = planNearRing(extract(plots[0].id)).detail.lights;
    expect(planHeads(lights, { mast: false }).some((h) => h.kind === 'mast')).toBe(false); expect(planHeads(lights).some((h) => h.kind === 'mast')).toBe(true);
  });
});
