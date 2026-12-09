import { describe, it, expect } from 'vitest';
import { clampFree, moveFree, lookDir, yawPitchOf, freeObstacles, FREE_LIMITS, type FreeObstacle } from '../../js/core/freecam.js';
import { ringBox } from '../../js/core/geometry2d.js';

const sq = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];
const house = (x0: number, z0: number, x1: number, z1: number, h: number): FreeObstacle => { const r = sq(x0, z0, x1, z1); return { r, box: ringBox(r), h }; };

describe('free camera limits', () => {
  it('keeps the height inside the band', () => {
    expect(clampFree([0, -5, 0], [])[1]).toBe(FREE_LIMITS.minH);
    expect(clampFree([0, 9999, 0], [])[1]).toBe(FREE_LIMITS.maxH);
    expect(clampFree([5, 30, 6], [])).toEqual([5, 30, 6]);
  });
  it('stays inside the loaded city radius', () => {
    const p = clampFree([FREE_LIMITS.radius * 3, 50, 0], []);
    expect(Math.hypot(p[0], p[2])).toBeCloseTo(FREE_LIMITS.radius, 6);
  });
  it('pushes a camera out of a wall it is inside of, to the nearest side', () => {
    const o = house(0, 0, 20, 10, 25);
    const p = clampFree([18, 5, 5], [o]);   // 2 m from the east wall
    expect(p[0]).toBeCloseTo(20 + FREE_LIMITS.margin, 6); expect(p[2]).toBeCloseTo(5, 6);
    const q = clampFree([10, 5, 1], [o]);   // near the north wall (z = 0)
    expect(q[2]).toBeCloseTo(-FREE_LIMITS.margin, 6);
  });
  it('keeps a gap to a wall from outside, and ignores a camera over the roof or far away', () => {
    const o = house(0, 0, 20, 10, 25);
    expect(clampFree([20.3, 5, 5], [o])[0]).toBeCloseTo(20 + FREE_LIMITS.margin, 6);
    expect(clampFree([10, 40, 5], [o])).toEqual([10, 40, 5]);
    expect(clampFree([50, 5, 5], [o])).toEqual([50, 5, 5]);
  });
  it('is deterministic and settles in a street between two walls', () => {
    const a = house(0, 0, 10, 10, 30), b = house(16, 0, 26, 10, 30);
    const p1 = clampFree([12, 5, 5], [a, b]), p2 = clampFree([12, 5, 5], [a, b]);
    expect(p1).toEqual(p2);
    for (const o of [a, b]) expect(p1[0] > o.box[0] && p1[0] < o.box[2] && p1[2] > o.box[1] && p1[2] < o.box[3]).toBe(false);
  });
  it('builds obstacles with the real height, the level count, the default and the landmark height', () => {
    const r = sq(0, 0, 5, 5);
    const o = freeObstacles([{ r, i: 0 }, { r, i: 1 }, { r, i: 2 }], [{ h: 31 }, { lv: 5 }, {}], [{ r }]);
    expect(o.map((x) => x.h)).toEqual([31, 18, 14, 90]);
  });
});

describe('free camera movement', () => {
  it('forward goes where the camera looks, strafe stays level, Shift is faster', () => {
    const v = moveFree(0, 0, { fwd: 1, right: 0, up: 0, fast: false });
    expect(v[2]).toBeLessThan(0); expect(Math.abs(v[0])).toBeLessThan(1e-9);
    const up = moveFree(0, Math.PI / 4, { fwd: 1, right: 0, up: 0, fast: false }); expect(up[1]).toBeGreaterThan(0);
    const s = moveFree(Math.PI / 3, 0.7, { fwd: 0, right: 1, up: 0, fast: false }); expect(s[1]).toBeCloseTo(0, 9);
    const fast = moveFree(0, 0, { fwd: 1, right: 0, up: 0, fast: true });
    expect(Math.hypot(...fast)).toBeGreaterThan(Math.hypot(...v) * 2);
  });
  it('diagonals are not faster than straight', () => {
    const a = Math.hypot(...moveFree(0.4, 0.2, { fwd: 1, right: 0, up: 0, fast: false })), b = Math.hypot(...moveFree(0.4, 0.2, { fwd: 1, right: 1, up: 1, fast: false }));
    expect(b).toBeCloseTo(a, 9);
  });
  it('yaw and pitch round-trip with the direction', () => {
    const d = lookDir(1.1, -0.4), r = yawPitchOf(d);
    expect(r.yaw).toBeCloseTo(1.1, 9); expect(r.pitch).toBeCloseTo(-0.4, 9);
  });
});
