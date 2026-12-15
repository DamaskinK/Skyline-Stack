// Bus and tram lines on the road-plan traffic (S0007 04), plain data, no Three.js. The simulation (js/core/road-traffic.ts) drives the vehicles; this module
// says where they go and when they start:
//  - Bus lines: every OSM route=bus relation of the plot (js/core/road-plan.ts `lines`) becomes a path through the lane network that follows its ways in their
//    direction, from a plot edge to a plot edge. The path keeps to the bus lane where the street has one, else to the right lane (a turn ahead may need another).
//    Relations that come out as the same path are one line (their refs together). The halts are the real bus stops beside the path (the shelters of the plan).
//  - Tram lines: every running track of the plot (the line of rails a tram drives one way, with its run-on into the fog at both ends) becomes a chain of
//    track lanes and crossings. A crossing is the stretch where the track runs over car moves or lanes (or another track): it is a move of its own, sharing
//    stretches with the car moves like two moves of a junction, so cars and trams hold the same reservations. A signal stop line just before a crossing is
//    the tram's stop line there.
//  - Timetable: each line releases a vehicle every `headway` seconds (lines of one kind start staggered). A vehicle that cannot start on time (no free slot,
//    the first lane full) starts as soon as it can, and the next one a whole headway later, so two vehicles of a line never start closer than the headway.
//    At a halt a vehicle stands its dwell, and longer while the one before it left that halt less than HOLD x headway ago (at most HOLD_MAX s more): buses
//    and trams of a line do not close up into a column.
import { CRUISE, cumOf, lineAt, newSeg, pathPoint, besideLanes, R_OUT, stopMarks, STOP_GAP, tramBodies } from './road-traffic.js';
import { rectsOverlap } from './boxes.js';
import { BUS_AXLES, busBodies, busPose } from './bus-pose.js';
import type { BusPose } from './bus-pose.js';
import type { Body, Car, Line, Net, Pt, RoadTraffic, Seg, Transit } from './road-traffic.js';
import type { RoadPlan } from './road-plan.js';
import type { Light } from './street-detail.js';
import { pointAt, snapStops } from './tram-route.js';
import type { Route } from './tram-route.js';
import { TRANSIT } from '../config.js';
export { TRANSIT };       // (balance numbers in js/config.ts, S0007 07 review)

export const ROUTE_NEAR = 7.5;         // m: a lane point this close to a route way (driven the same way) lies on the route
export const OFF_ROUTE = 25;           // cost factor of a metre of path off the route
export const STOP_REACH = 9;           // m: a stop post this far to the right of a lane centre is a stop of the buses on it
export const HALT_IN = 20, HALT_SHIFT = 45;        // m: a bus halts with its front at least HALT_IN into a lane (an articulated bus is 18.75 m), at most HALT_SHIFT from the stop's own spot
export const BUS_DOOR = 3, BUS_NOSE = 2.75;         // m: the front axle stands BUS_DOOR past the post, the front bumper BUS_NOSE ahead of the axle
export const TRAM_SIDE = 9;            // m: a track this far beside the line of a signal arm (in the median of a divided road) obeys the arm's stop line
export const W_SIDE = 2.9;             // m: a lane running beside a track this close to it shares the stretch (a bus is 2.55 m wide, a tram 2.65 m)
export const W_TRAM = 3.6;             // m: a car or tram line this close to a track shares the stretch with the tram
export const TRAM_LANE_MIN = 32;       // m: two crossings of a track closer than this are one (a tram never waits between them)
export const TRAM_LEN = 26.6, TRAM_END_FAR = 240;  // m: a tram; a track runs only when both its ends are this far from the plot centre (it enters and leaves out of view)

export interface StopPost { x: number; z: number }
/** A running tram track: its line (driven from the first point to the last), the halts (front of the tram, m along `p`) and the run-on before and after it. */
export interface TramTrack { p: number[]; stops: number[]; ext: [number, number]; line: number }
export interface TransitInput { stops: StopPost[]; tracks?: TramTrack[]; busHeadway?: number; tramHeadway?: number }

