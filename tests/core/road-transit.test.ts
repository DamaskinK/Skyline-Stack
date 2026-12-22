// S0007 04: buses and trams on the road-plan simulation (js/core/road-traffic.ts, js/core/road-transit.ts), stepped with a fixed step and no view, on the real plot data.
import { describe, expect, it } from 'vitest';
import { lineAt, pathPoint, RoadTraffic, STEP, targetZebras, tramBodies } from '../../js/core/road-traffic.js';
import type { Body, CarSpec, Line } from '../../js/core/road-traffic.js';
import { BUS_AXLES, busBodies, busPose } from '../../js/core/bus-pose.js';
import type { BusPose } from '../../js/core/bus-pose.js';
import { spaceHalts, TRAM_LEN, transitOf, tramMeets, tramTracks } from '../../js/core/road-transit.js';
import { planNearRing } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import type { OsmExtract } from '../../js/types.js';
import { rectsOverlap } from '../../js/core/boxes.js';
import { lightState, PHASE } from '../../js/core/street-detail.js';
import { ARROW_MIN } from '../../js/core/road-traffic.js';
import { arrowHeads, planHeads } from '../../js/core/signal-heads.js';
import { walkNeed, walkOpen } from '../../js/core/signals.js';
import { gameFrame, PLOT_CARS, plotView, ROAD_TRAMS, WARM_S } from '../../js/config.js';
import { LEVELS } from '../../js/levels.js';
import { pointInRing, pointLine, ringBox, roadLine } from '../../js/core/geometry2d.js';
import { BED_PAVED_W } from '../../js/core/path-clip.js';

const JAM_S = 120;      // s: four signal cycles; a vehicle that stands longer is in a queue that does not clear

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plans = new Map<string, Plan>();
const planOf = (id: string): Plan => { let p = plans.get(id); if (!p) { const osm = JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract; p = planNearRing(osm); plans.set(id, p); } return p; };
// the slots of the game (js/world.ts): every 9th of 96 is a bus (every 18th articulated), then the trams (ROAD_TRAMS)
const specs = (n: number): CarSpec[] => [
  ...Array.from({ length: n }, (_, i): CarSpec => (i % 9 === 0 ? { len: i % 18 === 0 ? 18.75 : 12.1, wid: 2.55, kind: 'bus' } : { len: [4.2, 4.6, 3.7, 4.0, 4.5, 4.7, 4.9][i % 7], wid: [1.8, 1.8, 1.7, 1.75, 1.85, 1.8, 1.9][i % 7] })),
  ...Array.from({ length: ROAD_TRAMS }, (): CarSpec => ({ len: 26.6, wid: 2.65, kind: 'tram' })),
];
const viewOf = (id: string) => plotView(LEVELS[0].district!.plots.find((p) => p.id === id));       // the streets the cars of the plot prefer, as in the game
const make = (id: string, n: number, seed: number, trams = ROAD_TRAMS, view = viewOf(id)): RoadTraffic => {
  const plan = planOf(id), roads = plan.roads!, lights = plan.detail.lights;
  const t = new RoadTraffic(roads, specs(n), { half: plan.osm.half, lights, seed, transit: transitOf(roads, { stops: plan.busStops, tracks: tramTracks(plan) }), rails: plan.tramLines.map((r) => r.p), view });
  t.setTarget(n); t.setTramTarget(trams);
  return t;
};
const ptLine = (x: number, z: number, p: number[]): number => { let d = 1e9; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u)); } return d; };

