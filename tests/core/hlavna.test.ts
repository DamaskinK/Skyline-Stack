// Hlavna as in real life (S0006 40): old tracks between the middle strip and the bike lane (S0007 09: the disused tram ways of OSM), the pedestrian lane beyond it, no tram on the old tracks,
// and walkers never on a bike lane on any plot (the `walker-on-bikelane` audit, proven on a bad case).
import { describe, expect, it } from 'vitest';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { auditWalkers, geometryAudit, countGeo } from '../../js/core/geometry-audit.js';
import { clipRoutes, onBikeLane, planHlavna } from '../../js/core/hlavna.js';
import { pointLine } from '../../js/core/geometry2d.js';
import { cityById } from '../../js/levels.js';
import { landmarkRings } from '../../js/core/landmark-sites.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const kosice = cityById('kosice'), plots = kosice?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const planOf = (id: string): Plan => {
  const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
  return planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: landmarkRings('kosice', offsetOf(id)) });
};

describe('walkers never use a bike lane', () => {
  const lane = [{ p: [0, 0, 0, 100], w: 2 }];
  it('onBikeLane: on the paint, on its margin, beside it', () => {
    expect(onBikeLane(lane, 0.5, 50)).toBe(0);
    expect(onBikeLane(lane, 1.2, 50)).toBe(-1);
    expect(onBikeLane(lane, 1.2, 50, 0.3)).toBe(0);
  });
  it('clipRoutes: a route along a lane is dropped, one across it is cut in two, one beside it is kept', () => {
    expect(clipRoutes([[0.5, 5, 0.5, 80]], lane)).toEqual([]);
    const across = clipRoutes([[-30, 50, 30, 50]], lane, 10);
    expect(across.length).toBe(2);
    for (const q of across) for (let i = 0; i < q.length; i += 2) expect(onBikeLane(lane, q[i], q[i + 1], 0.8)).toBe(-1);
    const beside = clipRoutes([[8, 5, 8, 80]], lane);
    expect(beside.length).toBe(1); expect(beside[0].slice(0, 2)).toEqual([8, 5]); expect(beside[0].slice(-2)).toEqual([8, 80]);
  });
  it('audit bad case: a route over a lane is a finding, a route beside it is not', () => {
    const plan = planOf('cathedral');
    const bad = auditWalkers(plan, [[-20, 0, 20, 0]], [{ p: [0, -10, 0, 10], w: 2, cycleway: false }]);
    expect(bad.map((f) => f.cat)).toEqual(['walker-on-bikelane']);
    expect(auditWalkers(plan, [[4, -10, 4, 10]], [{ p: [0, -10, 0, 10], w: 2, cycleway: false }])).toEqual([]);
  });
  it.each(plots.map((p) => p.id))('%s: no walking route touches a bike lane, geometry audit 0', (id) => {
    const plan = planOf(id);
    expect(auditWalkers(plan)).toEqual([]);
    expect(plan.routes.walk.length, 'walkers still have routes').toBeGreaterThan(5);
    expect(countGeo(geometryAudit(plan, plan.site.landmarks.map((l) => l.r)))).toEqual({});
  });
});

describe('Hlavna cross-section (cathedral plot)', () => {
  const plan = planOf('cathedral');
  it('two old tracks, one on each side of the middle strip, no tram on them and no stop', () => {
    expect(plan.oldTracks.length).toBeGreaterThanOrEqual(2);
    expect(plan.tramLines).toEqual([]);
    expect(plan.tramBeds).toEqual([]);
    expect(plan.platforms).toEqual([]);
    expect(plan.poles).toEqual([]);
    expect(plan.hlavnaWalks.length).toBeGreaterThanOrEqual(2);
  });
  it('order from the middle: track, bike lane, pedestrian lane (the lane lies between the track and the walkers)', () => {
    let checked = 0;
    for (const t of plan.oldTracks) for (let i = 0; i < t.length; i += 10) {
      const x = t[i], z = t[i + 1];
      let li = -1, ld = Infinity; plan.bikeLanes.forEach((l, k) => { const d = pointLine(x, z, l.p); if (d < ld) { ld = d; li = k; } });
      expect(ld, `track point ${x},${z} runs beside a lane`).toBeLessThan(5); expect(ld, 'the setts (1.9 m) never touch the lane (2 m)').toBeGreaterThan(2.2);       // (OSM: 2.5 - 2.9 m, 4.8 m where the lane swings out)
      const lane = plan.bikeLanes[li].p;
      // where a pedestrian lane runs beside that bike lane, it lies on the far side: the lane lies between it and the track (S0007 09: the OSM tracks run on past the
      // pedestrian lanes, which follow the two lanes of Hlavna only where both run together)
      let near = false, far = false;
      for (const w of plan.hlavnaWalks) for (let j = 0; j < w.length; j += 2) {
        if (pointLine(w[j], w[j + 1], lane) > 4.2 || Math.hypot(w[j] - x, w[j + 1] - z) > 9) continue;
        near = true; if (Math.hypot(w[j] - x, w[j + 1] - z) > 5.5) far = true;       // 2.6 m + 3.6 m across the lane, measured along the cross line, is 6.2 m; on a bend a little less
      }
      if (!near) continue;
      expect(far, `a pedestrian lane lies beyond the bike lane at ${x},${z}`).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });
  it('tracks keep off houses, landmarks and carriageways; nothing is planted on them', () => {
    for (const t of plan.oldTracks) for (let i = 0; i < t.length; i += 2) {
      for (const r of plan.osm.roads) if (r.k === 'street' || r.k === 'main') expect(pointLine(t[i], t[i + 1], r.p)).toBeGreaterThan(r.w / 2 + 1.5);
      for (const tr of plan.trees) expect(Math.hypot(tr[0] - t[i], tr[1] - t[i + 1])).toBeGreaterThan(0.8);
    }
  });
  it('only where OpenStreetMap has Hlavna: the other plots have no old tracks', () => {
    for (const id of ['terasa', 'juzna', 'kulturpark', 'hlavna-south']) expect(planOf(id).oldTracks).toEqual([]);
    const none = planHlavna([{ k: 'path', w: 2, p: [0, 0, 0, 100], bike: 2 }, { k: 'path', w: 2, p: [30, 0, 30, 100], bike: 2 }], []);
    expect(none.tracks).toEqual([]);
  });
});
