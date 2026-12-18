// S0008 08: Galeria plaza furniture and shoppers: clear of walls, fountain, existing planters/lamps, roads/cars, and each other;
// shoppers walk to and from Galeria's real doors and never clip walls or carriageways.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  GALERIA_BENCHES, GALERIA_FLOWER_BOXES, GALERIA_BIKE_RACKS, GALERIA_FLAGS, GALERIA_BINS,
  GALERIA_DOORS, MODEL_PLANTERS, MODEL_LAMPS, SHOPPER_PATHS, SHOPPER_COUNT,
  shoppersAt, inGaleriaWall, inFountain, uwToCity,
} from '../../js/core/galeria-plaza.js';
import { pointLine } from '../../js/core/geometry2d.js';
import type { OsmExtract } from '../../js/types.js';

const terasa: OsmExtract = JSON.parse(readFileSync(resolve('assets/levels/kosice/plots/terasa.json'), 'utf8'));
// Kosice city origin (48.721, 21.25755) -> Terasa plot origin (48.71309, 21.23482)
const TERASA_OFF = {
  x: (21.23482 - 21.25755) * 111320 * Math.cos((48.721 * Math.PI) / 180),
  z: -(48.71309 - 48.721) * 111320,
};
const uwToTerasa = (u: number, w: number): [number, number] => {
  const [cx, cz] = uwToCity(u, w);
  return [cx - TERASA_OFF.x, cz - TERASA_OFF.z];
};

const carriageways = terasa.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane');
const minDistToCarriageway = (u: number, w: number): number => {
  const [px, pz] = uwToTerasa(u, w);
  let best = Infinity;
  for (const r of carriageways) {
    const d = pointLine(px, pz, r.p) - r.w / 2;
    if (d < best) best = d;
  }
  return best;
};

describe('Galeria plaza (S0008 08)', () => {
  it('places benches, flower boxes, bike racks, flags and bins clear of walls, fountain, model planters/lamps, roads and each other', () => {
    const props: { name: string; u: number; w: number; r: number }[] = [
      ...GALERIA_BENCHES.map((b, i) => ({ name: `bench#${i}`, u: b.u, w: b.w, r: 0.95 })),
      ...GALERIA_FLOWER_BOXES.map((f, i) => ({ name: `flower#${i}`, u: f.u, w: f.w, r: 0.7 })),
      ...GALERIA_BIKE_RACKS.map((k, i) => ({ name: `rack#${i}`, u: k.u, w: k.w, r: 0.9 })),
      ...GALERIA_FLAGS.map((fl, i) => ({ name: `flag#${i}`, u: fl.u, w: fl.w, r: 0.4 })),
      ...GALERIA_BINS.map((bn, i) => ({ name: `bin#${i}`, u: bn.u, w: bn.w, r: 0.35 })),
    ];
    expect(GALERIA_BENCHES.length).toBeGreaterThanOrEqual(8);
    expect(GALERIA_FLOWER_BOXES.length).toBeGreaterThanOrEqual(8);
    expect(GALERIA_BIKE_RACKS.length).toBeGreaterThanOrEqual(3);
    expect(GALERIA_FLAGS.length).toBeGreaterThanOrEqual(4);

    for (const p of props) {
      expect(inGaleriaWall(p.u, p.w, p.r), `${p.name} inside wall`).toBe(false);
      expect(inFountain(p.u, p.w, p.r), `${p.name} inside fountain`).toBe(false);
      for (const [pu, pw] of MODEL_PLANTERS) {
        expect(Math.hypot(p.u - pu, p.w - pw), `${p.name} too close to model planter (${pu},${pw})`).toBeGreaterThan(p.r + 0.65);
      }
      for (const [lu, lw] of MODEL_LAMPS) {
        expect(Math.hypot(p.u - lu, p.w - lw), `${p.name} too close to model lamp (${lu},${lw})`).toBeGreaterThan(p.r + 0.4);
      }
      expect(minDistToCarriageway(p.u, p.w), `${p.name} on carriageway`).toBeGreaterThan(1.0);
    }
    for (let i = 0; i < props.length; i++) {
      for (let j = i + 1; j < props.length; j++) {
        const a = props[i], b = props[j];
        expect(Math.hypot(a.u - b.u, a.w - b.w), `${a.name} overlaps ${b.name}`).toBeGreaterThan(a.r + b.r - 0.15);
      }
    }
  });

  it('shoppers walk continuously to and from Galeria doors and never clip walls, fountain, obstacles or cars', () => {
    const visitedDoors = new Set<string>();
    const doors = Object.values(GALERIA_DOORS);
    for (let t = 0; t <= 180; t += 0.25) {
      const poses = shoppersAt(t);
      expect(poses.length).toBe(SHOPPER_COUNT);
      for (let i = 0; i < poses.length; i++) {
        const q = poses[i];
        if (!q.visible) continue;
        expect(inGaleriaWall(q.u, q.w, 0.2), `shopper#${i} at t=${t} (${q.u.toFixed(1)}, ${q.w.toFixed(1)}) inside wall`).toBe(false);
        expect(inFountain(q.u, q.w, 0.3), `shopper#${i} at t=${t} inside fountain`).toBe(false);
        expect(minDistToCarriageway(q.u, q.w), `shopper#${i} at t=${t} on carriageway`).toBeGreaterThan(0.8);
        if (!q.sit) {
          for (const b of GALERIA_BENCHES) {
            expect(Math.hypot(q.u - b.u, q.w - b.w), `walker#${i} hits bench at t=${t}`).toBeGreaterThan(0.85);
          }
          for (const f of GALERIA_FLOWER_BOXES) {
            expect(Math.hypot(q.u - f.u, q.w - f.w), `walker#${i} hits flower box at t=${t}`).toBeGreaterThan(0.75);
          }
          for (const r of GALERIA_BIKE_RACKS) {
            expect(Math.hypot(q.u - r.u, q.w - r.w), `walker#${i} hits bike rack at t=${t}`).toBeGreaterThan(0.95);
          }
          for (const [pu, pw] of MODEL_PLANTERS) {
            expect(Math.hypot(q.u - pu, q.w - pw), `walker#${i} hits planter at t=${t}`).toBeGreaterThan(0.85);
          }
          for (const d of doors) {
            if (Math.hypot(q.u - d.uLeaf, q.w - d.wLeaf) < 0.6) visitedDoors.add(d.id);
          }
        }
      }
    }
    expect(SHOPPER_PATHS.length).toBeGreaterThanOrEqual(10);
    // All four entrance zones (main plaza doors, hall shop, pavilion car-park porch, Toryska street doors) are used
    expect(visitedDoors.has('main1')).toBe(true);
    expect(visitedDoors.has('main2')).toBe(true);
    expect(visitedDoors.has('main3')).toBe(true);
    expect(visitedDoors.has('hall')).toBe(true);
    expect(visitedDoors.has('pavilion')).toBe(true);
    expect(visitedDoors.has('toryska1')).toBe(true);
    expect(visitedDoors.has('toryska2')).toBe(true);
    expect(visitedDoors.has('toryska3')).toBe(true);
  });
});
