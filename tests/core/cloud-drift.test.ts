// S0013 04: the clouds drift calmly. A change of the wind never moves the sky at once, the offset is a sum over time, the 3D clouds are gone before they wrap.
import { describe, it, expect } from 'vitest';
import { CLOUD, newDrift, stepDrift, puffVelocity, edgeFade, wrapCoord } from '../../js/core/cloud-drift.js';

const run = (winds: (t: number) => { x: number; z: number }, seconds: number, dt = 1 / 60) => {
  const d = newDrift(), rows: { t: number; rate: number; rx: number; rz: number; dox: number; doz: number; ex: number; ez: number }[] = [];
  for (let i = 0; i < seconds / dt; i++) {
    const ox = d.ox, oz = d.oz, r = stepDrift(d, winds(i * dt), dt);
    rows.push({ t: i * dt, rate: Math.hypot(r.x, r.z), rx: r.x, rz: r.z, dox: d.ox - ox, doz: d.oz - oz, ex: d.ex, ez: d.ez });
  }
  return { d, rows };
};

describe('cloud drift', () => {
  it('moves by at most the cap per second whatever the wind does', () => {
    // steps, reversals and a storm gust: 0 -> 7 -> -7 (turned round) -> 0 -> 3 sideways
    const w = (t: number) => (t < 20 ? { x: 0, z: 0 } : t < 40 ? { x: 7, z: 0 } : t < 60 ? { x: -7, z: 0 } : t < 80 ? { x: 0, z: 0 } : { x: 0, z: 3 });
    const { rows } = run(w, 100);
    for (const r of rows) {
      expect(r.rate).toBeLessThanOrEqual(CLOUD.sky.max + 1e-12);
      expect(Math.hypot(r.dox, r.doz)).toBeLessThanOrEqual(CLOUD.sky.max / 60 + 1e-12);
    }
  });
  it('is a sum over time: the offset is the sum of the steps, and it has no jump when the wind changes', () => {
    const w = (t: number) => (t < 30 ? { x: 1, z: 0 } : { x: -6, z: 4 });
    const { d, rows } = run(w, 60);
    expect(d.ox).toBeCloseTo(rows.reduce((s, r) => s + r.dox, 0), 9);
    // the step of the offset at the moment of the wind change is the same size as the step before it (no jump)
    const i = rows.findIndex((r) => r.t >= 30);
    expect(Math.abs(Math.hypot(rows[i].dox, rows[i].doz) - Math.hypot(rows[i - 1].dox, rows[i - 1].doz))).toBeLessThan(1e-5);
  });
  it('eases toward the new wind: the eased wind changes by at most the slew per second and never overshoots', () => {
    const { rows } = run((t) => (t < 5 ? { x: 0, z: 0 } : { x: 6, z: 0 }), 60);
    for (let i = 1; i < rows.length; i++) {
      expect(Math.hypot(rows[i].ex - rows[i - 1].ex, rows[i].ez - rows[i - 1].ez)).toBeLessThanOrEqual(CLOUD.slew / 60 + 1e-12);
      expect(rows[i].ex).toBeLessThanOrEqual(6 + 1e-9); expect(rows[i].ex).toBeGreaterThanOrEqual(rows[i - 1].ex - 1e-12);   // rises steadily, no swing back
    }
    expect(rows[rows.length - 1].ex).toBeGreaterThan(5.5);
  });
  it('never moves back against the eased wind: a wind that turns round passes through calm, the offset keeps going the same way', () => {
    const { rows } = run((t) => (t < 30 ? { x: 5, z: 0 } : { x: -5, z: 0 }), 90);
    // x offset only grows: the base drift is eastward and the wind part (per wind unit) is smaller than it at the strongest turned wind
    for (const r of rows) expect(r.dox).toBeGreaterThanOrEqual(-1e-12);
    expect(CLOUD.sky.base[0]).toBeGreaterThan(CLOUD.sky.perWind * CLOUD.windCap);
  });
  it('is slow: a calm sky crosses a screen in minutes (rate near the old calm rate), a storm is only a little faster', () => {
    const calm = run(() => ({ x: 0, z: 0 }), 5).rows.at(-1)!.rate, storm = run(() => ({ x: 7, z: 2 }), 60).rows.at(-1)!.rate;
    expect(calm).toBeLessThan(0.0135); expect(storm).toBeGreaterThan(calm); expect(storm / calm).toBeLessThan(2);
  });
  it('is the same at any frame rate (to the step size)', () => {
    const w = (t: number) => ({ x: 3 * Math.sin(t * 0.3), z: 2 });
    const a = run(w, 60, 1 / 30).d, b = run(w, 60, 1 / 120).d;
    expect(Math.abs(a.ox - b.ox)).toBeLessThan(0.01); expect(Math.abs(a.oz - b.oz)).toBeLessThan(0.01);
  });
  it('3D clouds: full size inside, nothing at the wrap line, smooth in between; wrapping happens where they are invisible', () => {
    expect(edgeFade(0, 0)).toBe(1); expect(edgeFade(CLOUD.wrap - CLOUD.fade - 1, 0)).toBe(1);
    expect(edgeFade(CLOUD.wrap, 0)).toBe(0); expect(edgeFade(0, -CLOUD.wrap)).toBe(0); expect(edgeFade(CLOUD.wrap + 10, 3)).toBe(0);
    let prev = 1; for (let x = CLOUD.wrap - CLOUD.fade; x <= CLOUD.wrap; x += 1) { const f = edgeFade(x, 0); expect(f).toBeLessThanOrEqual(prev + 1e-12); expect(prev - f).toBeLessThan(0.06); prev = f; }
    // after the wrap the cloud stands at the far line, still invisible, and grows in from there
    expect(edgeFade(-CLOUD.wrap + 0.01, 0)).toBe(0);
    expect(wrapCoord(231)).toBe(-229); expect(wrapCoord(-231)).toBe(229); expect(wrapCoord(10)).toBe(10);
  });
  it('3D clouds: the wind part is capped, calm air still drifts them a little', () => {
    const d = newDrift(); expect(puffVelocity(d, 1).x).toBeCloseTo(CLOUD.puff.base, 9);
    d.ex = 6; d.ez = 6; const v = puffVelocity(d, 1); expect(Math.hypot(v.x - CLOUD.puff.base, v.z)).toBeLessThanOrEqual(CLOUD.puff.max + 1e-9);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(3);
  });
});
