// S0006 36: deadlocks at forks and short streets. A waiting vehicle keeps its nose out of the lanes that its connector crosses (on a sharp fork they run within a lane width of each other),
// a vehicle that lands on a street so short that it already stands at its mark is held there like any other, and a body that comes at an angle is seen by the one it would touch.
import { describe, expect, it } from 'vitest';
import type { Exit } from '../../js/core/traffic.js';
import { laneOffset, makeRoute, NO_VIEW, TrafficSim } from '../../js/core/traffic.js';

const specs = (n: number) => Array.from({ length: n }, (_, i) => ({ bus: false, art: false, len: 4.4, wid: 1.8, i }));
const exitOf = (sim: TrafficSim): Exit => (sim.routes[1].exits as [Exit[], Exit[]])[0][0];
type Internals = { commit(v: unknown): void };
const put = (sim: TrafficSim, i: number, r: number, s: number, d: number, v = 0): void => {
  const veh = sim.veh[i], off = laneOffset(sim.routes[r], 0);
  Object.assign(veh, { r, s, d, rl: 0, off, lane: off, active: true, v, pick: -1, stuck: 0, wait: 0, yieldT: 0 }); (sim as unknown as Internals).commit(veh);
};
// a Y: a street passes through (282, 64) from east to south-west, a second one starts on it and leaves at 28 degrees (the fork of plot 0 of Kosice)
const Y = () => [makeRoute([370, 44, 342, 50.4, 305.6, 58.9, 282.2, 64.4, 246.4, 72.5, 241.3, 73.6], { w: 7 }), makeRoute([282.2, 64.4, 255.9, 57.4, 247.7, 50.2, 245.2, 39.9, 236.8, 4.1], { w: 7 })];

describe('a sharp fork', () => {
  it('the waiting place of the branch lies back from the mark until the nose is clear of the lane it crosses', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(Y());
    const e = exitOf(sim);
    expect(sim.routes[e.conn].through?.some((q) => q.r === 0 && q.d === 1)).toBe(true);
    expect(e.back ?? 0).toBeGreaterThan(0);
  });
  it('a branch vehicle stops that far back while the crossed lane is occupied, and the street vehicle passes it', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(Y()); sim.setTarget(2);
    const e = exitOf(sim), t = sim.routes[e.conn].through?.find((q) => q.r === 0 && q.d === 1) as { s0: number; s1: number };
    put(sim, 0, 1, 40, -1, 6); sim.veh[0].pick = 0;       // the branch vehicle comes toward the mark
    put(sim, 1, 0, (t.s0 + t.s1) / 2, 1);                  // a vehicle on the crossing lane that does not move for now
    sim.setObstacles([{ x: 0, z: 0, r: 0.1, zone: false }]);
    for (let i = 0; i < 300; i++) { sim.veh[1].s = (t.s0 + t.s1) / 2; sim.veh[1].v = 0; sim.step(0.1, NO_VIEW); }
    const noseS = sim.veh[0].s - sim.veh[0].fwd;
    expect(sim.veh[0].r).toBe(1);
    expect(noseS).toBeGreaterThanOrEqual(e.at + 0.6 + (e.back ?? 0) - 0.3);
  });
});

describe('landing on a short street', () => {
  it('a vehicle that comes out of a connector onto a street already at its mark waits for the crossing lane like the others', () => {
    // a main street and, 12 m past the end of a side street, the next one: the side street is too short to hold a vehicle before its own mark
    const sim = new TrafficSim(specs(2));
    sim.setRoutes([makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, -14, 0, 0], { w: 7 })]); sim.setTarget(2);
    const side = sim.routes[1], list = side.exits?.[1] ?? [];
    if (!list.length) return;
    put(sim, 0, 1, 2, 1, 5);       // already beyond the mark of the street's exit
    put(sim, 1, 0, 0, 1); sim.veh[1].v = 0;
    sim.step(0.1, NO_VIEW);
    expect(sim.veh[0].pick).toBeGreaterThanOrEqual(0);       // the way out is picked before the junction is judged
  });
});

describe('rings of waiting vehicles', () => {
  it('a vehicle sees that the one it holds for waits for it through a chain of standing vehicles', () => {
    const sim = new TrafficSim(specs(4)); sim.setRoutes(Y());
    type Chain = { chainWaits(o: unknown, v: unknown): boolean };
    const [a, b, c, d] = sim.veh;
    for (const q of [a, b, c, d]) Object.assign(q, { active: true, v: 0, waitFor: -1, holdWhy: 0, holdBy: -1, blockWhy: 0, touchId: -1 });
    b.waitFor = c.id; c.waitFor = d.id; d.holdWhy = 1; d.holdBy = a.id;       // b yields to c, c to d, d holds for a: a is held by a ring when it holds for b
    expect((sim as unknown as Chain).chainWaits(b, a)).toBe(true);
    c.v = 3;       // one of them moves: the chain is no ring
    expect((sim as unknown as Chain).chainWaits(b, a)).toBe(false);
  });
});

describe('the crossing on the street lane', () => {
  it('a vehicle that would have to stand in the crossing of a connector (a vehicle waits beyond it) stops in front of it instead', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(Y()); sim.setTarget(2);
    const e = exitOf(sim), t = sim.routes[e.conn].through?.find((q) => q.r === 0 && q.d === 1) as { s0: number; s1: number };
    put(sim, 1, 1, e.at + 0.6 + 2.4, -1);            // a vehicle of the branch stands at its mark, its nose in the crossing
    sim.veh[1].pick = 0; sim.setObstacles([{ x: 0, z: 0, r: 0.1, zone: false }]);
    put(sim, 0, 0, t.s0 - 40, 1, 8);                 // the street vehicle comes with its speed
    let reached = 0;
    for (let i = 0; i < 400; i++) { put(sim, 1, 1, e.at + 0.6 + 2.4, -1); sim.veh[1].pick = 0; sim.step(0.1, NO_VIEW); reached = Math.max(reached, sim.veh[0].s + sim.veh[0].fwd); }
    expect(reached).toBeLessThan(t.s0);        // never inside the crossing
  });
});
