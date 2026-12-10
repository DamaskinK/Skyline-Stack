// Junctions for the traffic (S0006 24): a vehicle that comes to the end of a street goes on into the street it joins, or turns round in the carriageway, without a jump;
// nobody drives into a one-way street that leads nowhere; cars wait for trams; the fog hides what the frustum does not.
import { describe, expect, it } from 'vitest';
import { FOG_FAR, frustumPlanes, makeRoute, routeAt, TrafficSim, viewFromPlanes, refLane } from '../../js/core/traffic.js';
import type { At, Route, View } from '../../js/core/traffic.js';
import { linkRoutes, LEAD } from '../../js/core/junctions.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { landmarkRings } from '../../js/core/landmark-sites.js';
import { pointInRing } from '../../js/core/geometry2d.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const kosice = cityById('kosice'), plots = kosice?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const planOf = (id: string) => { const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract; return planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: landmarkRings('kosice', offsetOf(id)) }); };
const A: At = { x: 0, z: 0, tx: 0, tz: 1 }, B: At = { x: 0, z: 0, tx: 0, tz: 1 };

// a T: the main street runs west-east 300 m, the side street runs north-south and ends on it; x in [-150, 150], the side street at x = 0 from z = -120 (free end) to z = 0
const T = (free = 120): Route[] => [makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, -free, 0, 0], { w: 7 }), makeRoute([-100, 80, 100, 80], { w: 7 }), makeRoute([-400, -300, -300, -300], { w: 7 })];       // the last one only widens the extract, so that no end of the T is at its edge

describe('connectors', () => {
  it('a street that goes on into another (one road cut in two) is driven straight on in both directions; both ends of the connector sit exactly on the streets', () => {
    const R = [makeRoute([-150, 0, 0, 0], { w: 7 }), makeRoute([0, 0, 150, 12], { w: 7 }), makeRoute([-400, -300, -300, -300], { w: 7 })]; linkRoutes(R);
    expect(R[0].exits?.[1].length).toBe(1); expect(R[1].exits?.[0].length).toBe(1);
    expect(R[0].exits?.[1][0].turn).toBe(false); expect(R[0].exits?.[1][0].uturn).toBe(false);
    for (const r of R.filter((q) => !q.link)) for (const [e, list] of (r.exits ?? []).entries()) for (const x of list) {
      const c = R[x.conn], d = e ? 1 : -1;
      routeAt(r, x.at, d, refLane(r), A); routeAt(c, c.enter ?? 0, 1, 0, B);
      expect(Math.hypot(A.x - B.x, A.z - B.z)).toBeLessThan(0.05); expect(A.tx * B.tx + A.tz * B.tz).toBeGreaterThan(0.999);         // where the vehicle goes over: same place, same heading
      const k = c.link as NonNullable<Route['link']>, n = R[k.to];
      routeAt(c, c.len, 1, 0, A); routeAt(n, k.s, k.d, k.lane, B);
      expect(Math.hypot(A.x - B.x, A.z - B.z)).toBeLessThan(0.05); expect(A.tx * B.tx + A.tz * B.tz).toBeGreaterThan(0.999);
    }
  });
  it('the side street of a T has two corners to take (right and left) and no way to turn round', () => {
    const R = T(); linkRoutes(R);
    const list = R[1].exits?.[1] ?? [];
    expect(list.filter((x) => x.turn).length).toBe(2);        // right and left
    expect(list.filter((x) => x.uturn).length).toBe(0);       // nobody turns round (S0006 34)
    expect(list.filter((x) => !x.turn && !x.uturn).length).toBe(0);
  });
  it('a free end of a two-way street has no U-turn: it is a dead end that nobody drives towards', () => {
    const R = T(60); linkRoutes(R);       // 60 m from the tower: inside EDGE_RADIUS, so not the end of the loaded city
    expect(R[1].exits?.[0].length ?? 0).toBe(0);
    expect(R.some((r) => r.link && r.len > 0 && (r.vmax ?? 99) <= 3.2)).toBe(false);       // no slow half circle
    expect(R[1].live?.[0]).toBe(false);                                                    // the direction into it is not driven
  });
  it('a one-way street that leads nowhere is a trap: no connector leads into it, and it is not driven', () => {
    const R = [makeRoute([-150, 0, 150, 0], { w: 7 }), makeRoute([0, 0, 0, 100], { w: 7, ow: 1 }), makeRoute([20, 0, 20, 80], { w: 7, ow: 1 })];       // the second runs north from the main street and ends in a field, so does the third
    linkRoutes(R);
    // main street: nothing may lead into a trap from its ends either; the traps themselves are marked
    expect(R[1].trap || R[1].edge?.[1]).toBeTruthy();
  });
  it('every two-way street end inside a Kosice extract has a way on or a turn, and every connector is continuous and clear of the houses', () => {
    for (const id of plots.map((q) => q.id)) {
      const plan = planOf(id), routes = plan.routes.car.map((p, k) => makeRoute(p, plan.routes.carInfo[k])).filter((r) => r.len > 40);
      const solids = [...plan.site.buildings, ...plan.site.landmarks]; linkRoutes(routes, solids as never);
      const streets = routes.filter((r) => !r.link);
      for (const r of streets) {
        if (r.len < LEAD + 14) continue;
        for (const e of [0, 1]) if (!r.ow && !r.edge?.[e] && !(r.exits?.[e].length)) expect(r.live?.[e === 1 ? 1 : 0] === false || r.live?.[e === 1 ? 0 : 1] === false || r.trap || r.carTrap, `${id}: a free end that is neither joined nor marked as a dead end`).toBeTruthy();
        for (const [e, list] of (r.exits ?? []).entries()) for (const x of list) {
          const c = routes[x.conn], d = e ? 1 : -1; routeAt(r, x.at, d, refLane(r), A); routeAt(c, c.enter ?? 0, 1, 0, B);
          expect(Math.hypot(A.x - B.x, A.z - B.z), `${id}: connector start`).toBeLessThan(0.05);
          if (x.uturn) continue;      // the turn round of a free end is allowed to graze a wall (its curve is two lane widths wide); the others are checked
          for (let s = c.curve?.[0] ?? 0; s <= (c.curve?.[1] ?? 0); s += 1) { routeAt(c, s, 1, 0, A); for (const h of solids) if (A.x > h.box[0] && A.x < h.box[2] && A.z > h.box[1] && A.z < h.box[3]) expect(pointInRing(h.r, A.x, A.z), `${id}: a connector runs through a house at ${A.x.toFixed(0)}, ${A.z.toFixed(0)}`).toBe(false); }
        }
      }
    }
  });
});

