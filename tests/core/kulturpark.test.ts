// Kulturpark in the game (S0006 10): the hulls of the four buildings and the court, the plot pad clear of them, the plan keeping its own trees, benches and furniture out of the park
// (the model carries them) and the grass out of the hulls.
import { describe, expect, it } from 'vitest';
import { cityById } from '../../js/levels.js';
import { KOSICE_LANDMARKS, KULTURPARK_OUTLINE, landmarkRings, modelParkRings } from '../../js/core/landmark-sites.js';
import { boxRing, pointInRing, ringRing } from '../../js/core/geometry2d.js';
import { MODEL_OWNED, auditObjects, planNearRing, towerCircles } from '../../js/core/placement.js';
import { geometryAudit, countGeo } from '../../js/core/geometry-audit.js';
import { planGround } from '../../js/core/ground-plan.js';
import { GROUND } from '../../js/config.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const city = cityById('kosice')!, plots = city.district!.plots, park = plots.find((p) => p.id === 'kulturpark')!;
const offsetOf = (id: string): { x: number; z: number } => {
  const c = city.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)!.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const off = offsetOf('kulturpark');
const NAMES = ['kulturpark-charlie', 'kulturpark-delta', 'kulturpark-november', 'kulturpark-uniform', 'kulturpark-court'];
const ringOf = (n: string): number[] => landmarkRings('kosice', off)[Object.keys(KOSICE_LANDMARKS).indexOf(n)];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const planOf = (modelParks = true) => {
  const osm = extract('kulturpark');
  return planNearRing(osm, { towers: towerCircles(city.site, plots, 'kulturpark', osm.half), landmarks: landmarkRings('kosice', off), modelParks: modelParks ? modelParkRings('kosice', off) : [] });
};

describe('Kulturpark hulls', () => {
  it('has the barracks, the two halls, the pavilion and the court as plain data, all in the near ring of the plot', () => {
    expect(park.id).toBe('kulturpark');
    for (const n of NAMES) {
      const r = ringOf(n); expect(r, n).toBeTruthy(); let inside = false;
      for (let i = 0; i < r.length; i += 2) if (Math.abs(r[i]) < 250 && Math.abs(r[i + 1]) < 250) inside = true;
      expect(inside, n).toBe(true);
    }
  });
  it('keeps the tower itself (4 m square) clear of every hull; the Uniform pavilion stands about 9 m east of it, inside the 14 m plaza slab', () => {
    const tower = boxRing(0, 0, 2.5, 2.5, 0);
    for (const n of NAMES) expect(ringRing(tower, ringOf(n)), n).toBeGreaterThan(5);
    expect(ringRing(boxRing(0, 0, 26, 26, 0), ringOf('kulturpark-charlie'))).toBeGreaterThan(0);
  });
  it('lies inside the park outline of the plot', () => {
    const outline = modelParkRings('kosice', off)[0];
    expect(outline.length).toBe(KULTURPARK_OUTLINE.length);
    for (const n of NAMES) { const r = ringOf(n); for (let i = 0; i < r.length; i += 2) expect(pointInRing(outline, r[i], r[i + 1]), n).toBe(true); }
  });
  it('is also in the hulls of the neighbour plots at their offsets (Business centre reaches the north end)', () => {
    const r = landmarkRings('kosice', offsetOf('hlavna-south'))[Object.keys(KOSICE_LANDMARKS).indexOf('kulturpark-charlie')];
    expect(r[1]).toBeGreaterThan(200);
  });
});

describe('nothing procedural inside the park', () => {
  const outline = modelParkRings('kosice', off)[0];
  const plan = planOf();
  it('places no tree, hedge, bed, bush, bench or furniture inside the outline, and no house or tree on a hull', () => {
    for (const o of plan.placed) if (MODEL_OWNED.has(o.kind)) expect(pointInRing(outline, o.x, o.z), `${o.kind} at ${o.x.toFixed(0)},${o.z.toFixed(0)}`).toBe(false);
    expect(plan.trees.filter((t) => pointInRing(outline, t[0], t[1])).length).toBe(0);
    expect(plan.benches.filter((b) => pointInRing(outline, b[0], b[2])).length).toBe(0);
    for (const n of NAMES) { const h = ringOf(n); for (const t of plan.trees) expect(pointInRing(h, t[0], t[1])).toBe(false); }
    expect(plan.site.landmarks.length).toBeGreaterThanOrEqual(NAMES.length);
  });
  it('still plans trees and benches in the same park when the model owns none (so the rule is what removed them)', () => {
    const bare = planOf(false), n = (p: typeof plan) => p.trees.filter((t) => pointInRing(outline, t[0], t[1])).length + p.benches.filter((b) => pointInRing(outline, b[0], b[2])).length;
    expect(n(bare)).toBeGreaterThan(0); expect(n(plan)).toBe(0);
  });
  it('audits clean: objects, geometry, and no grass inside the hulls', () => {
    expect(auditObjects(plan.site, plan.placed).length).toBe(0);
    expect(countGeo(geometryAudit(plan, landmarkRings('kosice', off)))).toEqual({});
    const g = planGround(plan, GROUND.high);
    for (const n of NAMES) { const h = ringOf(n); for (const c of g.clumps) expect(pointInRing(h, c[0], c[1]), n).toBe(false); }
  });
});
