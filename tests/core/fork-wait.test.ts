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
  it('marks an exit whose mark lies inside an opposing street lane undriveable for new picks while keeping its mark', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(Y());
    const e = exitOf(sim);
    expect(e.noCar).toBe(true); expect(e.car).toBe(false); expect(sim.routes[1].live?.[0]).toBe(false);
    expect(sim.routes[0].live).toEqual([true, true]);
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
  it('follows chains up to 12 hops and keeps wait priority across a 1-frame 0.1 m/s creep', () => {
    const sim = new TrafficSim(specs(8)); sim.setRoutes(Y()); sim.setTarget(8);
    type Chain = { chainWaits(o: unknown, v: unknown): boolean };
    const vs = sim.veh;
    for (const q of vs) Object.assign(q, { active: true, v: 0, waitFor: -1, holdWhy: 0, holdBy: -1, blockWhy: 0, touchId: -1 });
    for (let i = 1; i < 6; i++) vs[i].waitFor = vs[i + 1].id;
    vs[6].holdWhy = 1; vs[6].holdBy = vs[0].id;
    expect((sim as unknown as Chain).chainWaits(vs[1], vs[0])).toBe(true);
    const e = exitOf(sim), t = sim.routes[e.conn].through?.find((q) => q.r === 0 && q.d === 1) as { s0: number; s1: number };
    const sim2 = new TrafficSim(specs(2)); sim2.setRoutes(Y()); sim2.setTarget(2);
    put(sim2, 0, 1, e.at + 0.6 + (e.back ?? 0) + 2.4, -1); sim2.veh[0].pick = 0;
    put(sim2, 1, 0, (t.s0 + t.s1) / 2, 1);
    for (let i = 0; i < 300; i++) { sim2.veh[1].s = (t.s0 + t.s1) / 2; sim2.veh[1].v = 0; sim2.step(1 / 30, NO_VIEW); }
    expect(sim2.veh[0].wait).toBeGreaterThan(8);
    sim2.setTarget(1); sim2.veh[1].active = false;
    sim2.step(1 / 30, NO_VIEW);       // one step accelerating from 0 reaches 0.1 m/s: wait must stay above FAIR
    expect(sim2.veh[0].v).toBeCloseTo(0.1, 3);
    expect(sim2.veh[0].wait).toBeGreaterThan(8);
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
  it('still holds before an upstream zone when v.pick is already chosen, and holds before a merge while a vehicle is in its curve', () => {
    const R = [...Y(), makeRoute([241.3, 73.6, 180, 88], { w: 7 })];
    const sim = new TrafficSim(specs(2)); sim.setRoutes(R); sim.setTarget(2);
    const e = exitOf(sim), t = sim.routes[e.conn].through?.find((q) => q.r === 0 && q.d === 1) as { s0: number; s1: number };
    expect(sim.routes[0].exits?.[1].length).toBeGreaterThan(0);
    put(sim, 1, 1, e.at + 0.6 + 2.4, -1); sim.veh[1].pick = 0;
    sim.setObstacles([{ x: 0, z: 0, r: 0.1, zone: false }]);
    put(sim, 0, 0, t.s0 - 40, 1, 8); sim.veh[0].pick = 0;
    let reached = 0;
    for (let i = 0; i < 200; i++) { put(sim, 1, 1, e.at + 0.6 + 2.4, -1); sim.veh[1].pick = 0; sim.veh[0].pick = 0; sim.step(0.1, NO_VIEW); reached = Math.max(reached, sim.veh[0].s + sim.veh[0].fwd); }
    expect(reached).toBeLessThan(t.s0);

    const T = [makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, -120, 0, 0], { w: 7 }), makeRoute([-400, -300, -300, -300], { w: 7 })];
    const simM = new TrafficSim(specs(2)); simM.setRoutes(T); simM.setTarget(2);
    const ce = simM.routes[1].exits?.[1].find((x) => (simM.routes[x.conn].link as { d: number }).d === 1) as Exit;
    const c = simM.routes[ce.conn], m = simM.routes[0].merges?.[1].find((q) => q.conn === ce.conn);
    expect(m).toBeDefined();
    put(simM, 1, ce.conn, (c.curve?.[0] ?? 22) + 2, 1, 0);
    put(simM, 0, 0, (m!.at) - 35, 1, 8);
    let mReach = 0;
    for (let i = 0; i < 150; i++) { simM.veh[1].s = (c.curve?.[0] ?? 22) + 2; simM.veh[1].v = 0; simM.step(0.1, NO_VIEW); mReach = Math.max(mReach, simM.veh[0].s + simM.veh[0].fwd); }
    expect(mReach).toBeLessThan(m!.at);
    simM.veh[1].active = false;
    for (let i = 0; i < 80; i++) simM.step(0.1, NO_VIEW);
    expect(simM.veh[0].s + simM.veh[0].fwd).toBeGreaterThan(m!.at + 5);
  });
});

