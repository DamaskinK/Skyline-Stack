// Menu camera paths: deterministic, continuous, always above the ground and clear of the plot, the plot order is the one the developer asked for.
import { describe, it, expect } from 'vitest';
import { menuPose, frameRight, menuPathKind, menuPathBearing, MENU_ORDER, MENU_PATH_KINDS, MENU_PATH_SECONDS } from '../../js/core/menu-path.js';

describe('menu paths', () => {
  it('plots take turns in the agreed order', () => {
    expect(MENU_ORDER).toEqual(['cathedral', 'kulturpark', 'hlavna-south', 'juzna', 'terasa']);
  });
  for (const kind of MENU_PATH_KINDS) {
    it(`${kind}: same input, same pose; finite; above the roofs of the plot; no jump between frames`, () => {
      const dur = MENU_PATH_SECONDS; let prev = menuPose(kind, 0, dur, 1.3);
      expect(menuPose(kind, 7.3, dur, 1.3)).toEqual(menuPose(kind, 7.3, dur, 1.3));
      for (let t = 0.05; t <= dur + 5; t += 0.05) {
        const q = menuPose(kind, t, dur, 1.3);
        expect([...q.p, ...q.l].every(Number.isFinite)).toBe(true);
        expect(q.p[1]).toBeGreaterThan(15);
        expect(Math.hypot(...q.p.map((v, i) => v - prev.p[i]))).toBeLessThan(2.2);   // < 2.2 m per 50 ms = 44 m/s at most
        prev = q;
      }
    });
  }
  it('every plot cycles through all three kinds over three showings', () => {
    for (let i = 0; i < MENU_ORDER.length; i++) expect(new Set([0, 1, 2].map((s) => menuPathKind(i, s))).size).toBe(3);
    expect(menuPathBearing(1, 0)).not.toBe(menuPathBearing(2, 0));
  });
  it('framing right shifts the subject to the left of the camera axis and leaves a phone alone', () => {
    const p = menuPose('orbit', 5, 24, 0);
    expect(frameRight(p, 0.46)).toEqual(p);
    const f = frameRight(p, 1.78);
    expect(f.p[1]).toBe(p.p[1]); expect(f.l[1]).toBe(p.l[1]);
    expect(Math.hypot(f.p[0] - p.p[0], f.p[2] - p.p[2])).toBeGreaterThan(5);
  });
});
