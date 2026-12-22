// S0008 07: the Galeria surface car park is the road plan's: bays along the OSM aisles, an entrance from the Toryska junction, life bays, and nothing on the
// planting islands the model keeps (scripts/blender/galeria.py build_lot, GALERIA_ISLANDS).
import { describe, it, expect } from 'vitest';
import { cityById } from '../../js/levels.js';
import { GALERIA_ISLANDS, nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings } from '../../js/core/landmark-sites.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { pointInRing, pointLine } from '../../js/core/geometry2d.js';
import type { OsmExtract } from '../../js/types.js';
const fs = (await import(/* @vite-ignore */ 'node:fs')) as unknown as { readFileSync(p: string, e: string): string };

const city = cityById('kosice')!, plots = city.district!.plots;
const offsetOf = (id: string) => { const c = city.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)!.site as { lat: number; lon: number }; return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 }; };
const off = offsetOf('terasa'), sites = nearRingSites('kosice', off), osm = JSON.parse(fs.readFileSync('assets/levels/kosice/plots/terasa.json', 'utf8')) as OsmExtract;
const plan = planNearRing(osm, { towers: towerCircles(city.site, plots, 'terasa', osm.half), landmarks: sites.landmarks, lots: sites.lots, ground: sites.ground, modelParks: modelParkRings('kosice', off), paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off) });
const lot = sites.lots[0], islands = GALERIA_ISLANDS.map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x))), roads = plan.roads!;
const ringDist = (r: number[], x: number, z: number): number => (pointInRing(r, x, z) ? 0 : pointLine(x, z, [...r, r[0], r[1]]));

describe('Galeria car park (S0008 07)', () => {
  it('is a surface car park of the plan with bays inside its ring', () => {
    expect(lot).toBeDefined();
    const inLot = roads.bays!.filter((b) => pointInRing(lot, b.x, b.z));
    expect(inLot.length).toBeGreaterThan(60);
  });
  it('keeps every bay off the planting islands', () => {
    for (const b of roads.bays!) {
      const ux = Math.sin(b.rot), uz = Math.cos(b.rot), corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => [b.x + ux * a * b.l / 2 + uz * c * b.w / 2, b.z + uz * a * b.l / 2 - ux * c * b.w / 2]);
      const bayRing = [corners[0], corners[1], corners[3], corners[2]].flat();
      for (const r of islands) {
        for (const [x, z] of [[b.x, b.z], ...corners]) expect(pointInRing(r, x, z), `bay at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`).toBe(false);
        for (let i = 0; i < r.length; i += 2) expect(pointInRing(bayRing, r[i], r[i + 1]), `bay at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`).toBe(false);
      }
    }
  });
  it('has an entrance from the street junction and cars that park there', () => {
    const cp = roads.carParks!.find((c) => c.hubsIn.some((h) => ringDist(lot, h.x, h.z) < 6));
    expect(cp).toBeDefined();
    expect(cp!.life.length).toBeGreaterThanOrEqual(3);
    const access = roads.carriageways.find((c) => c.id === cp!.hubsIn[0].cw)!;
    expect(access.ends).toContain('junction');
  });
  it('drives the life paths clear of the islands (trees and lamps stand on them)', () => {
    for (const cp of roads.carParks!) for (const l of cp.life) for (const p of [l.park, l.unpark]) for (let k = 0; k < p.length; k += 2)
      for (const r of islands) expect(ringDist(r, p[k], p[k + 1]), `life bay ${l.bay}`).toBeGreaterThan(1.1);
  });
});
