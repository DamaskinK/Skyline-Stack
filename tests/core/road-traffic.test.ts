// S0007 03: the traffic simulation on the road plan (js/core/road-traffic.ts), stepped with a fixed step and no view, on Terasa's real data.
import { describe, expect, it } from 'vitest';
import { RoadTraffic, STEP, WARM_S, W_CONFLICT_BUS, lineAt } from '../../js/core/road-traffic.js';
import type { CarSpec } from '../../js/core/road-traffic.js';
import { planNearRing } from '../../js/core/placement.js';
import { rectsOverlap } from '../../js/core/boxes.js';
import type { Rect } from '../../js/core/boxes.js';
import type { OsmExtract } from '../../js/types.js';
import { lightState, PHASE } from '../../js/core/street-detail.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const terasa = planNearRing(JSON.parse(fs.readFileSync('assets/levels/kosice/plots/terasa.json', 'utf8')) as OsmExtract);
const roads = terasa.roads!, lights = terasa.detail.lights, half = terasa.osm.half;
// the mix of the game: every 9th slot is a bus (driven by the old simulation until ticket 04), the cars come in a few sizes
const specs = (n: number): (CarSpec | null)[] => Array.from({ length: n }, (_, i) => (i % 9 === 0 ? null : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] }));
const rails = terasa.tramLines.map((r) => r.p);      // the tram tracks: trams do not stop for cars
const make = (n: number, seed: number): RoadTraffic => { const t = new RoadTraffic(roads, specs(n), { half, lights, seed, rails }); t.setTarget(n); return t; };
const inPlot = (c: { x: number; z: number }): boolean => Math.max(Math.abs(c.x), Math.abs(c.z)) < half;      // the run-on of the edge lanes lies outside the extract, in the fog
const rect = (c: { x: number; z: number; hx: number; hz: number; len: number; wid: number }): Rect => ({ x: c.x, z: c.z, ux: c.hx, uz: c.hz, a: c.len / 2, b: c.wid / 2 });

