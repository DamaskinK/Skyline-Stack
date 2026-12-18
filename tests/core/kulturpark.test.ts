// Kulturpark in the game (S0006 10): the hulls of the four buildings and the court, the plot pad clear of them, the plan keeping its own trees, benches and furniture out of the park
// (the model carries them) and the grass out of the hulls.
import { describe, expect, it } from 'vitest';
import { cityById } from '../../js/levels.js';
import { KOSICE_LANDMARKS, KULTURPARK_MODEL_PARK, KULTURPARK_CANOPY, landmarkRings, modelParkRings, pavedRings, buildingTrims, buildingRoofs, woodRings } from '../../js/core/landmark-sites.js';
import { wingsFromBoxes } from '../../js/core/roof-wings.js';
import { fitSiteOutline, outlineRing } from '../../js/core/site-outline.js';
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
const NAMES = ['kulturpark-charlie', 'kulturpark-delta', 'kulturpark-november', 'kulturpark-uniform', 'kulturpark-court', 'kulturpark-hall', 'kulturpark-litpark'];
const ringOf = (n: string): number[] => landmarkRings('kosice', off)[Object.keys(KOSICE_LANDMARKS).indexOf(n)];
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const planOf = (modelParks = true) => {
  const osm = extract('kulturpark');
  return planNearRing(osm, { towers: towerCircles(city.site, plots, 'kulturpark', osm.half), landmarks: landmarkRings('kosice', off), modelParks: modelParks ? modelParkRings('kosice', off) : [], paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off) });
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
    expect(outline.length).toBe(KULTURPARK_MODEL_PARK.length);
    for (const n of NAMES.filter((k) => k !== 'kulturpark-litpark')) { const r = ringOf(n); for (let i = 0; i < r.length; i += 2) expect(pointInRing(outline, r[i], r[i + 1]), n).toBe(true); }       // LitPark stands on the edge of the outline (the street fence line)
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
    const woods = woodRings('kosice', off), inWoods = (x: number, z: number): boolean => woods.some((w) => pointInRing(w, x, z));       // S0006 44: trees only, in the wooded part
    for (const o of plan.placed) if (MODEL_OWNED.has(o.kind)) expect(pointInRing(outline, o.x, o.z) && !(o.kind === 'tree' && inWoods(o.x, o.z)), `${o.kind} at ${o.x.toFixed(0)},${o.z.toFixed(0)}`).toBe(false);
    expect(plan.trees.filter((t) => pointInRing(outline, t[0], t[1]) && !inWoods(t[0], t[1])).length).toBe(0);
    expect(plan.trees.filter((t) => inWoods(t[0], t[1])).length).toBeGreaterThan(150);
    expect(plan.benches.filter((b) => pointInRing(outline, b[0], b[2])).length).toBe(0);
    for (const n of NAMES) { const h = ringOf(n); for (const t of plan.trees) expect(pointInRing(h, t[0], t[1])).toBe(false); }
    expect(plan.site.landmarks.length).toBeGreaterThanOrEqual(NAMES.length);
  });
  it('still plans trees and benches in the same park when the model owns none (so the rule is what removed them)', () => {
    const woods = woodRings('kosice', off), bare = planOf(false), n = (p: typeof plan) => p.trees.filter((t) => pointInRing(outline, t[0], t[1]) && !woods.some((w) => pointInRing(w, t[0], t[1]))).length + p.benches.filter((b) => pointInRing(outline, b[0], b[2])).length;
    expect(n(bare)).toBeGreaterThan(0); expect(n(plan)).toBe(0);
  });
  it('audits clean: objects, geometry, and no grass inside the hulls', () => {
    expect(auditObjects(plan.site, plan.placed).length).toBe(0);
    expect(countGeo(geometryAudit(plan, landmarkRings('kosice', off)))).toEqual({});
    const g = planGround(plan, GROUND.high);
    for (const n of NAMES) { const h = ringOf(n); for (const c of g.clumps) expect(pointInRing(h, c[0], c[1]), n).toBe(false); }
  });
});