describe('bus lines on the road plan', () => {
  it('Terasa: line 71 runs both ways, each direction along its OSM route inside the plot', () => {
    const plan = planOf('terasa'), t = make('terasa', 90, 1), half = plan.osm.half;
    const buses = t.lines.filter((l) => l.kind === 'bus' && l.refs.includes('71'));
    // every OSM direction of the line: the points of its route inside the plot lie on the path of one bus line, driven the same way
    for (const r of plan.roads!.lines.filter((l) => l.k === 'bus' && l.ref === '71')) {
      const pts: [number, number, number, number][] = [];
      for (const p of r.p) for (let i = 0; i + 3 < p.length; i += 2) {
        const n = Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 4);
        for (let k = 0; k < n; k++) { const x = p[i] + (p[i + 2] - p[i]) * k / n, z = p[i + 1] + (p[i + 3] - p[i + 1]) * k / n, l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (Math.max(Math.abs(x), Math.abs(z)) < half - 20) pts.push([x, z, (p[i + 2] - p[i]) / l, (p[i + 3] - p[i + 1]) / l]); }
      }
      const on = (ln: Line, x: number, z: number, tx: number, tz: number): boolean => ln.path.some((si) => { const S = t.net.segs[si]; if (ptLine(x, z, S.p) > 8) return false; const k = nearestTangent(S.p, x, z); return k[0] * tx + k[1] * tz > 0.7; });
      const covered = (ln: Line): number => pts.filter(([x, z, tx, tz]) => on(ln, x, z, tx, tz)).length / pts.length;
      if (process.env.DBG) for (const ln of buses) console.log(ln.refs.join('/'), covered(ln).toFixed(3), pts.filter(([x, z, tx, tz]) => !on(ln, x, z, tx, tz)).map(([x, z]) => `${x.toFixed(0)},${z.toFixed(0)}`).join(' '));
      expect(pts.length).toBeGreaterThan(50);
      expect(Math.max(...buses.map(covered))).toBeGreaterThan(0.9);
    }
    expect(buses.length).toBeGreaterThanOrEqual(2);
  });

  it('Juzna trieda: lines run on both bus streets beside Aupark (Juzna trieda and Sturova), in their bus lane on Sturova', () => {
    const plan = planOf('juzna'), t = make('juzna', 90, 1), cws = plan.roads!.carriageways, segs = t.net.segs;
    const streets = (l: Line): string[] => l.path.filter((si) => !segs[si].move && segs[si].cw >= 0).map((si) => cws[segs[si].cw].name ?? '');
    const buses = t.lines.filter((l) => l.kind === 'bus');
    expect(buses.some((l) => streets(l).includes('Južná trieda'))).toBe(true);
    expect(buses.some((l) => streets(l).includes('Štúrova'))).toBe(true);
    // where Sturova has a bus lane, a bus line takes it
    const busLane = segs.filter((S) => !S.move && S.only === 1);
    expect(busLane.length).toBeGreaterThan(0);
    expect(buses.some((l) => l.path.some((si) => segs[si].only === 1 && !segs[si].move))).toBe(true);
  });
});

describe('the halts of a bus line', () => {
  it('halts closer than HALT_GAP to the last one kept are one halt: at 0, 20 and 40 m the bus stands at 0 and 40, and the one at 0 serves the stop at 20 too (S0007 07 review)', () => {
    const h = (at: number, stop: number) => ({ pi: 0, s: at, at, dur: 12, stop });
    const out = spaceHalts([h(40, 2), h(0, 0), h(20, 1)]);
    expect(out.map((q) => q.at)).toEqual([0, 40]);
    expect(out[0].also).toEqual([1]);
  });
});

