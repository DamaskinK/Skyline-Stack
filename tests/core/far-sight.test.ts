import { describe, it, expect } from 'vitest';
import { farEase, farReach } from '../../js/core/far-sight.js';
import { CITY_TILES } from '../../js/config.js';

describe('far sight of the flights (S0028 03)', () => {
  it('is nothing where a flight starts and lands, full in between', () => {
    expect(farEase(0, 20)).toBe(0); expect(farEase(20, 20)).toBe(0);
    expect(farEase(10, 20)).toBe(1); expect(farEase(1.5, 20)).toBeCloseTo(0.5, 6);
  });
  it('never draws less than play, on any preset, and leaves Low as it is', () => {
    for (const q of ['high', 'medium', 'low']) {
      expect(CITY_TILES.flightView[q]).toBeGreaterThanOrEqual(CITY_TILES.view[q]);
      expect(CITY_TILES.flightDetail[q]).toBeGreaterThanOrEqual(CITY_TILES.detail[q]);
    }
    expect(CITY_TILES.flightView.low).toBe(CITY_TILES.view.low);
    expect(farReach(900, 1250, 0)).toBe(900); expect(farReach(900, 1250, 1)).toBe(1250);
  });
});
