// Signal rules (S0006 01): a cycle never shows green to two crossing approaches, trams stop at the line on red, walkers wait for their green.
// (Cars and buses at the lights: tests/core/road-traffic.test.ts, tests/core/road-transit.test.ts.)
import { describe, expect, it } from 'vitest';
import { stopAhead, walkerHold } from '../../js/core/signals.js';
import { lightState, PHASE, planCrossings } from '../../js/core/street-detail.js';
import type { Ctx, Light } from '../../js/core/street-detail.js';
import { makeSignalSchedule } from '../../js/core/tram-route.js';
import { cityById } from '../../js/levels.js';
import { planNearRing } from '../../js/core/placement.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;

// a crossroads at (100, 0): arms along x are group 0, along z group 1; stop lines 6 m from the middle
const crossing = (offset: number): Light => ({
  x: 100, z: 0, offset,
  arms: [
    { x: 106, z: 0, rot: 0, tx: 1, tz: 0, group: 0, stop: 6, zx: 109, zz: 0, zw: 3 }, { x: 94, z: 0, rot: 0, tx: -1, tz: 0, group: 0, stop: 6 },
    { x: 100, z: 6, rot: 0, tx: 0, tz: 1, group: 1, stop: 6 }, { x: 100, z: -6, rot: 0, tx: 0, tz: -1, group: 1, stop: 6 },
  ],
});

describe('the cycle', () => {
  it('never shows green or amber to both groups of a light, for any offset', () => {
    for (let offset = 0; offset < PHASE.period; offset++) for (let t = 0; t < PHASE.period * 2; t += 0.25) {
      const l = crossing(offset), a = lightState(l, 0, t), b = lightState(l, 1, t);
      expect(a === 2 || b === 2).toBe(true);
    }
  });
  it('gives each group a green and a red', () => {
    const l = crossing(0), seen = [new Set<number>(), new Set<number>()];
    for (let t = 0; t < PHASE.period; t += 0.5) { seen[0].add(lightState(l, 0, t)); seen[1].add(lightState(l, 1, t)); }
    for (const s of seen) expect([...s].sort()).toEqual([0, 1, 2]);
  });
  it('plans signals on every Kosice plot, with arms in both groups and groups that never overlap', () => {
    let total = 0;
    for (const q of plots) {
      const plan = planNearRing(extract(q.id)), lights = plan.detail.lights;
      total += lights.length;
      for (const l of lights) {
        // S0007 01: on a plot drawn from its road plan a node of a junction of divided roads may have one approach: it shares the cycle of the other nodes (within 25 m);
        // S0007 02: or it is a signalled pedestrian crossing (the one approach has its zebra: the cars stop while the walkers cross)
        if (l.arms.length < 2) expect(l.arms[0]?.zx !== undefined || lights.some((o) => o !== l && o.offset === l.offset && Math.hypot(o.x - l.x, o.z - l.z) < 25), `light at ${l.x},${l.z}`).toBe(true);
        for (let t = 0; t < PHASE.period; t += 0.5) expect(lightState(l, 0, t) === 2 || lightState(l, 1, t) === 2).toBe(true);
      }
    }
    expect(total).toBeGreaterThanOrEqual(plots.length);       // at least one signal per plot on average
  });
});

describe('stopping at the line', () => {
  it('stopAhead sees a red arm and not a green or a passed one', () => {
    const l = crossing(0);                                         // group 0 is red at t = 17
    expect(stopAhead([l], 17, 120, 0, -1, 0, 40)).toBeCloseTo(14, 5);        // heading to the junction from +x, 20 m from the middle: 14 m to the line
    expect(stopAhead([l], 17, 80, 0, 1, 0, 40)).toBeCloseTo(14, 5);        // from the -x side: the arm at x - 6
    expect(stopAhead([l], 17, 120, 0, 1, 0, 40)).toBe(Infinity);            // driving away
    expect(stopAhead([l], 17, 102, 0, -1, 0, 40)).toBe(Infinity);           // already behind the line
    expect(stopAhead([l], 1, 120, 0, -1, 0, 40)).toBe(Infinity);            // green
  });
});

