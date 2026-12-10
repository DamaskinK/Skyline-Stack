// Vehicle agents (S0006 34): following, the stop line, priority, the junction box, no U-turns, determinism, the hooks for walkers.
import { describe, expect, it } from 'vitest';
import { FOLLOW, hasPriority, makeRoute, NO_VIEW, safeSpeed, TrafficSim } from '../../js/core/traffic.js';
import type { At, View } from '../../js/core/traffic.js';
import { signalHook } from '../../js/core/signals.js';
import type { Light } from '../../js/core/street-detail.js';

const specs = (n: number, bus = false) => Array.from({ length: n }, (_, i) => ({ bus, art: false, len: 4.4, wid: 1.8, i }));
const T = () => [makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, -120, 0, 0], { w: 7 }), makeRoute([-100, 80, 100, 80], { w: 7 }), makeRoute([-400, -300, -300, -300], { w: 7 })];
const hidden: View = { hidden: (x, z) => Math.hypot(x, z) > 170 };
const A: At = { x: 0, z: 0, tx: 0, tz: 1 };

describe('following', () => {
  it('safeSpeed: stops within the distance, is faster the more room there is, and a moving leader allows more', () => {
    const v = safeSpeed(30), d = FOLLOW.b;
    expect(v * v / (2 * d)).toBeLessThan(30);                       // it can stop in time
    expect(safeSpeed(60)).toBeGreaterThan(safeSpeed(30));
    expect(safeSpeed(0)).toBeCloseTo(0, 5);
    expect(safeSpeed(10, 8)).toBeGreaterThan(safeSpeed(10, 0));
  });
  it('a car behind a standing one stops with a gap and never touches it', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes([makeRoute([0, 0, 400, 0], { w: 7, ow: 1 })]); sim.setTarget(2);
    for (let i = 0; i < 100; i++) sim.step(0.1, { hidden: () => true });
    sim.setObstacles([{ x: 390, z: 0, r: 1.5, zone: false }]);
    for (let i = 0; i < 6000; i++) sim.step(0.1, NO_VIEW);
    expect(sim.stats.overlaps).toBe(0);
    const front = sim.veh.filter((v) => v.active).map((v) => v.s).sort((a, b) => b - a);
    expect(front[0]).toBeLessThan(390);
  });
});

describe('the stop line', () => {
  const red: Light = { x: 100, z: 0, offset: 0, arms: [{ x: 106, z: 0, rot: 0, tx: 1, tz: 0, group: 0, stop: 6 }, { x: 94, z: 0, rot: 0, tx: -1, tz: 0, group: 0, stop: 6 }, { x: 100, z: 6, rot: 0, tx: 0, tz: 1, group: 1, stop: 6 }, { x: 100, z: -6, rot: 0, tx: 0, tz: -1, group: 1, stop: 6 }] };
  it('on red a vehicle halts before the line and queues; when green comes it goes', () => {
    const sim = new TrafficSim(specs(3)); sim.setRoutes([makeRoute([0, 0, 300, 0], { w: 7, ow: 1 })]); sim.setTarget(3);
    let clock = 16; sim.setSignals(signalHook([red], () => clock));       // group 0 is red at 16 s
    for (let i = 0; i < 100; i++) sim.step(0.1, { hidden: () => true });
    let maxX = -1e9; const before = new Set(sim.veh.filter((v) => v.active && v.s < 90).map((v) => v.id)), gone = new Set<number>();
    for (let i = 0; i < 600; i++) { clock = 16; sim.step(0.1, NO_VIEW); for (const v of sim.veh) { if (!v.active) gone.add(v.id); if (before.has(v.id) && v.active && !gone.has(v.id)) { sim.sample(v.id, v.fwd - v.half, A); maxX = Math.max(maxX, A.x); } } }
    expect(before.size).toBeGreaterThan(0); expect(maxX).toBeLessThanOrEqual(94 + 0.05);                        // the stop line of the arm is at x = 94
    let moved = false;
    for (let i = 0; i < 400; i++) { clock = 1; sim.step(0.1, NO_VIEW); for (const v of sim.veh) if (v.active && v.v > 3) moved = true; }
    expect(moved).toBe(true);
  });
});

describe('priority', () => {
  const o = (hx: number, hz: number, rank: number, bend = 0, id = 1) => ({ hx, hz, rank, bend, id });
  it('without lights the main road goes first, then the one from the right', () => {
    expect(hasPriority(o(1, 0, 2), o(0, 1, 1), false)).toBe(true);
    expect(hasPriority(o(0, 1, 1), o(1, 0, 2), false)).toBe(false);
    const east = o(1, 0, 1), north = o(0, -1, 1);       // same rank: the one that has the other on its right yields
    expect(hasPriority(east, north, false)).not.toBe(hasPriority(north, east, false));
  });
  it('with lights straight on goes before a left turn', () => {
    expect(hasPriority(o(1, 0, 1, 0), o(-1, 0, 1, -1.5), true)).toBe(true);
    expect(hasPriority(o(-1, 0, 1, -1.5), o(1, 0, 1, 0), true)).toBe(false);
  });
});