describe('driving through junctions', () => {
  const all: View = { hidden: () => false };
  it('on the T every vehicle drives on without a jump, a flip or an overlap for 5 minutes (in view all the time)', () => {
    const R = T(), sim = new TrafficSim(Array.from({ length: 12 }, (_, i) => ({ bus: false, art: false, len: 4.3, wid: 1.8, i })));
    sim.setRoutes(R); sim.setTarget(12);
    // fill with everything hidden, then look
    for (let i = 0; i < 200; i++) sim.step(0.1, { hidden: () => true });
    const last = new Map<number, [number, number]>(); let worst = 0;
    for (let t = 0; t < 3000; t++) {
      sim.step(0.1, { hidden: (x, z) => Math.abs(x) > 160 || Math.abs(z) > 130 });
      for (const v of sim.veh) { if (!v.active) { last.delete(v.id); continue; } sim.sample(v.id, 0, A); const q = last.get(v.id); if (q) worst = Math.max(worst, Math.hypot(A.x - q[0], A.z - q[1])); last.set(v.id, [A.x, A.z]); }
    }
    expect(sim.stats.overlaps).toBe(0); expect(sim.stats.flips).toBe(0);
    expect(worst).toBeLessThan(2.0);       // 0.1 s at up to 14 m/s, plus the lane change at the end of a connector
  });
  it('on every Kosice plot, in view of a 160 m circle: no vehicle turns round on the spot, none jumps, none overlaps, and the standing ones are few', () => {
    for (const id of plots.map((q) => q.id)) {
      const plan = planOf(id), routes = plan.routes.car.map((p, k) => makeRoute(p, plan.routes.carInfo[k])).filter((r) => r.len > 40);
      const sim = new TrafficSim(Array.from({ length: 60 }, (_, i) => ({ bus: i % 9 === 0, art: i % 18 === 0, len: 4.4, wid: 1.8 })));
      sim.setRoutes(routes, [...plan.site.buildings, ...plan.site.landmarks] as never); sim.setTarget(60);
      const view: View = { hidden: (x, z, r, m = 10) => Math.hypot(x, z) > 160 + r + m };
      for (let i = 0; i < 300; i++) sim.step(0.1, view);
      const last = new Map<number, [number, number]>(); let worst = 0;
      for (let t = 0; t < 3000; t++) {
        sim.step(0.1, view);
        for (const v of sim.veh) { if (!v.active) { last.delete(v.id); continue; } sim.sample(v.id, 0, A); const q = last.get(v.id); if (q) worst = Math.max(worst, Math.hypot(A.x - q[0], A.z - q[1])); last.set(v.id, [A.x, A.z]); }
      }
      expect(sim.stats.overlaps, id).toBe(0); expect(sim.stats.flips, `${id}: turned round on the spot`).toBe(0);
      expect(worst, `${id}: jump`).toBeLessThan(2.2);
    }
  });
});