describe('cars on Terasa', () => {
  it('drive: after two minutes most of them are in the plot and moving, and no two bodies overlap', () => {
    const t = make(60, 1);
    let overlaps = 0, moving = 0, inside = 0, samples = 0;
    for (let k = 0; k < 120 / STEP; k++) {
      t.step();
      if (k % 30) continue;
      const cars = t.cars.filter((c) => c.active && inPlot(c));
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (rectsOverlap(rect(cars[i]), rect(cars[j]), 0.05)) overlaps++;
      if (k * STEP > 60) { samples++; moving += cars.filter((c) => c.v > 1).length; inside += cars.length; }
    }
    expect(overlaps).toBe(0);
    expect(inside / samples).toBeGreaterThan(20);
    expect(moving / samples).toBeGreaterThan(15);
  });

  // the soak: every car counted, seen or not. A car that stands is excused at a red light or a zebra with walkers, and behind a car (or before a full lane) whose own wait is excused.
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: 10 game minutes, 60 cars: no stall over 20 s away from a red light or its queue, no deadlock, no red-light run, no overlap, nobody stands on a tram track`, () => {
      const t = make(60, seed), stop = t.stopLines();
      const still = new Map<number, number>(), stood = new Map<number, number>(), front = new Map<number, [number, number]>();
      let worstStall = 0, worstStand = 0, redRuns = 0, overlaps = 0, cycles = 0, passed = 0, onTrack = 0;
      const trackD = (x: number, z: number): number => { let d = 1e9; for (const p of rails) for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u)); } return d; };
      for (let k = 0; k < 600 / STEP; k++) {
        t.step();
        const cars = t.cars.filter((c) => c.active), byId = new Map(cars.map((c) => [c.id, c]));
        const excused = (id: number, depth = 0): boolean => {
          const c = byId.get(id); if (!c || c.v > 0.1) return true;
          if (c.why === 'red' || c.why === 'zebra' || c.why === 'parked') return true;      // (parked: in a bay of a car park, S0007 05)
          if ((c.why === 'follow' || c.why === 'room' || ((c.why === 'yield' || c.why === 'obstacle') && c.blocker >= 0)) && depth < 40) return excused(c.blocker, depth + 1);
          return false;
        };
        for (const c of cars) {
          if (c.v < 0.1) stood.set(c.id, (stood.get(c.id) ?? 0) + STEP); else stood.delete(c.id);
          worstStand = Math.max(worstStand, stood.get(c.id) ?? 0);
          if (c.v < 0.1 && !excused(c.id)) still.set(c.id, (still.get(c.id) ?? 0) + STEP); else still.delete(c.id);
          worstStall = Math.max(worstStall, still.get(c.id) ?? 0);
          // the front bumper over a stop line while its light shows red
          const fx = c.x + c.hx * c.len / 2, fz = c.z + c.hz * c.len / 2, pf = front.get(c.id);
          if (pf) for (const l of stop) {
            if (c.hx * l.tx + c.hz * l.tz < 0.7) continue;
            const a0 = (pf[0] - l.x) * l.tx + (pf[1] - l.z) * l.tz, a1 = (fx - l.x) * l.tx + (fz - l.z) * l.tz, side = Math.abs(-(fx - l.x) * l.tz + (fz - l.z) * l.tx);
            if (a0 < 0 && a1 >= 0 && side < 2) { passed++; if (lightState(l.light, l.group, t.time) === 2 && !(c.res >= 0 && t.arrowOn(c.res, t.time))) redRuns++;       /* (S0007 08: not one on its green arrow) */ }
          }
          front.set(c.id, [fx, fz]);
        }
        for (const id of [...front.keys()]) if (!byId.has(id)) { front.delete(id); stood.delete(id); still.delete(id); }
        if (k % 15) continue;
        // a ring of standing cars that wait for each other
        for (const c of cars) { const seen = new Set<number>(); let q: typeof c | undefined = c; while (q && q.v < 0.1 && q.blocker >= 0 && !seen.has(q.id)) { seen.add(q.id); q = byId.get(q.blocker); } if (q && seen.has(q.id) && q.id === c.id) cycles++; }
        for (const c of cars) if (c.v < 0.1 && [-0.45, 0, 0.45].some((u) => trackD(c.x + c.hx * c.len * u, c.z + c.hz * c.len * u) < 1.3 + c.wid / 2)) onTrack++;       // a standing car whose body reaches over a track (a tram is 2.6 m wide)
        const inside = cars.filter(inPlot);
        for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) if (rectsOverlap(rect(inside[i]), rect(inside[j]), 0.05)) overlaps++;
      }
      if (process.env.DBG) console.log(seed, { worstStall, worstStand, redRuns, overlaps, cycles, passed, onTrack });
      expect(overlaps).toBe(0);
      expect(redRuns).toBe(0);
      expect(cycles).toBe(0);
      expect(onTrack).toBe(0);
      expect(worstStall).toBeLessThan(20);
      expect(worstStand).toBeLessThan(90);          // nobody stands for good, at a light or anywhere
      expect(passed).toBeGreaterThan(200);          // the signalled junctions are really driven through
    });
  }

  it('same seed, same positions, whatever the frame rate: 60 fps, 144 fps and an uneven frame pattern', () => {
    const run = (frame: (k: number) => number): string[] => {
      const t = make(60, 7), snaps: string[] = []; let steps = 0;
      for (let k = 0; steps < 3 * 60 / STEP; k++) t.advance(frame(k), () => { if (++steps % 300 === 0) snaps.push(t.cars.map((c) => (c.active ? `${c.x.toFixed(4)},${c.z.toFixed(4)},${c.v.toFixed(4)}` : '-')).join(' ')); });
      return snaps;
    };
    const a = run(() => 1 / 60), b = run(() => 1 / 144), c = run((k) => [0.031, 0.007, 0.05, 0.016, 0.1, 0.012][k % 6]);
    expect(a.length).toBe(18);
    expect(a.some((q) => q.split(' ').filter((x) => x !== '-').length > 30)).toBe(true);
    expect(b).toEqual(a); expect(c).toEqual(a);
    expect(run(() => 1 / 60)).toEqual(a);
  });

  it('cars give way to walkers on a zebra: none drives onto one that walkers are on, and they go on once it is free', () => {
    const t = make(60, 4), zs = roads.crossings.filter((c) => c.kind === 'zebra');
    const zr = zs.map((c): Rect => ({ x: c.x, z: c.z, ux: c.tx, uz: c.tz, a: 1.7, b: c.w / 2 }));
    const inZ = (i: number, x: number, z: number, grow: number): boolean => { const c = zs[i], dx = x - c.x, dz = z - c.z; return Math.abs(dx * c.tx + dz * c.tz) < 1.7 + grow && Math.abs(-dx * c.tz + dz * c.tx) < c.w / 2 + grow; };
    const busy = zs.map(() => 0);        // seconds left of walkers on zebra i
    t.setYield((x, z, hx, hz, reach, probe) => {
      const q = [0, 0];
      for (let L = 0; L <= reach; L += 0.5) { if (probe) probe(L, q); else { q[0] = x + hx * L; q[1] = z + hz * L; } for (let i = 0; i < zs.length; i++) if (busy[i] > 0 && inZ(i, q[0], q[1], 0.6)) return L; }
      return Infinity;
    });
    const on = new Set<string>(); let entered = 0, gave = 0, crossings = 0, worstStall = 0; const still = new Map<number, number>();
    for (let k = 0; k < 300 / STEP; k++) {
      // walkers step out every 20 s (staggered) for 6 s, when no car is within 20 m of the zebra
      for (let i = 0; i < zs.length; i++) {
        if (busy[i] > 0) busy[i] -= STEP;
        else if (Math.round(k * STEP * 30) % (20 * 30) === (i * 37) % (20 * 30) && !t.cars.some((c) => c.active && Math.hypot(c.x - zs[i].x, c.z - zs[i].z) < 20)) { busy[i] = 6; crossings++; }
      }
      t.step();
      for (const c of t.cars) {
        if (!c.active) continue;
        if (c.why === 'zebra' && c.v < 0.5) gave++;
        if (c.v < 0.1 && c.why !== 'red' && c.why !== 'zebra' && c.why !== 'follow' && c.why !== 'room' && c.why !== 'parked') still.set(c.id, (still.get(c.id) ?? 0) + STEP); else still.delete(c.id);
        worstStall = Math.max(worstStall, still.get(c.id) ?? 0);
        for (let i = 0; i < zs.length; i++) {
          const key = `${c.id}:${i}`, hit = rectsOverlap(rect(c), zr[i], 0.05);
          if (hit && !on.has(key) && busy[i] > 0) entered++;
          if (hit) on.add(key); else on.delete(key);
        }
      }
    }
    if (process.env.DBG) console.log({ entered, gave, crossings, worstStall });
    expect(crossings).toBeGreaterThan(50);
    expect(gave).toBeGreaterThan(0);
    expect(entered).toBe(0);
    expect(worstStall).toBeLessThan(20);
  });

  it('brake lights are on only while a car brakes or stands, and on whenever it brakes hard', () => {
    const t = make(60, 5), last = new Map<number, [number, number]>();      // speed and age at the last step (a slot that left and came back in one step is a new car)
    let lit = 0, litWrong = 0, hard = 0, hardDark = 0, cruising = 0, cruisingLit = 0;
    for (let k = 0; k < 180 / STEP; k++) {
      t.step();
      for (const c of t.cars) {
        if (!c.active) { last.delete(c.id); continue; }
        const l0 = last.get(c.id); last.set(c.id, [c.v, c.age]); if (!l0 || l0[1] > c.age) continue;
        const dec = (l0[0] - c.v) / STEP;
        if (c.braking) { lit++; if (dec < 0.05 && c.v > 0.05) litWrong++; }
        if (dec > 1) { hard++; if (!c.braking) hardDark++; }
        if (Math.abs(dec) < 0.01 && c.v > 3) { cruising++; if (c.braking) cruisingLit++; }
      }
    }
    if (process.env.DBG) console.log({ lit, litWrong, hard, hardDark, cruising, cruisingLit });
    expect(hard).toBeGreaterThan(100); expect(cruising).toBeGreaterThan(1000);
    expect(hardDark).toBe(0); expect(cruisingLit).toBe(0);
    expect(litWrong / lit).toBeLessThan(0.02);
  });

  it('after the first step cars appear and leave only far out on the run-on of the plot edges, in the fog (no car is taken away in the plot)', () => {
    const t = make(60, 6), seen = new Map<number, [number, number, number]>();       // x, z, age of the car in each slot at the last step
    let born = 0, gone = 0, nearest = Infinity;
    for (let k = 0; k < 300 / STEP; k++) {
      t.step();
      for (const c of t.cars) {
        const l = seen.get(c.id);
        if (l && (!c.active || c.age < l[2])) { gone++; nearest = Math.min(nearest, Math.hypot(l[0], l[1])); seen.delete(c.id); }
        if (c.active && !seen.has(c.id)) { born++; if (k > 0) nearest = Math.min(nearest, Math.hypot(c.x, c.z)); }      // (the first step fills the lanes and the car parks of the plot, S0007 05 / 06)
        if (c.active) seen.set(c.id, [c.x, c.z, c.age]);
      }
    }
    expect(born).toBeGreaterThan(100); expect(gone).toBeGreaterThan(50);
    expect(nearest).toBeGreaterThan(400);
  });
});

// S0007 06: a move through a junction complex may cross the stop line of another light inside it. A car enters only on its own green; it then needs that inner light green
// as well, or room before the inner stop line to wait in (clear of the stretches other moves cross and of tram tracks). Otherwise the move could never be driven.
describe('every move through the signals of a junction complex can be driven', () => {
  const ids = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
  for (const id of ids) it(id, () => {
    const p = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract);
    const t = new RoadTraffic(p.roads!, [], { half: p.osm.half, lights: p.detail.lights, seed: 1, rails: p.tramLines.map((r) => r.p) });
    const segs = t.net.segs, stuck: string[] = [];
    for (const M of segs) {
      if (!M.move || !M.live || !M.marks.length) continue;
      const L = segs[M.from]; let green = 0;
      for (let u = 0; u < PHASE.period; u += 0.1) if ((!L.sig || lightState(L.sig.light, L.sig.group, u) === 0) && M.marks.every((m) => lightState(m.light, m.group, u) === 0)) green += 0.1;
      const room = Math.min(...M.marks.map((m) => t.pocket(M.id, m.s)));
      if (green < 4 && room < 6) stuck.push(`move ${M.id}: green ${green.toFixed(1)} s, room ${room.toFixed(1)} m`);
    }
    expect(stuck).toEqual([]);
  });
});

// S0007 06: an articulated bus on the S-curve out of the Sturova bus lane met a car on the turn beside it (Juzna, browser soak Low): the two moves
// came 2.8 m close and shared no stretch. A move for buses keeps W_CONFLICT_BUS from every move of its junction it does not share a stretch with.
describe('a bus move keeps its distance from the moves beside it', () => {
  const ids = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
  for (const id of ids) it(id, () => {
    const p = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract);
    const t = new RoadTraffic(p.roads!, [], { half: p.osm.half, lights: p.detail.lights, seed: 1, rails: p.tramLines.map((r) => r.p) });
    const segs = t.net.segs, close: string[] = [];
    const pts = (M: typeof segs[number]): number[][] => { const out: number[][] = []; for (let u = 0; u <= M.len; u += 0.5) { const q = { x: 0, z: 0, tx: 0, tz: 0 }; lineAt(M.p, M.cum, u, q); out.push([q.x, q.z]); } return out; };
    for (const M of segs) {
      if (!M.move || !M.live || M.only !== 1) continue;
      const A = pts(M);
      for (const N of segs) {
        if (N === M || !N.move || !N.live || N.junction !== M.junction || N.from === M.from || M.conflicts.some((c) => c.m === N.id)) continue;
        let d = 1e9; for (const [x, z] of pts(N)) for (const [ax, az] of A) d = Math.min(d, Math.hypot(x - ax, z - az));
        if (d < W_CONFLICT_BUS - 0.05) close.push(`bus move ${M.id} and move ${N.id}: ${d.toFixed(2)} m`);
      }
    }
    expect(close).toEqual([]);
  });
});

// S0007 06: the old simulation put its cars into the plot at once (wherever the camera did not look), so a plot had its traffic from the first frame. The road
// simulation spreads the cars of the count over its lanes on its first step, and js/world.ts runs it WARM_S before the first frame: from then on the plot
// holds about the cars it holds after ten minutes, and keeps them.
describe('the balance numbers', () => {
  it('of the road simulation live in js/config.ts (S0007 07 review)', async () => {
    const C = await import('../../js/config.js'), R = await import('../../js/core/road-traffic.js'), T = await import('../../js/core/road-transit.js');
    for (const k of ['WARM_S', 'CRUISE', 'LOT_W', 'LOT_DWELL', 'LOT_FILL'] as const) expect(R[k]).toBe(C[k]);
    expect(T.TRANSIT).toBe(C.TRANSIT); expect(C.ROAD_TRAMS).toBeGreaterThan(0);
  });
});

describe('the seed', () => {
  it('seed 0 (or a reset to 0) still draws: the cars get different speeds (S0007 07 review: the Lehmer generator stays at 0 from 0)', () => {
    const p = planNearRing(JSON.parse(fs.readFileSync('assets/levels/kosice/plots/cathedral.json', 'utf8')) as OsmExtract);
    const fleet = Array.from({ length: 20 }, (): CarSpec => ({ len: 4.4, wid: 1.8 }));
    const t = new RoadTraffic(p.roads!, fleet, { half: p.osm.half, lights: p.detail.lights, seed: 0 }); t.setTarget(20);
    const speeds = (): number => { for (let k = 0; k < 30; k++) t.step(); return new Set(t.cars.filter((c) => c.active).map((c) => (c as unknown as { cruise: number }).cruise)).size; };
    expect(speeds()).toBeGreaterThan(5);
    t.reset(0); expect(speeds()).toBeGreaterThan(5);
  });
});

describe('the streets carry their traffic from the first step', () => {
  const ids = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
  const fleet = Array.from({ length: 96 }, (_, i): CarSpec | null => (i % 9 === 0 ? null : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] }));      // the slots of js/world.ts (its buses: the road-transit tests)
  for (const id of ids) for (const n of [27, 90]) it(`${id}, ${n} cars: the plot holds its cars at once and keeps them; the main streets carry cars from the start; no overlap`, () => {
    const p = planNearRing(JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract), h = p.osm.half, cws = p.roads!.carriageways;
    const t = new RoadTraffic(p.roads!, fleet, { half: h, lights: p.detail.lights, seed: 1, rails: p.tramLines.map((r) => r.p) }); t.setTarget(n);
    const segs = t.net.segs, inside = (): typeof t.cars => t.cars.filter((c) => c.active && Math.max(Math.abs(c.x), Math.abs(c.z)) < h);
    const at: number[] = []; let overlaps = 0, steady = 0, samples = 0;
    const w0 = Math.round(WARM_S / STEP);
    for (let k = 0; k <= w0 + 600 / STEP; k++) {
      t.step();
      if (k === w0) {
        // every main street with 300 m of lanes in the plot has a car on it (the High fleet)
        const lanes = segs.filter((S) => !S.move && S.live && S.car && !S.bay && !S.hub && !S.only && S.cw >= 0);
        const len = new Map<number, number>(); for (const S of lanes) len.set(S.cw, (len.get(S.cw) ?? 0) + (S.src ? S.len - S.extTo : S.sink ? S.extFrom : S.len));
        const carried = new Set(inside().map((c) => segs[c.seg].cw));
        const bare = [...len].filter(([cw, l]) => cws[cw].k === 'main' && l >= 300 && !carried.has(cw)).map(([cw, l]) => `${cws[cw].name ?? cw} ${l.toFixed(0)} m`);
        if (n === 90) expect(bare).toEqual([]);
      }
      if (k === w0) at.push(inside().length);
      // later: the mean over a signal cycle from 30 s and from 120 s on (S0007 07: one moment of 27 cars on a large plot swings with the platoons of the lights)
      for (const [i, from] of [[1, 30], [2, 120]]) { const u = (k - w0) * STEP - from; if (u >= 0 && u < PHASE.period && k % 30 === 0) at[i] = (at[i] ?? 0) + inside().length / (PHASE.period); }
      if ((k - w0) * STEP >= 300 && k % 30 === 0) { steady += inside().length; samples++; }
      if (k % 15 || (k - w0) * STEP > 120) continue;
      const cars = inside();
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (rectsOverlap(rect(cars[i]), rect(cars[j]), 0.05)) overlaps++;
    }
    steady /= samples;
    if (process.env.DBG) console.log(id, n, at.join(' '), 'steady', steady.toFixed(1));
    expect(at[0]).toBeGreaterThanOrEqual(0.75 * steady);      // (the count in the plot swings by a sixth while it runs)
    expect(Math.min(at[1], at[2])).toBeGreaterThanOrEqual((n < 50 ? 0.5 : 0.7) * steady);      // (S0007 07: 24 cars on a large plot leave in waves; their count swings by half)
    expect(overlaps).toBe(0);
  });
});
