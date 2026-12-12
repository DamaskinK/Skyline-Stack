import { describe, it, expect } from 'vitest';
import { need } from './helpers.js';
import { joinWays, makeRoute, project, snapStops, makeSchedule, makeSignalSchedule, cutPolyline, pointAt } from '../../js/core/tram-route.js';

describe('joinWays', () => {
  it('chains ways that share an end, in either direction', () => {
    const lines = joinWays([[0, 0, 10, 0], [20, 0, 10, 0], [20, 0, 30, 5], [100, 100, 110, 100]]);
    expect(lines.length).toBe(2);
    const long = lines.find((l) => l.length > 6);
    expect(need(long).length / 2).toBe(4);
  });
});
describe('route', () => {
  const r = makeRoute([0, 0, 100, 0, 100, 50]);
  it('measures and projects', () => {
    expect(r.len).toBe(150);
    expect(project(r, 40, 3)).toEqual({ s: 40, d: 3 });
    expect(pointAt(r, 125).slice(0, 2)).toEqual([100, 25]);
  });
  it('snaps stops near the line and thins close ones', () => {
    expect(snapStops(r, [[40, 5], [50, 4], [100, 30], [500, 500]], 14, 60)).toEqual([40, 130]);
  });
});
describe('schedule', () => {
  const sch = makeSchedule(300, [100, 200], { span: 20, speed: 10, dwell: 5, pause: 2 });
  it('is deterministic and periodic', () => {
    expect(sch.at(7.3)).toEqual(sch.at(7.3 + sch.period));
    expect(sch.at(3).s).toBeCloseTo(50);
  });
  it('stands at a stop for the dwell time and drives on', () => {
    const t = (100 - 20) / 10;          // arrives at 8 s
    expect(sch.at(t + 2)).toEqual({ s: 100, moving: false });
    expect(sch.at(t + 5.5).moving).toBe(true);
  });
  it('stays on the line', () => {
    for (let t = 0; t < sch.period; t += 0.7) { const { s } = sch.at(t); expect(s).toBeGreaterThanOrEqual(20); expect(s).toBeLessThanOrEqual(300); }
  });
});
describe('cutPolyline', () => {
  it('cuts a line at a box edge and keeps what lies outside', () => {
    const parts = cutPolyline([-50, 0, 50, 0], [[-10, -10, 10, 10]], (x, z) => !(Math.abs(x) < 10 && Math.abs(z) < 10));
    expect(parts).toEqual([[-50, 0, -10, 0], [10, 0, 50, 0]]);
  });
  it('keeps a bend whole when nothing is cut', () => {
    expect(cutPolyline([0, 0, 5, 0, 5, 5], [[-100, -100, 100, 100]], () => true)).toEqual([[0, 0, 5, 0, 5, 5]]);
  });
});

describe('an open line (S0006 34)', () => {
  it('a tram comes in from far before the start and leaves far past the end: it never jumps back and never reverses', () => {
    const sch = makeSchedule(300, [100, 200], { span: 20, speed: 10, dwell: 5, pause: 20, from: -440, to: 760 });
    let last = sch.at(0).s, worstBack = 0, maxJump = 0;
    for (let t = 0.25; t < sch.period * 0.999; t += 0.25) { const q = sch.at(t).s; worstBack = Math.max(worstBack, last - q); maxJump = Math.max(maxJump, Math.abs(q - last)); last = q; }
    expect(worstBack).toBeLessThan(1e-9);       // never backwards within one run
    expect(maxJump).toBeLessThan(3);             // no teleport
    expect(sch.at(0).s).toBeCloseTo(-440, 5);    // the run starts far out of sight
    expect(sch.at(sch.period - 1).s).toBeCloseTo(760, 5);        // and ends far out of sight
  });
  it('makeSignalSchedule never stalls indefinitely at a stop mark after braking or starting slowly', () => {
    const sch = makeSignalSchedule(400, [189.4, 350], { span: 29.7, speed: 8.5, dwell: 10, pause: 30, from: -430.3, to: 860, cycle: 32, stopFor: () => Infinity });
    expect(sch.period).toBeLessThan(400);
    let dwelled189 = 0;
    for (let t = 0; t < sch.period; t += 0.25) {
      const q = sch.at(t);
      if (!q.moving && Math.abs(q.s - 189.4) < 0.5) dwelled189++;
    }
    expect(dwelled189 * 0.25).toBeGreaterThanOrEqual(10);
  });
});
