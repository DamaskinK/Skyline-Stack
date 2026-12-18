import { describe, it, expect } from 'vitest';
import { fadeStep, fadeRate } from '../../js/core/fade.js';

describe('fadeStep', () => {
  it('moves toward the goal at span/dur per second', () => {
    expect(fadeStep(0, 1, 2, 0.5)).toBeCloseTo(0.25);
    expect(fadeStep(1, 0, 2, 0.5)).toBeCloseTo(0.75);
    expect(fadeStep(0, 10, 2, 0.5, 10)).toBeCloseTo(2.5);
  });
  it('never overshoots and stays put at the goal', () => {
    expect(fadeStep(0.9, 1, 1, 1)).toBe(1);
    expect(fadeStep(1, 1, 1, 0.1)).toBe(1);
    expect(fadeStep(0.1, 0, 1, 5)).toBe(0);
  });
  it('a full change takes dur seconds in any frame split and shows no step above the rate', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      let v = 0, t = 0, maxStep = 0;
      while (v < 1) { const n = fadeStep(v, 1, 2, dt); maxStep = Math.max(maxStep, n - v); v = n; t += dt; }
      expect(t).toBeGreaterThanOrEqual(2 - 1e-9); expect(t).toBeLessThan(2 + dt + 1e-9);
      expect(maxStep).toBeLessThanOrEqual(fadeRate(2) * dt + 1e-12);
    }
  });
  it('dur 0 jumps, a negative dt does not move', () => {
    expect(fadeStep(0, 1, 0, 0.1)).toBe(1);
    expect(fadeStep(0.3, 1, 2, -1)).toBe(0.3);
  });
});
