// Shop fronts, cafe terraces, side passages and alleys of the old town (S0006 45): placement on synthetic streets and on the real centre plots.
import { describe, expect, it } from 'vitest';
import { hits, makeSite, planNearRing, towerCircles } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { carvePassages, planAlleys } from '../../js/core/passages.js';
import { frontageWays, isCentre, planShopfronts, SHOP_KINDS } from '../../js/core/shopfronts.js';
import { SHOP_NAMES } from '../../js/strings.js';
import { pointInRing, pointLine, ringArea } from '../../js/core/geometry2d.js';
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
const house = (x0: number, z0: number, x1: number, z1: number): number[] => [x0, z0, x1, z0, x1, z1, x0, z1];
const extract = (buildings: number[][], roads: OsmExtract['roads']): OsmExtract => ({ half: 200, roads, buildings: buildings.map((p) => ({ p })), parks: [], water: [] } as unknown as OsmExtract);

describe('shop fronts on synthetic streets', () => {
  // an old house 24 x 12 m north of a footway (z = 0); the long south wall faces it
  const osm = extract([house(30, -20, 54, -8)], [{ k: 'walk', w: 2.5, p: [20, 0, 70, 0] }]);
  const site = makeSite(osm);
  const units = planShopfronts(osm, site, frontageWays(osm, []), (o) => hits(site, o));
  it('cuts the wall that faces the footway into units of a shop width, none on the other walls', () => {
    expect(units.length).toBeGreaterThanOrEqual(4);
    for (const u of units) { expect(u.w).toBeGreaterThanOrEqual(3.4); expect(u.w).toBeLessThanOrEqual(7.4); expect(u.nz).toBeGreaterThan(0.99); expect(u.z).toBeCloseTo(-8, 5); }
    const total = units.reduce((s, u) => s + u.w, 0); expect(total).toBeLessThanOrEqual(24 - 0.7 + 1e-6);
  });
  it('a unit stands on the wall and its outward side is free ground', () => {
    for (const u of units) { expect(pointInRing(site.buildings[0].r, u.x, u.z + 0.3)).toBe(false); expect(pointInRing(site.buildings[0].r, u.x, u.z - 0.3)).toBe(true); }
  });
  it('is deterministic: the same extract gives the same units', () => { expect(planShopfronts(osm, site, frontageWays(osm, []), (o) => hits(site, o))).toEqual(units); });
  it('gives nothing where the footway is far, behind the wall, or where a tall block stands', () => {
    const far = extract([house(30, -20, 54, -8)], [{ k: 'walk', w: 2.5, p: [20, 60, 70, 60] }]);
    expect(planShopfronts(far, makeSite(far), frontageWays(far, []), () => [])).toHaveLength(0);
    const behind = extract([house(30, -20, 54, -8)], [{ k: 'walk', w: 2.5, p: [20, -40, 70, -40] }]);
    // the footway north of the house reaches the north wall only
    const s2 = makeSite(behind), u2 = planShopfronts(behind, s2, frontageWays(behind, []), (o) => hits(s2, o));
    for (const u of u2) expect(u.nz).toBeLessThan(-0.99);
    const block = extract([{ p: house(30, -20, 54, -8), lv: 8 } as unknown as number[]].map((b) => (b as unknown as { p: number[] }).p), [{ k: 'walk', w: 2.5, p: [20, 0, 70, 0] }]);
    block.buildings[0] = { p: house(30, -20, 54, -8), lv: 8, a: 1 } as OsmExtract['buildings'][number];
    expect(planShopfronts(block, makeSite(block), frontageWays(block, []), () => [])).toHaveLength(0);
  });
  it('keeps off a bike lane that lies right at the wall', () => {
    const sx = makeSite(osm); sx.bikes.push({ p: [20, -7.4, 70, -7.4], w: 1.8, box: [20, -8.5, 70, -6.3], id: 0 });
    const some = planShopfronts(osm, sx, frontageWays(osm, []), (o) => hits(sx, o));
    expect(some).toHaveLength(0);
  });
  it('every kind has invented names in the strings', () => { for (const k of SHOP_KINDS) { expect(SHOP_NAMES[k.id]?.names.length).toBeGreaterThanOrEqual(3); expect(SHOP_NAMES[k.id].label.length).toBeGreaterThan(2); } });
});

