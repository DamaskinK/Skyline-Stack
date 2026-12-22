// S0040: one owner for every patch of ground (js/core/courts.ts): the plaza of Galeria, the square of the Magistrat, the car park of Galeria and its planting islands.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clearCourts, liesIn, walled, without, withoutAll } from '../../js/core/courts.js';
import { boxRing, pointInRing, pointLine, ringArea, ringRing } from '../../js/core/geometry2d.js';
import type { Ring } from '../../js/core/geometry2d.js';
import { KOSICE_COURTS, KOSICE_YARDS, buildingTrims, modelParkRings, nearRingSites, pavedRings, squareSpec, woodRings } from '../../js/core/landmark-sites.js';
import { insideTester, ribbonShape, ringShape } from '../../js/core/street-outline.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const area = (l: Ring[]): number => l.reduce((s, r) => s + Math.abs(ringArea(r)), 0);
describe('a ring without another', () => {
  const sq: Ring = [0, 0, 10, 0, 10, 10, 0, 10];
  it('leaves the pieces round a hole, side by side', () => {
    const got = without(sq, [4, 4, 6, 4, 6, 6, 4, 6]);
    expect(area(got)).toBeCloseTo(96, 6);
    for (let x = 0.25; x < 10; x += 0.5) for (let z = 0.25; z < 10; z += 0.5) expect(got.filter((r) => pointInRing(r, x, z)).length).toBe(x > 4 && x < 6 && z > 4 && z < 6 ? 0 : 1);
  });
  it('works for both turns of the ring that is cut away, and for several', () => {
    expect(area(without(sq, [4, 4, 4, 6, 6, 6, 6, 4]))).toBeCloseTo(96, 6);
    expect(area(withoutAll(sq, [boxRing(2, 2, 1, 1, 0.3), boxRing(7, 7, 1, 1, 1)]))).toBeCloseTo(92, 6);
  });
  it('leaves a ring alone that it does not meet, and nothing of one it covers', () => {
    expect(without(sq, [20, 0, 30, 0, 30, 10, 20, 10])).toEqual([sq]);
    expect(without(sq, [10, 0, 20, 0, 20, 10, 10, 10])).toEqual([sq]);       // side by side
    expect(area(without([4, 4, 6, 4, 6, 6, 4, 6], sq))).toBe(0);
  });
  it('ends a footway at the edge of a court and keeps one that passes by', () => {
    const got = clearCourts([{ p: [-10, 5, 20, 5], w: 2 }, { p: [-10, 15, 20, 15], w: 2 }], [sq]);
    expect(got.paths).toEqual([{ p: [-10, 15, 20, 15], w: 2 }]);
    expect(area(got.pieces)).toBeCloseTo(40, 4);
  });
  it('knows a park that lies in a car park, and a hull with walls', () => {
    expect(liesIn([1, 1, 3, 1, 3, 3], [sq])).toBe(true); expect(liesIn([1, 1, 13, 1, 3, 3], [sq])).toBe(false);
    expect(walled([{ r: sq }, { r: [0, 0, 1, 0, 1, 1] }], [[...sq]])).toEqual([{ r: [0, 0, 1, 0, 1, 1] }]);
    expect(area(walled([{ r: sq }], [[...sq]], [{ r: [2, 0, 10, 0, 10, 10, 2, 10] }]).map((b) => b.r))).toBeCloseTo(20, 6);       // the part of an open hull beside its court has walls
  });
});

