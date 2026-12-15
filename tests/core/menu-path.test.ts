// Menu camera shots: deterministic, continuous, never closer than MIN_CLEAR to a building, landmark or the crane (checked every frame of every shot on
// the real extracts), and the plot order is the one the developer asked for.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { menuPose, menuShots, frameRight, MENU_ORDER, MENU_PATH_SECONDS } from '../../js/core/menu-path.js';
import { plotBoxes, clearance, MIN_CLEAR } from '../../js/core/menu-clear.js';
import { KOSICE_LANDMARKS } from '../../js/core/landmark-sites.js';
import { cityById } from '../../js/levels.js';

const plotOff = (id: string): { x: number; z: number } => {
  const c = cityById('kosice')!, p = c.district!.plots.find((q) => q.id === id)!, a = c.site as { lat: number; lon: number }, b = p.site as { lat: number; lon: number };
  return { x: (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), z: -(b.lat - a.lat) * 111320 };
};
const boxesOf = (id: string) => {
  const ex = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')), off = plotOff(id);
  return plotBoxes(ex.buildings, Object.values(KOSICE_LANDMARKS).map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x))));
};

describe('menu shots', () => {
  it('plots take turns in the agreed order, three shots each', () => {
    expect(MENU_ORDER).toEqual(['cathedral', 'juzna', 'kulturpark', 'hlavna-south', 'terasa']);
    for (const id of MENU_ORDER) expect(menuShots(id).length).toBe(3);
  });
  for (const id of MENU_ORDER) {
    const boxes = boxesOf(id);
    menuShots(id).forEach((shot, n) => {
      it(`${id} shot ${n} (${shot.name}): clear of buildings by ${MIN_CLEAR} m, 25-80 m up, smooth, deterministic (wide and phone framing)`, () => {
        for (const aspect of [1.78, 1]) {
          let prev = frameRight(menuPose(shot, 0, MENU_PATH_SECONDS), aspect), worst = Infinity;
          for (let t = 0; t <= MENU_PATH_SECONDS + 0.01; t += 0.1) {
            const q = frameRight(menuPose(shot, t, MENU_PATH_SECONDS), aspect);
            expect([...q.p, ...q.l].every(Number.isFinite)).toBe(true);
            expect(q.p[1]).toBeGreaterThanOrEqual(25); expect(q.p[1]).toBeLessThanOrEqual(80);
            worst = Math.min(worst, clearance(q.p, boxes));
            expect(Math.hypot(...q.p.map((v, i) => v - prev.p[i]))).toBeLessThan(2.5);
            prev = q;
          }
          expect(worst, `closest approach ${worst.toFixed(1)} m (aspect ${aspect})`).toBeGreaterThanOrEqual(MIN_CLEAR);
        }
        expect(menuPose(shot, 7.3, 24)).toEqual(menuPose(shot, 7.3, 24));
      });
    });
  }
});