/** The tracks a tram runs on (the rails of the placement plan, js/core/placement.ts): long enough, both ends far out, the ones nearest the tower first (four at most). */
export function tramTracks(plan: { tramLines: Route[]; platforms: { s: number; line: number }[]; osm: { stops?: [number, number][] } }): TramTrack[] {
  const lines = plan.tramLines;
  const stopsOf = (r: Route, li: number): number[] => { const m = plan.platforms.filter((p) => p.line === li).map((p) => Math.min(r.len - 2, p.s + 8.0)); return m.length ? m.sort((a, b) => a - b) : snapStops(r, plan.osm.stops || [], 16, 60); };
  const dOf = (r: Route): number => { let d = 1e9; for (let i = 0; i < r.p.length; i += 2) d = Math.min(d, Math.hypot(r.p[i], r.p[i + 1])); return d; };
  const endsFar = (r: Route): boolean => { const n = r.p.length; return Math.min(Math.hypot(r.p[0], r.p[1]), Math.hypot(r.p[n - 2], r.p[n - 1])) >= TRAM_END_FAR; };
  const edgeRun = (x: number, z: number): number => Math.max(50, 370 - Math.hypot(x, z));       // so a tram enters and leaves past the fog (320 m)
  return lines.map((r, li) => ({ r, li })).filter(({ r }) => r.len > TRAM_LEN + 40 && endsFar(r)).sort((a, b) => (Math.floor(dOf(a.r) / 8) - Math.floor(dOf(b.r) / 8)) || b.r.len - a.r.len).slice(0, 4)
    .map(({ r, li }) => ({ p: r.p, stops: stopsOf(r, li), ext: [edgeRun(r.p[0], r.p[1]), edgeRun(r.p[r.p.length - 2], r.p[r.p.length - 1]) + TRAM_LEN] as [number, number], line: li }));
}

/** The lines of a plot and their timetable, for `new RoadTraffic(plan, specs, { transit: transitOf(plan, input) })`. */
export function transitOf(plan: RoadPlan, input: TransitInput): (net: Net, lights: Light[], half: number) => Transit {
  return (net, lights, half) => {
    const lines: Line[] = [];
    for (const l of busLines(net, plan, input.stops, half)) lines.push({ ...l, id: lines.length, headway: input.busHeadway ?? TRANSIT.busHeadway, ...edgesOf(net.segs, l, half) });
    const tracks = (input.tracks ?? []).map((tr) => ({ ...tr, ext: [...tr.ext] as [number, number] })), dirs = runOnDirs(tracks), full = tracks.map((tr, i) => trackRunOn(tr, dirs[i]));
    tracks.forEach((tr, ti) => {
      const l = addTrack(net, tr, ti, full, lights, half); if (!l) return;
      lines.push({ ...l, id: lines.length, headway: input.tramHeadway ?? TRANSIT.tramHeadway, ...edgesOf(net.segs, l, half) });
    });
    busPairs(net.segs, lines); swingGaps(net.segs, lines);
    const trams = lines.filter((l) => l.kind === 'tram');
    for (let i = 0; i < trams.length; i++) for (let j = i + 1; j < trams.length; j++) trackConflicts(net.segs, trams[i], trams[j]);
    return timetable(lines);
  };
}

// ── the timetable ──
/** The arcs where a path enters and leaves the plot square. */
function edgesOf(segs: Seg[], l: Omit<Line, 'id' | 'headway'>, half: number): { gate?: number; exit?: number } {
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }; let gate: number | undefined, exit: number | undefined;
  l.path.forEach((si, j) => { const S = segs[si]; for (let s = 0; s <= S.len; s += 2) { lineAt(S.p, S.cum, s, pt); if (Math.max(Math.abs(pt.x), Math.abs(pt.z)) < half) { gate ??= l.start[j] + s; exit = l.start[j] + s; } } });
  return { gate, exit };
}

function timetable(lines: Line[]): Transit {
  const due: number[] = [], left = new Map<number, number>();
  // one bus of a line in the plot at a time: the next is released once the one ahead has left the plot, and late enough that (at cruise) the two pass
  // both plot edges at least TRANSIT.space headways apart. A vehicle delayed in the town never brings the next one on as a column; the next waits unreleased,
  // so nothing stands at the plot edge.
  const lastOf: number[] = [], entered = new Map<number, number>(), exited = new Map<number, number>();
  const gap = (l: Line): number => TRANSIT.space * l.headway;
  const reset = (): void => {
    left.clear(); lastOf.length = 0; entered.clear(); exited.clear();
    for (const kind of ['bus', 'tram'] as const) { const of = lines.filter((l) => l.kind === kind); of.forEach((l, j) => { due[l.id] = j * l.headway / of.length; }); }
  };
  reset();
  return {
    lines, reset,
    step(s: RoadTraffic, t: number): void {
      for (const c of s.cars) { const l = c.line; if (!c.active || !l || l.gate === undefined || l.exit === undefined) continue; if (!entered.has(c.id) && c.pa >= l.gate) entered.set(c.id, t); if (!exited.has(c.id) && c.pa >= l.exit) exited.set(c.id, t); }
      for (const kind of ['bus', 'tram'] as const) {
        const waiting = lines.filter((l) => l.kind === kind && due[l.id] <= t + 1e-9).sort((a, b) => due[a.id] - due[b.id] || a.id - b.id);
        for (const l of waiting) {
          const k = lastOf[l.id], p = k === undefined ? null : s.cars[k], on = !!p && p.active && p.line === l;
          if (on && l.gate !== undefined && l.exit !== undefined) {
            const q = p as Car, en = entered.get(q.id), ex = exited.get(q.id), runIn = l.gate / CRUISE[l.kind];
            if (l.kind === 'tram') { if (en === undefined || t + runIn < en + gap(l)) continue; }       // (S0007 08: several trams of a line may be in the plot, the next once the one ahead is in, spaced at the plot edge)
            else if (ex === undefined || t + runIn < ex + gap(l) - (l.exit - l.gate) / CRUISE[l.kind] || (en !== undefined && t + runIn < en + gap(l))) continue;
          }
          const slot = s.freeSlot(kind); if (slot < 0) break;
          if (s.launch(slot, l)) { due[l.id] = t + l.headway; lastOf[l.id] = slot; entered.delete(slot); exited.delete(slot); }
        }
      }
    },
    mayLeave(c: Car, halt: number, t: number): boolean {
      const l = c.line as Line, key = l.id * 256 + halt, prev = left.get(key), h = l.halts[halt];
      if (prev !== undefined && t - prev < TRANSIT.hold * l.headway && c.dwell < h.dur + TRANSIT.holdMax) return false;
      left.set(key, t); return true;
    },
  };
}

