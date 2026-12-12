// S0006 41: red roofs over L-shaped and courtyard footprints: the footprint is cut into rectangular wings.
import { describe, expect, it } from 'vitest';
import { roofWings, wallAxis, wingsFromBoxes } from '../../js/core/roof-wings.js';
import { pointInRing, ringArea } from '../../js/core/geometry2d.js';

const rot = (p: number[], a: number, dx = 0, dz = 0): number[] => p.map((v, i) => i % 2 === 0 ? v * Math.cos(a) - p[i + 1] * Math.sin(a) + dx : p[i - 1] * Math.sin(a) + v * Math.cos(a) + dz);
const L = [0, 0, 20, 0, 20, 8, 8, 8, 8, 18, 0, 18];
const U = [0, 0, 24, 0, 24, 16, 17, 16, 17, 7, 7, 7, 7, 16, 0, 16];
const area = (r: number[]): number => Math.abs(ringArea(r));
const union = (w: { r: number[] }[]): number => w.reduce((s, x) => s + area(x.r), 0);

describe('roof wings', () => {
  it('finds the wall axis of a rotated footprint', () => {
    const [x, z] = wallAxis(rot(L, 0.4)), a = Math.atan2(z, x) * 4;
    expect(Math.cos(a - 0.4 * 4)).toBeGreaterThan(0.999);
  });
  it('cuts an L into two wings that tile the footprint', () => {
    const w = roofWings(L)!;
    expect(w.length).toBe(2);
    expect(union(w)).toBeCloseTo(area(L), 3);
    expect(w.some((x) => x.inner.some(Boolean))).toBe(true);
  });
  it('cuts a U into three wings and keeps the courtyard open', () => {
    const w = roofWings(U)!;
    expect(w.length).toBe(3);
    expect(union(w)).toBeCloseTo(area(U), 3);
    for (const x of w) expect(pointInRing(x.r, 12, 11)).toBe(false);
  });
  it('is the same at any rotation and either winding', () => {
    for (const a of [0.3, 1.2, 2.7]) for (const flip of [false, true]) {
      const q = rot(U, a, 300, -120), pts: number[] = [];
      if (flip) for (let i = q.length / 2 - 1; i >= 0; i--) pts.push(q[2 * i], q[2 * i + 1]); else pts.push(...q);
      const w = roofWings(pts)!;
      expect(w.length).toBe(3);
      expect(union(w)).toBeCloseTo(area(U), 2);
      for (const x of w) expect(Math.sign(ringArea(x.r))).toBe(Math.sign(ringArea(pts)));
    }
  });
  it('marks only the edges that run inside the footprint', () => {
    const w = roofWings(L)!, open = w.reduce((s, x) => s + x.inner.filter((f) => !f).length, 0);
    expect(open).toBe(7);                     // the bottom wing keeps its top side open (half of it faces the sky), the upright wing has one inner side
    expect(w.reduce((s, x) => s + x.inner.filter(Boolean).length, 0)).toBe(1);
  });
  it('tolerates a few centimetres of surveying noise', () => {
    const noisy = U.map((v, i) => v + 0.25 * Math.sin(i * 7.3));
    const w = roofWings(noisy)!;
    expect(w.length).toBe(3);
    expect(union(w) / area(noisy)).toBeGreaterThan(0.9);
  });
  it('refuses a round or diagonal footprint', () => {
    const c: number[] = []; for (let i = 0; i < 16; i++) c.push(10 * Math.cos(i / 16 * 6.283), 10 * Math.sin(i / 16 * 6.283));
    expect(roofWings(c)).toBeNull();
    expect(roofWings([0, 0, 30, 0, 30, 1, 0, 14])).toBeNull();
  });
  it('is deterministic', () => { expect(roofWings(U)).toEqual(roofWings(U)); });
  it('builds wings from explicit boxes with inner edges marked inside the footprint or adjacent wings', () => {
    const w = wingsFromBoxes(L, [[0, 20, 0, 8], [0, 8, 8, 18]], [0, 0], [1, 0]);
    expect(w.length).toBe(2);
    expect(union(w)).toBeCloseTo(area(L), 3);
    expect(w.reduce((s, x) => s + x.inner.filter(Boolean).length, 0)).toBe(1);
    for (const x of w) expect(Math.sign(ringArea(x.r))).toBe(Math.sign(ringArea(L)));
  });
});