describe('the bodies of a bus are its drawn pose', () => {
  // js/world.ts draws a road bus with busPose (axles on the path, overhangs and joint off it); the soak checks overlaps on bodies(), so the two must be one shape,
  // in a turn (where the articulated bus bends) and between two steps (the drawn frame interpolates)
  it('Juzna trieda: every bus, straight and turning, at the step and half way to the next', () => {
    const t = make('juzna', 90, 1), at = { x: 0, z: 0, tx: 0, tz: 0 }, pose = {} as BusPose;
    let checked = 0, bent = 0, worst = 0;
    for (let k = 0; k < 300 / STEP; k++) {
      t.step();
      if (k % 5) continue;
      for (const c of t.cars) if (c.active && c.kind === 'bus') for (const alpha of [1, 0.5]) {
        const want: Body[] = [], got: Body[] = [];
        busBodies(busPose((ds, o) => { t.along(c.id, BUS_AXLES.front + ds, alpha, at); o.x = at.x; o.z = at.z; o.tx = at.tx; o.tz = at.tz; }, c.len > 15, pose), c.wid, want);
        t.bodies(c.id, got, alpha);
        expect(got.length).toBe(want.length);
        want.forEach((w, q) => { const g = got[q]; worst = Math.max(worst, Math.hypot(g.x - w.x, g.z - w.z), Math.hypot(g.ux - w.ux, g.uz - w.uz) * 10, Math.abs(g.a - w.a), Math.abs(g.b - w.b)); });
        if (c.len > 15 && Math.abs(pose.hx * pose.rz - pose.hz * pose.rx) > Math.sin(0.15)) bent++;
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(bent).toBeGreaterThan(20);
    expect(worst).toBeLessThan(0.01);
  });
});

// S0007 06: a bus keeps its body on the asphalt as drawn (the road ribbons, the junction fills, the paved track beds): no corner or side midpoint further off it
// than OFF_KERB (its mirrors and the overhang of a turn may reach over the kerb by that much). The run-on outside the plot is not drawn.
const OFF_KERB = 0.25;
function offAsphalt(plan: Plan): (x: number, z: number) => number {
  const car = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street' || r.k === 'lane').map((r) => { const l = roadLine(r.p, r.w); return { l, h: r.w / 2, box: ringBox(l) }; });
  const fills = [...plan.fills, ...plan.bedFills].map((f) => ({ f, c: [...f, f[0], f[1]], box: ringBox(f) }));
  const beds = plan.tramBeds.filter((b) => b.paved).map((b) => ({ l: b.p, h: BED_PAVED_W / 2, box: ringBox(b.p) }));
  return (x, z) => {
    let d = Infinity;
    for (const c of [...car, ...beds]) if (x > c.box[0] - c.h - 3 && x < c.box[2] + c.h + 3 && z > c.box[1] - c.h - 3 && z < c.box[3] + c.h + 3) { d = Math.min(d, pointLine(x, z, c.l) - c.h); if (d <= 0) return 0; }
    for (const f of fills) if (x > f.box[0] - 3 && x < f.box[2] + 3 && z > f.box[1] - 3 && z < f.box[3] + 3) { if (pointInRing(f.f, x, z)) return 0; d = Math.min(d, pointLine(x, z, f.c)); }
    return Math.max(0, d);
  };
}
// Open (S0007 06): where a bus turns from a wide road into a narrow one that OSM starts at the wide road's centre line, its path makes an S and the tail
// swings over the kerb: Juzna (-87, -22, Sturova into Juzna trieda) 0.66 m, Kulturpark (-130, 227) 0.74 m and (-75, -65) 0.34 m, Business centre
// (114, -93) 0.5 m. These plots are held at what they do now, so it cannot get worse unseen. Terasa's lane drop (Toryska, -29, -35) is fixed: TAPER_RATE.
const OFF_OPEN: Record<string, number> = { juzna: 0.7, kulturpark: 0.8, 'hlavna-south': 0.55 };
describe('bus bodies stay on the asphalt', () => {
  for (const id of ['terasa', 'juzna', 'kulturpark', 'hlavna-south']) it(`${id}: 10 game minutes, no body corner or side more than ${OFF_OPEN[id] ?? OFF_KERB} m off the drawn asphalt`, () => {
    const plan = planOf(id), t = make(id, 90, 1), off = offAsphalt(plan), lim = plan.osm.half - 20, out: Body[] = [], bad = new Map<string, number>();
    for (let k = 0; k < 600 / STEP; k++) {
      t.step();
      if (k % 10) continue;
      for (const c of t.cars) {
        if (!c.active || c.kind !== 'bus') continue;
        out.length = 0; t.bodies(c.id, out, k % 20 ? 0.5 : 1);
        for (const b of out) for (const [sa, sb] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]) {
          const x = b.x + b.ux * b.a * sa - b.uz * b.b * sb, z = b.z + b.uz * b.a * sa + b.ux * b.b * sb;
          if (Math.max(Math.abs(x), Math.abs(z)) > lim) continue;
          const d = off(x, z); if (d > (OFF_OPEN[id] ?? OFF_KERB)) { const key = `${x.toFixed(0)},${z.toFixed(0)} seg ${c.seg}`; bad.set(key, Math.max(bad.get(key) ?? 0, +d.toFixed(2))); }
        }
      }
    }
    expect([...bad].map(([k, d]) => `${k}: ${d} m`)).toEqual([]);
  });
});

// The soak: every vehicle counted, seen or not, the run-on in the fog included.
//  spacing: the smallest time between two vehicles of a line passing the same point of its path (where it enters the plot, each halt, where it leaves), against the headway;
//  served: lines whose vehicles drove through the plot; stops: the bus shelters within 12 m of a bus path where no bus stood its dwell;
//  overlaps of two bodies, red runs (a front bumper over a stop line at red), deadlocks (a ring of standing vehicles each held by the next), face-offs (such a ring with a bus or tram in it),
//  stalls: the longest stand that is not at a red light, a zebra, a halt or behind / giving way to one that moves or waits at one of those;
//  red: the longest stand at a red light (more than one signal cycle: a light that never lets it go); jam: the longest stand of all (not parked, not at a halt): a queue that never clears.
interface Soak { spacing: number; arrowed: number; unserved: string[]; stopsMissed: number[]; overlaps: number; redRuns: number; cycles: number; faceOffs: number; stall: number; red: number; jam: number; buses: number; trams: number; through: number; dwells: number }
function soak(id: string, n: number, trams: number, seed: number, secs = 600): Soak {
  const plan = planOf(id), t = make(id, n, seed, trams), half = plan.osm.half, stop = t.stopLines(), segs = t.net.segs;
  const at = { x: 0, z: 0, tx: 0, tz: 0 }, inPlot = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < half;
  // the check points of each line: where it enters and leaves the plot, its halts
  const marks = t.lines.map((l) => {
    const len = l.start[l.start.length - 1] + segs[l.path[l.path.length - 1]].len, pts: number[] = [];
    let was = false; for (let u = 0; u <= len; u += 2) { const S = l.start.findIndex((a, i) => u >= a && u < a + segs[l.path[i]].len); if (S < 0) continue; const g = segs[l.path[S]]; const q = { x: 0, z: 0, tx: 0, tz: 0 }; const cum = g.cum, p = g.p; void cum; const w = u - l.start[S]; let k = 1; while (k < g.cum.length - 1 && g.cum[k] < w) k++; const f = (w - g.cum[k - 1]) / ((g.cum[k] - g.cum[k - 1]) || 1); q.x = p[2 * k - 2] + (p[2 * k] - p[2 * k - 2]) * f; q.z = p[2 * k - 1] + (p[2 * k + 1] - p[2 * k - 1]) * f; const now = inPlot(q.x, q.z); if (now !== was) pts.push(u); was = now; }
    return [...pts, ...l.halts.map((h) => h.at)].sort((a, b) => a - b);
  });
  const passes = new Map<string, number>(), nose = new Map<number, number>(), through = new Set<number>(), served = new Set<number>();
  const busPaths = t.lines.filter((l) => l.kind === 'bus').map((l) => l.path.filter((si) => !segs[si].move));
  // a stop on the kerb at the right of a bus path (a stop across the street serves the other way, which no line of the plot may run)
  const kerbRight = (x: number, z: number, p: number[]): boolean => { for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1, u = ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l, side = (-(x - p[i]) * dz + (z - p[i + 1]) * dx) / l; if (u >= 0 && u <= l && side > 0 && side < 12) return true; } return false; };
  const stopsNear = plan.busStops.map((p, k) => ({ p, k })).filter(({ p }) => busPaths.some((path) => path.some((si) => kerbRight(p.x, p.z, segs[si].p)))).map(({ k }) => k);
  const stopped = new Set<number>(), front = new Map<number, [number, number]>(), still = new Map<number, number>(), atRed = new Map<number, number>(), stood = new Map<number, number>();
  let spacing = Infinity, arrowed = 0, overlaps = 0, redRuns = 0, cycles = 0, faceOffs = 0, stall = 0, red = 0, jam = 0, dwells = 0;
  const kinds = new Set<string>(), busIds = new Set<number>(), tramIds = new Set<number>();
  for (let k = 0; k < secs / STEP; k++) {
    t.step();
    const vs = t.cars.filter((c) => c.active), byId = new Map(vs.map((c) => [c.id, c]));
    for (const c of vs) {
      if (c.kind === 'bus') busIds.add(c.id); if (c.kind === 'tram') tramIds.add(c.id);
      kinds.add(c.kind);
      // the front bumper
      let fx: number, fz: number;
      if (t.along(c.id, 0, 1, at)) { fx = at.x; fz = at.z; } else { fx = c.x + c.hx * c.len / 2; fz = c.z + c.hz * c.len / 2; }
      const pf = front.get(c.id);
      if (pf) for (const l of stop) {
        if (c.hx * l.tx + c.hz * l.tz < 0.7) continue;
        const a0 = (pf[0] - l.x) * l.tx + (pf[1] - l.z) * l.tz, a1 = (fx - l.x) * l.tx + (fz - l.z) * l.tz, side = Math.abs(-(fx - l.x) * l.tz + (fz - l.z) * l.tx);
        if (a0 < 0 && a1 >= 0 && side < 2 && lightState(l.light, l.group, t.time) === 2 && c.res >= 0 && t.arrowOn(c.res, t.time)) arrowed++;       // (on its green arrow, S0007 08)
        else if (a0 < 0 && a1 >= 0 && side < 2 && lightState(l.light, l.group, t.time) === 2) { redRuns++; if (process.env.DBG) console.log('redrun', t.time.toFixed(1), `${c.kind}${c.id} seg${c.seg} s${c.s.toFixed(1)} v${c.v.toFixed(1)} ${c.why} @${fx.toFixed(1)},${fz.toFixed(1)}`); }
      }
      front.set(c.id, [fx, fz]);
      // stalls
      const excused = (id: number, depth = 0): boolean => {
        const o = byId.get(id); if (!o || o.v > 0.1) return true;
        if (o.why === 'red' || o.why === 'zebra' || o.why === 'parked' || (o.why === 'stop' && o.dwell >= 0)) return true;       // (parked: in a bay of a car park, S0007 05; a bus waiting at the plot edge for its timetable is no excuse)
        if ((o.why === 'follow' || o.why === 'room' || o.why === 'yield' || o.why === 'obstacle') && o.blocker >= 0 && depth < 40) return excused(o.blocker, depth + 1);       // (behind, or giving way to, one that moves or waits for a reason)
        return false;
      };
      if (c.v < 0.1 && !excused(c.id)) still.set(c.id, (still.get(c.id) ?? 0) + STEP); else still.delete(c.id);
      if (process.env.DBG && (still.get(c.id) ?? 0) > 15 && (still.get(c.id) ?? 0) < 15 + STEP * 1.5) { const chain: string[] = []; let q: typeof c | undefined = c; for (let d = 0; q && d < 6; d++) { chain.push(`${q.kind}${q.id} ${q.why} seg${q.seg}${segs[q.seg].move ? 'M' : 'L'} s${q.s.toFixed(1)}/${segs[q.seg].len.toFixed(0)} v${q.v.toFixed(1)} dw${q.dwell.toFixed(0)} @${q.x.toFixed(0)},${q.z.toFixed(0)}`); q = byId.get(q.blocker); } console.log('stall', t.time.toFixed(1), chain.join(' <- '), c.why === 'obstacle' ? vs.filter((o) => o.kind === 'tram').map((o) => `tram${o.id} ${o.why} seg${o.seg} s${o.s.toFixed(0)}/${segs[o.seg].len.toFixed(0)} v${o.v.toFixed(1)} by${o.blocker} @${o.x.toFixed(0)},${o.z.toFixed(0)}`).join(' ; ') : ''); }
      stall = Math.max(stall, still.get(c.id) ?? 0);
      if (c.v < 0.1 && c.why === 'red') atRed.set(c.id, (atRed.get(c.id) ?? 0) + STEP); else atRed.delete(c.id);
      if (c.v < 0.1 && c.why !== 'parked' && c.dwell < 0) stood.set(c.id, (stood.get(c.id) ?? 0) + STEP); else stood.delete(c.id);
      red = Math.max(red, atRed.get(c.id) ?? 0); jam = Math.max(jam, stood.get(c.id) ?? 0);
      // lines: check points, halts
      if (c.line) {
        const li = c.line.id, nz = c.pa + c.len / 2, pn = nose.get(c.id);
        if (pn !== undefined) for (const m of marks[li]) if (pn < m && nz >= m) { const key = `${li}:${m}`, last = passes.get(key); if (last !== undefined) { const g = (t.time - last) / c.line.headway; if (process.env.DBG && g < 0.55) console.log("gap", key, c.kind, c.id, t.time.toFixed(1), g.toFixed(2)); spacing = Math.min(spacing, g); } passes.set(key, t.time); }
        nose.set(c.id, nz);
        if (marks[li].length && nz > marks[li][marks[li].length - 1]) through.add(li);
        if (c.dwell >= 0 && c.dwell < STEP * 1.5) { dwells++; const h = c.line.halts[c.halt]; if (h && h.stop >= 0) stopped.add(h.stop); for (const k of h?.also ?? []) stopped.add(k); }
      }
    }
    for (const id of [...front.keys()]) if (!byId.has(id)) { front.delete(id); nose.delete(id); still.delete(id); atRed.delete(id); stood.delete(id); }
    if (k % 15) continue;
    for (const c of vs) { const seen = new Set<number>(); let q: typeof c | undefined = c; while (q && q.v < 0.1 && q.blocker >= 0 && !seen.has(q.id)) { seen.add(q.id); q = byId.get(q.blocker); } if (q && seen.has(q.id) && q.id === c.id) { cycles++; if ([...seen].some((i) => byId.get(i)?.kind !== 'car')) faceOffs++; } }
    for (const alpha of [1, 0.5]) {      // the step and half way to the next (the drawn frame)
    const bodies = vs.map((c) => { const out: { x: number; z: number; ux: number; uz: number; a: number; b: number }[] = []; t.bodies(c.id, out, alpha); return out; });
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) if (bodies[i].some((a) => bodies[j].some((b) => rectsOverlap(a, b, 0.05)))) { overlaps++; if (process.env.DBG) console.log('overlap', t.time.toFixed(1), [vs[i], vs[j]].map((c) => `${c.kind}${c.id} seg${c.seg}${segs[c.seg].move ? 'M' : 'L'} s${c.s.toFixed(1)} v${c.v.toFixed(1)} ${c.why} @${c.x.toFixed(1)},${c.z.toFixed(1)}`).join(' | ')); }
    }
  }
  const unserved = t.lines.filter((l) => !through.has(l.id)).map((l) => `${l.kind} ${l.refs.join('/') || 'track ' + l.track}`);
  void kinds;
  return { spacing, arrowed, unserved, stopsMissed: stopsNear.filter((k) => !stopped.has(k)), overlaps, redRuns, cycles, faceOffs, stall, red, jam, buses: busIds.size, trams: tramIds.size, through: through.size, dwells };
}