describe('the ground of the landmarks of Terasa', () => {
  const city = cityById('kosice')!, c0 = city.site as { lat: number; lon: number }, plots = city.district!.plots, s0 = plots.find((p) => p.id === 'terasa')!.site as { lat: number; lon: number };
  const off = { x: (s0.lon - c0.lon) * 111320 * Math.cos(c0.lat * Math.PI / 180), z: -(s0.lat - c0.lat) * 111320 }, sites = nearRingSites('kosice', off);
  const osm = JSON.parse(readFileSync('assets/levels/kosice/plots/terasa.json', 'utf8')) as OsmExtract;
  const plan = planNearRing(osm, { towers: towerCircles(city.site, plots, 'terasa', osm.half), landmarks: sites.landmarks, lots: sites.lots, ground: sites.ground, modelParks: modelParkRings('kosice', off), paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off), square: squareSpec('kosice', off) });
  const S = plan.surface!, grid = (r: Ring, step: number, f: (x: number, z: number) => void): void => {
    const xs = r.filter((_, i) => !(i % 2)), zs = r.filter((_, i) => i % 2); for (let x = Math.min(...xs) + 0.37; x < Math.max(...xs); x += step) for (let z = Math.min(...zs) + 0.41; z < Math.max(...zs); z += step) if (pointInRing(r, x, z)) f(x, z);
  };
  it('a court is drawn by the street surface: no footway, square or car park lies on it, and a closed slit at most reaches over its edge', () => {
    expect(plan.site.courts).toHaveLength(KOSICE_COURTS.length);
    const over = insideTester([...S.paths.map((q) => ribbonShape('p', q.p, q.w)), ...S.lots.map((r) => ringShape('l', r)), ...(plan.site.paved ?? []).map((b) => ringShape('s', b.r))]);
    let n = 0, hit = 0; for (const c of plan.site.courts!) grid(c.r, 1, (x, z) => { n++; if (over(x, z)) hit++; });
    expect(n).toBeGreaterThan(4000); expect(hit).toBe(0);
    const slit = insideTester(S.patches.map((q) => ringShape('q', q.p))); let deep = 0; for (const c of plan.site.courts!) grid(c.r, 0.5, (x, z) => { if (slit(x, z) && pointLine(x, z, [...c.r, c.r[0], c.r[1]]) > 1.5) deep++; });
    expect(deep).toBe(0);
  });
  it('the planting islands are lawn, and the asphalt of the car park leaves them free', () => {
    const lots = insideTester(S.lots.map((r) => ringShape('l', r))), lawn = insideTester(plan.osm.parks.map((g) => ringShape('g', g.p)));
    expect(plan.site.islands!.length).toBeGreaterThanOrEqual(10);
    for (const r of plan.site.islands!) grid(r, 0.4, (x, z) => { expect(lawn(x, z)).toBe(true); expect(lots(x, z)).toBe(false); });
    const lot = sites.lots[0]; let free = 0, all = 0; grid(lot, 0.9, (x, z) => { all++; if (!lots(x, z) && !lawn(x, z)) free++; });
    expect(all).toBeGreaterThan(3000); expect(free).toBe(0);       // no hole between the pieces
  });
  it('no house stands in the yard of a landmark: not in a plan, not in a city tile', () => {
    const yard = sites.ground.yards[0], inYard: Ring = [yard[0] + 6, yard[1] + 2, yard[0] + 16, yard[1] + 2, yard[0] + 16, yard[1] + 10, yard[0] + 6, yard[1] + 10];
    const two: OsmExtract = { ...osm, buildings: [...osm.buildings, { p: inYard }] }, with_ = planNearRing(two, { landmarks: sites.landmarks, lots: sites.lots, ground: sites.ground });
    expect(with_.site.buildings.some((b) => b.i === osm.buildings.length)).toBe(false);
    const dir = 'assets/levels/kosice/corridor/', bad: string[] = [];
    for (const f of readdirSync(dir).filter((f) => /^\d+_\d+\.json$/.test(f))) {
      const t = JSON.parse(readFileSync(dir + f, 'utf8')) as { q: number; box: number[]; bld: { p: number[] }[] };
      for (const b of t.bld) { const p = b.p.map((v, k) => v / t.q + t.box[k % 2]); if (KOSICE_YARDS.some((y) => ringRing(p, y) === 0)) bad.push(f); }
    }
    expect(bad).toEqual([]);
  });
  it('the city tiles carry the same courts and the same yard', () => {
    const dir = 'assets/levels/kosice/corridor/', tiles = readdirSync(dir).filter((f) => /^\d+_\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(dir + f, 'utf8')) as { courts?: number[][] });
    expect(tiles.filter((t) => t.courts?.length).length).toBeGreaterThan(0);
    expect(tiles.reduce((s, t) => s + (t.courts?.length ?? 0), 0)).toBeGreaterThanOrEqual(KOSICE_COURTS.length);
    expect(KOSICE_YARDS.length).toBe(1);
  });
});
