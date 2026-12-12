// Geometry sweep (S0006 03): kerbs, roads, footprints and paths of every Kosice plot checked from scratch (js/core/geometry-audit.ts), each check proven on a seeded
// bad case, and the generator fixes (loops cut from offset lines, hooks trimmed from street ends, kerbs kept beside bike lanes, footways kept out from under walls).
import { describe, expect, it } from 'vitest';
import { planNearRing, towerCircles, trimHooks } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { auditFootprints, auditKerbs, auditLayers, auditRoadOverlap, countGeo, geometryAudit, layerClash, zigzagsOf } from '../../js/core/geometry-audit.js';
import { cutLoops, offsetLine, ringLine, roadLine } from '../../js/core/geometry2d.js';
import { boxRing } from '../../js/core/geometry2d.js';
import { cityById } from '../../js/levels.js';
import { landmarkRings, modelParkRings, pavedRings, buildingTrims, woodRings } from '../../js/core/landmark-sites.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const kosice = cityById('kosice'), plots = kosice?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const extract = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const planOf = (id: string): { plan: Plan; rings: number[][] } => {
  const osm = extract(id), rings = landmarkRings('kosice', offsetOf(id));
  return { plan: planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: rings, modelParks: modelParkRings('kosice', offsetOf(id)), paved: pavedRings('kosice', offsetOf(id)), trims: buildingTrims('kosice', offsetOf(id)), woods: woodRings('kosice', offsetOf(id)) }), rings };
};
const clone = (plan: Plan): Plan => ({ ...plan, osm: { ...plan.osm, roads: plan.osm.roads.slice() }, site: { ...plan.site, buildings: plan.site.buildings.slice() }, detail: { ...plan.detail, kerbs: plan.detail.kerbs.slice() }, placed: plan.placed.slice() });

describe('geometry sweep: every Kosice plot is clean', () => {
  it.each(plots.map((p) => p.id))('%s: no kerb gap or zig-zag, nothing over a road, track or path, no road laid twice', (id) => {
    const { plan, rings } = planOf(id), found = geometryAudit(plan, rings);
    expect(countGeo(found), JSON.stringify(found.slice(0, 4))).toEqual({});
    expect(plan.detail.kerbs.length).toBeGreaterThan(1000);      // the audit looks at something
  });
});