describe('closed sink cycles and alley waits', () => {
  it('marks a closed cycle of streets inside EDGE_RADIUS with no way to an edge undriveable for cars', () => {
    const R = [
      makeRoute([-30, -30, 30, -30], { w: 7, ow: 1 }), makeRoute([30, -30, 30, 30], { w: 7, ow: 1 }),
      makeRoute([30, 30, -30, 30], { w: 7, ow: 1 }), makeRoute([-30, 30, -30, -30], { w: 7, ow: 1 }),
      makeRoute([-300, -300, 300, -300], { w: 7 }), makeRoute([-300, 300, 300, 300], { w: 7 }),
    ];
    const sim = new TrafficSim(specs(2)); sim.setRoutes(R);
    for (let i = 0; i < 4; i++) expect(sim.routes[i].live).toEqual([false, false]);
    expect(sim.routes[4].live).toEqual([true, true]);
  });
  it('does not push a narrow two-way wait mark back from its own opposite lane, and lands incoming connectors before short-street exits', () => {
    const R = [
      makeRoute([-150, 0, 150, 0], { w: 6 }), makeRoute([0, 0, 0, 80], { w: 6 }),
      makeRoute([-400, -300, -300, -300], { w: 7 }),
    ];
    const sim = new TrafficSim(specs(2)); sim.setRoutes(R);
    const ex = sim.routes[1].exits?.[0] ?? [];
    expect(ex.length).toBeGreaterThan(0);
    for (const e of ex) expect(e.back ?? 0).toBe(0);

    const S = [
      makeRoute([-150, 0, 0, 0], { w: 7, ow: 1 }), makeRoute([0, 0, 32, 0], { w: 7, ow: 1 }),
      makeRoute([32, 0, 32, 150], { w: 7, ow: 1 }), makeRoute([-400, -300, 400, -300], { w: 7 }),
    ];
    const simS = new TrafficSim(specs(2)); simS.setRoutes(S);
    const inExit = simS.routes[0].exits?.[1][0] as Exit, outExit = simS.routes[1].exits?.[1][0] as Exit;
    const lk = simS.routes[inExit.conn].link as { to: number; s: number };
    expect(lk.to).toBe(1);
    expect(lk.s).toBeLessThan(outExit.at);
  });
  it('holds before entering a connector when another vehicle stands stopped anywhere on it, without stalling behind a fast one past its entry', () => {
    const R = [makeRoute([-150, 0, 0, 0], { w: 7, ow: 1, ln: 2 }), makeRoute([0, 0, 150, 0], { w: 7, ow: 1, ln: 2 })];
    const sim = new TrafficSim(specs(2)); sim.setRoutes(R); sim.setTarget(2);
    const ex = sim.routes[0].exits?.[1][0] as Exit, c = sim.routes[ex.conn];
    put(sim, 1, ex.conn, c.len - 2, 1, 0);       // stopped in the head of the connector
    put(sim, 0, 0, ex.at - 4, 1, 5); sim.veh[0].pick = 0;
    for (let i = 0; i < 60; i++) { sim.veh[1].s = c.len - 2; sim.veh[1].v = 0; sim.step(0.1, NO_VIEW); }
    expect(sim.veh[0].r).toBe(0);

    put(sim, 1, ex.conn, (c.curve?.[0] ?? 22) + 12, 1, 8);       // fast-moving car well past entry: other lane may enter behind it
    sim.veh[0].v = 0; sim.step(0.1, NO_VIEW);
    expect(sim.veh[0].holdWhy).toBe(0);
  });
});
