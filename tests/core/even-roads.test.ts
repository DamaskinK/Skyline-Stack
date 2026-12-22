// S0029: even streets. The rules of the drawn street surface (js/core/street-outline.ts, street-surface.ts, surface-patches.ts) on small made-up streets, and the
// measurement of js/core/road-even.ts on every Kosice plot, city tile and seam against tests/even-limits.json (a new change may only lower the numbers).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { KOSICE_LANDMARKS, nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, squareSpec } from '../../js/core/landmark-sites.js';
import { lineLength, packRing, pointLine, ringArea, unpackRing } from '../../js/core/geometry2d.js';
import { chainPieces, cornersOf, outline, ribbonShape, ringShape, wayEnds } from '../../js/core/street-outline.js';
import { cutBehindSite, dropStubs, openTo, roundCorners, simplify, stallRows } from '../../js/core/street-surface.js';
import { measureEven, seams } from '../../js/core/road-even.js';
import type { StreetLayers } from '../../js/core/road-even.js';
import { layersOfPlan, layersOfTile, patchesOfTiles } from '../../js/core/road-layers.js';
import type { BakedTile } from '../../js/core/road-layers.js';
import { surfacePatches } from '../../js/core/surface-patches.js';
import { CITY_TILES } from '../../js/config.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const LIMITS = JSON.parse(readFileSync('tests/even-limits.json', 'utf8')) as { order: string[]; plots: Record<string, Record<string, number>>; seams: Record<string, number>; tileSeams: number };
const city = cityById('kosice'), plots = city?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = city?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
// The houses on Sturova add their footprints to the landmarks when js/landmarks/sturova.ts loads (the game and scripts/road-patches.mjs do). That module needs three.js, which
// Vitest has not, so its table of rings is read from the source.
{
  const src = readFileSync('js/landmarks/sturova.ts', 'utf8'), from = src.indexOf('{', src.indexOf('= ', src.indexOf('const RINGS'))), rings = new Function(`return ${src.slice(from, src.indexOf('\n};', from) + 2)}`)() as Record<string, number[][]>;
  const names = new Function(`return ${/const NAME[^=]*= (\{[^}]*\})/.exec(src)?.[1]}`)() as Record<string, string>;
  for (const id of Object.keys(rings)) rings[id].forEach((r, i) => { KOSICE_LANDMARKS[`${names[id]}${i ? '-' + i : ''}`] = r; });
}
const cache = new Map<string, Plan>();
const planOf = (id: string): Plan => {
  const old = cache.get(id); if (old) return old;
  const osm = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, off = offsetOf(id), sites = nearRingSites('kosice', off);
  const plan = planNearRing(osm, {
    towers: towerCircles(city?.site, plots, id, osm.half), landmarks: sites.landmarks, modelParks: modelParkRings('kosice', off),
    paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off), lots: sites.lots, ground: sites.ground, square: squareSpec('kosice', off),
  });
  cache.set(id, plan); return plan;
};
const count = (l: { kind: string }[]): Record<string, number> => { const o: Record<string, number> = {}; for (const f of l) o[f.kind] = (o[f.kind] ?? 0) + 1; return o; };
const over = (got: Record<string, number>, max: Record<string, number>): string[] => Object.entries(got).filter(([k, n]) => n > (max[k] ?? 0)).map(([k, n]) => `${k} ${n} > ${max[k] ?? 0}`);

describe('the outline of the asphalt', () => {
  it('two crossing streets give four edges and no piece inside the crossing', () => {
    const pieces = outline([ribbonShape('street', [-30, 0, 30, 0], 6), ribbonShape('street', [0, -30, 0, 30], 6)]);
    expect(pieces.some((p) => Math.abs((p.x0 + p.x1) / 2) < 2.9 && Math.abs((p.z0 + p.z1) / 2) < 2.9)).toBe(false);
    expect(chainPieces(pieces)).toHaveLength(1);
    expect(chainPieces(pieces).reduce((s, c) => s + lineLength(c), 0)).toBeCloseTo(8 * 27 + 4 * 6, 1);
  });
  it('never steps back on itself on the inner side of a bend', () => {
    const arc: number[] = []; for (let i = 0; i <= 12; i++) arc.push(20 * Math.cos(i / 12 * Math.PI / 2), 20 * Math.sin(i / 12 * Math.PI / 2));
    for (const c of chainPieces(outline([ribbonShape('lane', arc, 4.5)]))) for (let i = 0; i + 5 < c.length; i += 2) {
      const ax = c[i + 2] - c[i], az = c[i + 3] - c[i + 1], bx = c[i + 4] - c[i + 2], bz = c[i + 5] - c[i + 3];
      expect(ax * bx + az * bz).toBeGreaterThan(-1e-6 - 0.2 * Math.hypot(ax, az) * Math.hypot(bx, bz));
    }
  });
  it('knows the end of a service way from its sides', () => {
    const end = wayEnds([{ x: 0, z: 0, tx: 1, tz: 0, w: 4 }]);
    expect(end(0, 1, 1, 0)).toBe(true); expect(end(-1, 2, 0, 1)).toBe(false); expect(end(-6, 0, 1, 0)).toBe(false);
  });
});