describe('geometry sweep: each check sees what it must', () => {
  const { plan, rings } = planOf('juzna');
  it('a kerb gap: 30 m of an open street edge without kerb', () => {
    const roads = plan.osm.roads.filter((r) => (r.k === 'street' || r.k === 'main') && r.w >= 6);
    const have = plan.detail.kerbs.map((k) => [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2]);
    // a long straight street: take the kerb pieces within 15 m of the middle of its longest segment on one side
    let best: { x: number; z: number } | null = null, len = 0;
    for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) { const l = Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]); const mx = (r.p[i] + r.p[i + 2]) / 2, mz = (r.p[i + 1] + r.p[i + 3]) / 2; if (l > len && Math.abs(mx) < 150 && Math.abs(mz) < 150) { len = l; best = { x: mx, z: mz }; } }
    expect(best).not.toBeNull();
    const b = best as { x: number; z: number }, gone = new Set(have.map((h, i) => (Math.hypot(h[0] - b.x, h[1] - b.z) < 15 ? i : -1)).filter((i) => i >= 0));
    const bad = clone(plan); bad.detail.kerbs = plan.detail.kerbs.filter((_, i) => !gone.has(i));
    expect(gone.size).toBeGreaterThan(4);
    expect(auditKerbs(bad).filter((f) => f.cat === 'kerb-gap').length).toBeGreaterThan(0);
    expect(auditKerbs(plan).filter((f) => f.cat === 'kerb-gap')).toHaveLength(0);
  });
  it('a kerb zig-zag: a Z-shaped edge and an edge that loops', () => {
    expect(zigzagsOf([0, 0, 10, 0, 10, 0.5, 0, 1, 10, 1.5]).length).toBeGreaterThan(0);       // turns back (a Z: 10 m east, back 10 m west, east again)
    expect(zigzagsOf([0, 0, 10, 0, 10, 5, 5, 5, 5, -5, 12, -5]).some((z) => z.why === 'crosses itself')).toBe(true);
    expect(zigzagsOf([0, 0, 10, 0, 20, 4, 30, 5, 40, 5])).toHaveLength(0);                       // a rounded bend is fine
  });
  it('a house over a street, a sidewalk or a bike lane, and a footway through a house', () => {
    const road = plan.osm.roads.find((r) => (r.k === 'street' || r.k === 'main') && r.w >= 6 && Math.abs(r.p[2]) < 100 && Math.abs(r.p[3]) < 100);
    expect(road).toBeTruthy();
    const r = road as NonNullable<typeof road>, mx = (r.p[0] + r.p[2]) / 2, mz = (r.p[1] + r.p[3]) / 2, ring = boxRing(mx, mz, 4, 4, 0);
    const bad = clone(plan); bad.site = { ...plan.site, buildings: [...plan.site.buildings, { r: ring, box: [mx - 4, mz - 4, mx + 4, mz + 4], i: 99999 }] };
    const cats = new Set(auditFootprints(bad, rings).map((f) => f.cat));
    expect(cats.has('over-road')).toBe(true);
    const foot = plan.osm.roads.find((q) => (q.k === 'walk' || q.k === 'path') && Math.abs(q.p[0]) < 120 && Math.abs(q.p[1]) < 120);
    const f = foot as NonNullable<typeof foot>, fx = f.p[0], fz = f.p[1], house = boxRing(fx, fz, 3, 3, 0);
    const bad2 = clone(plan); bad2.site = { ...plan.site, buildings: [{ r: house, box: [fx - 3, fz - 3, fx + 3, fz + 3], i: 99998 }] };
    expect(new Set(auditFootprints(bad2, []).map((x) => x.cat)).has('path-in-house')).toBe(true);
    expect(auditFootprints(plan, rings)).toHaveLength(0);
  });
  it('a prop on a street', () => {
    const road = plan.osm.roads.find((r) => (r.k === 'street' || r.k === 'main') && r.w >= 6) as NonNullable<Plan['osm']['roads'][number]>;
    const bad = clone(plan); bad.placed.push({ kind: 'tree', x: road.p[0], z: road.p[1], ring: boxRing(road.p[0], road.p[1], 0.5, 0.5, 0) });
    expect(auditFootprints(bad, rings).some((f) => f.cat === 'prop-on-road')).toBe(true);
  });
  it('a street laid twice', () => {
    const road = plan.osm.roads.find((r) => (r.k === 'street' || r.k === 'main') && r.w >= 6 && r.p.length >= 8 && Math.abs(r.p[0]) < 120 && Math.abs(r.p[1]) < 120) as NonNullable<Plan['osm']['roads'][number]>;
    const twin = { ...road, p: road.p.map((v, i) => (i % 2 ? v + 0.6 : v)) }, bad = clone(plan); bad.osm = { ...plan.osm, roads: [...plan.osm.roads, twin] };
    expect(auditRoadOverlap(bad).length).toBeGreaterThan(0);
    expect(auditRoadOverlap(plan)).toHaveLength(0);
  });
  it('two layers of different materials in one plane z-fight', () => {
    expect(layerClash({ y: 0.03, bias: 4 }, { y: 0.03, bias: 4 })).toBe(true);
    expect(layerClash({ y: 0.03, bias: 4 }, { y: 0.034, bias: 4.5 })).toBe(false);
    expect(auditLayers({ road: { y: 0.03, bias: 4 }, lot: { y: 0.03, bias: 4 } })).toHaveLength(1);
    expect(auditLayers({ road: { y: 0.03, bias: 4 }, lot: { y: 0.034, bias: 4.5 }, bed: { y: 0.038, bias: 5 } })).toHaveLength(0);
  });
});

