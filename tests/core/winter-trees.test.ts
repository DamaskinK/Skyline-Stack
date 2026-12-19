import { describe, it, expect } from 'vitest';
import { winterVariant, winterUsesLod, winterShown, WINTER_FESTIVE } from '../../js/core/winter-trees.js';
import { WINTER_TREES } from '../../js/config.js';

const pts: [number, number][] = []; for (let i = 0; i < 400; i++) pts.push([Math.sin(i * 1.7) * 220, Math.cos(i * 2.9) * 220]);

describe('winter trees', () => {
  it('is deterministic by position', () => { for (const [x, z] of pts) expect(winterVariant(x, z)).toBe(winterVariant(x, z)); });
  it('keeps festive spruces to the site, most others bare, some spruces', () => {
    let far = 0, bare = 0, spruce = 0, near = 0, fest = 0;
    for (const [x, z] of pts) {
      const v = winterVariant(x, z);
      if (Math.hypot(x, z) >= WINTER_TREES.festiveR) { far++; expect(v).not.toBe(WINTER_FESTIVE); if (v.startsWith('bare')) bare++; else spruce++; }
      else { near++; if (v === WINTER_FESTIVE) fest++; }
    }
    expect(bare / far).toBeGreaterThan(0.7); expect(spruce).toBeGreaterThan(0); expect(fest / near).toBeGreaterThan(0.3); expect(fest).toBeLessThan(near);
  });
  it('uses the lod far away and on Low', () => {
    expect(winterUsesLod(10, 10, false)).toBe(false); expect(winterUsesLod(200, 0, false)).toBe(true); expect(winterUsesLod(10, 10, true)).toBe(true);
  });
  it('swaps with hysteresis only in Christmas mode', () => {
    expect(winterShown(0.15, false, true)).toBe(false);
    expect(winterShown(0.15, true, true)).toBe(true);
    expect(winterShown(0.25, false, true)).toBe(true);
    expect(winterShown(0.05, true, true)).toBe(false);
    expect(winterShown(0.25, false, false)).toBe(false);
    expect(winterShown(1.0, false, false)).toBe(false);
    expect(winterShown(0.85, true, false)).toBe(false);
    expect(winterShown(1.0, false)).toBe(false);
  });
});