describe('corners and rows of stalls', () => {
  it('a right-angled corner gets a radius and no kink stays', () => {
    const c = [[-20, 0], [0, 0], [0, -20]].map(([x, z]) => ({ x, z, tag: 'street' })), both = [roundCorners(c, false, () => false), roundCorners(c.slice().reverse(), false, () => false)], r = both.find((q) => q.fills.length) as (typeof both)[number];
    expect(r.fills).toHaveLength(1);
    const p = r.line.flatMap((v) => [v.x, v.z]), cum = [0]; for (let i = 1; i < p.length / 2; i++) cum.push(cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
    expect(cornersOf(p, cum, 50, false, 0.25)).toHaveLength(0);
  });
  it('a corner in front of a wall stays as it is', () => {
    const c = [[-20, 0], [0, 0], [0, -20]].map(([x, z]) => ({ x, z, tag: 'street' }));
    for (const l of [c, c.slice().reverse()]) expect(roundCorners(l, false, () => true).fills).toHaveLength(0);
  });
  it('stalls side by side are one ring with straight edges', () => {
    const rows = stallRows(Array.from({ length: 5 }, (_, i) => ({ x: 2.5 * i, z: 0, rot: 0, w: 2.5, l: 5 })));
    expect(rows).toHaveLength(1); expect(rows[0].ring).toHaveLength(8); expect(Math.abs(ringArea(rows[0].ring))).toBeCloseTo(62.5, 3);
  });
});

describe('parking bays', () => {
  it('run up to the carriageway they open to, and only there', () => {
    const r = openTo([0, 0, 10, 0, 10, 5, 0, 5], (_x, z) => z > 5.3); expect(Math.max(...r.filter((_, i) => i % 2))).toBeCloseTo(5.7, 6); expect(Math.min(...r.filter((_, i) => i % 2))).toBe(0);
    expect(openTo([0, 0, 10, 0, 10, 5, 0, 5], (_x, z) => z > 6)).toEqual([0, 0, 10, 0, 10, 5, 0, 5]);
  });
});

describe('loose bits of service way', () => {
  it('are left out up to 20 m, and stay when they touch a street, a car park or the edge of the plot', () => {
    const lane = (p: number[]): { p: number[]; w: number; street: boolean } => ({ p, w: 4, street: false }), edge = (x: number, z: number): number => 100 - Math.max(Math.abs(x), Math.abs(z));
    const cars = [{ p: [-50, 0, 50, 0], w: 6, street: true }, lane([0, 3, 0, 15]), lane([30, 40, 30, 48]), lane([-30, 40, -30, 70]), lane([60, 60, 60, 70]), lane([90, 0, 99, 0])];
    dropStubs(cars, [[50, 70, 70, 70, 70, 80, 50, 80]], edge);
    expect(cars.map((c) => c.p[0])).toEqual([-50, 0, -30, 60, 90]);
    const crossed = [lane([30, 40, 30, 48])]; dropStubs(crossed, [], edge, [{ x: 30, z: 44 }]); expect(crossed).toHaveLength(1);
  });
  it('cuts off the part of a car park that only hangs on the rest through the site', () => {
    const site = { x0: -10, z0: -10, x1: 10, z1: 10 }, court = [-4, -30, 4, -30, 4, 25, -4, 25];
    const north = (part: number[]): boolean => part.some((v, i) => i % 2 === 1 && v < -20);       // a way reaches the north end only
    const cut = cutBehindSite(court, site, north);
    expect(Math.max(...cut.filter((_, i) => i % 2))).toBeCloseTo(8); expect(Math.min(...cut.filter((_, i) => i % 2))).toBe(-30);
    expect(cutBehindSite(court, site, () => true)).toEqual(court);
    const wide = [-14, -30, 4, -30, 4, 25, -14, 25];       // runs past the site on its west side: one piece, nothing to cut
    expect(cutBehindSite(wide, site, north)).toEqual(wide);
    const beside = [20, -30, 30, -30, 30, 25, 20, 25]; expect(cutBehindSite(beside, site, () => false)).toEqual(beside);
  });
});

describe('kerbs of lawns', () => {
  it('a small lawn in the pavement has its kerb, and a footway over the edge of a lawn moves the kerb along it', () => {
    const plan = planOf('terasa'), near = (x: number, z: number): boolean => (plan.surface?.parkKerbs ?? []).some((k) => pointLine(x, z, k) < 0.4);
    const small = plan.osm.parks.find((g) => pointLine(-37, -43, [...g.p, g.p[0], g.p[1]]) < 1 && Math.abs(ringArea(g.p)) < 15); if (!small) throw new Error('no such lawn');
    const n = small.p.length; for (let i = 0; i < n; i += 2) expect(near((small.p[i] + small.p[(i + 2) % n]) / 2, (small.p[i + 1] + small.p[(i + 3) % n]) / 2), `side ${i / 2}`).toBe(true);
    // the short end of the lawn beside the bus stop, under a footway
    expect(near(-45.4, -34.5) || near(-46, -36)).toBe(true);
  });
  it('simplify keeps corners and drops points on a straight', () => { expect(simplify([0, 0, 1, 0.01, 2, 0, 2, 1, 2.01, 2, 2, 3], 0.04)).toEqual([0, 0, 2, 0, 2, 3]); });
});

describe('the measurement sees each kind', () => {
  const base = (): StreetLayers => ({ box: [-40, -40, 40, 40], draw: [], cars: [], fills: [], corners: [], lots: [], beds: [], bikes: [], kerbs: [], parkKerbs: [], zebras: [], solids: [] });
  const quad = (x0: number, z0: number, x1: number, z1: number): number[] => [x0, z0, x1, z0, x1, z1, x0, z1];
  it('a slit between a street and its pavement, a loose crumb of asphalt', () => {
    const L = { ...base(), draw: [{ s: 'road' as const, rings: [quad(-30, -3, 30, 3), quad(10, 20, 11, 21)] }, { s: 'path' as const, rings: [quad(-30, 3.5, 30, 6)] }] };
    const got = count(measureEven(L)); expect(got.gap).toBeGreaterThan(0); expect(got.crumb).toBe(1);
  });
  it('a missing kerb along a street and along a service way, and none asked for across the end of the service way', () => {
    for (const street of [true, false]) {
      const p = [-30, 0, 30, 0], L = { ...base(), cars: [{ p, w: 6, street }], draw: [{ s: 'road' as const, rings: [quad(-30, -3, 30, 3)] }] }, side = [[-30, 3.09, 30, 3.09], [-30, -3.09, 30, -3.09]];
      expect(count(measureEven(L)).kerb).toBeGreaterThan(0);
      if (!street) expect(count(measureEven({ ...L, kerbs: side })).kerb ?? 0).toBe(0);
      expect(count(measureEven({ ...L, kerbs: [side[0], [-30, -3.09, 0, -3.09], [5, -3.09, 30, -3.09]] })).kerb).toBeGreaterThan(0);
    }
  });
  it('a pavement that ends in the middle of a lawn', () => {
    const L = (z: number): StreetLayers => ({ ...base(), walks: [{ p: [0, -20, 0, z], w: 2 }], draw: [{ s: 'lawn' as const, rings: [quad(-30, -30, 30, 30)] }, { s: 'path' as const, rings: [quad(-1, -20, 1, z), quad(-20, -22, 20, -20), quad(-20, 10, 20, 12)] }] });
    expect(count(measureEven(L(0))).walk).toBe(1); expect(count(measureEven(L(10))).walk ?? 0).toBe(0);
  });
  it('a slit that crosses the line where a plot hands over is closed as the tile closes it', () => {
    const L = { ...base(), draw: [{ s: 'road' as const, rings: [quad(-40, -3, 40, 3)] }, { s: 'path' as const, rings: [quad(-40, 3.5, 40, 6)] }] }, tile = [{ k: 'path' as const, p: quad(24, 2.8, 36, 3.6) }];
    const own = surfacePatches(L), got = surfacePatches(L, { tile, h: 30 }), across = got.filter((q) => { const x = q.p.filter((_, i) => i % 2 === 0); return Math.min(...x) < 30 && Math.max(...x) > 30; });
    expect(own.length).toBeGreaterThan(0); expect(across).toEqual(tile);
    expect(count(measureEven({ ...L, draw: [...L.draw, { s: 'path' as const, rings: got.map((q) => q.p) }] }, { within: (x) => Math.abs(x) < 30 })).gap ?? 0).toBe(0);
  });
  it('a street that jumps sideways at a seam', () => {
    const a = { ...base(), draw: [{ s: 'road' as const, rings: [quad(-3, -40, 3, 40)] }] }, b = { ...base(), draw: [{ s: 'road' as const, rings: [quad(-2, -40, 4, 40)] }] };
    expect(seams(a, a, [-40, 0, 40, 0])).toHaveLength(0); expect(seams(a, b, [-40, 0, 40, 0]).length).toBeGreaterThan(0);
  });
});

describe('every Kosice plot', () => {
  it('is measured', () => { expect(plots.map((p) => p.id)).toEqual(LIMITS.order); });
  it.each(plots.map((p) => p.id))('%s: no kind of unevenness above its limit', (id) => { expect(over(count(measureEven(layersOfPlan(planOf(id)))), LIMITS.plots[id])).toEqual([]); }, 30000);
  it.each(plots.map((p) => p.id))('%s: service ways have their kerbs', (id) => {       // (they lost all of them once while this ticket was built, and only streets were measured)
    const plan = planOf(id), lanes = plan.osm.roads.filter((r) => r.k === 'lane' && r.p.length >= 4); let kerb = 0, way = 0;
    for (const r of lanes) way += lineLength(r.p);
    for (const k of plan.detail.kerbs) { const x = (k[0] + k[2]) / 2, z = (k[1] + k[3]) / 2; if (lanes.some((r) => Math.abs(pointLine(x, z, r.p) - r.w / 2 - 0.09) < 0.15)) kerb += Math.hypot(k[2] - k[0], k[3] - k[1]); }
    expect(kerb / way).toBeGreaterThan(0.4);
  });
  it.each(plots.map((p) => p.id))('%s: the patches fit the street rules (else run scripts/road-patches.mjs)', (id) => {
    const dir = 'assets/levels/kosice/corridor', tiles = readdirSync(dir).filter((f) => /^\d+_\d+\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as BakedTile), h = CITY_TILES.plotHalf - CITY_TILES.seam;
    const plan = planOf(id), s = plan.surface as NonNullable<Plan['surface']>, kept = s.patches; s.patches = [];
    try { expect(JSON.stringify(surfacePatches(layersOfPlan(plan), { tile: patchesOfTiles(tiles, offsetOf(id)), h }).map((q) => ({ k: q.k, p: unpackRing(packRing(q.p, 10), 10) })))).toBe(JSON.stringify(kept)); } finally { s.patches = kept; }
  }, 60000);
});

describe('the seams of the drawn city', () => {
  const dir = 'assets/levels/kosice/corridor', tiles = new Map(readdirSync(dir).filter((f) => /^\d+_\d+\.json$/.test(f)).map((f) => { const t = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as BakedTile; return [`${t.i}_${t.j}`, t] as const; }));
  const offs = plots.map((p) => offsetOf(p.id)), near = (x: number, z: number): boolean => offs.some((o) => Math.hypot(x - o.x, z - o.z) < 1000) && !offs.some((o) => Math.abs(x - o.x) < 250 && Math.abs(z - o.z) < 250);
  it('tile to tile', () => {
    const L = new Map([...tiles].map(([k, t]) => [k, layersOfTile(t)])); let n = 0;
    for (const [k, a] of L) { const [i, j] = k.split('_').map(Number), B = a.box; for (const [o, l] of [[`${i + 1}_${j}`, [B[2], B[1], B[2], B[3]]], [`${i}_${j + 1}`, [B[0], B[3], B[2], B[3]]]] as const) { const b = L.get(o); if (b) n += seams(a, b, [...l]).filter((q) => near(q.x, q.z)).length; } }
    expect(n).toBeLessThanOrEqual(LIMITS.tileSeams);
  }, 60000);
  it.each(plots.map((p) => p.id))('%s: near ring to tiles, where the picture changes over', (id) => {
    const L = layersOfPlan(planOf(id)), o = offsetOf(id), h = CITY_TILES.plotHalf - CITY_TILES.seam; let n = 0;
    for (const t of tiles.values()) {
      const T = layersOfTile(t, o), B = T.box;
      for (const x of [-h, h]) { const a = Math.max(-h, B[1]), b = Math.min(h, B[3]); if (x > B[0] && x < B[2] && b > a) n += seams(L, T, [x, a, x, b]).length; }
      for (const z of [-h, h]) { const a = Math.max(-h, B[0]), b = Math.min(h, B[2]); if (z > B[1] && z < B[3] && b > a) n += seams(L, T, [a, z, b, z]).length; }
    }
    expect(n).toBeLessThanOrEqual(LIMITS.seams[id]);
  }, 60000);
});
