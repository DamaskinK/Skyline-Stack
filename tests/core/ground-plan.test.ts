// Living ground (S0006 04): the seeded plan of lawn relief, grass clumps, wildflowers, shrubs, entrance beds, worn earth and leaf litter.
// Nothing grows on a path, road, track, house, car park, landmark hull or the construction site; the relief is zero wherever something stands.
import { describe, expect, it } from 'vitest';
import { GROUND, PAVED } from '../../js/config.js';
import { pavedField, planGround, vnoise } from '../../js/core/ground-plan.js';
import { boxRing, pointInRing, pointLine, ringRing } from '../../js/core/geometry2d.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { fitSiteOutline } from '../../js/core/site-outline.js';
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
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const planOf = (id: string) => { const osm = extract(id); return planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: landmarkRings('kosice', offsetOf(id)) }); };

describe('living ground', () => {
  it('value noise is deterministic and smooth', () => {
    expect(vnoise(3.3, 4.4, 1)).toBe(vnoise(3.3, 4.4, 1));
    expect(Math.abs(vnoise(3.3, 4.4) - vnoise(3.31, 4.4))).toBeLessThan(0.05);
  });
  it.each(plots.map((p) => p.id))('%s: planned twice gives the same ground, within the caps of the preset', (id) => {
    const plan = planOf(id), a = planGround(plan, GROUND.high), b = planGround(plan, GROUND.high);
    for (const k of ['clumps', 'flowers', 'shrubs', 'beds', 'leaves', 'dirt'] as const) expect(a[k]).toEqual(b[k]);
    expect(a.clumps.length).toBeLessThanOrEqual(GROUND.high.maxClump);
    expect(a.flowers.length).toBeLessThanOrEqual(GROUND.high.maxFlower);
    expect(a.shrubs.length).toBeLessThanOrEqual(GROUND.high.maxShrub);
    expect(a.beds.length).toBeLessThanOrEqual(GROUND.high.beds);
    const low = planGround(plan, GROUND.low);
    expect(low.clumps.length).toBeLessThanOrEqual(GROUND.low.maxClump);
    expect(low.clumps.length).toBeLessThanOrEqual(a.clumps.length);
  });
  it.each(plots.map((p) => p.id))('%s: nothing grows on a path, road, track, house, car park, landmark or the site, and the relief is flat there', (id) => {
    const plan = planOf(id), g = planGround(plan, GROUND.high), site = plan.site, so = fitSiteOutline(plan), siteRing = boxRing((so.x0 + so.x1) / 2, (so.z0 + so.z1) / 2, (so.x1 - so.x0) / 2, (so.z1 - so.z0) / 2, 0);
    const bad: string[] = [];
    const check = (name: string, x: number, z: number, r: number): void => {
      for (const s of [...site.carriage, ...site.bikes, ...site.tram, ...site.foot]) if (pointLine(x, z, s.p) < s.w / 2 + r - 0.01) { bad.push(`${name} on a strip at ${x.toFixed(1)},${z.toFixed(1)}`); return; }
      for (const b of site.buildings) if (pointInRing(b.r, x, z)) { bad.push(`${name} in a house`); return; }
      for (const b of site.landmarks) if (pointInRing(b.r, x, z)) { bad.push(`${name} in a landmark`); return; }
      for (const p of plan.osm.parking || []) if (pointInRing(p.p, x, z)) { bad.push(`${name} on a car park`); return; }
      if (pointInRing(siteRing, x, z)) { bad.push(`${name} in the site`); return; }
      if (!plan.osm.parks.some((p) => pointInRing(p.p, x, z))) bad.push(`${name} off the lawn at ${x.toFixed(1)},${z.toFixed(1)}`);
    };
    for (const [x, z] of g.clumps) check('clump', x, z, 0.5);
    for (const [x, z] of g.flowers) check('flower', x, z, 0.3);
    for (const [x, z] of g.shrubs) check('shrub', x, z, 0.3);
    for (const [x, z] of g.leaves) check('leaves', x, z, 0);
    expect(bad).toEqual([]);
    // relief: never above the preset height, zero on every strip and under every placed object
    let top = 0;
    for (let x = -120; x <= 120; x += 3) for (let z = -120; z <= 120; z += 3) top = Math.max(top, g.lawn.height(x, z));
    expect(top).toBeLessThanOrEqual(GROUND.high.relief + 1e-9);
    for (const o of plan.placed) expect(g.lawn.height(o.x, o.z)).toBe(0);
    for (const s of [...site.carriage, ...site.foot, ...site.bikes, ...site.tram]) for (let i = 0; i + 1 < s.p.length; i += 2) expect(g.lawn.height(s.p[i], s.p[i + 1])).toBe(0);
  });
  it('keeps clear of a landmark hull that is added to the plan', () => {
    const osm = extract('kulturpark'), hull = boxRing(0, 70, 25, 25, 0), plan = planNearRing(osm, { landmarks: [hull] }), g = planGround(plan, GROUND.high);
    for (const list of [g.clumps, g.flowers, g.shrubs, g.leaves, g.dirt]) for (const [x, z] of list) expect(ringRing(boxRing(x, z, 0.05, 0.05, 0), hull)).toBeGreaterThan(0);
    for (let x = -26; x <= 26; x += 2) for (let z = 45; z <= 95; z += 2) expect(g.lawn.height(x, z)).toBe(0);
  });
  it('gives the preset its density: Low drops most clumps, High has more of everything', () => {
    const plan = planOf('juzna'), hi = planGround(plan, GROUND.high), lo = planGround(plan, GROUND.low);
    expect(hi.clumps.length).toBeGreaterThan(300);
    expect(lo.clumps.length).toBeLessThan(hi.clumps.length / 3);
  });
});

// S0006 21: squares and pedestrian zones are paved edge to edge (no earth tint, no worn dirt): the mask of paved ground
describe('paved ground', () => {
  const at = (m: Uint8Array, half: number, x: number, z: number): number => { const n = PAVED.size, i = Math.floor((x + half) / (2 * half) * n), j = Math.floor((z + half) / (2 * half) * n); return m[j * n + i]; };
  it.each(plots.map((p) => p.id))('%s: the slab under the tower and every footway are paved, a point far from all of them is earth, deterministic', (id) => {
    const plan = planOf(id), m = pavedField(plan), half = plan.osm.half;
    expect(m.length).toBe(PAVED.size * PAVED.size);
    expect(pavedField(plan)).toEqual(m);
    expect(at(m, half, 0, 0)).toBe(255);
    const walk = (plan.source?.roads ?? []).find((r) => (r.k === 'walk' || r.k === 'path') && Math.abs(r.p[0]) < half - 10 && Math.abs(r.p[1]) < half - 10);
    if (walk) expect(at(m, half, walk.p[0], walk.p[1])).toBe(255);
  });
  it('the cathedral square is paved where the brown earth showed through (the square between the footways)', () => {
    const plan = planOf('cathedral'), m = pavedField(plan), half = plan.osm.half;
    for (const [x, z] of [[-22, 6], [-24, -10], [25, 12], [0, 20]]) expect(at(m, half, x, z), `${x},${z}`).toBeGreaterThan(200);
  });
});