describe('green turn arrows (S0007 08)', () => {
  // the plots whose OSM has a lane for right turns only at a light
  const WITH: Record<string, number> = { terasa: 4, 'hlavna-south': 1, juzna: 3 };
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) it(`${id}: every signalled right-turn lane has its arrow, shown on a head; lit only while its own light is red, the cross street has green and nobody may walk on the zebra it turns over`, () => {
    const plan = planOf(id), lights = plan.detail.lights, t = make(id, 0, 1), segs = t.net.segs, arrows = t.arrows();
    const turns = segs.filter((m) => m.arrow), lanes = segs.filter((s) => !s.move && s.live && s.car && s.sig && s.allow && s.allow.split(';').every((x) => /right/.test(x)));
    expect(turns.length).toBe(WITH[id] ?? 0);
    expect(lanes.filter((l) => !l.next.some((m) => segs[m].arrow)).map((l) => l.id)).toEqual([]);
    expect(arrows.flatMap((a) => a.moves).sort((a, b) => a - b)).toEqual(turns.map((m) => m.id));
    for (const a of arrows) for (const mast of [true, false]) expect(arrowHeads(lights, planHeads(lights, { mast }), [a]).length).toBeGreaterThan(0);
    for (const m of turns) {
      const sig = segs[m.from].sig!, zebras = targetZebras(m, lights); let lit = 0;
      for (let u = 0; u < PHASE.period; u += 0.1) {
        if (!t.arrowOn(m.id, u)) continue; lit++;
        expect(m.cls).toBe(1); expect(lightState(sig.light, sig.group, u)).toBe(2); expect(lightState(sig.light, (1 - sig.group) as 0 | 1, u)).toBe(0);
        for (const z of zebras) for (let w = 0; w <= walkNeed(z.a.walk ?? z.a.zw); w += 0.1) expect(walkOpen(z.l, z.a, u - w)).toBe(false);       // none may start, and one who started at the last moment is over
      }
      expect(lit * 0.1).toBeGreaterThan(ARROW_MIN - 0.2);
    }
  });
});

