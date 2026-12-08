// The car mix (S0006 17): seeded, deterministic, shares and street colours as the ticket says.
import { describe, expect, it } from 'vitest';
import { BODIES, carLook, PALETTE, TRAFFIC_SEED, PARKED_SEED, SIZE } from '../../js/core/car-mix.js';
import { dims } from '../../js/core/traffic.js';

describe('car mix', () => {
  it('gives the same look for the same seed and index, in any order', () => {
    const a = Array.from({ length: 50 }, (_, i) => carLook(TRAFFIC_SEED, i)), b = Array.from({ length: 50 }, (_, i) => carLook(TRAFFIC_SEED, 49 - i)).reverse();
    expect(b).toEqual(a);
    expect(Array.from({ length: 50 }, (_, i) => carLook(PARKED_SEED, i))).not.toEqual(a);
  });
  it('follows the shares: SUVs and small hatchbacks often, vans rarely', () => {
    const n = 20000, count = new Array(BODIES.length).fill(0); for (let i = 0; i < n; i++) count[carLook(7, i).body]++;
    const f = (b: string) => count[BODIES.indexOf(b as (typeof BODIES)[number])] / n;
    expect(f('suv')).toBeGreaterThan(0.2); expect(f('suv')).toBeLessThan(0.3);
    expect(f('van')).toBeLessThan(0.07); expect(f('van')).toBeGreaterThan(0.02);
    expect(f('liftback') + f('estate')).toBeGreaterThan(0.2);
    for (const c of count) expect(c).toBeGreaterThan(0);
  });
  it('paints mostly silver, grey, black and white', () => {
    const n = 20000, hex = new Map<number, number>(); for (let i = 0; i < n; i++) { const c = carLook(9, i).colour; hex.set(c, (hex.get(c) ?? 0) + 1); }
    const main = PALETTE.slice(0, 4).reduce((s, [c]) => s + (hex.get(c) ?? 0), 0) / n;
    expect(main).toBeGreaterThan(0.6); expect(main).toBeLessThan(0.8);
  });
  it('sizes the traffic discs after the body', () => {
    const k = dims({ bus: false, art: false, len: SIZE.van.len, wid: SIZE.van.wid });
    expect(k.fwd + k.back).toBeCloseTo(4.9); expect(k.half).toBeGreaterThan(0.95 - 0.05);
    expect(dims({ bus: false, art: false })).toEqual({ fwd: 2.1, back: 2.1, half: 0.95 });
  });
});
