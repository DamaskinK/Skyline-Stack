// S0006 44: the kids on the basketball court of Kulturpark (js/core/court-play.ts): a pure script, the same at the same time, always on the court, balls that never jump.
import { describe, expect, it } from 'vitest';
import { ballsAt, kidsAt, CYCLE, RIM } from '../../js/core/court-play.js';

describe('court play', () => {
  it('is deterministic: the same time gives the same picture', () => {
    for (const t of [0, 1.3, 4.4, 8.2, 13.9, 100.5]) { expect(kidsAt(t)).toEqual(kidsAt(t)); expect(ballsAt(t)).toEqual(ballsAt(t)); }
  });
  it('repeats every 14 s', () => {
    for (const t of [0.3, 5.1, 9.9]) { expect(kidsAt(t + CYCLE)[0].x).toBeCloseTo(kidsAt(t)[0].x, 6); expect(ballsAt(t + CYCLE)[1].z).toBeCloseTo(ballsAt(t)[1].z, 6); }
  });
  it('has six kids and two balls, all inside the court (15.6 x 23 m) and the balls under the sky', () => {
    expect(kidsAt(0).length).toBe(6); expect(ballsAt(0).length).toBe(2);
    for (let t = 0; t < CYCLE; t += 0.1) {
      for (const k of kidsAt(t)) { expect(Math.abs(k.x)).toBeLessThan(7.6); expect(Math.abs(k.z)).toBeLessThan(11.2); expect(k.y).toBeGreaterThanOrEqual(0); expect(k.y).toBeLessThan(0.6); }
      for (const b of ballsAt(t)) { expect(Math.abs(b.x)).toBeLessThan(7.6); expect(Math.abs(b.z)).toBeLessThan(11.2); expect(b.y).toBeGreaterThan(0.03); expect(b.y).toBeLessThan(4.8); }
    }
  });
  it('moves smoothly: no kid runs faster than 5 m/s, no ball faster than 12 m/s, nothing jumps between frames', () => {
    const dt = 1 / 30;
    for (let t = 0; t < CYCLE * 2; t += dt) {
      const a = kidsAt(t), b = kidsAt(t + dt), p = ballsAt(t), q = ballsAt(t + dt);
      a.forEach((k, i) => expect(Math.hypot(b[i].x - k.x, b[i].z - k.z) / dt, `kid ${i} at ${t.toFixed(2)}`).toBeLessThan(5));
      p.forEach((k, i) => expect(Math.hypot(q[i].x - k.x, q[i].y - k.y, q[i].z - k.z) / dt, `ball ${i} at ${t.toFixed(2)}`).toBeLessThan(12));
    }
  });
  it('shoots at the rims: each ball passes within 0.4 m of a rim', () => {
    for (const [i, rz] of [[0, RIM.z], [1, -RIM.z]] as [number, number][]) {
      let best = Infinity;
      for (let t = 0; t < CYCLE; t += 0.02) { const b = ballsAt(t)[i]; best = Math.min(best, Math.hypot(b.x - RIM.x, b.y - RIM.y, b.z - rz)); }
      expect(best).toBeLessThan(0.4);
    }
  });
});
