// S0006 21: lane pieces that follow each other are one route (a cyclist rides on instead of leaving at the end of a piece and coming in again at the start);
// no route and no walking route runs through a house or a landmark hull.
import { describe, expect, it } from 'vitest';
import { chainRoutes, planNearRing, towerCircles } from '../../js/core/placement.js';
import { boxRing, lineLength, pointInRing, ringBox } from '../../js/core/geometry2d.js';
import { landmarkRings } from '../../js/core/landmark-sites.js';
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
const lane = (p: number[]) => ({ p, w: 1.5, cycleway: false });
const wall = (x: number, z: number, r: number) => { const ring = boxRing(x, z, r, r, 0); return { r: ring, box: ringBox(ring) }; };

describe('chained bike routes', () => {
  const a = [0, 0, 20, 0], b = [24, 0, 50, 0];
  it('joins a piece to the next one over a short gap, in the direction of riding', () => {
    const r = chainRoutes({ bikeLanes: [lane(a), lane(b)], bikeRoutes: [{ p: a, len: 20, d: 0 }] }, []);
    expect(r).toHaveLength(1); expect(r[0].p).toEqual([...a, ...b]); expect(r[0].len).toBeCloseTo(50, 5); expect(r[0].loop).toBeUndefined();
  });
  it('does not join over a house or landmark, a gap longer than the reach, or a turn sharper than 50 degrees', () => {
    expect(chainRoutes({ bikeLanes: [lane(a), lane(b)], bikeRoutes: [{ p: a, len: 20, d: 0 }] }, [wall(22, 0, 1)])).toHaveLength(1);
    expect(chainRoutes({ bikeLanes: [lane(a), lane(b)], bikeRoutes: [{ p: a, len: 20, d: 0 }] }, [wall(22, 0, 1)])[0].p).toEqual(a);
    expect(chainRoutes({ bikeLanes: [lane(a), lane([40, 0, 60, 0])], bikeRoutes: [{ p: a, len: 20, d: 0 }] }, [])[0].p).toEqual(a);
    const back = [24, 0, 4, 0];       // the next piece runs the other way
    expect(chainRoutes({ bikeLanes: [lane(a), lane(back)], bikeRoutes: [{ p: a, len: 20, d: 0 }] }, [])[0].p).toEqual(a);
  });
  it('closes a loop when the chain comes back to its own start', () => {
    const arc = (from: number, to: number): number[] => { const o: number[] = []; for (let d = from; d <= to; d += 10) o.push(30 * Math.cos(d * Math.PI / 180), 30 * Math.sin(d * Math.PI / 180)); return o; };
    const half1 = arc(180, 360), half2 = arc(365, 535);
    const r = chainRoutes({ bikeLanes: [lane(half1), lane(half2)], bikeRoutes: [{ p: half1, len: 90, d: 0 }] }, []);
    expect(r).toHaveLength(1); expect(r[0].loop).toBe(true); expect(r[0].p.slice(-2)).toEqual(half1.slice(0, 2));
  });
  it('a chain without a piece planned as a route is not a route', () => {
    expect(chainRoutes({ bikeLanes: [lane(a), lane(b)], bikeRoutes: [] }, [])).toEqual([]);
  });
  it.each(plots.map((p) => p.id))('%s: no bike route or walking route runs through a house or a landmark hull', (id) => {
    const plan = planOf(id), walls = [...plan.site.buildings, ...plan.site.landmarks];
    const inside = (p: number[]): number => {
      let n = 0;
      for (let i = 0; i + 3 < p.length; i += 2) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(l)); for (let s = 0; s <= k; s++) { const x = p[i] + (p[i + 2] - p[i]) * s / k, z = p[i + 1] + (p[i + 3] - p[i + 1]) * s / k; if (walls.some((w) => x > w.box[0] && x < w.box[2] && z > w.box[1] && z < w.box[3] && pointInRing(w.r, x, z))) n++; } }
      return n;
    };
    for (const r of plan.bikeRoutes) expect(inside(r.p), 'bike route').toBe(0);
    for (const r of plan.routes.walk) expect(inside(r), 'walking route').toBe(0);
    // S0007 02: bike lanes only where OSM has them (Kulturpark's extract has no cycleway and no tagged bike lane)
    if (plan.osm.roads.some((r) => r.bike === 2 && lineLength(r.p) > 20)) expect(plan.bikeRoutes.length).toBeGreaterThan(0);
  });
});
