// After a collapse the shorter tower stands still: no leftover sway, no second collapse from the old swing.
import { describe, expect, it } from 'vitest';
import { Tower } from '../../js/physics.js';
import { CFG, DIFFICULTY } from '../../js/config.js';
import type { Wind } from '../../js/types.js';

const calm: Wind = { x: 0, z: 0, speed: 0, angle: 0, trend: 0 };
function crooked(n: number): Tower {
  const T = new Tower(0, 0, DIFFICULTY.normal);
  for (let i = 0; i < n; i++) T.f.push({ x: i < 6 ? 0 : 0.5 * (i - 5), z: 0, m: 1, type: 'normal' } as never);
  return T;
}

describe('collapse', () => {
  it('leaves the remaining tower at rest and calm', () => {
    const T = crooked(14); T.s.x = 3; T.v.x = 6;   // swinging hard when it goes
    let col = null;
    for (let i = 0; i < 600 && !col; i++) { T.step(CFG.DT, calm); col = T.checkCollapse(CFG.DT); }
    expect(col).not.toBeNull();
    expect(T.v.x).toBe(0); expect(T.unstableT).toBe(0);
    let maxV = 0, again = null;
    for (let i = 0; i < 1 / CFG.DT; i++) {
      T.step(CFG.DT, calm); again = again || T.checkCollapse(CFG.DT);
      maxV = Math.max(maxV, Math.abs(T.v.x), Math.abs(T.v.z));
    }
    expect(again).toBeNull();
    expect(maxV).toBeLessThan(0.05);
  });
  it('drops floors that would still be over an edge in the same collapse, in floor order', () => {
    const T = crooked(14);
    T.s.x = 3;
    let col = null;
    for (let i = 0; i < 600 && !col; i++) { T.step(CFG.DT, calm); col = T.checkCollapse(CFG.DT); }
    const c = col as NonNullable<typeof col>;
    expect(T.n).toBe(c.from);
    expect(T.staticRatios().r).toBeLessThanOrEqual(1);
    expect(c.items.map((x) => x.index)).toEqual(Array.from({ length: c.count }, (_, j) => c.from + j));
  });
});
