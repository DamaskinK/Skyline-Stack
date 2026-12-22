import { describe, it, expect, vi } from 'vitest';

vi.mock('three', () => ({}));
vi.mock('../../js/haze.js', () => ({ hazeU: {} }));
vi.mock('three/addons/postprocessing/Pass.js', () => ({
  Pass: class {},
  FullScreenQuad: class {},
}));

import { halton, HALTON_2_3, TAA_JITTER_SAMPLES, isCameraCut, TAA_CUT_DIST, TAA_CUT_FOV } from '../../js/taa.js';

describe('TAA Halton(2, 3) jitter and camera-cut detection', () => {
  it('computes exact radical inverse values for base 2 and base 3', () => {
    expect(halton(1, 2)).toBeCloseTo(1 / 2, 10);
    expect(halton(2, 2)).toBeCloseTo(1 / 4, 10);
    expect(halton(3, 2)).toBeCloseTo(3 / 4, 10);
    expect(halton(4, 2)).toBeCloseTo(1 / 8, 10);
    expect(halton(1, 3)).toBeCloseTo(1 / 3, 10);
    expect(halton(2, 3)).toBeCloseTo(2 / 3, 10);
    expect(halton(3, 3)).toBeCloseTo(1 / 9, 10);
    expect(halton(8, 3)).toBeCloseTo(8 / 9, 10);
  });

  it('produces 8 distinct subpixel offsets centered strictly in [-0.5, +0.5] covering all 4 quadrants', () => {
    expect(HALTON_2_3).toHaveLength(TAA_JITTER_SAMPLES);
    const seen = new Set<string>();
    let qPP = 0, qPN = 0, qNP = 0, qNN = 0;
    for (const [x, y] of HALTON_2_3) {
      expect(x).toBeGreaterThanOrEqual(-0.5);
      expect(x).toBeLessThanOrEqual(0.5);
      expect(y).toBeGreaterThanOrEqual(-0.5);
      expect(y).toBeLessThanOrEqual(0.5);
      seen.add(`${x.toFixed(6)},${y.toFixed(6)}`);
      if (x >= 0 && y >= 0) qPP++;
      if (x >= 0 && y < 0) qPN++;
      if (x < 0 && y >= 0) qNP++;
      if (x < 0 && y < 0) qNN++;
    }
    expect(seen.size).toBe(TAA_JITTER_SAMPLES);
    expect(qPP).toBeGreaterThan(0);
    expect(qPN).toBeGreaterThan(0);
    expect(qNP).toBeGreaterThan(0);
    expect(qNN).toBeGreaterThan(0);
  });

  it('triggers camera-cut history reset only on teleports, sharp turns, or FOV jumps', () => {
    const p0 = { x: 0, y: 10, z: 20 };
    const f0 = { x: 0, y: 0, z: -1 };
    // Smooth frame-to-frame camera orbit -> no reset
    expect(isCameraCut(p0, { x: 0.4, y: 10.1, z: 19.9 }, f0, { x: 0.05, y: 0, z: -Math.sqrt(1 - 0.0025) }, 50, 50)).toBe(false);
    // Position teleport > TAA_CUT_DIST -> reset
    expect(isCameraCut(p0, { x: TAA_CUT_DIST + 1, y: 10, z: 20 }, f0, f0, 50, 50)).toBe(true);
    // Sharp angle snap (dot < 0.85, e.g. 45 deg -> cos 45 ≈ 0.707) -> reset
    expect(isCameraCut(p0, p0, f0, { x: Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 }, 50, 50)).toBe(true);
    // FOV jump > TAA_CUT_FOV -> reset
    expect(isCameraCut(p0, p0, f0, f0, 50, 50 + TAA_CUT_FOV + 0.5)).toBe(true);
  });
});
