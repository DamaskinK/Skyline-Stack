// The crane of the menu keeps clear of the tower the player built on the plot (S0021): any height, any lean, through its whole idle motion.
import { describe, expect, it } from 'vitest';
import { CFG } from '../../js/config.js';
import { menuCrane, craneGap, IDLE_Y, MENU_GAP, type TowerBox, hookRestY, IDLE_HOOK } from '../../js/core/menu-crane.js';

const tower = (floors: number, crown: number, dx = 0, dz = 0): TowerBox => {
  const y1 = CFG.FOUND_H + CFG.H * floors + crown, w = 3.2;                       // the foundation is a little wider than a floor
  return { x0: Math.min(-w, dx - w), x1: Math.max(w, dx + w), z0: Math.min(-w, dz - w), z1: Math.max(w, dz + w), y1 };
};

describe('the crane of the menu (S0021)', () => {
  it('stands as it always did over an empty plot and over a tower that is lower than its hook', () => {
    expect(menuCrane(null)).toEqual({ cx: 0, cz: 0, y: IDLE_Y });
    expect(menuCrane(tower(5, 4))).toEqual({ cx: 0, cz: 0, y: IDLE_Y });
  });
  it('the old menu crane stood in a tall tower (the bug)', () => {
    expect(craneGap({ cx: 0, cz: 0, y: IDLE_Y }, tower(40, 10))).toBeLessThan(0);
  });
  it('keeps the gap for every height from 1 to 400 floors, with and without a crown', () => {
    for (let n = 1; n <= 400; n++) for (const crown of [0, 6, 25]) expect(craneGap(menuCrane(tower(n, crown)), tower(n, crown)), `${n} floors, crown ${crown} m`).toBeGreaterThanOrEqual(MENU_GAP);
  });
  it('keeps the gap for towers that lean or wander to any side, also towards the mast', () => {
    for (const n of [3, 12, 50, 200]) for (let dx = -30; dx <= 30; dx += 2.5) for (let dz = -30; dz <= 30; dz += 2.5) {
      const t = tower(n, 8, dx, dz);
      expect(craneGap(menuCrane(t), t), `${n} floors, ${dx} / ${dz}`).toBeGreaterThanOrEqual(MENU_GAP);
    }
  });
  it('moves its foot only when it must', () => {
    expect(menuCrane(tower(50, 10, -4, 3)).cx).toBe(0);
    expect(menuCrane(tower(50, 10, -20)).cx).toBeLessThan(-8);
  });
});

describe('the hook at game over (S0032 03)', () => {
  it('hangs its block at least 1 m over the crown, and no higher than it needs', () => {
    const reach = 0.8;   // metres the hook block of the model hangs under its origin
    for (let crown = 0; crown <= 8; crown += 0.5) {
      const top = 40, y = hookRestY(top, top + crown);
      expect(y - reach - (top + crown)).toBeGreaterThanOrEqual(1);
      expect(y).toBeLessThanOrEqual(Math.max(top + IDLE_HOOK, top + crown + 2));
    }
    expect(hookRestY(40, 40)).toBe(40 + IDLE_HOOK);   // no crown: as before
  });
});