// ── bus lines ──
type BusLine = Omit<Line, 'id' | 'headway'>;
/** The bus lines of the plan as paths through the net (see the head of the file). */
export function busLines(net: Net, plan: RoadPlan, stops: StopPost[], half: number): BusLine[] {
  const segs = net.segs, pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  const usable = (S: Seg): boolean => S.live && S.only !== 2 && !S.fan;       // (S0007 07: not the fans and curves across a complex, where a bus would overlap)
  const inPlot = (S: Seg): [number, number] => [S.src ? S.extTo : 0, S.sink ? S.extFrom : S.len];
  // the lanes as points every 2 m (inside the plot)
  const lanePts = segs.map((S) => {
    if (S.move || !usable(S)) return null;
    const [a, b] = inPlot(S), x: number[] = [], z: number[] = [], tx: number[] = [], tz: number[] = [];
    for (let s = a + 1; s < b; s += 2) { lineAt(S.p, S.cum, s, pt); x.push(pt.x); z.push(pt.z); tx.push(pt.tx); tz.push(pt.tz); }
    return { x, z, tx, tz, len: Math.max(0, b - a) };
  });
  const out: BusLine[] = [], byKey = new Map<string, BusLine>();
  const seen = new Map<string, number[] | null>();
  for (const rel of plan.lines) {
    if (rel.k !== 'bus') continue;
    const gkey = rel.p.map((q) => q.map((v) => v.toFixed(1)).join(',')).join('|');
    let path = seen.get(gkey);
    if (path === undefined) { path = routePath(rel.p); seen.set(gkey, path); }
    if (!path) continue;
    const key = path.join(','), had = byKey.get(key);
    if (had) { if (!had.refs.includes(rel.ref)) had.refs.push(rel.ref); continue; }
    const line: BusLine = { kind: 'bus', refs: [rel.ref], path, start: starts(segs, path), halts: busHalts(segs, path, stops) };
    byKey.set(key, line); out.push(line);
  }
  for (const l of out) l.refs.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return out;

  // the path of one route: the cheapest way from a plot edge through the start and the end of the route to a plot edge, a metre off the route costing OFF_ROUTE
  function routePath(pieces: number[][]): number[] | null {
    const rx: number[] = [], rz: number[] = [], rtx: number[] = [], rtz: number[] = [], ru: number[] = []; let u0 = 0;
    for (const p of pieces) {
      const c = cumOf(p), L = c[c.length - 1];
      for (let s = 0; s <= L; s += 2) { lineAt(p, c, s, pt); rx.push(pt.x); rz.push(pt.z); rtx.push(pt.tx); rtz.push(pt.tz); ru.push(u0 + s); }
      u0 += L + 1;
    }
    if (!rx.length) return null;
    const box = [Math.min(...rx) - ROUTE_NEAR, Math.min(...rz) - ROUTE_NEAR, Math.max(...rx) + ROUTE_NEAR, Math.max(...rz) + ROUTE_NEAR];
    // which lanes lie on the route, and where along it
    const on = new Map<number, number>();
    segs.forEach((S, si) => {
      const q = lanePts[si]; if (!q || !q.x.length) return;
      let hit = 0, us = 0;
      for (let i = 0; i < q.x.length; i++) {
        const x = q.x[i], z = q.z[i]; if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) continue;
        let best = ROUTE_NEAR, bu = -1;
        for (let k = 0; k < rx.length; k++) { const d = Math.abs(rx[k] - x) + Math.abs(rz[k] - z); if (d > 2 * ROUTE_NEAR) continue; const e = Math.hypot(rx[k] - x, rz[k] - z); if (e < best && rtx[k] * q.tx[i] + rtz[k] * q.tz[i] > 0.7) { best = e; bu = ru[k]; } }
        if (bu >= 0) { hit++; us += bu; }
      }
      if (hit / q.x.length >= 0.6) on.set(si, us / hit);
    });
    if (!on.size) return null;
    const uMin = Math.min(...on.values()), uMax = Math.max(...on.values());
    const phaseAfter = (si: number, ph: number): number => { const u = on.get(si); if (u === undefined) return ph; if (ph === 0 && u <= uMin + 25) ph = 1; if (ph === 1 && u >= uMax - 25) ph = 2; return ph; };
    const laneCost = (S: Seg): number => { const q = lanePts[S.id] as { len: number }; return q.len * (on.has(S.id) ? 1 : OFF_ROUTE) * (S.only === 1 ? 0.7 : 1 + 0.25 * S.k) + 0.01 * (S.len - q.len); };
    // Dijkstra over (segment, phase)
    const N = segs.length * 3, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    for (const S of segs) if (!S.move && S.src && usable(S)) { const ph = phaseAfter(S.id, 0), k = S.id * 3 + ph, c = laneCost(S); if (c < dist[k]) dist[k] = c; }
    let goal = -1;
    for (;;) {
      let k = -1, best = Infinity; for (let i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; k = i; }
      if (k < 0) break;
      done[k] = 1; const si = Math.floor(k / 3), ph = k % 3, S = segs[si];
      if (!S.move && S.sink && ph === 2) { goal = k; break; }
      const relax = (sj: number, nph: number, c: number): void => { const kk = sj * 3 + nph; if (!done[kk] && dist[k] + c < dist[kk]) { dist[kk] = dist[k] + c; prev[kk] = k; } };
      if (S.move) { const L = segs[S.to]; if (usable(L)) relax(L.id, phaseAfter(L.id, ph), laneCost(L)); }
      else for (const m of S.next) if (usable(segs[m])) relax(m, ph, segs[m].len);
    }
    if (goal < 0) return null;
    const path: number[] = []; for (let k = goal; k >= 0; k = prev[k]) path.push(Math.floor(k / 3));
    path.reverse();
    const onLen = path.reduce((a, si) => a + (on.has(si) ? (lanePts[si] as { len: number }).len : 0), 0);
    return onLen >= 60 ? path : null;
  }
}
const starts = (segs: Seg[], path: number[]): number[] => { const out: number[] = []; let a = 0; for (const si of path) { out.push(a); a += segs[si].len; } return out; };
/** The halts of a bus path: every stop post up to STOP_REACH m to the right of one of its lanes; the bus stands with its front axle BUS_DOOR past the post. */
function busHalts(segs: Seg[], path: number[], stops: StopPost[]): Line['halts'] {
  const st = starts(segs, path), out: Line['halts'] = [];
  stops.forEach((post, id) => {
    let best: { pi: number; s: number; d: number } | null = null;
    path.forEach((si, pi) => {
      const S = segs[si]; if (S.move) return;
      const a = S.src ? S.extTo : 0, b = S.sink ? S.extFrom : S.len;
      for (let i = 0; i + 3 < S.p.length; i += 2) {
        const ax = S.p[i], az = S.p[i + 1], dx = S.p[i + 2] - ax, dz = S.p[i + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
        const u = ((post.x - ax) * dx + (post.z - az) * dz) / l, side = (-(post.x - ax) * dz + (post.z - az) * dx) / l;       // side > 0: right of the lane (x east, z south)
        if (u < 0 || u > l || side <= 0 || side > STOP_REACH) continue;
        const s = S.cum[i / 2] + u; if (s < a || s > b) continue;
        if (!best || side < best.d) best = { pi, s, d: side };
      }
    });
    if (!best) return;
    // the nearest place on the path to that where a whole bus stands in a lane (not with its rear in a junction, nor over the stop line)
    const b0 = best as { pi: number; s: number }, want = st[b0.pi] + b0.s + BUS_DOOR + BUS_NOSE;
    let at = -1, pi = -1;
    path.forEach((si, j) => {
      const S = segs[si]; if (S.move) return;
      const lo = st[j] + Math.max(HALT_IN, S.src ? S.extTo + 5 : 0), hi = st[j] + (S.sink ? S.extFrom : S.len - STOP_GAP - 2); if (hi < lo) return;
      const a = Math.max(lo, Math.min(hi, want)); if (at < 0 || Math.abs(a - want) < Math.abs(at - want)) { at = a; pi = j; }
    });
    if (pi < 0 || Math.abs(at - want) > HALT_SHIFT) return;
    out.push({ pi, s: at - st[pi], at, dur: TRANSIT.busDwell, stop: id });
  });
  return spaceHalts(out);
}
export const HALT_GAP = 25;            // m: a halt this close after the last one a bus stands at is no halt of its own (that one serves its stop too)
/** The halts in path order, each at least HALT_GAP after the last one kept (S0007 07 review: compared with the last kept one, not the last one in the list). */
export function spaceHalts(halts: Line['halts']): Line['halts'] {
  const out: Line['halts'] = [];
  for (const h of halts.slice().sort((a, b) => a.at - b.at)) {
    const last = out[out.length - 1];
    if (!last || h.at - last.at > HALT_GAP) out.push({ ...h }); else (last.also ??= []).push(h.stop);
  }
  return out;
}

/** S0007 08: two moves of a junction that buses of the lines drive, from different lanes into different lanes, share the stretch where two buses would touch: the
 *  conflicts of the net are measured for cars (W_CONFLICT_BUS only for bus-only moves), and two buses met at Kulturpark, one swinging in. */
function busPairs(segs: Seg[], lines: Line[]): void {
  const bus = lines.filter((l) => l.kind === 'bus');
  for (const A of bus) for (const B of bus) A.path.forEach((ai, i) => B.path.forEach((bi, j) => {
    const a = segs[ai], b = segs[bi];
    if (ai >= bi || !a.move || !b.move || a.junction !== b.junction || a.from === b.from || a.to === b.to || a.conflicts.some((c) => c.m === bi)) return;
    const hits = meets(poses(segs, A, A.start[i], A.start[i] + a.len + BUS_LEN), poses(segs, B, B.start[j], B.start[j] + b.len + BUS_LEN));
    if (hits.length) shareStretch(a, A.start[i], b, B.start[j], hits, BUS_LEN);
  }));
}

/** S0007 08: a bus turning away from the lane beside swings its tail over that lane's end: what waits there stops so much further back that the tail passes it. */
function swingGaps(segs: Seg[], lines: Line[]): void {
  const done = new Set<string>(), p: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const l of lines) if (l.kind === 'bus') l.path.forEach((m, i) => {
    const M = segs[m]; if (!M.move || M.cls === 0) return;
    for (const n of besideLanes(segs, M.from, M.cls === 2 ? 1 : -1)) {
      const N = segs[n], at = { path: [n], start: [0] } as unknown as Line; if (N.move || done.has(`${m}/${n}`)) continue; done.add(`${m}/${n}`);
      const tail = poses(segs, l, l.start[i], l.start[i] + M.len + BUS_LEN);
      const touches = (gap: number): boolean => { pathPoint(segs, at, N.len - gap - 6, p); const w: Body = { x: p.x, z: p.z, ux: p.tx, uz: p.tz, a: 6, b: 2.55 / 2 }; return tail.some((q) => q.r.some((r) => rectsOverlap(r, w))); };
      while (N.gap < SWING_MAX && touches(N.gap - 0.5)) N.gap += 0.25;
    }
  });
}

