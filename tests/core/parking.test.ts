// S0007 05: parking bays of the road plan (js/core/parking.ts) on the real plots: parked cars stand only in bays, and no bay reaches onto a running lane,
// a track bed, a zebra or another bay.
import { describe, expect, it } from 'vitest';
import { planNearRing } from '../../js/core/placement.js';
import { pointInRing, pointLine, boxRing } from '../../js/core/geometry2d.js';
import { rectsOverlap } from '../../js/core/boxes.js';
import { ZEBRA_DEPTH } from '../../js/core/road-plan.js';
import type { OsmExtract } from '../../js/types.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const PLOTS = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const load = (id: string) => { const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract; return { osm, plan: planNearRing(osm) }; };
const plans = new Map(PLOTS.map((id) => [id, load(id)]));

/** Points of a bay's rectangle every 0.25 m, edges and inside (an independent sampling, not the planner's). */
function samples(b: { x: number; z: number; rot: number; w: number; l: number }): number[] {
  const out: number[] = [], hx = Math.sin(b.rot), hz = Math.cos(b.rot), rx = hz, rz = -hx;
  for (let u = -b.l / 2; u <= b.l / 2 + 1e-6; u += 0.25) for (let v = -b.w / 2; v <= b.w / 2 + 1e-6; v += 0.25) out.push(b.x + hx * u + rx * v, b.z + hz * u + rz * v);
  return out;
}

describe('parking bays of the road plan', () => {
  for (const id of PLOTS) {
    it(`${id}: no bay overlaps a running lane, a track bed, a zebra or another bay`, () => {
      const { osm, plan } = plans.get(id)!, roads = plan.roads!, bays = roads.bays ?? [];
      expect(bays.length).toBeGreaterThan(40);
      let onLane = 0, onBed = 0, onZebra = 0, onBay = 0;
      const zebras = roads.crossings.filter((c) => c.kind === 'zebra').map((c) => ({ ring: boxRing(c.x, c.z, c.w / 2, ZEBRA_DEPTH / 2, c.rot), x: c.x, z: c.z }));
      for (const b of bays) {
        const pts = samples(b);
        const at = (test: (x: number, z: number) => boolean): boolean => { for (let i = 0; i < pts.length; i += 2) if (test(pts[i], pts[i + 1])) return true; return false; };
        if (roads.carriageways.some((c) => at((x, z) => pointLine(x, z, c.p) < c.w / 2))) onLane++;
        if ((osm.rails ?? []).some((r) => at((x, z) => pointLine(x, z, r.p) < 1.6))) onBed++;
        if (zebras.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 12 && at((x, z) => pointInRing(q.ring, x, z)))) onZebra++;
      }
      const rect = (b: typeof bays[number]) => ({ x: b.x, z: b.z, ux: Math.sin(b.rot), uz: Math.cos(b.rot), a: b.l / 2, b: b.w / 2 });
      for (let i = 0; i < bays.length; i++) for (let j = i + 1; j < bays.length; j++) if (rectsOverlap(rect(bays[i]), rect(bays[j]), 0.02)) onBay++;
      expect({ onLane, onBed, onZebra, onBay }).toEqual({ onLane: 0, onBed: 0, onZebra: 0, onBay: 0 });
    });
  }

  it('every parked car stands in a bay of the road plan', () => {
    for (const id of PLOTS) {
      const { plan } = plans.get(id)!, bays = plan.roads!.bays ?? [];
      const loose = plan.cars.filter(([x, , z]) => !bays.some((b) => Math.hypot(b.x - x, b.z - z) < 0.05));
      expect(loose.length, id).toBe(0);
      expect(plan.cars.length, id).toBeGreaterThan(30);
    }
  });

  it('kerb bays lie beside streets, lot bays in car parks', () => {
    for (const id of PLOTS) {
      const bays = plans.get(id)!.plan.roads!.bays ?? [];
      expect(bays.filter((b) => b.kind === 'kerb').length, id).toBeGreaterThan(10);
      expect(bays.filter((b) => b.kind === 'lot').length, id).toBeGreaterThan(20);
    }
  });
});
