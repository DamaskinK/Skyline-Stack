// S0007 05: parking bays of the road plan (js/core/parking.ts) on the real plots: parked cars stand only in bays, and no bay reaches onto a running lane,
// a track bed, a zebra or another bay.
import { describe, expect, it } from 'vitest';
import { planNearRing } from '../../js/core/placement.js';
import { pointInRing, pointLine, boxRing } from '../../js/core/geometry2d.js';
import { rectsOverlap } from '../../js/core/boxes.js';
import { ZEBRA_DEPTH } from '../../js/core/road-plan.js';
import type { OsmExtract } from '../../js/types.js';
import { PLOT_CARS } from '../../js/config.js';
import { LOT_DWELL, RoadTraffic, STEP } from '../../js/core/road-traffic.js';
import type { CarSpec } from '../../js/core/road-traffic.js';
import { transitOf, tramTracks } from '../../js/core/road-transit.js';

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

  // S0007 06: a park strip drawn through a car park (Juzna P5: an OSM grass sliver across the lot) gave a hedge row through a row of bays
  it('no hedge lump stands in a bay', () => {
    for (const id of PLOTS) {
      const { plan } = plans.get(id)!, rings = (plan.roads!.bays ?? []).map((b) => ({ b, r: boxRing(b.x, b.z, b.w / 2, b.l / 2, b.rot) }));
      const inBay = plan.hedges.filter(([x, z]) => rings.some(({ b, r }) => Math.abs(b.x - x) < 4 && Math.abs(b.z - z) < 4 && pointInRing(r, x, z)));
      expect(inBay.length, id).toBe(0);
    }
  });

  it('every parked car stands in a bay of the road plan', () => {
    for (const id of PLOTS) {
      const { plan } = plans.get(id)!, bays = plan.roads!.bays ?? [];
      const loose = plan.cars.filter(([x, , z]) => !bays.some((b) => Math.hypot(b.x - x, b.z - z) < 0.05));
      expect(loose.length, id).toBe(0);
      expect(plan.cars.length, id).toBeGreaterThan(30);
    }
  });

  // S0007 06 (after joining 04 and 05): no parked car stands on a lane, a move, a car-park access or a track the simulation drives, buses and trams included
  it('no parked car stands where the simulation drives', () => {
    for (const id of PLOTS) {
      const { osm, plan } = plans.get(id)!, roads = plan.roads!;
      const t = new RoadTraffic(roads, [{ len: 4.4, wid: 1.8 }], { half: osm.half, lights: plan.detail.lights, seed: 1, transit: transitOf(roads, { stops: plan.busStops, tracks: tramTracks(plan) }), rails: plan.tramLines.map((r) => r.p) });
      const driven = t.net.segs.filter((q) => !q.bay).map((q) => ({ p: q.p, box: [Math.min(...q.p.filter((_, k) => k % 2 === 0)), Math.min(...q.p.filter((_, k) => k % 2 === 1)), Math.max(...q.p.filter((_, k) => k % 2 === 0)), Math.max(...q.p.filter((_, k) => k % 2 === 1))] }));
      const on: string[] = [];
      for (const [x, , z, r] of plan.cars) {
        const pts = samples({ x, z, rot: r, w: 1.9, l: 4.7 });
        for (const q of driven) {
          if (x < q.box[0] - 4 || x > q.box[2] + 4 || z < q.box[1] - 4 || z > q.box[3] + 4) continue;
          let hit = false; for (let i = 0; i < pts.length && !hit; i += 2) hit = pointLine(pts[i], pts[i + 1], q.p) < 1.0;       // (a car in a lane has its body within 0.9 m of the lane's line)
          if (hit) { on.push(`${x.toFixed(1)},${z.toFixed(1)}`); break; }
        }
      }
      expect(on, id).toEqual([]);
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

// the car-park life on the traffic simulation: cars drive into the life bays of a car park, stand a while and back out to the street.
// Terasa: the Galeria car park as OSM draws it (in the game its landmark model with painted cars takes the place, see the ticket's comments).
const specs = (n: number): (CarSpec | null)[] => Array.from({ length: n }, (_, i) => (i % 9 === 0 ? null : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] }));
describe('car parks with life', () => {
  for (const id of ['terasa']) {
    it(`${id}: cars drive in and out of the car parks, no overlap (moving, parked or static), no stall over 20 s, in 10 game minutes`, () => {
      const { osm, plan } = plans.get(id)!, roads = plan.roads!, half = osm.half;
      const life = (roads.carParks ?? []).reduce((n, c) => n + c.life.length, 0);
      expect(life).toBeGreaterThan(0);
      const t = new RoadTraffic(roads, specs(PLOT_CARS[id]), { half, lights: plan.detail.lights, seed: 3, rails: plan.tramLines.map((r) => r.p) }); t.setTarget(PLOT_CARS[id]);
      const rect = (c: { x: number; z: number; hx: number; hz: number; len: number; wid: number }) => ({ x: c.x, z: c.z, ux: c.hx, uz: c.hz, a: c.len / 2, b: c.wid / 2 });
      const statics = plan.cars.map(([x, , z, r]) => ({ x, z, ux: Math.sin(r), uz: Math.cos(r), a: 2.35, b: 0.95 }));
      const wasParked = new Map<number, boolean>(), still = new Map<number, number>();
      let ins = 0, outs = 0, overlaps = 0, onStatic = 0, worst = 0;
      for (let k = 0; k < 600 / STEP; k++) {
        t.step();
        const cars = t.cars.filter((c) => c.active), byId = new Map(cars.map((c) => [c.id, c]));
        const excused = (cid: number, depth = 0): boolean => { const c = byId.get(cid); if (!c || c.v > 0.1) return true; if (c.why === 'red' || c.why === 'zebra' || c.why === 'parked') return true; if ((c.why === 'follow' || c.why === 'room' || ((c.why === 'yield' || c.why === 'obstacle') && c.blocker >= 0)) && depth < 40) return excused(c.blocker, depth + 1); return false; };
        for (const c of cars) {
          const p = c.why === 'parked', was = wasParked.get(c.id) ?? false;
          if (p && !was) ins++; if (!p && was) outs++; wasParked.set(c.id, p);
          if (c.v < 0.1 && !excused(c.id)) still.set(c.id, (still.get(c.id) ?? 0) + STEP); else still.delete(c.id);
          worst = Math.max(worst, still.get(c.id) ?? 0);
        }
        for (const id2 of [...wasParked.keys()]) if (!byId.has(id2)) wasParked.delete(id2);
        if (k % 15) continue;
        const inside = cars.filter((c) => Math.max(Math.abs(c.x), Math.abs(c.z)) < half);
        for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) if (rectsOverlap(rect(inside[i]), rect(inside[j]), 0.05)) overlaps++;
        for (const c of inside) for (const s of statics) if (Math.abs(s.x - c.x) < 6 && Math.abs(s.z - c.z) < 6 && rectsOverlap(rect(c), s, 0.05)) onStatic++;
      }
      expect(ins).toBeGreaterThan(3);
      expect(outs).toBeGreaterThan(3);
      expect({ overlaps, onStatic }).toEqual({ overlaps: 0, onStatic: 0 });
      expect(worst).toBeLessThan(20);
    });
  }
});

