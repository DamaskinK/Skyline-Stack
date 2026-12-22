import { describe, it, expect } from 'vitest';
import { hazeAmount, hazeMurk, HAZE_AMOUNT_GLSL } from '../../js/core/haze-amount.js';

describe('haze amount (S0028 02: the one rule of the materials and the ambient occlusion)', () => {
  it('is nothing near the camera in clear weather', () => {
    for (const d of [5, 50, 200, 260]) expect(hazeAmount(d, 264, 1760)).toBe(0);
  });
  it('closes completely in rain and storm, where the creases must be gone', () => {
    expect(hazeAmount(140, 42, 140)).toBe(1);
    expect(hazeAmount(91, 42, 140)).toBeCloseTo(0.5, 5);
  });
  it('never closes in clear weather', () => {
    expect(hazeAmount(1400, 264, 1760)).toBeCloseTo(0.3, 5);
  });
  it('follows the aerial perspective of the finale', () => {
    expect(hazeAmount(6200, 264, 1760, 1, [6200, 1.3, 0.93])).toBeCloseTo(0.93 * (1 - Math.exp(-1)), 5);
  });
  it('lies farther out with a longer reach (flights, finale)', () => {
    expect(hazeAmount(1400, 264, 1760, 1, [6200, 1.3, 0.93], 1.4)).toBeCloseTo(hazeAmount(1000, 264, 1760, 1, [6200, 1.3, 0.93]), 5);
  });
  it('lets the horizon take the haze colour only when the fog closes', () => {
    expect(hazeMurk(140)).toBe(1); expect(hazeMurk(1760)).toBe(0); expect(hazeMurk(560)).toBe(0);
  });
  it('has the same numbers in the shader', () => {
    expect(HAZE_AMOUNT_GLSL).toContain('smoothstep(350.0, 560.0, far)');
    expect(HAZE_AMOUNT_GLSL).toContain('0.30 + 0.36 * clamp((d - 1500.0) / 3000.0');
  });
});
