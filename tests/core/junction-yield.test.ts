// S0006 36: what keeps junctions from locking up. A connector yields to the street lanes it crosses (the oncoming lane of a left turn), a vehicle does not appear on a zebra that walkers use,
// a corner that folds the lanes is not driven, and a vehicle that ran past the end of its street is never held by the traffic it passes.
import { describe, expect, it } from 'vitest';
import { laneOffset, makeRoute, NO_VIEW, TIGHT_TURN, TrafficSim } from '../../js/core/traffic.js';
import type { At } from '../../js/core/traffic.js';

const specs = (n: number) => Array.from({ length: n }, (_, i) => ({ bus: false, art: false, len: 4.4, wid: 1.8, i }));
// a T: the main street runs west-east, the side street comes from the north and ends on it
const T = () => [makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, -120, 0, 0], { w: 7 }), makeRoute([-100, 80, 100, 80], { w: 7 }), makeRoute([-400, -300, -300, -300], { w: 7 })];
const A: At = { x: 0, z: 0, tx: 0, tz: 1 };
type Internals = { commit(v: unknown): void };
const put = (sim: TrafficSim, i: number, r: number, s: number, d: number, v = 0): void => {
  const veh = sim.veh[i], off = laneOffset(sim.routes[r], 0);
  Object.assign(veh, { r, s, d, rl: 0, off, lane: off, active: true, v, pick: -1, stuck: 0, wait: 0, yieldT: 0 }); (sim as unknown as Internals).commit(veh);
};

describe('crossing lanes', () => {
  it('the left turn of the side street crosses the oncoming lane of the main street (and the right turn does not)', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(T());
    const side = sim.routes[1], list = side.exits?.[1] ?? [];
    const crossing = list.filter((e) => { const c = sim.routes[e.conn], k = c.link as NonNullable<typeof c.link>; return (c.through ?? []).some((q) => q.r === 0 && q.d === -k.d); });
    expect(list.length).toBe(2); expect(crossing.length).toBe(1);
    const c = sim.routes[crossing[0].conn]; expect(c.merge).toBeGreaterThan(0);
  });
  it('nobody enters the crossing while a vehicle stands on it, and goes when it has gone', () => {
    const sim = new TrafficSim(specs(2)); sim.setRoutes(T());
    const side = sim.routes[1], list = side.exits?.[1] ?? [], ix = list.findIndex((e) => { const c = sim.routes[e.conn], k = c.link as NonNullable<typeof c.link>; return (c.through ?? []).some((q) => q.r === 0 && q.d === -k.d); });
    const c = sim.routes[list[ix].conn], k = c.link as NonNullable<typeof c.link>, t = (c.through ?? []).find((q) => q.r === 0 && q.d === -k.d) as NonNullable<typeof c.through>[number];
    sim.setTarget(2);
    put(sim, 0, 1, list[ix].at - 6, 1); sim.veh[0].pick = ix;       // the turner, a little before its mark
    put(sim, 1, 0, (t.s0 + t.s1) / 2, -k.d);                           // a vehicle in the oncoming lane, on the crossing
    sim.sample(1, -5, A); sim.setObstacles([{ x: A.x, z: A.z, r: 1.5, zone: false }]);       // it stands: something is in front of it
    for (let i = 0; i < 200; i++) { sim.veh[1].s = (t.s0 + t.s1) / 2; sim.veh[1].v = 0; sim.step(0.1, NO_VIEW); }
    expect(sim.veh[0].r).toBe(1);
    sim.veh[1].active = false; sim.setObstacles([]);
    for (let i = 0; i < 400 && sim.veh[0].r === 1; i++) sim.step(0.1, NO_VIEW);
    expect(sim.veh[0].r).not.toBe(1);                                  // it went on
    expect(sim.stats.overlaps).toBe(0);
  });
});

describe('spawn and routes', () => {
  it('no vehicle appears where the yield rule (a zebra with walkers) says it would have to stop at once', () => {
    const hidden = { hidden: () => true };
    const none = new TrafficSim(specs(6)); none.setRoutes(T()); none.setTarget(6); none.setYield(() => 5);
    for (let i = 0; i < 100; i++) none.step(0.1, hidden);
    expect(none.veh.filter((v) => v.active).length).toBe(0);
    const some = new TrafficSim(specs(6)); some.setRoutes(T()); some.setTarget(6); some.setYield(() => Infinity);
    for (let i = 0; i < 100; i++) some.step(0.1, hidden);
    expect(some.veh.filter((v) => v.active).length).toBeGreaterThan(0);
  });
  it('a corner that turns a vehicle by more than 74 degrees within 6 m is not driven', () => {
    const corner = makeRoute([0, 0, 40, 0, 40.4, 0.2, 40.6, 0.6, 40.7, 1.1, 40.7, 1.6, 40.7, 40], { w: 10 }), gentle = makeRoute([0, 50, 100, 50, 160, 80], { w: 10 });
    expect(corner.tight ?? 0).toBeGreaterThan(TIGHT_TURN); expect(gentle.tight ?? 0).toBeLessThan(TIGHT_TURN);
    const sim = new TrafficSim(specs(1)); sim.setRoutes([corner, gentle]);
    expect(sim.routes.filter((r) => !r.link).length).toBe(1);
  });
});