// ── tram tracks ──
const subLine = (p: number[], cum: number[], a: number, b: number): number[] => {
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, out: number[] = []; lineAt(p, cum, a, pt); out.push(pt.x, pt.z);
  for (let i = 0; i < cum.length; i++) if (cum[i] > a + 0.05 && cum[i] < b - 0.05) out.push(p[2 * i], p[2 * i + 1]);
  lineAt(p, cum, b, pt); out.push(pt.x, pt.z); return out;
};
/** The line of a track with its straight run-on at both ends, at least ext[0] before and ext[1] after it, and out past every car run-on (R_OUT + TRAM_OUT from the
 *  plot centre; a tram starts and ends out there): where the run-on of a street crosses it, that is a crossing like any other. `ext` comes back with the lengths taken. */
export const TRAM_OUT = 40;
function trackRunOn(tr: TramTrack, dir: [number, number][] = []): number[] {
  const q = tr.p, n = q.length; if (n < 4) return q.slice();
  const out = (x: number, z: number, ox: number, oz: number, min: number, far: number): number => { let L = min; while (Math.hypot(x + ox * L, z + oz * L) < far && L < 2000) L += 5; return L; };
  let t0x = q[2] - q[0], t0z = q[3] - q[1], l0 = Math.hypot(t0x, t0z) || 1, t1x = q[n - 2] - q[n - 4], t1z = q[n - 1] - q[n - 3], l1 = Math.hypot(t1x, t1z) || 1;
  if (dir[0]) { t0x = -dir[0][0]; t0z = -dir[0][1]; l0 = 1; }
  if (dir[1]) { t1x = dir[1][0]; t1z = dir[1][1]; l1 = 1; }
  tr.ext[0] = out(q[0], q[1], -t0x / l0, -t0z / l0, tr.ext[0], R_OUT + TRAM_OUT); tr.ext[1] = out(q[n - 2], q[n - 1], t1x / l1, t1z / l1, tr.ext[1], R_OUT + TRAM_OUT + TRAM_LEN);
  return [q[0] - t0x / l0 * tr.ext[0], q[1] - t0z / l0 * tr.ext[0], ...q, q[n - 2] + t1x / l1 * tr.ext[1], q[n - 1] + t1z / l1 * tr.ext[1]];
}
/** S0007 08: where one track ends and another starts beside it (the two directions of a double track), both run out of the plot in one direction, the mean of the two: each
 *  along its own last piece, the run-ons of Terasa crossed in the fog and two trams met there head on. Per track: the way out at its start and at its end, if shared. */
