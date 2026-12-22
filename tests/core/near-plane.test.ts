import { describe, expect, it } from 'vitest';
import { NEAR_BASE, nearPlane } from '../../js/core/near-plane.js';

/** Smallest depth difference (m) a 24-bit buffer can tell apart at distance z. */
const step = (z: number, near: number): number => (z * z) / (near * 2 ** 24);

describe('near plane', () => {
  it('stays close between the houses, in the free camera and without a height', () => {
    for (const h of [-5, 0, 15, 29]) expect(nearPlane(h, false)).toBe(NEAR_BASE);
    for (const h of [40, 100, 600]) expect(nearPlane(h, true)).toBe(NEAR_BASE);
    expect(nearPlane(NaN, false)).toBe(NEAR_BASE);
  });
  it('moves out with the height and never reaches further than the camera is above the ground', () => {
    let last = 0;
    for (let h = 0; h < 800; h += 5) { const n = nearPlane(h, false); expect(n).toBeGreaterThanOrEqual(last); expect(n).toBeLessThan(Math.max(1, h / 20)); last = n; }
  });
  it('tells the ground layers apart from the height of the finale', () => {
    expect(step(600, NEAR_BASE)).toBeGreaterThan(0.02);
    expect(step(600, nearPlane(541, false))).toBeLessThan(0.006);
  });
});
