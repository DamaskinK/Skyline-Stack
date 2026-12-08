// Flight between plots: exact start and end, height bounds, never near the ground, never through a building of the plot flown to,
// continuous, deterministic; first entry and same-plot restarts work too.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { flightKeys, flightPose, flightDuration, flightDistance, cruiseHeight, toFrame, firstEntryStart, lowestOver, flightClearance, FLIGHT_CLEAR, FLIGHT_MIN, FLIGHT_MAX } from '../../js/core/flight-path.js';
import { plotBoxes } from '../../js/core/menu-clear.js';
import { KOSICE_LANDMARKS } from '../../js/core/landmark-sites.js';
import { menuShots, menuPose, MENU_ORDER, MENU_PATH_SECONDS } from '../../js/core/menu-path.js';
import { cityById } from '../../js/levels.js';
import type { Pose } from '../../js/core/intro-path.js';

const city = cityById('kosice')!, plots = city.district!.plots;
const off = (id: string) => {
  const a = city.site as { lat: number; lon: number }, b = plots.find((p) => p.id === id)!.site as { lat: number; lon: number };
  return { x: (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), z: -(b.lat - a.lat) * 111320 };
};
const END: Pose = { p: [30, 42, 44], l: [0, 2, 0] };
const SPOTS: Record<string, string[]> = Object.fromEntries(plots.map((p) => [p.id, p.landmarksInView]));
const landmarkPos: Record<string, { x: number; z: number }> = {   // centre of each hand-built landmark ring, city frame
  'st-elisabeth': { x: 38, z: 80 }, 'state-theatre': { x: -16, z: -83 },
};
const spotsOf = (id: string) => SPOTS[id].filter((l) => landmarkPos[l]).map((l) => ({ x: landmarkPos[l].x - off(id).x, z: landmarkPos[l].z - off(id).z }));
const boxesOf = (id: string) => {
  const ex = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')), o = off(id);
  return plotBoxes(ex.buildings, Object.values(KOSICE_LANDMARKS).map((r) => r.map((v, i) => v - (i % 2 ? o.z : o.x))));
};
const same = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
const hills = (x: number, z: number, cx = 0, cz = 0): number => 40 * Math.max(0, Math.sin(x / 300) * Math.cos(z / 260)) * Math.min(1, Math.max(0, (Math.hypot(x, z) - 330) / 400)) * Math.min(1, Math.max(0, (Math.hypot(x - cx, z - cz) - 330) / 400));   // made-up terrain, flat round the plot like the real one
// camera of the menu of plot `a` at the moment of leaving (end of its first shot), in the frame of plot `b`
const leaving = (a: string, b: string): Pose => { const q = menuPose(menuShots(a)[0], MENU_PATH_SECONDS * 0.9, MENU_PATH_SECONDS); return toFrame({ p: q.p, l: q.l }, off(a), off(b)); };

describe('flight path', () => {
  const hops: [string, string][] = [['terasa', 'juzna'], ['juzna', 'kulturpark'], ['kulturpark', 'hlavna-south'], ['hlavna-south', 'cathedral'], ['cathedral', 'terasa']];
  for (const [a, b] of hops) {
    const start = leaving(a, b), boxes = boxesOf(b), ground = (x: number, z: number) => hills(x, z, start.p[0], start.p[2]), keys = flightKeys(start, spotsOf(b), END, ground, boxes);   // flat round the start too: the camera leaves from over the other plot
    it(`${a} -> ${b}: exact ends, cruise ${CRUISE(start)} m, 30 m over the terrain, clear of buildings, no jumps`, () => {
      same(flightPose(keys, 0).p, start.p); same(flightPose(keys, 1).p, END.p);
      same(flightPose(keys, 0).l, start.l); same(flightPose(keys, 1).l, END.l);
      const d = flightDistance(start, END), top = Math.max(...keys.map((k) => k.p[1]));
      expect(top).toBeGreaterThanOrEqual(60); expect(top).toBeLessThanOrEqual(170);
      expect(lowestOver(keys, ground)).toBeGreaterThanOrEqual(30);
      let prev = flightPose(keys, 0);
      for (let i = 1; i <= 800; i++) {
        const u = i / 800, q = flightPose(keys, u);
        expect([...q.p, ...q.l].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...q.p.map((v, c) => v - prev.p[c]))).toBeLessThan(3 + d / 150);
        prev = q;
      }
      const worst = flightClearance(keys, boxes);
      expect(worst, `closest approach ${worst.toFixed(1)} m`).toBeGreaterThanOrEqual(FLIGHT_CLEAR);
      expect(flightDuration(d, spotsOf(b).length)).toBeGreaterThanOrEqual(FLIGHT_MIN);
    });
  }
  it('is the same every time', () => {
    const s = leaving('terasa', 'juzna'); expect(flightKeys(s, [], END)).toEqual(flightKeys(s, [], END));
  });
  it('duration follows the distance inside 6-12 s; cruise height grows inside 60-160 m', () => {
    expect(flightDuration(0, 0)).toBe(FLIGHT_MIN); expect(flightDuration(9000, 3)).toBe(FLIGHT_MAX);
    expect(flightDuration(1500, 0)).toBeGreaterThan(flightDuration(500, 0));
    expect(cruiseHeight(0)).toBe(60); expect(cruiseHeight(5000)).toBe(160); expect(cruiseHeight(1000)).toBeGreaterThan(cruiseHeight(400));
  });
  it('a restart over the same plot is a short pass over its landmarks, not a cruise', () => {
    const start: Pose = { p: [60, 70, 40], l: [0, 20, 0] }, keys = flightKeys(start, [{ x: 40, z: 80 }], END, hills);
    expect(keys.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...keys.map((k) => k.p[1]))).toBeLessThan(80);
  });
  it('first entry starts over the city, on the far side of the centre, and still ends exactly', () => {
    for (const id of MENU_ORDER) {
      const s = firstEntryStart(off(id)), boxes = boxesOf(id), keys = flightKeys(s, spotsOf(id), END, hills, boxes);
      same(flightPose(keys, 1).p, END.p); expect(lowestOver(keys, hills)).toBeGreaterThanOrEqual(30);
      expect(flightDistance(s, END)).toBeLessThanOrEqual(1400); expect(flightClearance(keys, boxes)).toBeGreaterThanOrEqual(FLIGHT_CLEAR);
    }
  });
  it('toFrame puts a pose of plot A where plot B sees it', () => {
    const p = toFrame({ p: [0, 50, 0], l: [0, 10, 0] }, off('terasa'), off('juzna'));
    expect(p.p[0]).toBeCloseTo(off('terasa').x - off('juzna').x, 9); expect(p.p[2]).toBeCloseTo(off('terasa').z - off('juzna').z, 9);
    expect(toFrame(p, off('juzna'), off('terasa')).p[0]).toBeCloseTo(0, 9);
  });
});
function CRUISE(s: Pose): string { return String(Math.round(cruiseHeight(flightDistance(s, END)))); }