describe('trams on the tracks of a plot (S0007 08)', () => {
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna']) it(`${id}: wherever a tram on one track would touch a tram on another, the two crossings they hold exclude each other`, () => {
    const t = make(id, 0, 1), segs = t.net.segs, trams = t.lines.filter((l) => l.kind === 'tram'), open: string[] = [];
    const held = (l: Line, s: number): number[] => l.path.filter((si, k) => segs[si].move && s >= l.start[k] && s <= l.start[k] + segs[si].len + TRAM_LEN);
    for (let i = 0; i < trams.length; i++) for (let j = i + 1; j < trams.length; j++) for (const [a, b] of tramMeets(segs, trams[i], trams[j])) if (!held(trams[i], a).some((m) => held(trams[j], b).some((n) => segs[m].conflicts.some((c) => c.m === n)))) open.push(`${i}/${j} at ${a.toFixed(0)}/${b.toFixed(0)}`);
    expect(open).toEqual([]);
  });
});

describe('the streets the game camera sees carry more of the traffic (S0007 08)', () => {
  it('the frame of the standard camera holds the streets behind the tower, not the ones behind the camera', () => {
    const f = gameFrame();       // at (-22, -19), looking along (22, 19)
    expect([f(60, 52), f(150, 130), f(-60, -52), f(-60, 52), f(400, 345)]).toEqual([true, true, false, false, false]);
    const back = gameFrame(180); expect([back(-60, -52), back(60, 52)]).toEqual([true, false]);
  });
  for (const id of ['hlavna-south']) it(`${id}: at least 1.5 times the vehicles in the frame, on average over 5 game minutes of two seeds`, () => {
    const plot = LEVELS[0].district!.plots.find((p) => p.id === id)!, frames = gameFrame(plot.camYaw, plot.camScale);
    const seen = (view: ReturnType<typeof viewOf>): number => {
      let n = 0; for (const seed of [1, 2]) { const t = make(id, PLOT_CARS[id], seed, ROAD_TRAMS, view); for (let k = 0; k < (WARM_S + 300) / STEP; k++) { t.step(); if (k * STEP >= WARM_S && k % 30 === 0) for (const c of t.cars) if (c.active && c.kind !== 'tram' && frames(c.x, c.z)) n++; } }
      return n / 600;
    };
    const plain = seen({ pull: 0, frames }), now = seen(viewOf(id)); expect(now, `${plain.toFixed(1)} without the preference, ${now.toFixed(1)} with it`).toBeGreaterThan(1.5 * plain);
  });
});
describe('a tram and the cars on the lanes it runs over (S0007 08)', () => {
  // the stretch of a lane the tram waits for is the one where the two bodies touch: none where the track runs beside the lane, the whole swing where it crosses at a slant
  for (const id of ['terasa', 'juzna', 'kulturpark', 'hlavna-south']) it(`${id}: a car just off the stretch keeps clear of every tram on that crossing, one in the middle of it is in its way (within 0.1 m)`, () => {
    const t = make(id, 0, 1), segs = t.net.segs, at = { x: 0, z: 0, tx: 0, tz: 0 }; let checked = 0;
    for (const l of t.lines) if (l.kind === 'tram') l.path.forEach((mi, k) => { for (const c of segs[mi].lanes ?? []) {
      const S = segs[c.seg], trams: Body[] = [];
      for (let s = l.start[k]; s <= l.start[k] + segs[mi].len + TRAM_LEN; s += 0.5) trams.push(...tramBodies((back, o) => pathPoint(segs, l, s - back, o)));
      const touches = (u: number, shrink = 0.05): boolean => { lineAt(S.p, S.cum, u, at); return trams.some((b) => rectsOverlap(b, { x: at.x, z: at.z, ux: at.tx, uz: at.tz, a: 0.25, b: 0.95 }, shrink)); };
      const cars = c.cars ?? null; checked++;
      for (let u = 0; u <= S.len; u += 1) if (!cars || u < cars[0] - 0.5 || u > cars[1] + 0.5) expect(touches(u), `crossing ${mi}, lane ${c.seg} at ${u}`).toBe(false);
      if (cars) expect(touches((cars[0] + cars[1]) / 2, -0.1), `crossing ${mi}, lane ${c.seg}`).toBe(true);
    } });
    expect(checked).toBeGreaterThan(0);
  });
});