export const PAIR_END = 8;             // m: a track end and a track start this close belong to one double track
function runOnDirs(tracks: TramTrack[]): [number, number][][] {
  const out: [number, number][][] = tracks.map(() => []);
  const endOf = (q: number[], end: boolean): { x: number; z: number; ox: number; oz: number } => {
    const n = q.length, [x, z, px, pz] = end ? [q[n - 2], q[n - 1], q[n - 4], q[n - 3]] : [q[0], q[1], q[2], q[3]], l = Math.hypot(x - px, z - pz) || 1;
    return { x, z, ox: (x - px) / l, oz: (z - pz) / l };       // (outwards)
  };
  tracks.forEach((a, i) => tracks.forEach((b, j) => {
    if (i === j || a.p.length < 4 || b.p.length < 4) return;
    const A = endOf(a.p, true), B = endOf(b.p, false);
    if (Math.hypot(A.x - B.x, A.z - B.z) > PAIR_END || A.ox * B.ox + A.oz * B.oz < 0.7) return;
    const mx = A.ox + B.ox, mz = A.oz + B.oz, l = Math.hypot(mx, mz) || 1;
    out[i][1] = [mx / l, mz / l]; out[j][0] = [mx / l, mz / l];
  }));
  return out;
}
// ── where two long vehicles touch (S0007 08) ──
const BUS_LEN = 18.75, MEET_STEP = 1, SWING_MAX = 6;
interface Pose { s: number; r: Body[] }
/** The bodies of a tram, or of a bus (articulated and solo: their overhangs swing differently) on line l, its nose from arc s0 to s1, every MEET_STEP m (as they are driven: RoadTraffic.bodies). */
function poses(segs: Seg[], l: Line, s0: number, s1: number): Pose[] {
  const out: Pose[] = [];
  for (let s = s0; s <= s1; s += MEET_STEP) {
    const at = (back: number, o: Pt): void => pathPoint(segs, l, s - back, o), r: Body[] = [];
    if (l.kind === 'tram') r.push(...tramBodies(at));
    else for (const art of [true, false]) busBodies(busPose((ds, o) => at(BUS_AXLES.front + ds, o as Pt), art, {} as BusPose), 2.55, r);
    out.push({ s, r });
  }
  return out;
}
const meets = (a: Pose[], b: Pose[]): [number, number][] => {
  const out: [number, number][] = [];
  for (const p of a) for (const q of b) if (Math.hypot(p.r[0].x - q.r[0].x, p.r[0].z - q.r[0].z) < TRAM_LEN && p.r.some((u) => q.r.some((w) => rectsOverlap(u, w)))) out.push([p.s, q.s]);
  return out;
};
/** Where two trams would touch, one on line A and one on line B: pairs of nose arcs along their paths. */
export function tramMeets(segs: Seg[], A: Line, B: Line): [number, number][] {
  const all = (l: Line): Pose[] => poses(segs, l, TRAM_LEN, l.start[l.start.length - 1] + segs[l.path[l.path.length - 1]].len);
  return meets(all(A), all(B));
}
/** Moves a and b (starting at arcs sa and sb of their lines) share the stretch between the first and the last of the `hits` (nose arcs) of two vehicles `len` m long. */
function shareStretch(a: Seg, sa: number, b: Seg, sb: number, hits: [number, number][], len: number): void {
  const span = (k: 0 | 1, s0: number): [number, number] => { const lo = Math.max(0, Math.min(...hits.map((h) => h[k])) - s0), hi = Math.max(...hits.map((h) => h[k])) - s0 - len; return [lo, Math.max(lo, hi)]; };
  const [a0, a1] = span(0, sa), [b0, b1] = span(1, sb);
  a.conflicts.push({ m: b.id, a0, a1, b0, b1, merge: false }); b.conflicts.push({ m: a.id, a0: b0, a1: b1, b0: a0, b1: a1, merge: false });
}
/** Two crossings of two tracks share the stretch where a tram on one would touch a tram on the other, at any angle (S0007 08: before, only where the lines crossed at more than
 *  18 degrees, so at Juzna trieda, where a track swings into the other at a flat angle, two trams ran into each other). */
