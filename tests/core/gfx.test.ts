import { describe, it, expect } from 'vitest';
import { PRESETS, effectiveGfx, sanitizeGfx, flightShadowDist, texelSize, SHADOW_DISTS } from '../../js/core/gfx.js';

describe('graphics settings', () => {
  it('a preset gives its own fields; Custom gives the stored ones', () => {
    expect(effectiveGfx('high', false, { aa: 'off' })).toEqual(PRESETS.high);
    expect(effectiveGfx('high', true, { ...PRESETS.high, aa: 'off' }).aa).toBe('off');
  });
  it('broken stored values fall back to the preset', () => {
    const g = sanitizeGfx({ shadowDist: 5, shadowSize: '4096', aa: 'taa', scale: 9999, draw: null }, PRESETS.medium);
    expect(g).toEqual(PRESETS.medium);
  });
  it('High sees much further than Medium and keeps its shadow texel under 5 cm', () => {
    expect(PRESETS.high.shadowDist).toBeGreaterThanOrEqual(2.3 * PRESETS.medium.shadowDist);
    expect(texelSize(PRESETS.high.shadowDist, PRESETS.high.shadowSize)).toBeLessThan(0.045);
    expect(PRESETS.low.shadowSize).toBe(0);
  });
  it('the flight box is wider than the play box and capped', () => {
    for (const p of Object.values(PRESETS)) expect(flightShadowDist(p)).toBeGreaterThan(p.shadowDist);
    expect(flightShadowDist({ ...PRESETS.high, shadowDist: 96 })).toBe(220);
  });
  it('offers every shadow distance as a button in the settings, the High preset\'s among them (S0032 04)', async () => {
    const nodeFs = 'node:fs', fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
    const row = fs.readFileSync('index.html', 'utf8').match(/data-gfx="shadowDist">(.*?)<\/div>/)?.[1] ?? '';
    expect([...row.matchAll(/data-v="(\d+)"/g)].map((m) => +m[1])).toEqual([...SHADOW_DISTS]);
    expect(SHADOW_DISTS).toContain(PRESETS.high.shadowDist);
  });
});
