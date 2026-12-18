// S0014 02: the way into the casino (js/core/casino-trip.ts): where the word works, the glide that keeps out of buildings, the walk and the doors.
import { describe, expect, it } from 'vitest';
import { APPROACH, CASINO_REACH, EYE, INSIDE, WALK_S, bezier, bezierLength, canEnterCasino, doorOpen, glideSeconds, planGlide, walkDepth, type V3 } from '../../js/core/casino-trip.js';
import { clampFree, FREE_LIMITS } from '../../js/core/freecam.js';
import { ringBox } from '../../js/core/geometry2d.js';

const door: V3 = [0, 0, 0];
const at = (x: number, y: number, z: number) => ({ plotId: 'juzna', flying: true, cam: [x, y, z] as V3, door });

describe('where the word works', () => {
  it('only flying freely on Juzna trieda within about 100 m of the door', () => {
    expect(canEnterCasino(at(60, 20, 60))).toBe(true);
    expect(canEnterCasino(at(CASINO_REACH - 1, EYE, 0))).toBe(true);
    expect(canEnterCasino(at(CASINO_REACH + 1, EYE, 0))).toBe(false);
    expect(canEnterCasino(at(0, EYE + 101, 0))).toBe(false);                  // straight above, but too high
    expect(canEnterCasino({ ...at(10, 5, 10), flying: false })).toBe(false);  // the game camera, a menu
    expect(canEnterCasino({ ...at(10, 5, 10), plotId: 'terasa' })).toBe(false);
    expect(canEnterCasino({ ...at(10, 5, 10), plotId: null })).toBe(false);
    expect(canEnterCasino({ ...at(10, 5, 10), door: null })).toBe(false);     // no casino model loaded
  });
});

describe('the glide', () => {
  const a: V3 = [APPROACH, EYE, 0], n: [number, number] = [1, 0];
  it('goes straight when nothing is in the way and ends at the approach point', () => {
    const c = planGlide([60, 20, 40], a, n, () => false);
    expect(c[0]).toEqual([60, 20, 40]); expect(c[3]).toEqual(a);
    expect(bezier(c, 0)).toEqual([60, 20, 40]);
    const e = bezier(c, 1); expect(Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2])).toBeLessThan(1e-9);
    // arrives from the front of the door (along -n)
    const b = bezier(c, 0.97); expect(b[0]).toBeGreaterThan(a[0]);
  });
  it('goes over a building that stands between the camera and the door', () => {
    const ring = [30, -20, 45, -20, 45, 20, 30, 20], wall = [{ r: ring, box: ringBox(ring), h: 25 }];
    const lim = { ...FREE_LIMITS, minH: 0.5 };
    const blocked = (p: V3): boolean => { const q = clampFree(p, wall, lim); return Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.05; };
    const p0: V3 = [80, 10, 0];
    expect(blocked([37, 10, 0])).toBe(true);
    const c = planGlide(p0, a, n, blocked);
    for (let i = 1; i < 200; i++) expect(blocked(bezier(c, i / 200))).toBe(false);
    expect(c[1][1]).toBeGreaterThan(25);
    expect(planGlide(p0, a, n, blocked)).toEqual(c);                            // same input, same way
  });
  it('takes longer for a longer way, within limits', () => {
    expect(glideSeconds(5)).toBe(1.8); expect(glideSeconds(500)).toBe(4.2);
    expect(glideSeconds(100)).toBeGreaterThan(glideSeconds(50));
    expect(bezierLength([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]])).toBeCloseTo(3, 6);
  });
});

describe('the walk through the doors', () => {
  it('starts in front of the wall, ends inside, and the doors are open before the camera reaches them', () => {
    expect(walkDepth(0)).toBe(APPROACH); expect(walkDepth(WALK_S)).toBeCloseTo(-INSIDE, 9);
    expect(doorOpen(0)).toBe(0);
    let crossing = 0; for (let t = 0; t <= WALK_S; t += 0.01) if (walkDepth(t) > 0.45) crossing = t;
    expect(doorOpen(crossing)).toBe(1);
    for (let t = 0.01; t <= WALK_S; t += 0.01) expect(walkDepth(t)).toBeLessThanOrEqual(walkDepth(t - 0.01));
  });
});