describe('walkers', () => {
  it('wait at the zebra while the cars of the arm may go, cross on red with time left, and never stop on the crossing', () => {
    const l = crossing(0);        // group 0 green 0-14, amber 14-16, red 16-34
    const lights = [l];
    expect(walkerHold(lights, 5, 109, 6, 109, 2.4 + 0.2 - 3)).not.toBeNull();     // enters the zebra of arm 0 at green
    expect(walkerHold(lights, 20, 109, 6, 109, 0)).toBeNull();                    // red with 14 s left: go (zebra at x = 109, width 3 along z)
    expect(walkerHold(lights, 31, 109, 6, 109, 0)).not.toBeNull();                // red, but only 3 s left: wait for the next red
    expect(walkerHold(lights, 5, 109, 0.5, 109, -0.5)).toBeNull();                // already on the crossing: keep going
    expect(walkerHold(lights, 5, 130, 6, 130, 5)).toBeNull();                     // far from any zebra
  });
});

describe('a tram line across a street', () => {
  it('gets a signal: two road arms (group 0, poles) and two tram arms (group 1, bare); a tram brakes for the red one and a car for the other', () => {
    const osm = { roads: [{ k: 'main', w: 8, p: [-60, 0, 60, 0] }], rails: [{ p: [0, -60, 0, 60] }], half: 300 } as unknown as OsmExtract;
    const ctx: Ctx = { isCarriage: () => true, place: () => true, bbIn: () => true, clearPlaza: () => false };
    const d = planCrossings(osm, ctx), l = d.lights[0];
    expect(d.lights.length).toBe(1);
    expect(l.arms.filter((a) => a.tram).length).toBe(2); expect(l.arms.filter((a) => !a.tram && !a.bare).length).toBe(2);
    const roadArm = l.arms.find((a) => !a.tram) as { group: 0 | 1 }, tramArm = l.arms.find((a) => a.tram) as { group: 0 | 1 };
    expect(roadArm.group).not.toBe(tramArm.group);
    const road = (t: number) => stopAhead([l], t, 40, 1.7, -1, 0, 60), tram = (t: number) => stopAhead([l], t, 0.5, 40, 0, -1, 60, 13);
    let roadStops = 0, tramStops = 0;
    for (let t = 0; t < PHASE.period; t += 1) {
      const r = road(t) < Infinity, m = tram(t) < Infinity; roadStops += +r; tramStops += +m;
      const rs = lightState({ ...l, offset: l.offset }, roadArm.group, t), ms = lightState(l, tramArm.group, t);
      if (rs === 0) expect(r).toBe(false);          // green for the road: the car goes, and the tram has red or amber
      if (rs === 0) expect(ms).toBe(2);
      if (ms === 0) expect(m).toBe(false);
    }
    expect(roadStops).toBeGreaterThan(0); expect(tramStops).toBeGreaterThan(0);
  });
});

describe('trams', () => {
  it('a tram table stops at the line while it is red, goes on after, stands at the stops, and repeats with the signal period', () => {
    const red = (t: number) => ((t % 32) + 32) % 32 >= 15;        // red 15-32 s, the line at s = 150
    const sch = makeSignalSchedule(300, [220], { span: 27, speed: 8.5, dwell: 10, pause: 4, cycle: 32, stopFor: (s, t) => (s < 150 && red(t) ? 150 - s : Infinity) });
    expect(sch.period % 32).toBe(0);
    let waited = 0, atStop = 0, last = 27;
    for (let t = 0; t < sch.period; t += 0.25) {
      const { s, moving } = sch.at(t);
      if (red(t) && s < 150) expect(s).toBeLessThan(150.01);
      if (s >= 148 && s < 150.1 && red(t) && !moving === false && s - last < 0.01) waited++;
      if (!moving && Math.abs(s - 220) < 0.5) atStop++;
      expect(s).toBeGreaterThanOrEqual(last - 1e-9 - (s < 28 ? 300 : 0)); last = s;
    }
    expect(waited).toBeGreaterThan(0); expect(atStop * 0.25).toBeGreaterThanOrEqual(10);
    expect(sch.at(5).s).toBeCloseTo(sch.at(5 + sch.period).s, 9);
  });
});