// S0006 44: the rebuilt park: halls on their footprints, the paved squares, the tie canopy, and the site on the lawn east of the barracks block
describe('Kulturpark rebuilt from the satellite (S0006 44)', () => {
  const plan = planOf(), osm = extract('kulturpark');
  it('keeps the main barracks block, trimmed of the hall strip, and drops the OSM LitPark under its model', () => {
    const area = (p: number[]): number => Math.abs(polyAreaOf(p));
    const block = plan.osm.buildings.filter((b) => b.p.length >= 6 && (b as { m?: string }).m === 'barracks' && area(b.p) > 2000 - 1);
    const hall = ringOf('kulturpark-hall');
    for (const b of plan.site.buildings) expect(ringRing(b.r, hall), `building ${b.i} touches the hall`).toBeGreaterThan(0.3);
    const lit = ringOf('kulturpark-litpark');
    expect(plan.site.buildings.some((b) => ringRing(b.r, lit) === 0)).toBe(false);
    expect(block.length).toBeGreaterThan(0);
    expect(osm.buildings.some((b) => Math.abs(polyAreaOf(b.p)) > 2500)).toBe(true);
    expect(plan.osm.buildings.some((b) => Math.abs(polyAreaOf(b.p)) > 2500)).toBe(false);          // the 2 836 m2 way lost the hall strip
  });
  it('has two paved squares inside the park outline of the model, with no grass on them', () => {
    const paved = pavedRings('kosice', off); expect(paved.length).toBe(2); expect(plan.site.paved?.length).toBe(2);
    const g = planGround(plan, GROUND.high);
    for (const r of paved) for (const c of g.clumps) expect(pointInRing(r, c[0], c[1])).toBe(false);
  });
  it('puts the tower site on free lawn: 600 m2 or more, clear of the squares and the canopy', () => {
    const o = fitSiteOutline(plan), ring = outlineRing(o);
    expect(o.area).toBeGreaterThanOrEqual(600);
    for (const r of plan.site.paved ?? []) expect(ringRing(ring, r.r)).toBeGreaterThan(5);
    const c = { x: KULTURPARK_CANOPY.x - off.x, z: KULTURPARK_CANOPY.z - off.z };
    expect(Math.hypot(c.x, c.z)).toBeGreaterThan(60); expect(Math.hypot(c.x, c.z)).toBeLessThan(110);       // far enough to stand beside the canopy, near enough to see it from camera 0
  });
  it('audits clean: no object on the squares, nothing over the roads', () => {
    expect(auditObjects(plan.site, plan.placed).length).toBe(0);
    expect(countGeo(geometryAudit(plan, landmarkRings('kosice', off)))).toEqual({});
  });
  it('matches the Kulturpark roof overrides (ARCUS, THE GREAT, Alfa, East Hall) with disjoint wings', () => {
    const roofs = buildingRoofs('kosice', off);
    expect(roofs.length).toBe(4);
    for (const r of roofs) {
      const hit = osm.buildings.filter((b) => pointInRing(b.p, r.at[0], r.at[1]));
      expect(hit.length, `override at (${r.at[0].toFixed(1)}, ${r.at[1].toFixed(1)})`).toBe(1);
      if (r.wings) {
        const w = wingsFromBoxes(hit[0].p, r.wings.boxes, r.wings.anchor, r.wings.axis);
        expect(w.length).toBe(r.wings.boxes.length);
        for (let i = 0; i < r.wings.boxes.length; i++) for (let j = i + 1; j < r.wings.boxes.length; j++) {
          const [a0, a1, b0, b1] = r.wings.boxes[i], [c0, c1, d0, d1] = r.wings.boxes[j];
          expect(Math.min(a1, c1) - Math.max(a0, c0) > 1e-6 && Math.min(b1, d1) - Math.max(b0, d0) > 1e-6).toBe(false);
        }
      }
    }
    expect(roofs.filter((r) => plan.site.buildings.some((b) => pointInRing(b.r, r.at[0], r.at[1]))).length).toBe(3);
  });
});

// S0006 50: parked rows (Kukucinova, Vojvodska, east car park), street trees along Rastislavova and Vojvodska, varied wood crowns, no bogus pool west of the court
describe('Kulturpark street edges, trees, parking and pool fix (S0006 50)', () => {
  const plan = planOf(), osm = extract('kulturpark');
  const cityP = (cx: number, cz: number): [number, number] => [cx - off.x, cz - off.z];
  it('has no basin inside the paved squares west of the court', () => {
    const paved = pavedRings('kosice', off);
    for (const b of plan.site.basins) {
      const n = b.r.length / 2; let bx = 0, bz = 0;
      for (let i = 0; i < b.r.length; i += 2) { bx += b.r[i] / n; bz += b.r[i + 1] / n; }
      expect(paved.some((r) => pointInRing(r, bx, bz))).toBe(false);
    }
  });
  it('places parked rows along Kukucinova, Vojvodska and the east car park with clean audit', () => {
    const near = (cx: number, cz: number, rad: number) => {
      const [px, pz] = cityP(cx, cz);
      return plan.cars.filter(([x, , z]) => Math.hypot(x - px, z - pz) < rad).length;
    };
    expect(near(-152, 722, 55)).toBeGreaterThanOrEqual(15);   // Kukucinova south side
    expect(near(56, 807, 75)).toBeGreaterThanOrEqual(15);     // Vojvodska edge strip
    expect(near(122, 818, 50)).toBeGreaterThanOrEqual(30);    // east car park
    expect(auditObjects(plan.site, plan.placed).length).toBe(0);
    expect(countGeo(geometryAudit(plan, landmarkRings('kosice', off)))).toEqual({});
  });
  it('places street trees along Rastislavova and Vojvodska and mixes wood crown sizes and variants', () => {
    const woods = woodRings('kosice', off);
    const woodTrees = plan.trees.filter((t) => woods.some((w) => pointInRing(w, t[0], t[1])));
    expect(new Set(woodTrees.map((t) => t[3])).size).toBe(3);
    const scales = woodTrees.map((t) => t[2]);
    expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThan(0.8);
    // street trees along Rastislavova and Vojvodska
    const [rx, rz] = cityP(-215, 810), [vx, vz] = cityP(52, 800);
    expect(plan.trees.filter((t) => Math.hypot(t[0] - rx, t[1] - rz) < 40).length).toBeGreaterThanOrEqual(4);
    expect(plan.trees.filter((t) => Math.hypot(t[0] - vx, t[1] - vz) < 45).length).toBeGreaterThanOrEqual(4);
    expect(osm.roads.some((r) => /Rastislavova/i.test(r.n || ''))).toBe(true);
  });
});
const polyAreaOf = (p: number[]): number => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; };
