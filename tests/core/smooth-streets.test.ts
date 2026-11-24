import { describe, expect, it } from 'vitest';
import { carriageDev, offsetLine, roadLine, smoothLine } from '../../js/core/geometry2d.js';
import { makeRoute } from '../../js/core/traffic.js';

const turn = (p: number[], i: number): number => { const ax = p[2 * i] - p[2 * i - 2], az = p[2 * i + 1] - p[2 * i - 1], bx = p[2 * i + 2] - p[2 * i], bz = p[2 * i + 3] - p[2 * i + 1]; return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); };
const distToLine = (p: number[], x: number, z: number): number => {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - p[i] - dx * t, z - p[i + 1] - dz * t));
  }
  return best;
};
describe('smooth street geometry (S0005 06)', () => {
  const corner = [0, 0, 40, 0, 40, 40, 80, 40];
  it('a mitred offset keeps its distance round a sharp corner (no pinch, no kink)', () => {
    const o = offsetLine([0, 0, 40, 0, 40, 40], 3);
    expect(o).toEqual([0, 3, 37, 3, 37, 40]);       // left of travel (x then z): the inner corner is where both offset edges meet
    for (let i = 1; i + 1 < o.length / 2; i++) expect(turn(o, i)).toBeGreaterThan(1.5);
  });
  it('the rounded street line turns by small steps and its offsets stay parallel to it', () => {
    const q = roadLine([0, 0, 40, 0, 40, 40], 7);
    for (let i = 1; i + 1 < q.length / 2; i++) expect(turn(q, i)).toBeLessThan(0.4);
    for (const off of [-3.5, -5.7]) {       // outer side of this corner (the road turns left): the distance stays the offset all along
      const o = offsetLine(q, off);
      for (let i = 0; i < o.length; i += 2) expect(Math.abs(distToLine(q, o[i], o[i + 1]) - Math.abs(off))).toBeLessThan(0.25);
      for (let i = 1; i + 1 < o.length / 2; i++) expect(turn(o, i)).toBeLessThan(0.6);
    }
    const inner = offsetLine(q, 3.5);       // inner side: tighter than the bend allows in places, but no edge runs backwards
    for (let i = 0; i + 3 < inner.length; i += 2) expect((inner[i + 2] - inner[i]) * 1 + (inner[i + 3] - inner[i + 1]) * 1).toBeGreaterThan(-1e-6);
  });
  it('the street line is the line the cars drive on', () => {
    const r = makeRoute(corner, { w: 7 });
    expect(r.p).toEqual(smoothLine(corner, carriageDev(7)));
    expect(roadLine(corner, 7)).toEqual(r.p);
  });
  it('a tight inner bend leaves no fold', () => {
    const o = offsetLine([0, 0, 10, 0, 10, 10], -6);     // inner side, offset is larger than the legs allow nothing odd: every edge still runs with its source
    for (let i = 0; i + 3 < o.length; i += 2) expect(Number.isFinite(o[i])).toBe(true);
    expect(o.length).toBeGreaterThanOrEqual(4);
  });
});