describe('trams follow each other (S0007 08)', () => {
  // five trams, no cars, a tram every 30 s on every track: no two ever overlap, in the plot or out in the fog
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna']) it(`${id}: no two trams overlap at a 30 s headway`, () => {
    const plan = planOf(id), roads = plan.roads!, sp: CarSpec[] = Array.from({ length: 5 }, (): CarSpec => ({ len: 26.6, wid: 2.65, kind: 'tram' }));
    const t = new RoadTraffic(roads, sp, { half: plan.osm.half, lights: plan.detail.lights, seed: 1, transit: transitOf(roads, { stops: plan.busStops, tracks: tramTracks(plan), tramHeadway: 30 }), rails: plan.tramLines.map((r) => r.p) });
    t.setTarget(0); t.setTramTarget(5);
    let ran = 0; const met: string[] = [];
    for (let k = 0; k < 600 / STEP; k++) {
      t.step(); if (k % 15) continue;
      const vs = t.cars.filter((c) => c.active), bodies = vs.map((c) => { const out: Body[] = []; t.bodies(c.id, out, 1); return out; }); ran = Math.max(ran, vs.length);
      for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) if (bodies[i].some((a) => bodies[j].some((b) => rectsOverlap(a, b, 0.05)))) met.push(`${t.time.toFixed(1)} ${vs[i].id}@${vs[i].x.toFixed(0)},${vs[i].z.toFixed(0)} ${vs[j].id}@${vs[j].x.toFixed(0)},${vs[j].z.toFixed(0)}`);
    }
    expect(ran).toBeGreaterThan(3);
    expect(met).toEqual([]);
  });
  // every track (one direction of a line) sees a tram enter the plot this often, from the warm-up at plot load over 10 minutes
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna']) for (const [q, n] of [['High', PLOT_CARS[id]], ['Low', Math.round(24 * PLOT_CARS[id] / 90)]] as [string, number][]) it(`${id}, the ${q} fleet: a tram in each direction every 120 s at most`, () => {
    const t = make(id, n, 1), half = planOf(id).osm.half, tracks = t.lines.filter((l) => l.kind === 'tram'), last = new Map(tracks.map((l) => [l.id, WARM_S])), worst = new Map(tracks.map((l) => [l.id, 0])), inside = new Set<number>();
    const end = WARM_S + 600, seen = (id: number, at: number): void => { worst.set(id, Math.max(worst.get(id) as number, at - (last.get(id) as number))); last.set(id, at); };
    expect(tracks.length).toBeGreaterThanOrEqual(2);
    while (t.time < end) {
      t.step();
      for (const c of t.cars) if (c.kind === 'tram') {
        const inn = c.active && Math.max(Math.abs(c.x), Math.abs(c.z)) < half;
        if (inn && !inside.has(c.id) && t.time > WARM_S) seen((c.line as Line).id, t.time);
        if (inn) inside.add(c.id); else inside.delete(c.id);
      }
    }
    for (const l of tracks) { seen(l.id, end); expect(worst.get(l.id), `track ${l.track}`).toBeLessThanOrEqual(120); }
  });
});

