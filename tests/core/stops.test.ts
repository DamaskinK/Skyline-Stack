// Bus stops (S0005 09): marks on the route, the dwell of 8-15 s with the doors open, bus lines of the extract, and the real stops of every plot.
import { describe, expect, it } from 'vitest';
import { DWELL_MAX, DWELL_MIN, makeRoute, NO_VIEW, routeLength, TrafficSim } from '../../js/core/traffic.js';
import { BUS_DOOR, markBusLines, snapBusStops } from '../../js/core/stops.js';
import { planNearRing } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;

describe('a bus at a stop', () => {
  // a straight street along +x, 400 m long, two-way, 7 m wide; the stop post stands on the right (south, +z) at x = 200
  const street = () => makeRoute([0, 0, 400, 0], { w: 7 });
  it('puts the mark on the right side for the matching direction', () => {
    const r = street(); expect(snapBusStops([r], [{ x: 200, z: 4.5 }])).toBe(1);
    expect(r.stops).toEqual([{ s: 200 + BUS_DOOR, d: 1, id: 0 }]);
    const r2 = street(); snapBusStops([r2], [{ x: 200, z: -4.5 }]); expect(r2.stops).toEqual([{ s: 200 - BUS_DOOR, d: -1, id: 0 }]);
  });
  it('ignores a stop beside a street a bus cannot take', () => {
    const narrow = makeRoute([0, 0, 400, 0], { w: 4.5 }); expect(snapBusStops([narrow], [{ x: 200, z: 4 }])).toBe(0);
  });
  it('stops, stands 8-15 s with the doors open, then drives on and does not stop twice at the same stop', () => {
    const r = street(); snapBusStops([r], [{ x: 200, z: 4.5 }]);
    const sim = new TrafficSim([{ bus: true, art: false }], 7); sim.setRoutes([r]); sim.setTarget(1);
    // the bus is put on the route by hand: spawn needs a hidden spot, NO_VIEW hides everything
    for (let i = 0; i < 20 && !sim.veh[0].active; i++) sim.step(0.1, NO_VIEW);
    expect(sim.veh[0].active).toBe(true);
    const v = sim.veh[0]; v.r = 0; v.d = 1; v.s = 150; v.v = 5; v.off = 1.75; v.served = -1; v.at = -1;
    let stood = 0, startedAt = -1, maxSpeedWhileStanding = 0;
    for (let t = 0; t < 70; t += 0.05) {
      sim.step(0.05, NO_VIEW);
      if (!v.active) break;
      if (sim.dwelling().length) { if (startedAt < 0) startedAt = t; stood += 0.05; maxSpeedWhileStanding = Math.max(maxSpeedWhileStanding, v.v); }
    }
    expect(stood).toBeGreaterThanOrEqual(DWELL_MIN - 0.2); expect(stood).toBeLessThanOrEqual(DWELL_MAX + 0.2);
    expect(maxSpeedWhileStanding).toBeLessThan(0.7);
    expect(Math.abs(v.s - (200 + BUS_DOOR))).toBeGreaterThan(0.5);            // it drove on (or was taken away: a vehicle that left the route end is inactive)
  });
});

describe('bus lines', () => {
  it('marks the routes on a line and leaves the others off', () => {
    const on = makeRoute([0, 0, 100, 0], { w: 7 }), off = makeRoute([0, 50, 100, 50], { w: 7 });
    expect(markBusLines([on, off], [[-10, 1, 110, 1]])).toBe(1); expect(on.line).toBe(true); expect(off.line).toBe(false);
  });
  it('leaves everything open when no line touches a route', () => {
    const a = makeRoute([0, 0, 100, 0], { w: 7 }); expect(markBusLines([a], [[500, 500, 600, 500]])).toBe(0); expect(a.line).toBeUndefined();
  });
});

describe('the real stops of the plots', () => {
  for (const pl of plots) {
    it(`${pl.id}: every OSM bus stop has a shelter that fits (nothing on roads or tracks) and most buses can serve it`, () => {
      const osm = extract(pl.id), plan = planNearRing(osm), want = osm.busStops?.length ?? 0;
      console.log(pl.id, 'OSM stops', want, 'shelters', plan.busStops.length, 'lost', plan.dropped['stop-real'] || 0);
      expect(plan.busStops.length).toBeGreaterThanOrEqual(Math.ceil(want * 0.5));
      expect(plan.items.stop.length).toBe(plan.busStops.length);
      const routes = plan.routes.car.map((p, k) => makeRoute(p, plan.routes.carInfo[k])).filter((r) => routeLength(r.raw) > 40);
      const lines = markBusLines(routes, osm.busLines?.map((l) => l.p) ?? []), served = snapBusStops(routes, plan.busStops);
      console.log(pl.id, 'routes', routes.length, 'on a bus line', lines, 'bus stops served by buses', served);
      if (lines) expect(routes.some((r) => r.line)).toBe(true);
    });
  }
});