describe('a full car park', () => {
  it('Terasa, 120 cars: the car parks fill up, and a car at a car park gate waits only until a bay is free (S0007 07 review)', () => {
    const { osm, plan } = plans.get('terasa')!, roads = plan.roads!;
    const t = new RoadTraffic(roads, specs(120), { half: osm.half, lights: plan.detail.lights, seed: 1, rails: plan.tramLines.map((r) => r.p) }); t.setTarget(120);
    const segs = t.net.segs, bays = segs.filter((s) => s.bay && s.live), gates = new Set(segs.filter((s) => s.hub).map((s) => s.id));
    const atGate = new Map<number, number>(); let full = 0, worst = 0;
    for (let k = 0; k < 600 / STEP; k++) {
      t.step();
      const on = new Set(t.cars.filter((c) => c.active && segs[c.seg].bay).map((c) => c.seg));
      if (bays.every((b) => on.has(b.id))) full++;
      for (const c of t.cars) {
        if (c.active && gates.has(c.seg) && c.v < 0.1) atGate.set(c.id, (atGate.get(c.id) ?? 0) + STEP); else atGate.delete(c.id);
        worst = Math.max(worst, atGate.get(c.id) ?? 0);
      }
    }
    expect(full).toBeGreaterThan(0);
    expect(worst).toBeLessThan(LOT_DWELL[1] + 10);
  });
});