describe('geometry sweep: what the generator fixes keep', () => {
  it('an offset line of a hairpin has no loop, and a loop is cut at its crossing', () => {
    const hairpin = [0, 0, 30, 0, 30, 3, 0, 3.4], edge = offsetLine(hairpin, 1.5);
    expect(zigzagsOf(edge).filter((z) => z.why === 'crosses itself')).toHaveLength(0);
    const loop = cutLoops([0, 0, 10, 0, 10, 4, 5, 4, 5, -3, 12, -3]);
    expect(loop.length).toBeLessThan(12);
    expect(zigzagsOf(loop).filter((z) => z.why === 'crosses itself')).toHaveLength(0);
  });
  it('a street end that turns away by a stub under 3 m loses the stub; a straight end stays', () => {
    expect(trimHooks([0, 0, 20, 0, 20.2, 1.6])).toEqual([0, 0, 20, 0]);
    expect(trimHooks([0, 0.5, 0, 0, 20, 0, 40, 0])).toEqual([0, 0, 20, 0, 40, 0]);
    expect(trimHooks([0, 0, 20, 0, 22.5, 0.1])).toEqual([0, 0, 20, 0, 22.5, 0.1]);
  });
  it('kerbs stand between the carriageway and its bike lane', () => {
    const { plan } = planOf('terasa');
    let near = 0;
    for (const lane of plan.site.bikes) for (const k of plan.detail.kerbs) { const mx = (k[0] + k[2]) / 2, mz = (k[1] + k[3]) / 2; if (Math.hypot(mx - lane.p[0], mz - lane.p[1]) < 20) near++; }
    expect(near).toBeGreaterThan(100);
  });
  it('no footway ribbon runs under a wall', () => {
    for (const p of plots) {
      const { plan } = planOf(p.id);
      for (const r of plan.osm.roads) if (r.k === 'walk' || r.k === 'path') for (const b of plan.site.buildings) {
        if (b.box[0] > Math.max(...r.p.filter((_, i) => i % 2 === 0)) + 3 || b.box[2] < Math.min(...r.p.filter((_, i) => i % 2 === 0)) - 3) continue;
        expect(ringLine(b.r, roadLine(r.p, r.w, false), b.box, r.w), `${p.id} footway ${r.p[0]},${r.p[1]}`).toBeGreaterThan(r.w / 2 - 0.2);
      }
    }
  });
});

describe('level roads (S0006 38): even widths and flush surfaces', () => {
  const layers = { road: 0.03, lot: 0.034, bed: 0.038, path: 0.045, bike: 0.055 }, tall = { ...layers, bed: 0.09, lot: 0.09, path: 0.09, bike: 0.09 };
  it.each(plots.map((p) => p.id))('%s: no carriageway width step, no surface step above 2 cm along a carriageway', async (id) => {
    const { auditWidthSteps, auditLevel } = await import('../../js/core/geometry-audit.js');
    const { LAYER_Y: LAYER } = await import('../../js/core/layers.js');
    const { plan } = planOf(id);
    expect(auditWidthSteps(plan), JSON.stringify(auditWidthSteps(plan).slice(0, 3))).toEqual([]);
    const f = auditLevel(plan, LAYER);
    expect(f, JSON.stringify(f.slice(0, 3))).toEqual([]);
  });
  it('the checks see a bad case: surfaces 6 cm above the road and a 13.6 / 8 m street step', async () => {
    const { auditWidthSteps, auditLevel } = await import('../../js/core/geometry-audit.js');
    const { plan } = planOf('terasa');
    expect(auditLevel(plan, tall).length).toBeGreaterThan(0);
    const bad = clone(plan);
    bad.osm.roads = [{ k: 'street', w: 13.6, p: [-60, 0, 0, 0] }, { k: 'street', w: 8, p: [0, 0, 60, 0] }];
    expect(auditWidthSteps(bad).length).toBe(1);
    bad.osm.roads = [{ k: 'street', w: 8, p: [-60, 0, 0, 0] }, { k: 'street', w: 8, p: [0, 0, 60, 0] }];
    expect(auditWidthSteps(bad)).toHaveLength(0);
  });
});

