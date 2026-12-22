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
const planHash = (id: string, without = false): string => {
  const osm = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, off = offsetOf(id), sites = nearRingSites('kosice', off);
  const plan = planNearRing(osm, {
    towers: towerCircles(city?.site, plots, id, osm.half), landmarks: sites.landmarks, modelParks: modelParkRings('kosice', off),
    paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off), lots: sites.lots, ground: sites.ground, square: squareSpec('kosice', off),
  });
  if (without) { const p = plan as { surface?: unknown }, d = plan.detail as { kerbs?: unknown }, o = plan.osm as { patches?: unknown }; delete p.surface; delete d.kerbs; delete o.patches; }       // S0029
  // Maps, Sets and typed arrays are written out in full, so nothing of the plan escapes the hash
  const full = (_k: string, v: unknown): unknown => v instanceof Map ? ['Map', ...v] : v instanceof Set ? ['Set', ...v] : ArrayBuffer.isView(v) ? ['Typed', ...(v as unknown as ArrayLike<number> & Iterable<number>)] : typeof v === 'function' ? 'fn' : v;
  return createHash('sha256').update(JSON.stringify(plan, full)).digest('hex').slice(0, 16);
};

// S0020: three new footprints (duett-1, duett-2, csob-leasing). Without them the plan still has the S0015 hashes; on the other four plots only the list of landmarks grew.
// S0023: the csob-view keep-clear strip; without it the hashes are still those of S0020. On Juzna it takes away the two trees in front of the leasing building's portal; on the other plots only the list of landmarks grew.
// S0029: the drawn surface of the streets (`surface`), its kerbs and the baked patches. Without these three the plan is bit for bit the one before S0029 (`REST`, taken from the tree of S0028): no route, crossing or object moved.
// S0033: the ends of the pavements (js/core/walk-ends.ts) changed both lists: sidewalks and footways are joined or left out, and what stands on the lawns beside them (trees, bushes, furniture) follows.
// Streets, zebras, tram lines, stops and all routes are those of S0029; one crossing each on Kulturpark and Juzna has another width to wait on.
// S0040: both lists again: one straight crossing per arm with its stop line (js/core/crossing-lines.ts), the courts of the landmarks as ground (js/core/courts.ts).
const FROZEN: Record<string, string> = {
  terasa: '20d5358447837b23', 'hlavna-south': 'fa617765808c9b36', kulturpark: '764ad1ee667ab3dd', juzna: '7e7c59722e012ba2', cathedral: 'c85345018815b537',
};
const REST: Record<string, string> = {
  terasa: '9ec4e66596e1d0de', 'hlavna-south': '647de60ab85720f5', kulturpark: '5a67e36d7c868ac8', juzna: 'c77a6f2691631513', cathedral: 'd5e52fdf6d96371d',
};

describe('near-ring plan snapshot (S0015 05)', () => {
  it.each(plots.map((p) => p.id))('%s: the plan is unchanged bit for bit', (id) => {
    expect(planHash(id)).toBe(FROZEN[id]);
  });
  it.each(plots.map((p) => p.id))('%s: without the street surface it is the frozen plan', (id) => {
    expect(planHash(id, true)).toBe(REST[id]);
  });
});
