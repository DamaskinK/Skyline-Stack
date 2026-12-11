// S0006 54: the hook leans downwind, more for light blocks, never more than the cap, and zero wind keeps the old swing.
import { describe, it, expect } from 'vitest';
import { hookAt, windAt, windLean } from '../../js/physics.js';
import { CFG, DIFFICULTY } from '../../js/config.js';
import type { Wind } from '../../js/types.js';

const mk = (speed: number, angle: number): Wind => ({ x: speed * Math.cos(angle), z: speed * Math.sin(angle), speed, angle, trend: 0 });
const diff = DIFFICULTY.normal;

describe('wind lean of the hook', () => {
  it('is zero without wind, so the path is the plain pendulum', () => {
    expect(windLean(mk(0, 0), 1)).toEqual({ x: 0, z: 0 });
    const calm = hookAt(3.3, 12, mk(0, 0), 1, 5, -2, diff);
    const k = Math.min(1, 12 / 60), Ax = CFG.W * (0.55 + 0.95 * k) * diff.swingAmp, T = (2.4 - 1.1 * k) / diff.swingSpeed;
    expect(calm.x).toBeCloseTo(5 + Ax * Math.sin(2 * Math.PI / T * 3.3), 9);
  });
  it('points downwind and grows with the wind up to a cap', () => {
    const a = windLean(mk(1, 0.7), 1), b = windLean(mk(4, 0.7), 1), c = windLean(mk(40, 0.7), 1);
    expect(Math.atan2(a.z, a.x)).toBeCloseTo(0.7, 9);
    expect(Math.hypot(b.x, b.z)).toBeGreaterThan(Math.hypot(a.x, a.z));
    expect(Math.hypot(c.x, c.z)).toBeLessThanOrEqual(CFG.windLean + 1e-9);
    expect(Math.hypot(b.x, b.z)).toBeGreaterThan(0.5);
  });
  it('leans light blocks more than heavy ones', () => {
    const w = mk(4, 0), l = windLean(w, 1), h = windLean(w, 2);
    expect(h.x).toBeCloseTo(l.x / 2, 9);
  });
  it('shifts the hook centre by exactly the lean and is deterministic', () => {
    const w = windAt(12.5, 20, diff), a = hookAt(7, 20, w, 1, 0, 0, diff), calm = hookAt(7, 20, mk(0, 0), 1, 0, 0, diff), l = windLean(w, 1);
    expect(a.x - calm.x).toBeCloseTo(l.x, 9);
    expect(a.z - calm.z).toBeCloseTo(l.z, 9);
    expect(hookAt(7, 20, w, 1, 0, 0, diff)).toEqual(a);
  });
});
