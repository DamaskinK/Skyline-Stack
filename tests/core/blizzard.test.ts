// S0022: the snow as drawn: how much per weather and mode, the gust curve, the offsets that never jump, and that nothing of it is random.
import { describe, expect, it } from 'vitest';
import { BOXES, WRAP, gustLevel, newStorm, roofEdges, snowGoal, stepStorm } from '../../js/core/blizzard.js';
import { SNOWFALL, WEATHER } from '../../js/config.js';
import { gustAt } from '../../js/physics.js';
import type { WeatherKind } from '../../js/types.js';

const KINDS = Object.keys(WEATHER) as WeatherKind[];

describe('how much snow falls', () => {
  it('outside Christmas Kosice only in snow weather', () => { for (const k of KINDS) expect(snowGoal(k, false).fall).toBe(k === 'snow' ? 1 : 0); });
  it('in Christmas Kosice: clear is light, clouds bring a little more, the blizzard is by far the heaviest', () => {
    const f = (k: WeatherKind) => snowGoal(k, true).fall;
    expect(f('clear')).toBeGreaterThan(0); expect(f('partly')).toBeGreaterThan(f('clear')); expect(f('overcast')).toBeGreaterThan(f('partly'));
    for (const k of KINDS) if (k !== 'snow') expect(f(k)).toBeLessThanOrEqual(f('snow') / 3);
    expect(f('drizzle')).toBeLessThan(f('clear')); expect(f('rain')).toBe(0); expect(f('storm')).toBe(0);
  });
  it('clear weather draws clearly fewer flakes than the 7000 it had', () => {
    const n = SNOWFALL.flakes.high; expect((n.fine + n.mid + n.lens) * snowGoal('clear', true).fall).toBeLessThan(3500);
  });
  it('is a storm only in snow weather, in both modes', () => { for (const x of [true, false]) for (const k of KINDS) expect(snowGoal(k, x).storm).toBe(k === 'snow' ? 1 : 0); });
  it('blends between weathers: no step in any frame', () => {
    const s = newStorm(), dt = 1 / 60; stepStorm(s, dt, snowGoal('clear', true), 0, 0, true);
    let last = s.fall, top = 0; for (let i = 0; i < 600; i++) { stepStorm(s, dt, snowGoal('snow', true), 0, 0); expect(s.fall).toBeGreaterThanOrEqual(last); top = Math.max(top, s.fall - last); last = s.fall; }
    expect(s.fall).toBe(1); expect(s.storm).toBe(1); expect(top).toBeLessThan(0.006);
  });
});

describe('the gusts as drawn', () => {
  it('follow the gust curve of the physics, from lull to full gust', () => {
    expect(gustLevel(-1)).toBe(0); expect(gustLevel(1)).toBe(1); let last = 0; for (let r = -1; r <= 1; r += 0.05) { expect(gustLevel(r)).toBeGreaterThanOrEqual(last); last = gustLevel(r); }
    const g = Array.from({ length: 1200 }, (_, i) => gustLevel(gustAt(i / 10)));   // two minutes: lulls and full gusts both come
    expect(Math.min(...g)).toBeLessThan(0.05); expect(Math.max(...g)).toBeGreaterThan(0.9);
  });
  it('drive the snow faster, and "reduce motion" keeps it slow and steady', () => {
    const run = (raw: number, reduced = false) => { const s = newStorm(); stepStorm(s, 0.016, snowGoal('snow', false), raw, 0, true, reduced); return s; };
    expect(run(1).speed).toBeGreaterThan(run(-1).speed * 2.5); expect(run(1, true).speed).toBe(run(-1, true).speed); expect(run(1, true).speed).toBeLessThan(run(1).speed / 2);
  });
});

describe('the flakes on their way', () => {
  it('the wrap of the offsets fits every layer and every speed of a flake', () => { for (const b of BOXES) for (let k = 6; k <= 10; k++) expect((WRAP * k / 8) % b).toBe(0); });
  it('is the same for the same steps', () => {
    const run = () => { const s = newStorm(); for (let i = 0; i < 900; i++) stepStorm(s, 1 / 60, snowGoal('snow', true), gustAt(i / 60), Math.sin(i / 90)); return s; };
    expect(run()).toEqual(run()); for (const o of run().off) { expect(o).toBeGreaterThanOrEqual(0); expect(o).toBeLessThan(WRAP); }
  });
  it('the drifts grow while it storms and melt after it', () => {
    const s = newStorm(); for (let i = 0; i < 60 * 70; i++) stepStorm(s, 1 / 60, snowGoal('snow', false), 0, 0); expect(s.build).toBe(1);
    for (let i = 0; i < 60 * 40; i++) stepStorm(s, 1 / 60, snowGoal('clear', false), 0, 0); expect(s.build).toBe(0);
  });
});

describe('roof edges', () => {
  it('takes long edges of high roofs near the site, facing outwards, whichever way the ring runs', () => {
    const box = [30, 30, 50, 30, 50, 45, 30, 45], back = [30, 45, 50, 45, 50, 30, 30, 30];
    for (const r of [box, back]) for (const e of roofEdges([{ r, h: 20 }], 8)) expect((e.x - 40) * e.nx + (e.z - 37.5) * e.nz).toBeGreaterThan(0);
    const list = roofEdges([{ r: box, h: 6 }, { r: box.map((v) => v + 40), h: 40 }], 3); expect(list.every((e) => e.y === 40)).toBe(true);
    expect(roofEdges([{ r: box.map((v) => v + 900), h: 40 }], 3)).toEqual([]);
  });
});