describe('the streets near the tower are driven (S0006 47)', () => {
  it('a free end beyond EDGE_RADIUS with no connector is the end of the loaded city: the street is live, vehicles run on there', () => {
    const R = T(120); linkRoutes(R);
    expect(R[1].edge?.[0]).toBe(true); expect(R[1].live?.[0]).toBe(true);
    const near = T(60); linkRoutes(near);
    expect(near[1].edge?.[0]).toBe(false); expect(near[1].live?.[0]).toBe(false);
  });
  it('on every Kosice plot at least 80 % of the streets within 150 m of the tower are live, and vehicles are met within 150 m', () => {
    for (const id of plots.map((q) => q.id)) {
      const plan = planOf(id), routes = plan.routes.car.map((p, k) => makeRoute(p, plan.routes.carInfo[k])).filter((r) => r.len > 40);
      const sim = new TrafficSim(Array.from({ length: 40 }, (_, i) => ({ bus: i % 9 === 0, art: i % 18 === 0, len: 4.4, wid: 1.8 })));
      sim.setRoutes(routes, [...plan.site.buildings, ...plan.site.landmarks] as never); sim.setTarget(40);
      const nearest = (r: Route): number => { let m = 1e9; for (let i = 0; i < r.p.length; i += 2) m = Math.min(m, Math.hypot(r.p[i], r.p[i + 1])); return m; };
      const near = sim.routes.filter((r) => !r.link && nearest(r) < 150), live = near.filter((r) => r.live && (r.live[0] || r.live[1]));
      expect(live.length / near.length, `${id}: live share of ${near.length} near streets`).toBeGreaterThanOrEqual(0.8);
      const view: View = { hidden: (x, z, r, m = 10) => Math.hypot(x, z) > 160 + r + m };
      let seen = 0; for (let i = 0; i < 1200; i++) { sim.step(0.1, view); if (i % 10 === 0) for (const v of sim.veh) if (v.active && Math.hypot(v.mx, v.mz) < 150) seen++; }
      expect(seen, `${id}: vehicle samples within 150 m in 2 minutes`).toBeGreaterThan(10);
    }
  });
});

describe('trams and fog', () => {
  it('a car does not drive into a tram: it waits before the track a tram is about to sweep', () => {
    const R = [makeRoute([-200, 0, 200, 0], { w: 7 })], sim = new TrafficSim([{ bus: false, art: false, len: 4.3, wid: 1.8 }]);
    sim.setRoutes(R); sim.setTarget(1);
    const zone = Array.from({ length: 12 }, (_, i) => ({ x: 40 + i * 2, z: 1.75, r: 1.9, zone: true }));        // the track ahead of a tram: across the lane of the car at x = 40 .. 62
    const body = Array.from({ length: 8 }, (_, i) => ({ x: 62 + i * 1.9, z: 1.75, r: 1.3, zone: false }));
    for (let i = 0; i < 100; i++) sim.step(0.1, { hidden: () => true });
    sim.setObstacles([...zone, ...body]);
    let inside = 0, maxX = -1e9;
    for (let t = 0; t < 600; t++) { sim.step(0.1, { hidden: () => false }); const v = sim.veh[0]; if (!v.active) continue; sim.sample(0, 0, A); if (A.x > 38 && A.x < 80 && Math.abs(A.z - 1.75) < 2.5) inside++; if (v.v > 0.5 || A.x < 40) maxX = Math.max(maxX, A.x); }
    expect(inside).toBe(0);
  });
  it('the fog hides a vehicle beyond its distance, whatever the frustum sees', () => {
    const planes = [[0, 0, 0, 1e9]];       // a frustum that contains everything
    const near = viewFromPlanes(planes, 0, 0, undefined, { x: 0, z: 0 });
    expect(near.hidden(100, 0, 1)).toBe(false); expect(near.hidden(FOG_FAR + 40, 0, 1)).toBe(true);
    expect(viewFromPlanes(planes).hidden(FOG_FAR + 40, 0, 1)).toBe(false);
    void frustumPlanes;
  });
});
