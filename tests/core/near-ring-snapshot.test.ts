// S0015 05: the near-ring plan of every Kosice plot, built with the inputs the game passes (js/level-scene.ts), is frozen as a hash of
// its JSON. planNearRing was sped up (bounding boxes, spatial grids, squared distances); this proves the plan it returns is the same
// bit for bit: every count, position, route and crossing. A deliberate change of the plan updates the hashes.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, squareSpec } from '../../js/core/landmark-sites.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const city = cityById('kosice'), plots = city?.district?.plots ?? [];
const offsetOf = (id: string): { x: number; z: number } => {
  const c = city?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
  return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
};
const planHash = (id: string): string => {
  const osm = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, off = offsetOf(id), sites = nearRingSites('kosice', off);
  const plan = planNearRing(osm, {
    towers: towerCircles(city?.site, plots, id, osm.half), landmarks: sites.landmarks, modelParks: modelParkRings('kosice', off),
    paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off), lots: sites.lots, square: squareSpec('kosice', off),
  });
  // Maps, Sets and typed arrays are written out in full, so nothing of the plan escapes the hash
  const full = (_k: string, v: unknown): unknown => v instanceof Map ? ['Map', ...v] : v instanceof Set ? ['Set', ...v] : ArrayBuffer.isView(v) ? ['Typed', ...(v as unknown as ArrayLike<number> & Iterable<number>)] : typeof v === 'function' ? 'fn' : v;
  return createHash('sha256').update(JSON.stringify(plan, full)).digest('hex').slice(0, 16);
};

const FROZEN: Record<string, string> = {
  terasa: '5d362c65d91a6885', 'hlavna-south': '1bef2872d2d2d403', kulturpark: 'd1a3c45b432863ab', juzna: '40106306e25369a3', cathedral: '7687bbe7047f280f',
};

describe('near-ring plan snapshot (S0015 05)', () => {
  it.each(plots.map((p) => p.id))('%s: the plan is unchanged bit for bit', (id) => {
    expect(planHash(id)).toBe(FROZEN[id]);
  });
});
