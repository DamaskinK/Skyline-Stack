// S0006 33: feet of walkers and dogs follow kerb tops and model decks (js/core/walk-height.ts).
import { describe, expect, it } from 'vitest';
import { WalkHeight, footY, TOP_CELL } from '../../js/core/walk-height.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import { fitSiteOutline } from '../../js/core/site-outline.js';
import { landmarkRings, pavedRings, buildingTrims, woodRings } from '../../js/core/landmark-sites.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };

describe('WalkHeight', () => {
  const deck = (): WalkHeight => { const w = new WalkHeight(); w.allow(0, 0, 10); for (let x = 0; x < 2; x += TOP_CELL) for (let z = 0; z < 2; z += TOP_CELL) w.addTop(x + 0.05, z + 0.05, 0.5); return w; };
  it('is flat 0 where nothing was recorded, and the walker keeps its 5 cm', () => {
    const w = new WalkHeight(); expect(w.lift(3, 3)).toBe(0); expect(footY(w, 3, 3)).toBe(0.05); expect(footY(null, 3, 3)).toBe(0.05);
  });
  it('lifts the feet onto a deck, to 2 cm over its top', () => {
    const w = deck(); expect(w.lift(1, 1)).toBeCloseTo(0.5, 1); expect(footY(w, 1, 1)).toBeCloseTo(0.52, 1);
  });
  it('ramps down beside the deck (30 cm per metre) and is 0 far away', () => {
    const w = deck(); const a = w.lift(2.3, 1), b = w.lift(2.6, 1); expect(a).toBeGreaterThan(b); expect(a).toBeLessThan(0.5); expect(w.lift(5, 1)).toBe(0);
  });
  it('keeps tops only near a route, and ignores ground layers and roofs', () => {
    const w = new WalkHeight(); w.allow(0, 0, 3); w.addTop(1, 1, 0.5); w.addTop(1.2, 1.2, 0.05); w.addTop(1.4, 1.4, 6); w.addTop(40, 40, 0.5);
    expect(w.topCount).toBe(1);
  });
});

describe('the sites of the cathedral and the Kulturpark are full size', () => {
  const kosice = cityById('kosice'), plots = kosice?.district?.plots ?? [];
  const offsetOf = (id: string): { x: number; z: number } => {
    const c = kosice?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number };
    return { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
  };
  it.each(['cathedral', 'kulturpark', 'terasa', 'hlavna-south', 'juzna'])('%s: the site holds at least 600 m2', (id) => {
    const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
    const o = fitSiteOutline(planNearRing(osm, { towers: towerCircles(kosice?.site, plots, id, osm.half), landmarks: landmarkRings('kosice', offsetOf(id)), paved: pavedRings('kosice', offsetOf(id)), trims: buildingTrims('kosice', offsetOf(id)), woods: woodRings('kosice', offsetOf(id)) }));
    expect(o.area).toBeGreaterThanOrEqual(600);
  });
});