describe('the junction box and no U-turns', () => {
  it('on a T with 14 agents nobody overlaps or turns round for 5 minutes, and the box is never entered without room (few vehicles stand)', () => {
    const sim = new TrafficSim(specs(14)); sim.setRoutes(T()); sim.setTarget(14);
    for (let i = 0; i < 300; i++) sim.step(0.1, { hidden: () => true });
    let still = 0;
    for (let t = 0; t < 3000; t++) { sim.step(0.1, hidden); if (t % 100 === 0) for (const v of sim.veh) if (v.active && v.stuck > 45) still++; }
    expect(sim.stats.overlaps).toBe(0); expect(sim.stats.flips).toBe(0); expect(still).toBe(0);
  });
  it('no vehicle takes a connector that turns it round (no connector bends more than 127 degrees)', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(T());
    for (const r of sim.routes) if (r.link) expect(Math.abs(r.bend ?? 0)).toBeLessThan(2.3);
  });
});

describe('streets that turn a vehicle round (S0006 46)', () => {
  it('a U made of two corners 20 m apart is not driven; a plain 90 degree corner is', () => {
    const u = makeRoute([0, 0, 0, 30, -20, 30, -20, -10], { w: 6 }), l = makeRoute([0, 0, 0, 40, 40, 40], { w: 6 });
    expect(u.wide).toBeGreaterThan(2.6); expect(l.wide).toBeLessThan(2);
    const sim = new TrafficSim(specs(2)); sim.setRoutes([u, l, makeRoute([-80, 60, 80, 60], { w: 7 })]);
    expect(sim.routes.includes(u)).toBe(false); expect(sim.routes.includes(l)).toBe(true);
  });
});

describe('spawning (S0006 46)', () => {
  it('nothing appears in front of an arm that would stop a creeping vehicle, even if it lets a fast one through (amber)', () => {
    const sim = new TrafficSim(specs(6)); sim.setRoutes(T()); sim.setTarget(6);
    sim.setSignals({ stopDistance: (_x, _z, _hx, _hz, v) => v > 2.5 ? Infinity : 10, signalled: () => false });
    for (let i = 0; i < 100; i++) sim.step(0.1, hidden);
    expect(sim.stats.spawned).toBe(0);
  });
});

describe('determinism and hooks', () => {
  const run = (): string => {
    const sim = new TrafficSim(specs(12)); sim.setRoutes(T()); sim.setTarget(12);
    for (let i = 0; i < 1500; i++) sim.step(0.1, hidden);
    return sim.veh.map((v) => `${v.r}:${v.s.toFixed(3)}:${v.v.toFixed(3)}`).join(',');
  };
  it('the same input gives the same result', () => { expect(run()).toBe(run()); });
  it('reset (S0006 46): a sim that ran before gives the same result as a new one, so nothing leaks from one plot to the next', () => {
    const fresh = run(), sim = new TrafficSim(specs(12)); sim.setRoutes(T()); sim.setTarget(12);
    for (let i = 0; i < 700; i++) sim.step(0.1, hidden);       // an earlier plot
    sim.setRoutes(T()); sim.setTarget(12);
    for (let i = 0; i < 1500; i++) sim.step(0.1, hidden);
    expect(sim.veh.map((v) => `${v.r}:${v.s.toFixed(3)}:${v.v.toFixed(3)}`).join(',')).toBe(fresh);
    expect(sim.stats.spawned).toBeGreaterThan(0);
  });
  it('a walker on a zebra stops the cars before it (the yield query), and they go on when it is clear', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes([makeRoute([0, 0, 300, 0], { w: 7, ow: 1 })]); sim.setTarget(2);
    let busy = true; sim.setYield((x, z, hx) => busy && hx > 0 && x < 150 ? 150 - x : Infinity);
    for (let i = 0; i < 100; i++) sim.step(0.1, { hidden: () => true });
    let maxX = -1e9;
    for (let i = 0; i < 600; i++) { sim.step(0.1, NO_VIEW); for (const v of sim.veh) if (v.active && v.s < 200) { sim.sample(v.id, v.fwd - v.half, A); maxX = Math.max(maxX, A.x); } }
    expect(maxX).toBeLessThanOrEqual(150 + 0.05);
    busy = false; let passed = false;
    for (let i = 0; i < 400; i++) { sim.step(0.1, NO_VIEW); for (const v of sim.veh) if (v.active && v.s > 160) passed = true; }
    expect(passed).toBe(true);
  });
});