function trackConflicts(segs: Seg[], A: Line, B: Line): void {
  const hits = tramMeets(segs, A, B); if (!hits.length) return;
  A.path.forEach((ai, i) => B.path.forEach((bi, j) => {
    const a = segs[ai], b = segs[bi]; if (!a.move || !b.move) return;
    const sa = A.start[i], sb = B.start[j], on = hits.filter(([p, q]) => p >= sa && p <= sa + a.len + TRAM_LEN && q >= sb && q <= sb + b.len + TRAM_LEN);       // (a tram holds a crossing until its rear is off it)
    if (on.length) shareStretch(a, sa, b, sb, on, TRAM_LEN);
  }));
}
const CAR_WID = 1.9, CAR_ROOM = 0.1;       // m: the widest car; the room it keeps to a passing tram
/** The stretch of lane S where a car standing on it would touch a tram whose nose runs from arc n0 to n1 of the line P, null when the tram passes beside it (S0007 08: between the centre lines the stretch
 *  came out 82 m long at Terasa where the track runs 2.4 m beside a lane, so a tram stood behind a queue it had room to pass, and too short where a track crosses at a slant, so it touched the last car of one). */
function carStretch(S: Seg, P: number[], C: number[], n0: number, n1: number): [number, number] | null {
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, tram: Body[] = []; let lo = Infinity, hi = -Infinity;
  for (let s = n0; s <= n1; s += 0.5) tram.push(...tramBodies((back, o) => lineAt(P, C, s - back, o)));
  for (let u = 0; u <= S.len; u += 0.5) {
    lineAt(S.p, S.cum, u, pt); const car: Body = { x: pt.x, z: pt.z, ux: pt.tx, uz: pt.tz, a: 0.25, b: CAR_WID / 2 };
    if (tram.some((b) => rectsOverlap(b, car, -CAR_ROOM))) { lo = Math.min(lo, u); hi = Math.max(hi, u); }
  }
  return hi < lo ? null : [lo, hi];
}
/** Adds the lanes and crossings of a tram track to the net (see the head of the file) and returns its line, or null when it gives no path. `full`: every track with its run-on. */
function addTrack(net: Net, tr: TramTrack, ti: number, full: number[][], lights: Light[], half: number): BusLine | null {
  const segs = net.segs, pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  if (tr.p.length < 4) return null;
  const P = full[ti], C = cumOf(P), L = C[C.length - 1];
  // contacts with the car lines and the other tracks, every 0.5 m
  const xs: number[] = [], zs: number[] = [], tx: number[] = [], tz: number[] = [], ss: number[] = [];
  for (let s = 0; s <= L; s += 0.5) { lineAt(P, C, s, pt); if (Math.hypot(pt.x, pt.z) > R_OUT + 30) continue; xs.push(pt.x); zs.push(pt.z); tx.push(pt.tx); tz.push(pt.tz); ss.push(s); }       // (nothing else drives further out)
  type Hit = { seg: number; a: number; b: number };
  const hits: Hit[] = [];
  const others = full.filter((_, j) => j !== ti).map((p) => { const o = newSeg(-1, p, true); o.only = 2; o.live = true; return o; });
  for (const S of [...segs, ...others]) {
    if (!S.live || (S.only === 2 && S.id >= 0)) continue;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < S.p.length; i += 2) { x0 = Math.min(x0, S.p[i]); x1 = Math.max(x1, S.p[i]); z0 = Math.min(z0, S.p[i + 1]); z1 = Math.max(z1, S.p[i + 1]); }
    for (let k = 0; k < xs.length; k++) {
      const x = xs[k], z = zs[k]; if (x < x0 - W_TRAM || x > x1 + W_TRAM || z < z0 - W_TRAM || z > z1 + W_TRAM) continue;
      for (let i = 0; i + 3 < S.p.length; i += 2) {
        const ax = S.p[i], az = S.p[i + 1], dx = S.p[i + 2] - ax, dz = S.p[i + 3] - az, l2 = dx * dx + dz * dz; if (l2 < 1e-12) continue;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.hypot(x - ax - dx * u, z - az - dz * u); if (d >= W_TRAM) continue;
        const along = Math.abs((dx * tx[k] + dz * tz[k]) / Math.sqrt(l2)) > 0.95;
        if (along && (S.only === 2 || d >= W_SIDE)) continue;       // beside it: the other track of a double track, a lane with room between
        hits.push({ seg: S.id, a: ss[k], b: S.cum[i / 2] + u * Math.sqrt(l2) }); break;
      }
    }
  }
  // zones: runs of contacts; a signal stop line just before one is where the tram waits for it; zones closer than TRAM_LANE_MIN are one
  const tmp = newSeg(-1, P, false), marks = stopMarks(tmp, lights, TRAM_SIDE);
  const zs0 = hits.map((h) => h.a).sort((a, b) => a - b), zones: { a0: number; a1: number; sig: Seg['sig'] }[] = [];
  for (const a of zs0) { const z = zones[zones.length - 1]; if (z && a - z.a1 < 3) z.a1 = a; else zones.push({ a0: a, a1: a, sig: null }); }
  for (const z of zones) {
    z.a0 -= 1.5; z.a1 += 1.5;
    const mk = marks.find((m) => m.s > z.a0 - 30 && m.s < z.a1);
    if (mk) { z.a0 = Math.min(z.a0, mk.s - 0.3); z.sig = { light: mk.light, group: mk.group }; }
  }
  const merged: typeof zones = [];
  for (const z of zones) { const m = merged[merged.length - 1]; if (m && z.a0 - m.a1 < TRAM_LANE_MIN) m.a1 = Math.max(m.a1, z.a1); else merged.push({ ...z }); }
  while (merged.length && merged[0].a0 < TRAM_LEN + 5) merged.shift();       // (never at the very start: the tram is released there)
  while (merged.length && merged[merged.length - 1].a1 > L - 5) merged.pop();
  // the segments: lane, crossing, lane, ..., lane
  const path: number[] = [], cuts: number[] = [0];
  for (const z of merged) cuts.push(z.a0, z.a1);
  cuts.push(L);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], cross = i % 2 === 1, S = newSeg(segs.length, subLine(P, C, a, b), cross);
    Object.assign(S, { only: 2, live: true, car: false, junction: -2 - ti, rank: 9, src: i === 0, sink: i === cuts.length - 2 });
    S.extTo = 0; S.extFrom = S.len;
    if (!cross && i + 2 < cuts.length) S.sig = merged[(i / 2) | 0].sig;
    const own = cross ? segs[segs.length - 1].sig : S.sig;
    S.marks = stopMarks(S, lights, TRAM_SIDE).filter((mk) => !(own && own.light === mk.light && own.group === mk.group && (cross ? mk.s < 2 : mk.s > S.len - 2)));
    if (path.length) { const pr = segs[path[path.length - 1]]; if (cross) { S.from = pr.id; pr.next = [S.id]; } else { pr.to = S.id; S.into = [pr.id]; } }
    segs.push(S); path.push(S.id);
  }
  // the crossings share stretches with what they run over
  for (const h of hits) {
    const zi = merged.findIndex((z) => h.a >= z.a0 && h.a <= z.a1); if (zi < 0 || h.seg < 0) continue;
    const T = segs[path[2 * zi + 1]], a = h.a - merged[zi].a0, O = segs[h.seg];
    if (O.move) {
      let c = T.conflicts.find((x) => x.m === O.id);
      if (!c) { c = { m: O.id, a0: a, a1: a, b0: h.b, b1: h.b, merge: false }; T.conflicts.push(c); }
      c.a0 = Math.min(c.a0, a); c.a1 = Math.max(c.a1, a); c.b0 = Math.min(c.b0, h.b); c.b1 = Math.max(c.b1, h.b);
    } else {
      let c = T.lanes.find((x) => x.seg === O.id); if (!c) { c = { seg: O.id, b0: h.b, b1: h.b }; T.lanes.push(c); }
      c.b0 = Math.min(c.b0, h.b); c.b1 = Math.max(c.b1, h.b);
    }
  }
  merged.forEach((z, zi) => { for (const c of segs[path[2 * zi + 1]].lanes) c.cars = carStretch(segs[c.seg], P, C, z.a0, Math.min(L, z.a1 + TRAM_LEN)); });
  for (let zi = 0; zi < merged.length; zi++) {
    const T = segs[path[2 * zi + 1]];
    for (const c of T.conflicts) segs[c.m].conflicts.push({ m: T.id, a0: c.b0, a1: c.b1, b0: c.a0, b1: c.a1, merge: false });
    for (const c of T.lanes) segs[c.seg].tracks.push({ m: T.id, a0: c.b0, a1: c.b1 });
  }
  return { kind: 'tram', refs: [], path, start: starts(segs, path), halts: tramHalts(segs, path, tr), track: tr.line, ext0: tr.ext[0] };
}
function tramHalts(segs: Seg[], path: number[], tr: TramTrack): Line['halts'] {
  const st = starts(segs, path), out: Line['halts'] = [];
  for (const s of tr.stops) {
    const at = s + tr.ext[0], pi = st.findIndex((a, i) => at >= a && at < a + segs[path[i]].len);
    if (pi < 0 || segs[path[pi]].move) continue;
    const S = segs[path[pi]], local = Math.min(at - st[pi], S.sink ? S.len : S.len - STOP_GAP - 1);
    out.push({ pi, s: local, at: st[pi] + local, dur: TRANSIT.tramDwell, stop: -1 });
  }
  return out;
}
void pointAt;
