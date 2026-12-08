// S0006 02: the construction site of every Kosice plot stands on free ground (js/core/site-outline.ts).
import { describe, expect, it } from 'vitest';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { fitSiteOutline, onTheLot, outlineRing, siteClearance, SITE_PAD, SITE_MAX } from '../../js/core/site-outline.js';
import { ringLine, ringRing, pointInRing } from '../../js/core/geometry2d.js';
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

describe('the planned construction site', () => {
  it('has five plots to fit', () => { expect(plots.length).toBe(5); });
  it.each(plots.map((p) => p.id))('%s: the outline holds the tower pad and touches no road, track, footway, bike lane, car park, house, water or landmark', (id) => {
    const plan = planOf(id), o = fitSiteOutline(plan), ring = outlineRing(plan.osm && o);
    expect(o.x0).toBeLessThanOrEqual(SITE_PAD[0] + 5); expect(o.x1).toBeGreaterThanOrEqual(SITE_PAD[2] - 5);   // at most the pad shrunk by a few metres
    expect(o.x0).toBeGreaterThanOrEqual(-SITE_MAX); expect(o.x1).toBeLessThanOrEqual(SITE_MAX); expect(o.z0).toBeGreaterThanOrEqual(-SITE_MAX); expect(o.z1).toBeLessThanOrEqual(SITE_MAX);
    expect(pointInRing(ring, 0, 0)).toBe(true);
    expect(siteClearance(plan, o.x0, o.z0, o.x1, o.z1)).toBeGreaterThanOrEqual(0);
    // measured again from scratch, polygon against polygon
    const s = plan.site;
    for (const t of [...s.carriage, ...s.foot, ...s.bikes, ...s.tram]) expect(ringLine(ring, t.p), `strip ${t.id}`).toBeGreaterThan(t.w / 2);
    for (const q of [...s.buildings, ...s.basins, ...s.river, ...s.landmarks]) expect(ringRing(ring, q.r)).toBeGreaterThan(0);
    for (const g of plan.osm.parking || []) if (!onTheLot(g.p)) expect(ringRing(ring, g.p)).toBeGreaterThan(0);   // the lot the tower stands on is taken over by the site
    for (const q of plan.placed) if (q.kind === 'carLot' || q.kind === 'carStreet') expect(ringRing(ring, q.ring), `${q.kind} at ${q.x},${q.z}`).toBeGreaterThan(0);
    expect(Math.hypot(o.x1 - o.x0, 1)).toBeGreaterThan(10); expect(o.z1 - o.z0).toBeGreaterThan(10);
  });
  it.each(plots.map((p) => p.id))('%s: the gate is on the outline, six metres wide inside its side, and the fit is deterministic', (id) => {
    const plan = planOf(id), o = fitSiteOutline(plan), again = fitSiteOutline(plan), g = o.gate;
    expect(again).toEqual(o);
    const on = g.nx ? Math.abs(g.at[0] - (g.nx > 0 ? o.x1 : o.x0)) < 1e-6 && g.at[1] - 3 >= o.z0 && g.at[1] + 3 <= o.z1 : Math.abs(g.at[1] - (g.nz > 0 ? o.z1 : o.z0)) < 1e-6 && g.at[0] - 3 >= o.x0 && g.at[0] + 3 <= o.x1;
    expect(on, JSON.stringify(g)).toBe(true);
  });
});