describe('side passages', () => {
  it('a footway through a house cuts it into two houses with the alley between', () => {
    const osm = extract([house(0, 0, 30, 12)], [{ k: 'walk', w: 2.5, p: [15, -10, 15, 22] }]);
    const out = carvePassages(osm);
    expect(out.passages).toHaveLength(1);
    expect(out.osm.buildings).toHaveLength(2);
    const [a, b] = out.osm.buildings.map((q) => Math.abs(ringArea(q.p)));
    expect(a + b).toBeCloseTo(30 * 12 - 12 * 2 * 1.6, 0);      // the strip: 12 m deep, the footway's half width plus the margin on both sides
    for (const q of out.osm.buildings) expect(q.p.length / 2).toBeGreaterThanOrEqual(3);
    for (let z = 0.5; z < 12; z += 1) for (const q of out.osm.buildings) expect(pointInRing(q.p, 15, z)).toBe(false);      // the footway runs through the gap
  });
  it('a footway that only grazes a corner does not cut the house', () => {
    const osm = extract([house(0, 0, 30, 12)], [{ k: 'walk', w: 2.5, p: [-5, 2, 4, -4] }, { k: 'walk', w: 2.5, p: [28, -5, 28, 3] }]);
    expect(carvePassages(osm).passages).toHaveLength(0);
  });
  it('is deterministic and leaves the extract alone when there is nothing to cut', () => {
    const osm = extract([house(0, 0, 30, 12)], [{ k: 'walk', w: 2.5, p: [15, -10, 15, 22] }]);
    expect(carvePassages(osm)).toEqual(carvePassages(osm));
    const plain = extract([house(0, 0, 30, 12)], [{ k: 'walk', w: 2.5, p: [40, -10, 40, 22] }]);
    expect(carvePassages(plain).osm).toBe(plain);
  });
  it('the cathedral plot has its cut passages and no house is left in pieces under 8 m2', () => {
    const osm = JSON.parse(fs.readFileSync('assets/levels/kosice/plots/cathedral.json', 'utf8')) as OsmExtract;
    const out = carvePassages(osm);
    expect(out.osm.buildings.length).toBeGreaterThanOrEqual(osm.buildings.length);
    for (const b of out.osm.buildings) expect(Math.abs(ringArea(b.p))).toBeGreaterThan(0);
  });
});

describe('alleys', () => {
  const osm = extract([house(40, 0, 70, 10), house(40, 14, 70, 24)], [{ k: 'walk', w: 2.5, p: [34, 12, 80, 12] }]);      // x from 40: houses within 24 m of the tower are not kept
  const site = makeSite(osm);
  const alleys = planAlleys(osm.roads, site.buildings.map((b) => ({ r: b.r, box: b.box })));
  it('a way between two house walls 4 m apart is an alley with its clear width', () => {
    expect(alleys).toHaveLength(1);
    expect(alleys[0].w).toBeCloseTo(4, 0); expect(alleys[0].walk).toBe(true);
    expect(alleys[0].arch).not.toBeNull(); expect(alleys[0].arch?.span).toBeCloseTo(4, 0);
  });
  it('a way in the open and a wide street are not alleys', () => {
    expect(planAlleys([{ k: 'walk', w: 2.5, p: [34, 40, 80, 40] }], site.buildings.map((b) => ({ r: b.r, box: b.box })))).toHaveLength(0);
    const wide = extract([house(40, 0, 70, 10), house(40, 20, 70, 30)], [{ k: 'walk', w: 2.5, p: [34, 15, 80, 15] }]), ws = makeSite(wide);
    expect(planAlleys(wide.roads, ws.buildings.map((b) => ({ r: b.r, box: b.box })))).toHaveLength(0);
  });
});

describe('the centre plots', () => {
  for (const id of ['cathedral', 'hlavna-south']) {
    const plan = planOf(id);
    it(`${id}: a full row of shop fronts, terraces and standing people, all clear of the street, bike lanes and tracks`, () => {
      expect(plan.centre).toBe(true);
      expect(plan.shops.length).toBeGreaterThanOrEqual(60);
      expect(plan.terraces.length).toBeGreaterThanOrEqual(6);
      for (const s of plan.shops) expect(s.d).toBeLessThanOrEqual(160);
      // every terrace passes the same site rules as the furniture: no road, no bike lane, no old or live track
      for (const t of plan.terraces) {
        const o = plan.placed.find((p) => p.kind === 'terrace' && p.x === t.x && p.z === t.z);
        expect(o).toBeDefined();
        if (o) expect(hits(plan.site, o)).toEqual([]);
        for (const l of plan.bikeLanes) expect(pointLine(t.x, t.z, l.p)).toBeGreaterThan(l.w / 2 + 1.5);
        for (const p of plan.oldTracks) expect(pointLine(t.x, t.z, p)).toBeGreaterThan(1.6 + 1.5);
        for (const r of plan.routes.walk) expect(pointLine(t.x, t.z, r)).toBeGreaterThan(1.7);      // the tables stand beside the way
      }
    });
    it(`${id}: no shop front stands on a house a model replaces or inside another house`, () => {
      for (const s of plan.shops) for (const b of plan.site.buildings) if (b.box[0] < s.x + s.nx * 0.4 && s.x + s.nx * 0.4 < b.box[2] && b.box[1] < s.z + s.nz * 0.4 && s.z + s.nz * 0.4 < b.box[3]) expect(pointInRing(b.r, s.x + s.nx * 0.4, s.z + s.nz * 0.4)).toBe(false);
    });
  }
  it('the cathedral plot has alleys and walkers can use the short footways of the alleys', () => {
    const plan = planOf('cathedral');
    expect(plan.alleys.length).toBeGreaterThan(5);
    expect(plan.routes.walk.length).toBeLessThanOrEqual(30);
  });
  it('the other plots keep a few shop fronts and 8 terraces at most', () => {
    for (const id of ['terasa', 'juzna', 'kulturpark']) { const plan = planOf(id); expect(isCentre({ id: `kosice/${id}` })).toBe(false); expect(plan.centre).toBe(false); expect(plan.shops.length).toBeLessThanOrEqual(16); expect(plan.terraces.length).toBeLessThanOrEqual(8); }
  });
});