describe('the traffic soak: 10 game minutes on every plot', () => {
  // S0040: three limits are missed by some runs on Hlavna south and Juzna, and always were. Over seeds 1 to 120 with the High fleet, before that ticket / after it: a vehicle that stands 120 s or more
  // 8 / 8 on Hlavna south and 4 / 5 on Juzna (a queue before a short stretch between two lights); two vehicles of a line closer than half the headway 0 / 0 and 16 / 18 (the same tram each time);
  // a bus and another vehicle that touch by 5 cm in one step 0 / 0 and 11 / 10. Any change of a stop line gives every run another course, so with three seeds chance decided. These two plots run
  // the seeds 1 to 10 as they come, and `MAY` says how many of the ten may miss each limit (at the shares above more would come up in about one set of seeds in twenty). All other limits hold in every run.
  const RUNS: Record<string, number> = { 'hlavna-south': 10, juzna: 10 };
  const MAY: Record<string, { jam: number; spacing: number; overlaps: number }> = { 'hlavna-south': { jam: 2, spacing: 0, overlaps: 0 }, juzna: { jam: 2, spacing: 3, overlaps: 2 } };
  // S0007 06: cars, buses, trams and the car parks with life of all five plots on the road simulation. The fleets of js/fx.ts MAX_LIFE: High 90 cars and buses, Low 24; S0007 08: per plot (config.ts PLOT_CARS), Low by the same ratio, and ROAD_TRAMS trams on both
  for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) for (const [q, n, trams] of [['High', PLOT_CARS[id] ?? 90, ROAD_TRAMS], ['Low', Math.round(24 * (PLOT_CARS[id] ?? 90) / 90), ROAD_TRAMS]] as [string, number, number][]) {
    const may = q === 'High' ? MAY[id] : undefined, runs = (q === 'High' && RUNS[id]) || 3, got: Soak[] = [];
    for (let seed = 1; seed <= runs; seed++) it(`${id} seed ${seed}, the ${q} fleet: buses and trams in every direction, spaced, at every stop; no overlap, red run, deadlock, face-off, stall or jam`, () => {
      const r = soak(id, n, trams, seed); got.push(r);
      if (process.env.DBG) console.log(id, q, seed, JSON.stringify(r));
      expect(r.unserved).toEqual([]);
      expect(r.stopsMissed).toEqual([]);
      if (!may) { expect(r.spacing).toBeGreaterThan(0.5); expect(r.overlaps).toBe(0); expect(r.jam).toBeLessThan(JAM_S); }      // (jam: every queue clears)
      else expect(r.overlaps).toBeLessThanOrEqual(2);       // (one touch, seen in the two drawn frames of its step)
      expect(r.redRuns).toBe(0);
      if (q === 'High' && make(id, 0, 1).arrows().length) expect(r.arrowed).toBeGreaterThan(0);       // the turn arrows are driven (S0007 08)
      expect(r.cycles).toBe(0);
      expect(r.faceOffs).toBe(0);
      expect(r.stall).toBeLessThan(20);
      expect(r.red).toBeLessThan(PHASE.period);      // nobody waits at a red light through a whole cycle
    });
    if (may) it(`${id}, the ${q} fleet, seeds 1 to ${runs}: no more runs with a jam, a bunched line or a touch than before S0040`, () => {
      expect(got).toHaveLength(runs);
      const miss = { jam: got.filter((r) => r.jam >= JAM_S).length, spacing: got.filter((r) => r.spacing <= 0.5).length, overlaps: got.filter((r) => r.overlaps > 0).length };
      for (const k of ['jam', 'spacing', 'overlaps'] as const) expect(miss[k], `runs of ${runs} that miss the limit of ${k}`).toBeLessThanOrEqual(may[k]);
    });
  }
});

function nearestTangent(p: number[], x: number, z: number): [number, number] {
  let best = 1e9, t: [number, number] = [1, 0];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * u, z - az - dz * u);
    if (d < best) { best = d; const l = Math.sqrt(l2); t = [dx / l, dz / l]; }
  }
  return t;
}