describe('junctions, markings and stops (S0006 37 / 38)', () => {
  it.each(plots.map((p) => p.id))('%s: junction fills, markings on every carriageway over 20 m, platforms and bus stops beside the track/kerb', async (id) => {
    const { auditNotches, auditMarkings, auditStops } = await import('../../js/core/geometry-audit.js');
    const { plan } = planOf(id);
    expect([...auditNotches(plan), ...auditMarkings(plan), ...auditStops(plan)]).toEqual([]);
    if (id !== 'cathedral') expect(plan.fills.length).toBeGreaterThan(5);      // the plazas have no car roads to join
  });
  it('the stop and marking audits see a platform on a road/track/bike lane, a shelter on road/track/bike lane, and an unmarked carriageway', async () => {
    const { auditMarkings, auditPlatforms, auditBusStops, auditStops } = await import('../../js/core/geometry-audit.js');
    const { plan } = planOf('hlavna-south');
    const cloneStops = (over: Partial<Plan>): Plan => ({ ...clone(plan), items: { ...plan.items, stop: [...plan.items.stop] }, busStops: [...plan.busStops], platforms: [...plan.platforms], ...over });
    expect(plan.platforms.length).toBeGreaterThan(0);
    const road = plan.site.carriage.find((c) => c.w >= 6 && Math.abs(c.p[2]) < 100) as NonNullable<typeof plan.site.carriage[number]>;
    const track = plan.site.tram[0];
    const bike = plan.site.bikes[0];

    // Tram platform on carriageway, own track, and bike lane
    const platOnRoad = cloneStops({ platforms: [{ ...plan.platforms[0], x: road.p[2], z: road.p[3] }] });
    expect(auditPlatforms(platOnRoad).some((f) => f.cat === 'platform-on-road')).toBe(true);
    const platOnTrack = cloneStops({ platforms: [{ ...plan.platforms[0], off: 0 }] });
    expect(auditPlatforms(platOnTrack).some((f) => f.cat === 'platform-on-track')).toBe(true);
    const platOnBike = cloneStops({ platforms: [{ ...plan.platforms[0], x: bike.p[0], z: bike.p[1] }] });
    expect(auditPlatforms(platOnBike).some((f) => f.cat === 'platform-on-bike')).toBe(true);

    // Bus shelter on carriageway, tram track, and bike lane (detected by auditBusStops & auditStops)
    const stopOnRoad = cloneStops({ busStops: [{ x: road.p[2], z: road.p[3], rot: 0, name: 'test-road' }], items: { ...plan.items, stop: [] } });
    expect(auditBusStops(stopOnRoad).some((f) => f.cat === 'stop-on-road')).toBe(true);
    const stopOnTrack = cloneStops({ busStops: [{ x: track.p[0], z: track.p[1], rot: 0, name: 'test-track' }], items: { ...plan.items, stop: [] } });
    expect(auditStops(stopOnTrack).some((f) => f.cat === 'stop-on-track')).toBe(true);
    const stopOnBike = cloneStops({ busStops: [{ x: bike.p[0], z: bike.p[1], rot: 0, name: 'test-bike' }], items: { ...plan.items, stop: [] } });
    expect(auditStops(stopOnBike).some((f) => f.cat === 'stop-on-bike')).toBe(true);

    const noMark = clone(plan); noMark.detail = { ...plan.detail, dashes: [] };
    expect(auditMarkings(noMark).length).toBeGreaterThan(0);
  });
  it('no footway or sidewalk is drawn on a carriageway, and the check sees one', async () => {
    const { auditPaths } = await import('../../js/core/geometry-audit.js');
    for (const id of plots.map((p) => p.id)) { const { plan } = planOf(id); expect(auditPaths(plan), id).toEqual([]); expect(plan.paths.length).toBeGreaterThan(5); }
    const { plan } = planOf('terasa'), road = plan.osm.roads.find((r) => r.k === 'street' && r.w >= 7 && Math.abs(r.p[0]) < 100 && Math.abs(r.p[1]) < 100) as NonNullable<typeof plan.osm.roads[number]>;
    const mx = (road.p[0] + road.p[2]) / 2, mz = (road.p[1] + road.p[3]) / 2, dx = road.p[2] - road.p[0], dz = road.p[3] - road.p[1], l = Math.hypot(dx, dz);
    const across = [mx - dz / l * 6, mz + dx / l * 6, mx + dz / l * 6, mz - dx / l * 6];       // a footway straight across the street
    expect(auditPaths(plan, [{ p: across, w: 2.5 }]).length).toBe(1);
  });
});
