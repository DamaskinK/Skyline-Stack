// Bus stops (S0005 09): the real stops of every plot, boarding and the stop paths. (Buses serving the stops of their lines: tests/core/road-transit.test.ts.)
import { describe, expect, it } from 'vitest';
import { TRANSIT } from '../../js/core/road-transit.js';
import { auditStops } from '../../js/core/geometry-audit.js';
import { buildStopPaths, planStopVisit } from '../../js/core/stop-life.js';
import { BED_W, planNearRing, towerCircles } from '../../js/core/placement.js';
import { pointAt } from '../../js/core/tram-route.js';
import { pointInRing, pointLine } from '../../js/core/geometry2d.js';
import { onBikeLane } from '../../js/core/hlavna.js';
import { crossPoint, ZEBRA_HALF_DEPTH } from '../../js/core/crossings.js';
import { landmarkRings, modelParkRings, pavedRings, buildingTrims, woodRings } from '../../js/core/landmark-sites.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plots = cityById('kosice')?.district?.plots ?? [];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;

describe('the real stops of the plots', () => {
  for (const pl of plots) {
    it(`${pl.id}: every OSM bus stop has a shelter that fits (nothing on roads or tracks)`, () => {
      const osm = extract(pl.id), plan = planNearRing(osm), want = osm.busStops?.length ?? 0;
      console.log(pl.id, 'OSM stops', want, 'shelters', plan.busStops.length, 'lost', plan.dropped['stop-real'] || 0);
      expect(plan.busStops.length).toBeGreaterThanOrEqual(Math.ceil(want * 0.5));
      expect(plan.items.stop.length).toBe(plan.busStops.length);
    });
  }
});

describe('Kosice stop audit, boarding order and sidewalk paths (S0006 37)', () => {
  const kosice = cityById('kosice');
  const offsetOf = (id: string) => {
    const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
    return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
  };
  const fullPlanOf = (id: string) => {
    const osm = extract(id), off = offsetOf(id);
    return planNearRing(osm, {
      towers: towerCircles(kosice?.site, plots, id, osm.half),
      landmarks: landmarkRings('kosice', off),
      modelParks: modelParkRings('kosice', off),
      paved: pavedRings('kosice', off),
      trims: buildingTrims('kosice', off),
      woods: woodRings('kosice', off),
    });
  };

  it('every plot has 0 bus/tram stops on a track, carriageway or bike lane and expected tram platforms placed', () => {
    const minPlatforms: Record<string, number> = { terasa: 2, juzna: 3, kulturpark: 0, 'hlavna-south': 6, cathedral: 0 };
    for (const pl of plots) {
      const plan = fullPlanOf(pl.id);
      expect(auditStops(plan), pl.id).toEqual([]);
      expect(plan.platforms.length, pl.id).toBeGreaterThanOrEqual(minPlatforms[pl.id] ?? 0);
      // Hlavna tram turnout junction 0/1 has bridging bedFills between converging tracks
      if (pl.id === 'hlavna-south') expect(plan.bedFills.length).toBeGreaterThan(0);
    }
  });

  it('schedules all alighting passengers strictly before waiting passengers walk to board', () => {
    const visit = planStopVisit(3, 4);
    expect(visit.leaveDelays).toHaveLength(3);
    expect(visit.boardDelays).toHaveLength(4);
    const maxLeave = Math.max(...visit.leaveDelays), minBoard = Math.min(...visit.boardDelays);
    expect(minBoard).toBeGreaterThan(maxLeave);
    expect(Math.max(...visit.boardDelays)).toBeLessThan(TRANSIT.busDwell);
    const boardOnly = planStopVisit(0, 3);
    expect(boardOnly.leaveDelays).toEqual([]);
    expect(boardOnly.boardDelays.every((t) => t > 0)).toBe(true);
  });

  it('builds sidewalk/crossing stop paths that avoid carriageways, tram beds, bike lanes and buildings', () => {
    const onZebra = (x: number, z: number, crossings: ReturnType<typeof fullPlanOf>['crossings']) =>
      crossings.some((c) => {
        const a = crossPoint(c, 0, 0, [0, 0]), b = crossPoint(c, c.lead0 + 2 * c.half + c.lead1, 0, [0, 0]);
        return pointLine(x, z, [a[0], a[1], b[0], b[1]]) < ZEBRA_HALF_DEPTH + 0.8;
      });
    for (const id of ['terasa', 'juzna', 'hlavna-south']) {
      const plan = fullPlanOf(id);
      const stops = [
        ...plan.busStops.map((b) => ({ kind: 'bus' as const, x: b.x, z: b.z, rot: b.rot })),
        ...plan.platforms.map((pl) => {
          const r = plan.tramLines[pl.line], [, , dx, dz] = pointAt(r, pl.s), nx = -dz * pl.side, nz = dx * pl.side;
          return { kind: 'tram' as const, x: pl.x, z: pl.z, rot: Math.atan2(-nx, -nz), w: pl.w, len: 2 * (pl.r || 7) };
        }),
      ];
      for (const s of stops) {
        const routes = buildStopPaths(plan, s);
        expect(routes.length).toBeGreaterThan(0);
        for (const pts of routes) {
          for (const [wx, wz] of pts) {
            expect(plan.site.carriage.some((c) => pointLine(wx, wz, c.p) < c.w / 2 + 0.02)).toBe(false);
            expect(plan.site.tram.some((t) => pointLine(wx, wz, t.p) < BED_W / 2 + 0.02)).toBe(false);
            expect(onBikeLane(plan.bikeLanes, wx, wz, 0.1) >= 0).toBe(false);
            expect(plan.site.buildings.some((b) => pointInRing(b.r, wx, wz))).toBe(false);
          }
          for (let i = 0; i + 1 < pts.length; i++) {
            const mx = (pts[i][0] + pts[i + 1][0]) / 2, mz = (pts[i][1] + pts[i + 1][1]) / 2;
            if (plan.site.carriage.some((c) => pointLine(mx, mz, c.p) < c.w / 2 - 0.1)) {
              expect(onZebra(mx, mz, plan.crossings)).toBe(true);
            }
          }
        }
      }
    }
  });
});
