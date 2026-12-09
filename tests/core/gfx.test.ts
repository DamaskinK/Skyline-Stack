import { describe, it, expect } from 'vitest';
import { PRESETS, effectiveGfx, sanitizeGfx, flightShadowDist, texelSize } from '../../js/core/gfx.js';

describe('graphics settings', () => {
  it('a preset gives its own fields; Custom gives the stored ones', () => {
    expect(effectiveGfx('high', false, { aa: 'off' })).toEqual(PRESETS.high);
    expect(effectiveGfx('high', true, { ...PRESETS.high, aa: 'off' }).aa).toBe('off');
  });
  it('broken stored values fall back to the preset', () => {
    const g = sanitizeGfx({ shadowDist: 5, shadowSize: '4096', aa: 'taa', scale: 9999, draw: null }, PRESETS.medium);
    expect(g).toEqual(PRESETS.medium);
  });
  it('High sees twice as far as Medium at the same shadow sharpness', () => {
    expect(PRESETS.high.shadowDist).toBe(2 * PRESETS.medium.shadowDist);
    expect(texelSize(PRESETS.high.shadowDist, PRESETS.high.shadowSize)).toBeCloseTo(texelSize(PRESETS.medium.shadowDist, PRESETS.medium.shadowSize), 3);
    expect(PRESETS.low.shadowSize).toBe(0);
  });
  it('the flight box is wider than the play box and capped', () => {
    for (const p of Object.values(PRESETS)) expect(flightShadowDist(p)).toBeGreaterThan(p.shadowDist);
    expect(flightShadowDist({ ...PRESETS.high, shadowDist: 96 })).toBe(180);
  });
});
