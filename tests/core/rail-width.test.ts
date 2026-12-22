import { describe, it, expect } from 'vitest';
import { RAIL, railScale } from '../../js/core/rail-width.js';

const PX = 772;   // fov 50, a target 720 px high
describe('rail width on screen (S0028 01)', () => {
  it('leaves a near rail as built', () => {
    expect(railScale(10, 1, PX)).toBe(1);
    expect(railScale(60, 1, PX)).toBe(1);
  });
  it('keeps a far rail at least minPx wide', () => {
    for (const d of [100, 200, 280]) expect(RAIL.w * railScale(d, 1, PX) * PX / d).toBeCloseTo(RAIL.minPx, 6);
  });
  it('makes up for a rail seen at a flat angle', () => {
    expect(railScale(60, 0.4, PX)).toBeGreaterThan(railScale(60, 1, PX));
  });
  it('never lets the two rails of a track run together', () => {
    const w = RAIL.w * railScale(5000, 0, PX);
    expect(w).toBeCloseTo(RAIL.w * RAIL.maxScale, 6);
    expect(w).toBeLessThan(1.435 / 2);
  });
});
