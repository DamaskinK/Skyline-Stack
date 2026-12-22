/*
 * File:    js/core/road-traffic.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Deterministic traffic simulation on the road plan.
 */
// The traffic simulation on the road plan (S0007 03), plain data, no Three.js: cars drive on the lanes of a plot's road plan (js/core/road-plan.ts).
//  - Lanes: every travel lane of a marked carriageway between two junctions is a lane, from the mouth of one junction to the stop line (or the mouth) of the
//    next. Its line is the carriageway's centre line offset by the lane's position; where the lane count changes the offset blends over 20 m.
//  - Junctions: plan junction nodes joined by a stretch too short to hold a car (the halves of a divided road) are one junction. A move is the way through it
//    from one lane into another: Bezier curves at the nodes, the short stretches between them. A lane may turn right from the rightmost lane, left from the
//    leftmost, go straight from any; no U-turns.
//  - Reservations: a car enters a junction only when its move is granted: its signal shows green (amber only when it can no longer stop), no car that holds
//    a crossing move is still inside the shared stretch, the lane it goes to has room for it behind the last car there (so it never stops inside the
//    junction), no walker is on a zebra of its way, no tram on it, and no car with priority is about to come (or one has waited longer than FAIR s).
//    Nobody waits on someone who waits on them, so junctions cannot deadlock; there are no despawn timers.
//  - The first step spreads the cars of the count over the lanes as the running simulation does (S0007 06); after that cars enter at the plot edges and leave
//    there, on a straight run-on of the lane far out (R_OUT m from the plot centre, in the fog), so nobody sees one appear or go. A lane that leads to no way out (a dead end inside the plot) is not driven.
//  - Gap keeping: the slowest of the cruise speed, the speed for the curves ahead, the speed that stops behind the car in front (safeSpeed), before the
//    junction entry while the move is not granted, before a zebra with walkers (the yield hook) and before a tram or bus (obstacles). A move never runs
//    into the car in front (hard clamp), so bodies cannot overlap on a lane.
//  - Fixed step: `step()` advances STEP seconds; `advance(dt)` accumulates frame time and steps in whole slices, so the frame rate does not change the result.
//    Same plan, seed and hooks -> same traffic. A frame longer than MAX_STEPS steps (0.2 s: a pause, a stall of the tab) drops the rest: the traffic does not catch up.
//  - Buses and trams (S0007 04) are vehicles of the same simulation on a fixed path (a Line: lanes and moves in turn), released by a timetable (js/core/road-transit.ts)
//    and standing at the halts of their line. Bus lanes are lanes only buses take (`only` 1), tram tracks lanes and crossings only trams take (`only` 2);
//    a tram crossing shares stretches with the car moves it crosses like any two moves, so cars and trams hold the same junction reservations.
// Frame: metres, x east, z south; a lateral offset is positive to the right of a line's direction (road-plan.ts).
import { lightState, PHASE } from './street-detail.js';
import type { Light } from './street-detail.js';
import { arrowLit, walkNeed, walkOpen } from './signals.js';
import type { RoadPlan } from './road-plan.js';
import { BUS_AXLES, busBodies, busPose } from './bus-pose.js';
import { CRUISE, LOT_DWELL, LOT_FILL, LOT_W, WARM_S } from '../config.js';
export { CRUISE, LOT_DWELL, LOT_FILL, LOT_W, WARM_S };       // (balance numbers in js/config.ts, S0007 07 review)
import type { BusPose } from './bus-pose.js';

export const STEP = 1 / 30;            // s: one simulation step
export const MAX_STEPS = 6;            // steps per frame at most (a long frame is dropped, the simulation does not catch up)
export const MIN_LINK = 12;            // m: a lane shorter than this between two junction nodes joins them into one junction
export const EDGE_IN = 15;             // m: a free carriageway end this close to the edge of the extract is a plot edge (cars come and go there)
export const R_OUT = 420, EXT_MIN = 40, EXT_MAX = 260;      // m: the run-on of an edge lane reaches R_OUT from the plot centre (at least EXT_MIN, at most EXT_MAX long)
export const A_LAT = 2.2;              // m/s2: the sideways acceleration a car takes in a curve
export const ACCEL = 2.5, B_COMF = 3, B_MAX = 8;            // m/s2: speeding up, planned braking, the hardest braking
export const FOLLOW = { s0: 2, tau: 0.6, b: 3.2 };          // the gap a standing car keeps, the reaction time and the braking it plans for
export const STOP_GAP = 1.0;           // m: a car waits this far before its stop line
export const ZEBRA_GAP = 1.6;          // m: before a zebra with walkers
export const ROOM_GAP = 3;             // m: free behind a car that has just left a junction
export const LOOK = 60;                // m ahead a car looks for the one in front
export const FAIR = 8;                 // s: a car that waited this long at a give-way goes before the ones with priority that are still coming
export const FAIR_SIG = 34;            // s: the same at a traffic light: more than a whole cycle (S0007 08: after 8 s of red every turning car went before the straight ones, and the main street stood)
export const ZEBRA_HOLD = 2;         // s: a car held by walkers for less keeps its turn at a give-way (S0007 08)
export const ZEBRA_FAR = 40;           // m: walkers further along its move do not keep a car from starting (S0007 08)
export const ETA = 3.5;                // s: a car with priority closer than this to its entry is waited for
export const W_CONFLICT = 2.6;         // m: two moves whose lines come closer than this share a stretch (one car at a time)
export const W_CONFLICT_BUS = 3.2;     // m: the same when one of them is a bus move (a bus is 0.75 m wider, an articulated one swings in on a curve; S0007 06)
export const W_FOLLOW = 2.2;           // m: two moves out of one lane run together until they are this far apart (the one in front is followed)
export const STUB_MIN = 80;            // m: a carriageway with both ends free and shorter than this is not driven (S0007 06)
export const MIN_RADIUS = 3;           // m: a move with a tighter curve is not driven

/** A slot of the simulation: a car (spawned at the plot edges), a bus or a tram (released on their lines by the timetable). */
export interface CarSpec { len: number; wid: number; kind?: Kind }
export type Kind = 'car' | 'bus' | 'tram';
/** Why a car drives slower than it would like: free road, a car in front, a curve, a red light, a car it gives way to, no room beyond the junction, a zebra with walkers, a tram or bus, a bus or tram at its halt, a car standing in its bay of a car park (S0007 05). */
export type Why = 'free' | 'follow' | 'curve' | 'red' | 'yield' | 'room' | 'zebra' | 'obstacle' | 'stop' | 'parked';
/** A tram body or the track it sweeps next (zone), or a bus of the other simulation: cars do not drive into it. */
export interface Obstacle { x: number; z: number; r: number; zone: boolean }
/** Walkers on zebras (js/core/crossings.ts zebraYield): the distance from the front bumper at (x, z), heading (hx, hz), to the zebra it must stop before, Infinity when free;
 *  `probe(L, out)` gives the point L m ahead on the way the car will drive. */
export type YieldQuery = (x: number, z: number, hx: number, hz: number, reach: number, probe?: (ahead: number, out: number[]) => void, strict?: boolean) => number;

export interface Seg {
  id: number; move: boolean; p: number[]; cum: number[]; len: number; cap: Float32Array;       // cap: the curve speed at every metre
  next: number[];                      // a lane: its moves; a move: [its out lane]
  from: number; to: number;            // a move: in lane and out lane; a lane: junction at its start and end (-1: a free end)
  into: number[];                      // a lane: the moves that end in it
  src: boolean; sink: boolean; extTo: number; extFrom: number;         // edge lanes: arc where the run-on of a source ends / the one of a sink starts
  sig: { light: Light; group: 0 | 1 } | null; rank: number; live: boolean;
  junction: number; turn: number; cls: 0 | 1 | 2;                     // a move: junction, heading change (positive right), straight / right / left
  conflicts: { m: number; a0: number; a1: number; b0: number; b1: number; merge: boolean }[];      // moves that share a stretch: where it starts and ends on this move (a0, a1), starts and ends on the other (b0, b1); merge: both end in the same lane
  marks: { s: number; light: Light; group: 0 | 1 }[];                  // signal stop lines this segment crosses (inside a junction too), other than a lane's own at its end
  gap: number;                                                         // m: how far before its end a vehicle waits (STOP_GAP, more beside a lane whose turning buses swing their tail over it: S0007 08)
  keep: [number, number][];                                            // stretches over tram tracks: nobody stops there
  sameIn: { m: number; sep: number }[];                                // moves out of the same lane: a car on m whose rear is before `sep` (on m) is still in front of a car on this one
  cw: number; d: number; k: number; n: number;                         // a lane: carriageway, direction along it, index from the right, lanes of its group
  bay?: boolean; hub?: boolean; cusp?: number; fan?: boolean;     // fan (S0007 07): a move into a further lane, or one curve across a junction complex; buses keep off it
                         // S0007 05 car parks: a bay (mouth to centre), the lane into a car park, the arc where a car backing out of a bay stops and drives forward
  only: 0 | 1 | 2; car: boolean;                                       // 1: buses only (bus lanes and the moves into and out of them), 2: trams only (tracks); car: a car may take it and still find a way out
  tracks: { m: number; a0: number; a1: number }[];                     // a lane: stretches [a0, a1] a tram crossing (m) runs over away from a junction
  lanes: { seg: number; b0: number; b1: number; cars?: [number, number] | null }[];      // a tram crossing: the lanes it runs over (their stretch [b0, b1]; cars: the part where it would touch a car, null: none)
  allow?: string;                                                      // a lane: the turns OSM allows from it at its end (turn:lanes), S0007 08
  arrow?: [number, number];                                            // a turn: its green arrow, from `at` s of the cycle (t mod PHASE.period) for `len` s (S0007 08)
}
/** A bus or tram line: its path through the net (a lane, a move, a lane, ...), the arc where each of them starts along the path, and its halts. */
export interface Line { id: number; kind: 'bus' | 'tram'; refs: string[]; path: number[]; start: number[]; halts: Halt[]; headway: number; track?: number; ext0?: number; gate?: number; exit?: number }       // gate, exit: arcs where the path enters and leaves the plot
/** Where a vehicle of a line stands: path index `pi`, front bumper `s` m along that segment (`at` along the path), for `dur` s; `stop`: index of the stop it serves (and `also`). */
export interface Halt { pi: number; s: number; at: number; dur: number; stop: number; also?: number[] }       // also: the stops of halts too close to this one, served by it (S0007 07)
/** The timetable of the lines (js/core/road-transit.ts): releases vehicles with sim.launch and says when a vehicle may leave a halt. */
export interface Transit { lines: Line[]; step(sim: RoadTraffic, t: number): void; mayLeave(c: Car, halt: number, t: number): boolean; reset(): void }

/** A car of the simulation (read only outside). x, z: centre; hx, hz: heading; braking: the brake lights are on. */
export interface Car {
  readonly id: number; readonly len: number; readonly wid: number; readonly active: boolean;
  readonly x: number; readonly z: number; readonly hx: number; readonly hz: number; readonly v: number; readonly braking: boolean;
  readonly why: Why; readonly blocker: number; readonly age: number; readonly seg: number; readonly s: number; readonly stood: number;      // stood: seconds standing in a row
  readonly res: number;                // the move it holds (-1: none), S0007 08
  readonly kind: Kind; readonly line: Line | null; readonly halt: number; readonly dwell: number; readonly pa: number;      // a bus or tram: its line, the next halt, seconds at it (-1: not at one), arc of its centre along the path
}
class Veh implements Car {
  active = false; seg = -1; s = 0; v = 0; next = -1; prev = -1; res = -1; pres = -1; held = 0; cruise = 9; wait = 0; age = 0; stood = 0;
  why: Why = 'free'; blocker = -1; braking = false; vt = 0; adv = 0; deny: Why = 'free'; denyBy = -1;
  x = 0; z = 0; hx = 0; hz = 1; px = 0; pz = 0; phx = 0; phz = 1;
  bay = -1; park = 0;                 // S0007 05: the bay segment it has taken, seconds it still stands there
  line: Line | null = null; pi = 0; halt = 0; dwell = -1; pa = 0; ppa = 0;
  readonly len: number; readonly wid: number; readonly fwd: number; readonly back: number; readonly kind: Kind;
  constructor(readonly id: number, readonly spec: CarSpec | null) { this.len = spec?.len ?? 4.4; this.wid = spec?.wid ?? 1.8; this.fwd = this.back = this.len / 2; this.kind = spec?.kind ?? 'car'; }
  clear(): void { this.active = false; this.seg = -1; this.s = 0; this.v = 0; this.next = -1; this.prev = -1; this.res = -1; this.pres = -1; this.wait = 0; this.age = 0; this.stood = 0; this.why = 'free'; this.blocker = -1; this.braking = false; this.line = null; this.pi = 0; this.halt = 0; this.dwell = -1; this.pa = this.ppa = 0; }
}

/** The lanes beside lane li at its end (to the same junction, the same street and way): side 1 on its right, -1 on its left, its end a lane width (1.5 to 4.5 m) off. */
export function besideLanes(segs: Seg[], li: number, side: 1 | -1): number[] {
  const L = segs[li], e = L.p.length, ex = L.p[e - 2], ez = L.p[e - 1], tx = ex - L.p[e - 4], tz = ez - L.p[e - 3], tl = Math.hypot(tx, tz) || 1, out: number[] = [];
  for (const N of segs) {
    if (N.move || N === L || N.cw !== L.cw || N.d !== L.d || N.to !== L.to) continue;
    const n = N.p.length, dx = N.p[n - 2] - ex, dz = N.p[n - 1] - ez, lat = (-dx * tz + dz * tx) / tl;      // positive: right of L's way (x east, z south)
    if (lat * side > 1.5 && lat * side < 4.5) out.push(N.id);
  }
  return out;
}
/** Seconds car v needs for the next d metres: at its speed, or speeding up from (nearly) rest. */
const reach = (v: Car, d: number): number => (v.v > 4 ? d / v.v : Math.sqrt(2 * Math.max(0, d) / ACCEL));
export const safeSpeed = (d: number, vl = 0, f = FOLLOW): number => { const k = f.b * f.tau; return -k + Math.sqrt(k * k + vl * vl + 2 * f.b * Math.max(0, d)); };

// ── polylines ──
export const cumOf = (p: number[]): number[] => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return c; };
export type Pt = { x: number; z: number; tx: number; tz: number };
/** The point at arc s of a polyline (past its ends the end segments run on straight) and its direction. */
export function lineAt(p: number[], cum: number[], s: number, out: Pt): void {
  const n = cum.length; let k = 1;
  if (s >= cum[n - 1]) k = n - 1; else if (s > 0) { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; } k = lo; }
  const x0 = p[2 * k - 2], z0 = p[2 * k - 1], x1 = p[2 * k], z1 = p[2 * k + 1], l = cum[k] - cum[k - 1] || 1e-9, f = (s - cum[k - 1]) / l;
  out.tx = (x1 - x0) / l; out.tz = (z1 - z0) / l; out.x = x0 + (x1 - x0) * f; out.z = z0 + (z1 - z0) * f;
}
export const dedupe = (p: number[]): number[] => { const o = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - o[o.length - 2], p[i + 1] - o[o.length - 1]) > 0.02) o.push(p[i], p[i + 1]); return o; };
/** Distance from (x, z) to polyline p. */
const lineDist = (x: number, z: number, p: number[]): number => { let d = 1e9; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0; d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u)); } return d; };
export const angle = (ax: number, az: number, bx: number, bz: number): number => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);       // positive: b turns right of a (x east, z south)
/** Curve speed (m/s) every metre along a line: sqrt(A_LAT x radius), the radius from the turn over 3 m around the point. */
export function capsOf(p: number[], cum: number[]): Float32Array {
  const len = cum[cum.length - 1], n = Math.max(1, Math.ceil(len) + 1), out = new Float32Array(n), a: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, b: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < n; i++) {
    lineAt(p, cum, Math.max(0, i - 1.5), a); lineAt(p, cum, Math.min(len, i + 1.5), b);
    const turn = Math.abs(angle(a.tx, a.tz, b.tx, b.tz)), span = Math.min(len, i + 1.5) - Math.max(0, i - 1.5);
    out[i] = turn < 1e-4 ? 99 : Math.sqrt(A_LAT * span / turn);
  }
  return out;
}

// ── the lane network from the plan ──
interface Group { lanes: number[]; from: number; to: number; internal: boolean; link: number; d: number; bus?: boolean }      // the lanes of one direction of one stretch, from the right (bus: the bus lane of that stretch)
interface LaneG { p: number[]; cw: number; d: number; k: number; n: number; from: number; to: number; group: number; internal: boolean; src: boolean; sink: boolean; dead: boolean; extTo: number; extFrom: number; sig: Seg['sig']; rank: number; bus?: boolean; allow?: string }
/** Where a carriageway leaves the plot: its centre line there and the direction out (the run-ons of its lanes bend from here, js/core/road-transit.ts lays a tram track beside them). */
export interface RunEnd { x: number; z: number; ox: number; oz: number }
export interface Net { segs: Seg[]; sources: number[]; junctions: number; ends: RunEnd[]; comp: number[] }       // comp: the junction (complex) every plan junction node belongs to

export function buildNet(plan: RoadPlan, half: number, lights: Light[], rails: number[][] = []): Net {
  const cws = plan.carriageways, J = plan.junctions;
  const cwP = cws.map((c) => ({ p: c.p, cum: cumOf(c.p) })), cwLen = cwP.map((q) => q.cum[q.cum.length - 1]);
  const lotWays = new Set((plan.carParks ?? []).flatMap((cp) => [...cp.hubsIn, ...cp.hubsOut].map((h) => h.cw)));      // S0007 05: the ways into car parks with life are driven too
  const marked = (ci: number): boolean => cws[ci].k === 'main' || cws[ci].k === 'street' || lotWays.has(ci);
  const wrap = (ci: number, s: number): number => (cws[ci].closed ? ((s % cwLen[ci]) + cwLen[ci]) % cwLen[ci] : Math.max(0, Math.min(cwLen[ci], s)));
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, pt2: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  const cwPoint = (ci: number, s: number, off: number): [number, number] => {
    const L = cwLen[ci], q = cwP[ci];
    lineAt(q.p, q.cum, wrap(ci, s - 0.5), pt); lineAt(q.p, q.cum, wrap(ci, s + 0.5), pt2);
    let tx = pt2.x - pt.x, tz = pt2.z - pt.z; const l = Math.hypot(tx, tz); if (l < 1e-6) { tx = pt2.tx; tz = pt2.tz; } else { tx /= l; tz /= l; }
    lineAt(q.p, q.cum, wrap(ci, s), pt); void L;
    return [pt.x - tz * off, pt.z + tx * off];
  };
  // the general (or bus) lanes of direction d at arc s, from the right of the travel direction (their offsets in the carriageway frame)
  const lanesAt = (ci: number, s: number, d: number, kind: 'general' | 'bus' = 'general'): number[] => {
    const c = cws[ci], ss = wrap(ci, s), part = c.parts.find((q) => ss >= q.s0 - 1e-6 && ss <= q.s1 + 1e-6) ?? c.parts[c.parts.length - 1];
    return part.lanes.filter((l) => l.dir === d && l.kind === kind).map((l) => l.off).sort((a, b) => (d > 0 ? b - a : a - b));
  };
  // S0007 08: the turns OSM allows from the k-th general lane from the right of direction d at arc s (turn:lanes)
  const allowAt = (ci: number, s: number, d: number, k: number): string | undefined => {
    const c = cws[ci], ss = wrap(ci, s), part = c.parts.find((q) => ss >= q.s0 - 1e-6 && ss <= q.s1 + 1e-6) ?? c.parts[c.parts.length - 1];
    const l = part.lanes.filter((q) => q.dir === d && q.kind === 'general').sort((a, b) => (d > 0 ? b.off - a.off : a.off - b.off));
    return l[Math.min(k, l.length - 1)]?.turn;
  };
  const armOf = (ji: number, ci: number, s: number, sign: number): number => J[ji].arms.findIndex((a) => a.cw === ci && a.sign === sign && (Math.abs(a.s - s) < 0.6 || (cws[ci].closed && Math.abs(Math.abs(a.s - s) - cwLen[ci]) < 0.6)));
  const mouthOf = (ji: number, ai: number): number => { const a = J[ji].arms[ai]; return Math.min(20, Math.max(a.mouth, a.clear) + 0.5); };
  const entryOf = (ji: number, ai: number): number => {
    const a = J[ji].arms[ai]; if (a.stop !== undefined) return a.stop;
    let e = mouthOf(ji, ai);
    for (const c of plan.crossings) if (c.kind === 'zebra' && c.junction === ji && c.arm === ai) { const along = (c.s - a.s) * a.sign; if (along > 0 && along < e + 10) e = Math.max(e, along + 1.7 + 1.1 + (c.pad ?? 0)); }
    return e;
  };
  // stations: the junction nodes along every carriageway
  const sts: { s: number; node: number }[][] = cws.map(() => []);
  J.forEach((j, ji) => { for (const a of j.arms) if (marked(a.cw) && !sts[a.cw].some((q) => q.node === ji && Math.abs(q.s - a.s) < 0.6)) sts[a.cw].push({ s: a.s, node: ji }); });
  for (const ci of lotWays) for (const s of [0, cwLen[ci]]) {         // S0007 05: a way into a car park ends at a junction it is no arm of
    const [x, z] = cwPoint(ci, s, 0), ji = J.findIndex((j) => Math.hypot(j.x - x, j.z - z) < 1.5);
    if (ji >= 0 && !sts[ci].some((q) => q.node === ji)) sts[ci].push({ s, node: ji });
  }
  // links: the stretches between stations (and a free end)
  const links: { cw: number; sA: number; sB: number; A: number; B: number; internal: boolean }[] = [];
  cws.forEach((c, ci) => {
    if (!marked(ci)) return;
    const L = cwLen[ci], st = sts[ci].slice().sort((a, b) => a.s - b.s);
    if (c.closed) { if (!st.length) return; st.forEach((q, i) => { const nx = st[(i + 1) % st.length]; links.push({ cw: ci, sA: q.s, sB: i + 1 < st.length ? nx.s : nx.s + L, A: q.node, B: nx.node, internal: false }); }); return; }
    const pts = st.slice(); if (!pts.length || pts[0].s > 1) pts.unshift({ s: 0, node: -1 }); if (pts[pts.length - 1].s < L - 1) pts.push({ s: L, node: -1 });
    for (let i = 0; i + 1 < pts.length; i++) links.push({ cw: ci, sA: pts[i].s, sB: pts[i + 1].s, A: pts[i].node, B: pts[i + 1].node, internal: false });
  });
  const ends = (k: number, d: number, clamp: boolean): [number, number] => {       // arc where lanes of direction d start and end on link k
    const q = links[k], span = q.sB - q.sA, cap = (e: number): number => (clamp ? Math.min(e, 0.4 * span) : e);
    const aiA = q.A >= 0 ? armOf(q.A, q.cw, q.sA, 1) : -1, aiB = q.B >= 0 ? armOf(q.B, q.cw, wrap(q.cw, q.sB), -1) : -1;
    const lotMouth = (ji: number): number => (lotWays.has(q.cw) ? Math.max(1, ...J[ji].arms.map((_, ai) => mouthOf(ji, ai))) : 1);      // S0007 05: clear of the junction it is no arm of
    const atA = q.A < 0 ? 0 : aiA < 0 ? lotMouth(q.A) : d > 0 ? mouthOf(q.A, aiA) : entryOf(q.A, aiA), atB = q.B < 0 ? 0 : aiB < 0 ? lotMouth(q.B) : d > 0 ? entryOf(q.B, aiB) : mouthOf(q.B, aiB);
    return d > 0 ? [q.sA + cap(atA), q.sB - cap(atB)] : [q.sB - cap(atB), q.sA + cap(atA)];
  };
  const countOf = (k: number, d: number, kind: 'general' | 'bus' = 'general'): number => { const q = links[k]; let n = 99; for (let s = q.sA; s <= q.sB; s += Math.max(1, (q.sB - q.sA) / 12)) n = Math.min(n, lanesAt(q.cw, s, d, kind).length); return n === 99 ? 0 : n; };
  // junctions: nodes joined by a stretch too short for a car
  const uf = J.map((_, i) => i), find = (i: number): number => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i]; } return i; };
  links.forEach((q, k) => {
    if (q.A < 0 || q.B < 0) return;
    let short = false;
    for (const d of [1, -1]) { if (!countOf(k, d) && !countOf(k, d, 'bus')) continue; const [a, b] = ends(k, d, false); if ((b - a) * d < MIN_LINK) short = true; }
    if (short) { q.internal = true; uf[find(q.A)] = find(q.B); }
  });
  const comp = J.map((_, i) => find(i));
  // the lanes
  const lanes: LaneG[] = [], groups: Group[] = [], runEnds: RunEnd[] = [];
  const edgeAt = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) > half - EDGE_IN;
  // the run-ons of the carriageway ends at the plot edge bend away from the plot centre, unless that meets another street or run-on: then the aim (straight on,
  // turned 30 or 60 degrees either way, or beside a street close to the end, GUIDE + its index) that meets the least of them
  const GUIDE = 1000, aims = new Map<string, number>(), endKey = (ci: number, s: number): string => `${ci}:${Math.round(s)}`, AIMS = [NaN, 0, 30, -30, 60, -60];       // NaN: away from the centre; degrees off straight on
  const aimOf = (ox: number, oz: number, a: number | undefined): [number, number] | undefined => { if (a === undefined || Number.isNaN(a)) return undefined; const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [ox * c - oz * s, ox * s + oz * c]; };
  {
    const E: { key: string; ci: number; x: number; z: number; ox: number; oz: number; w: number }[] = [];
    links.forEach((q) => {
      for (const [node, s, other] of [[q.A, q.sA, q.sB], [q.B, q.sB, q.sA]] as [number, number, number][]) {
        if (node >= 0) continue;
        const [x, z] = cwPoint(q.cw, s, 0), [x1, z1] = cwPoint(q.cw, s + Math.sign(other - s) * Math.min(5, Math.abs(other - s)), 0), l = Math.hypot(x - x1, z - z1) || 1;       // (x1, z1): inside, so (ox, oz) points out
        if (edgeAt(x, z) && !E.some((e) => e.key === endKey(q.cw, s))) E.push({ key: endKey(q.cw, s), ci: q.cw, x, z, ox: (x - x1) / l, oz: (z - z1) / l, w: cws[q.cw].w });
      }
    });
    const line = (e: typeof E[number]): number[] => [e.x, e.z, ...edgeRun(e.ci, Math.round(Number(e.key.split(':')[1])), e.x, e.z, e.ox, e.oz, e.x, e.z)];
    const hits = (e: typeof E[number]): number => {       // metres of the run-on too close to another run-on or street
      const p = line(e); let n = 0;
      for (const o of E) { if (o === e) continue; const q = line(o), lim = (e.w + o.w) / 2 + 1; for (let i = 2; i < p.length; i += 2) if (lineDist(p[i], p[i + 1], q) < lim) n += 2; }
      cws.forEach((c, ci) => { if (ci === e.ci || !marked(ci)) return; const lim = (e.w + c.w) / 2 + 1; for (let i = 10; i < p.length; i += 2) if (lineDist(p[i], p[i + 1], c.p) < lim) n += 2; });
      return n;
    };
    for (let pass = 0; pass < 2; pass++) for (const e of E) {
      if (!hits(e)) continue;
      let best = aims.get(e.key) ?? NaN, least = Infinity;
      const guides = cws.map((c, ci) => ci).filter((ci) => ci !== e.ci && marked(ci) && lineDist(e.x, e.z, cws[ci].p) < 40).map((ci) => GUIDE + ci);
      for (const a of [...AIMS, ...guides]) { aims.set(e.key, a); const n = hits(e); if (n < least) { least = n; best = a; } }
      aims.set(e.key, best);
    }
  }
  /** The run-on of the lane at (lx, lz) of carriageway ci's end at arc s, centre (x, z), heading (ox, oz) out. */
  function edgeRun(ci: number, s: number, x: number, z: number, ox: number, oz: number, lx: number, lz: number): number[] {
    const a = aims.get(endKey(ci, s)); if (a !== undefined && a >= GUIDE) return guideOn(x, z, ox, oz, lx, lz, cws[a - GUIDE].p, (cws[ci].w + cws[a - GUIDE].w) / 2 + 1);
    return runOn(x, z, ox, oz, lx, lz, aimOf(ox, oz, a));
  }
  links.forEach((q, k) => {
    if (q.A < 0 && q.B < 0 && Math.abs(q.sB - q.sA) < STUB_MIN && !lotWays.has(q.cw)) return;       // S0007 06: a street that only touches the plot edge (both ends at the edge) is not driven: its run-ons would lie over the street it touches
    for (const d of [1, -1]) {
      const n = countOf(k, d), nb = q.internal ? 0 : Math.min(1, countOf(k, d, 'bus'));
      if (!n && !nb) continue;
      let [s0, s1] = ends(k, d, q.internal);
      if (lotWays.has(q.cw) && (q.A < 0) !== (q.B < 0) && (s1 - s0) * d < 2) { const f = q.A < 0 ? q.sA : q.sB, g = f + (q.A < 0 ? 2 : -2); [s0, s1] = d * (g - f) > 0 ? [f, g] : [g, f]; }      // S0007 05: a short way out of a car park keeps 2 m of lane at the car park
      if ((s1 - s0) * d < 0.2) continue;
      const from = d > 0 ? q.A : q.B, to = d > 0 ? q.B : q.A;
      const g: Group | null = n ? { lanes: [], from, to, internal: q.internal, link: k, d } : null;
      if (g) groups.push(g);
      const steps = Math.max(1, Math.ceil(Math.abs(s1 - s0))), ss: number[] = []; for (let i = 0; i <= steps; i++) ss.push(s0 + (s1 - s0) * i / steps);
      // the bus lane of this stretch (S0007 04): its own group, only buses take it (also on bus-only streets with n === 0); never on the short inner stretches of a junction
      const gb: Group | null = nb ? { lanes: [], from, to, internal: q.internal, link: k, d, bus: true } : null;
      for (let kk = 0; kk < n + nb; kk++) {
        const bus = kk === n, G = (bus ? gb : g) as Group;
        if (bus) groups.push(G);
        const raw = ss.map((s) => { const l = lanesAt(q.cw, s, d, bus ? 'bus' : 'general'); return l[bus ? 0 : Math.min(kk, l.length - 1)]; }), off = raw.slice();
        if (raw.some((o) => Math.abs(o - raw[0]) > 0.05)) for (let i = 0; i < raw.length; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - 10); j <= Math.min(raw.length - 1, i + 10); j++) { sum += raw[j]; c++; } off[i] = sum / c; }       // a 20 m box filter: a step becomes a ramp
        let p: number[] = []; ss.forEach((s, i) => { const [x, z] = cwPoint(q.cw, s, off[i]); p.push(x, z); }); p = dedupe(p);
        if (p.length < 4) continue;
        const ln: LaneG = { p, cw: q.cw, d, k: bus ? 0 : kk, n: bus ? 1 : n, from: G.from, to: G.to, group: groups.indexOf(G), internal: q.internal, src: false, sink: false, dead: false, extTo: 0, extFrom: 0, sig: null, rank: cws[q.cw].k === 'main' ? 2 : cws[q.cw].k === 'lane' ? 0 : 1, ...(bus ? { bus } : {}) };
        // the free ends: at the plot edge a straight run-on out into the fog (a source or a sink), inside the plot a dead end
        if (G.from < 0) {
          const x = p[0], z = p[1], tl = Math.hypot(p[2] - x, p[3] - z), tx = (p[2] - x) / tl, tz = (p[3] - z) / tl;
          let L = EXT_MIN; while (L < EXT_MAX && Math.hypot(x - tx * L, z - tz * L) < R_OUT) L += 5;
          if (lotEnd(plan, q.cw, x, z)) { /* S0007 05: a car park with life */ } else if (!edgeAt(x, z) || Math.hypot(x - tx * L, z - tz * L) < Math.hypot(x, z)) ln.dead = true;
          else { const [cx, cz] = cwPoint(q.cw, ss[0], 0), out = edgeRun(q.cw, ss[0], cx, cz, -tx, -tz, x, z), pre: number[] = []; runEnds.push({ x: cx, z: cz, ox: -tx, oz: -tz }); for (let i = out.length - 2; i >= 0; i -= 2) pre.push(out[i], out[i + 1]); ln.p = p = [...pre, ...p]; ln.src = true; ln.extTo = cumOf(p)[pre.length / 2]; }
        }
        if (G.to < 0) {
          const m = p.length, x = p[m - 2], z = p[m - 1], tl = Math.hypot(x - p[m - 4], z - p[m - 3]), tx = (x - p[m - 4]) / tl, tz = (z - p[m - 3]) / tl;
          let L = EXT_MIN; while (L < EXT_MAX && Math.hypot(x + tx * L, z + tz * L) < R_OUT) L += 5;
          if (lotEnd(plan, q.cw, x, z)) { /* S0007 05: a car park with life */ } else if (!edgeAt(x, z) || Math.hypot(x + tx * L, z + tz * L) < Math.hypot(x, z)) ln.dead = true;
          else { const [cx, cz] = cwPoint(q.cw, ss[ss.length - 1], 0), c0 = cumOf(p); runEnds.push({ x: cx, z: cz, ox: tx, oz: tz }); ln.extFrom = c0[c0.length - 1]; p.push(...edgeRun(q.cw, ss[ss.length - 1], cx, cz, tx, tz, x, z)); ln.sink = true; }
        }
        if (G.to >= 0 && !q.internal && J[G.to].signal) {
          const ai = armOf(G.to, q.cw, d > 0 ? wrap(q.cw, q.sB) : q.sA, d > 0 ? -1 : 1), a = ai >= 0 ? J[G.to].arms[ai] : null, j = J[G.to];
          const light = a && a.stop !== undefined ? lights.find((l) => Math.abs(l.x - j.x) < 0.5 && Math.abs(l.z - j.z) < 0.5) : undefined;
          if (a && light) ln.sig = { light, group: a.group };
        }
        if (!bus) { const al = allowAt(q.cw, d > 0 ? s1 : s0, d, kk); if (al) ln.allow = al; }
        G.lanes.push(lanes.length); lanes.push(ln);
      }
    }
  });
  // where the lanes of two streets meeting at a junction run side by side closer than a car width (a fork, the halves of a divided road coming together) the
  // stretch belongs to the junction: the lane ends (or starts) where it is clear of the other street's lanes, the moves take the rest (one car at a time)
  const ptLine = (x: number, z: number, p: number[]): number => { let d = 1e9; for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0; d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u)); } return d; };
  const orig = lanes.map((o) => o.p);
  const near = (ln: LaneG, x: number, z: number, node: number): boolean => lanes.some((o, oi) => o !== ln && !o.dead && groups[o.group].link !== groups[ln.group].link && ((o.from >= 0 && comp[o.from] === comp[node]) || (o.to >= 0 && comp[o.to] === comp[node])) && ptLine(x, z, orig[oi]) < W_FOLLOW);
  const cuts = lanes.map((ln) => {
    if (ln.internal || ln.dead) return null;
    const c = cumOf(ln.p), len = c[c.length - 1];
    let a = ln.src ? ln.extTo : 0, b = ln.sink ? ln.extFrom : len;
    if (ln.to >= 0) while (b - a > 6) { lineAt(ln.p, c, b, pt); if (!near(ln, pt.x, pt.z, ln.to)) break; b -= 1; }
    if (ln.from >= 0) while (b - a > 6) { lineAt(ln.p, c, a, pt); if (!near(ln, pt.x, pt.z, ln.from)) break; a += 1; }
    return [a, b];
  });
  lanes.forEach((ln, li) => {
    const cut = cuts[li]; if (!cut) return; const [a, b] = cut;
    const c = cumOf(ln.p), len = c[c.length - 1];
    if (a === (ln.src ? ln.extTo : 0) && b === (ln.sink ? ln.extFrom : len)) return;
    const p: number[] = []; const a0 = ln.src ? 0 : a, b0 = ln.sink ? len : b;
    lineAt(ln.p, c, a0, pt); p.push(pt.x, pt.z); for (let i = 0; i < c.length; i++) if (c[i] > a0 + 0.05 && c[i] < b0 - 0.05) p.push(ln.p[2 * i], ln.p[2 * i + 1]); lineAt(ln.p, c, b0, pt); p.push(pt.x, pt.z);
    ln.p = dedupe(p); if (ln.sink) ln.extFrom -= a0;
  });
  // segments: the lanes outside junctions, then the moves through every junction
  const segs: Seg[] = [], segOf = new Map<number, number>(), dead = new Set<number>();
  const blank = (p: number[], move: boolean): Seg => newSeg(segs.length, p, move);
  lanes.forEach((ln, i) => {
    if (ln.internal) return;
    const s = blank(ln.p, false); Object.assign(s, { from: ln.from, to: ln.to, src: ln.src, sink: ln.sink, extTo: ln.extTo, extFrom: ln.extFrom || s.len, sig: ln.sig, rank: ln.rank, cw: ln.cw, d: ln.d, k: ln.k, n: ln.n, live: ln.sink, only: ln.bus ? 1 : 0, ...(ln.allow ? { allow: ln.allow } : {}) });
    if (ln.dead) { s.live = false; dead.add(s.id); }
    segOf.set(i, segs.length); segs.push(s);
  });
  const tanEnd = (p: number[]): [number, number] => { const m = p.length, l = Math.hypot(p[m - 2] - p[m - 4], p[m - 1] - p[m - 3]) || 1; return [(p[m - 2] - p[m - 4]) / l, (p[m - 1] - p[m - 3]) / l]; };
  const tanStart = (p: number[]): [number, number] => { const l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1; return [(p[2] - p[0]) / l, (p[3] - p[1]) / l]; };
  const bez = (out: number[], x0: number, z0: number, t0: [number, number], x3: number, z3: number, t3: [number, number], f = 0.38, g = f): void => {
    const ch = Math.hypot(x3 - x0, z3 - z0); if (ch < 0.05) return;
    const k = ch * f, k2 = ch * g, ax = x0 + t0[0] * k, az = z0 + t0[1] * k, bx = x3 - t3[0] * k2, bz = z3 - t3[1] * k2, N = Math.max(2, Math.ceil(ch / 0.5));
    for (let i = 1; i <= N; i++) { const u = i / N, w = 1 - u; out.push(w * w * w * x0 + 3 * w * w * u * ax + 3 * w * u * u * bx + u * u * u * x3, w * w * w * z0 + 3 * w * w * u * az + 3 * w * u * u * bz + u * u * u * z3); }
  };
  // S0007 07: a line across a junction complex in one curve stays on the asphalt: every point near the centre line of a driven carriageway
  const onRoad = (p: number[]): boolean => { for (let i = 0; i < p.length; i += 2) if (!cws.some((c, ci) => marked(ci) && lineDist(p[i], p[i + 1], c.p) < c.w / 2 + ON_ROAD)) return false; return true; };
  const groupsFrom = new Map<number, number[]>(); groups.forEach((g, gi) => { if (g.from >= 0 && !(g.bus && g.internal)) { const l = groupsFrom.get(g.from) ?? []; l.push(gi); groupsFrom.set(g.from, l); } });
  const busOn = (link: number, d: number): boolean => groups.some((g) => g.bus && g.link === link && g.d === d && g.lanes.length > 0);
  const firstLane = (gi: number): LaneG => lanes[groups[gi].lanes[0]];
  const U_MAX = 150 * Math.PI / 180;
  const bend = (node: number): boolean => J[node].arms.length === 2;      // S0007 07: a node of two arms only is a bend of one street (a turning loop): it may turn back on itself
  /** Shortens lane segment `si` (lane `li`) by T m at its end or start; returns the undo. */
  const trim = (si: number, li: number, atEnd: boolean, T: number): (() => void) => {
    const S = segs[si], ln = lanes[li], p0 = S.p, e0 = S.extFrom;
    if (S.len < T + 6 || (atEnd ? S.sink : S.src)) return () => {};
    const p: number[] = [], a = atEnd ? 0 : T, b = atEnd ? S.len - T : S.len;
    lineAt(p0, S.cum, a, pt); p.push(pt.x, pt.z); for (let i = 0; i < S.cum.length; i++) if (S.cum[i] > a + 0.05 && S.cum[i] < b - 0.05) p.push(p0[2 * i], p0[2 * i + 1]); lineAt(p0, S.cum, b, pt); p.push(pt.x, pt.z);
    const set = (q: number[], e: number): void => { const cum = cumOf(q); Object.assign(S, { p: q, cum, len: cum[cum.length - 1], cap: capsOf(q, cum), extFrom: e }); ln.p = q; };
    set(dedupe(p), S.sink ? e0 - a : e0);
    return () => set(p0, e0);
  };
  const extra: { from: number; to: number; rank: number; done?: boolean; build: () => boolean }[] = [];
  lanes.forEach((L, li) => {
    if (L.internal || L.to < 0 || L.dead) return;
    const sIn = segOf.get(li) as number, tIn = tanEnd(L.p), C = comp[L.to];
    // the ways through the junction: group paths over its inner stretches, the fewest first
    type Q = { node: number; tan: [number, number]; link: number; d: number; chain: number[] };
    const todo: Q[] = [{ node: L.to, tan: tIn, link: groups[L.group].link, d: L.d, chain: [] }], seen = new Set<number>(), found = new Map<number, number[] | null>();
    while (todo.length) {
      const q = todo.shift() as Q; if (q.chain.length > 5) continue;
      for (const gi of groupsFrom.get(q.node) ?? []) {
        const g = groups[gi]; if (g.link === q.link && g.d === -q.d) continue;               // back along the same street
        const ts = tanStart(firstLane(gi).p); if (!bend(q.node) && Math.abs(angle(q.tan[0], q.tan[1], ts[0], ts[1])) > U_MAX) continue;
        if (!g.lanes.length) continue;
        if (g.internal) { if (seen.has(gi) || g.to < 0 || comp[g.to] !== C) continue; seen.add(gi); todo.push({ node: g.to, tan: tanEnd(firstLane(gi).p), link: g.link, d: g.d, chain: [...q.chain, gi] }); }
        else if (!found.has(gi)) found.set(gi, q.chain);
      }
    }
    // S0007 07: the streets out of the complex that no inner stretch leads to are reached in one curve across it (null: no chain)
    groups.forEach((g, gi) => { if (!g.internal && g.from >= 0 && comp[g.from] === C && g.lanes.length && !found.has(gi) && !(g.bus && g.internal) && !(g.link === groups[L.group].link && g.d === -L.d)) found.set(gi, null); });
    // straight on into the lane of the same index (an extra lane on the way in is a turn lane); two lanes merge into one only where a lane would have no way on
    // bus lanes (S0007 04): a bus lane goes straight or right into the bus lane beyond, or into the right lane where there is none; the right lane of a stretch
    // without a bus lane leads buses straight or right into the bus lane beyond. These moves are for buses only.
    // S0007 07 (fans, no buses): the left lane goes on into the lanes gained beyond the junction, a turn may end in the next lane too
    const inBus = busOn(groups[L.group].link, L.d);
    for (const merge of [false, true]) for (const [go, chain] of found) {
      if (merge && (segs[sIn].next.some((m) => !lotWays.has(segs[segs[m].to].cw)) || L.bus)) break;       // (a way into a car park is no way on: S0007 07)
      const G = groups[go], tOut = tanStart(firstLane(go).p), turn = angle(tIn[0], tIn[1], tOut[0], tOut[1]), back = Math.abs(turn) > U_MAX;
      const bent = !!chain && !chain.length && bend(L.to);       // (the lanes of a bend keep their order, however sharp it is)
      if (back && !bent) continue;
      const cls: 0 | 1 | 2 = bent ? 0 : turn > 0.6 ? 1 : turn < -0.6 ? 2 : 0, m = G.lanes.length;
      let outK: number, only: 0 | 1 = 0; const fans: number[] = [];
      if (L.bus || G.bus) { outK = cls === 2 || (!L.bus && (L.k !== 0 || inBus)) || (L.bus && !G.bus && busOn(G.link, G.d)) ? -1 : 0; only = 1; }
      else {
        outK = cls === 1 ? (L.k === 0 ? 0 : -1) : cls === 2 ? (L.k === L.n - 1 ? m - 1 : -1) : merge || L.k < m ? Math.min(L.k, m - 1) : -1;
        if (!merge && outK >= 0 && m > 1) { if (cls === 1) fans.push(1); else if (cls === 2) fans.push(m - 2); else if (L.k === L.n - 1) for (let k = L.n; k < m; k++) fans.push(k); }
      }
      if (outK < 0) continue;
      for (const k of [outK, ...fans]) {
        const Lo = lanes[G.lanes[k]], so = segOf.get(G.lanes[k]); if (so === undefined || Lo.dead) continue;
        // the line: Bezier at every node, the inner stretches between (the first of the curve shapes a car can follow); else one curve across the complex
        let swing = 0;       // the heading changes the way through the inner stretches takes (at the nodes and along them)
        const via = ([f, g]: number[], inner: number[]): number[] => {
          const p = [L.p[L.p.length - 2], L.p[L.p.length - 1]]; let tan = tIn; swing = 0;
          for (const gi of inner) {
            const I = groups[gi], li2 = I.lanes[cls === 1 ? 0 : cls === 2 ? I.lanes.length - 1 : Math.min(L.k, I.lanes.length - 1)], ip = lanes[li2].p, t0 = tanStart(ip), t1 = tanEnd(ip);
            swing += Math.abs(angle(tan[0], tan[1], t0[0], t0[1])) + Math.abs(angle(t0[0], t0[1], t1[0], t1[1]));
            bez(p, p[p.length - 2], p[p.length - 1], tan, ip[0], ip[1], t0, f, f);
            for (let i = 2; i < ip.length; i += 2) p.push(ip[i], ip[i + 1]);
            tan = tanEnd(ip);
          }
          if (inner.length) swing += Math.abs(angle(tan[0], tan[1], tOut[0], tOut[1]));
          bez(p, p[p.length - 2], p[p.length - 1], tan, Lo.p[0], Lo.p[1], tOut, f, g);
          const line = dedupe(p); if (line.length < 4) line.push(Lo.p[0] + tOut[0] * 0.1, Lo.p[1] + tOut[1] * 0.1);
          return line;
        };
        const make = (pass: number, winding = false): number[] | null => { for (const f of SHAPES) { const q = via(f, pass ? [] : chain as number[]); if (drivable(q, winding ? Math.max(Math.abs(turn), swing) : turn) > 0 && (!pass || onRoad(q))) return q; } return null; };       // winding: a way in for a lane no car reaches may follow the turns of the inner stretches
        const add = (line: number[], fan: boolean): void => {
          const M = blank(line, true); Object.assign(M, { from: sIn, to: so, junction: C, turn, cls, rank: L.rank, only, ...(fan ? { fan } : {}) });
          segs[sIn].next.push(M.id); segs[so].into.push(M.id); segs.push(M);
        };
        // S0007 07: a way through the inner stretches whose own light and an inner stop line are never green together: one curve across the complex instead, if one keeps off those lines
        const innerMarks = (line: number[]): Seg['marks'] => { const own = segs[sIn].sig; return stopMarks(blank(line, true), lights).filter((q) => !(own && own.light === q.light && own.group === q.group && q.s < 2)); };
        const trapped = (line: number[]): boolean => {
          const own = segs[sIn].sig, mk = innerMarks(line); if (!mk.length) return false;
          for (let u = 0; u < PHASE.period; u += 0.25) if ((!own || lightState(own.light, own.group, u) === 0) && mk.every((q) => lightState(q.light, q.group, u) === 0)) return false;
          return true;
        };
        let base = k === outK && chain ? make(0) : null;
        if (base && chain && chain.length && !only && trapped(base)) { const d = make(1); if (d && !trapped(d)) { add(d, true); continue; } }
        // S0007 08: a left turn that the inner stretches bend much tighter than one curve across the complex would be takes that curve, if it crosses no inner stop line
        if (base && cls === 2 && chain && chain.length && !only) { const d = make(1); if (d && drivable(d, 9) > drivable(base, 9) * 1.5 && !innerMarks(d).length) base = d; }
        // S0007 07: a bend too tight between the ends of its lanes: the curve starts earlier and ends later (the lanes of a bend lead only into each other)
        if (!base && bent) for (const T of BEND_TRIM) { const a = trim(sIn, li, true, T), b = trim(so, G.lanes[k], false, T); base = make(0); if (base) break; a(); b(); }
        if (base) { add(base, false); continue; }
        // S0007 07: the fans and the curves across a complex only feed a lane that no other move reaches (they are added once every lane has its own moves)
        if (only) continue;
        extra.push({ from: sIn, to: so, rank: (k !== outK ? (chain && chain.length ? 4 : 0) : chain ? 2 : 3) * 10 - L.rank,       // (a fan through the inner stretches of a complex crosses every move there: the last resort)
           build: () => { const line = chain && chain.length ? make(0, true) ?? make(1) : make(chain ? 0 : 1); if (line) add(line, true); return !!line; } });
      }
    }
  });
  // S0007 07: a lane no car can reach from the plot edge gets one more way in, from a lane a car can reach: the fan or curve of the first kind that can be driven
  // (a gained lane, a turn into the next lane, a curve across a complex), until no more lane is won
  {
    const reached = new Set<number>(), walk = (from: number[]): void => { const todo = from.slice(); while (todo.length) { const i = todo.pop() as number; if (reached.has(i)) continue; reached.add(i); const S = segs[i]; if (S.move) todo.push(S.to); else for (const m of S.next) if (!segs[m].only) todo.push(m); } };
    walk(segs.filter((S) => !S.move && S.src).map((S) => S.id));
    extra.sort((p, q) => p.rank - q.rank);
    for (let won = true; won;) { won = false; for (const e of extra) if (!e.done && !reached.has(e.to) && reached.has(e.from) && e.build()) { e.done = true; won = true; walk([e.to]); break; } }       // (from the first kind again: a lane won may open a better way to the next)
  }
  addCarParks(plan, segs, J.length);        // S0007 05
  settle(segs, new Set(), dead);
  // the stretches moves of one junction share
  const byJ = new Map<number, Seg[]>(); for (const s of segs) if (s.move && s.live) { const l = byJ.get(s.junction) ?? []; l.push(s); byJ.set(s.junction, l); }
  const sample = (s: Seg): { x: number[]; z: number[]; a: number[]; box: number[] } => {
    const x: number[] = [], z: number[] = [], a: number[] = [], n = Math.max(1, Math.ceil(s.len / 0.7)); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i <= n; i++) { lineAt(s.p, s.cum, s.len * i / n, pt); x.push(pt.x); z.push(pt.z); a.push(s.len * i / n); x0 = Math.min(x0, pt.x); x1 = Math.max(x1, pt.x); z0 = Math.min(z0, pt.z); z1 = Math.max(z1, pt.z); }
    return { x, z, a, box: [x0, z0, x1, z1] };
  };
  for (const list of byJ.values()) {
    const sm = list.map(sample);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const P = list[i], Q = list[j], A = sm[i], B = sm[j];
      if (A.box[0] - W_CONFLICT_BUS > B.box[2] || B.box[0] - W_CONFLICT_BUS > A.box[2] || A.box[1] - W_CONFLICT_BUS > B.box[3] || B.box[1] - W_CONFLICT_BUS > A.box[3]) continue;
      if (P.from === Q.from) {       // out of one lane: the two run together at first, then part
        const sepOn = (X: typeof A, Y: typeof A): number => { for (let k = X.a.length - 1; k >= 0; k--) { let d = 1e9; for (let l = 0; l < Y.a.length; l++) d = Math.min(d, Math.hypot(X.x[k] - Y.x[l], X.z[k] - Y.z[l])); if (d <= W_FOLLOW) return X.a[Math.min(X.a.length - 1, k + 1)]; } return X.a[0]; };       // (where they part for good: two curves may come close again after a first parting, S0007 07)
        P.sameIn.push({ m: Q.id, sep: sepOn(B, A) }); Q.sameIn.push({ m: P.id, sep: sepOn(A, B) });
        continue;
      }
      let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
      const w = P.only === 1 || Q.only === 1 ? W_CONFLICT_BUS : W_CONFLICT;
      for (let k = 0; k < A.a.length; k++) for (let l = 0; l < B.a.length; l++) if (Math.hypot(A.x[k] - B.x[l], A.z[k] - B.z[l]) < w) { a0 = Math.min(a0, A.a[k]); a1 = Math.max(a1, A.a[k]); b0 = Math.min(b0, B.a[l]); b1 = Math.max(b1, B.a[l]); }
      if (a1 < 0) continue;
      const merge = P.to === Q.to && !P.fan && !Q.fan;       // (S0007 07: a fan or curve across a complex shares its last stretch one car at a time)
      P.conflicts.push({ m: Q.id, a0, a1, b0, b1, merge }); Q.conflicts.push({ m: P.id, a0: b0, a1: b1, b0: a0, b1: a1, merge });
    }
  }
  lotExclusive(segs, J.length);        // S0007 05
  // the stop lines of the lights on every segment: where its line crosses the stop line of an arm it drives in along (the test of the browser audit)
  for (const S of segs) {
    if (!S.live) continue;
    const own = S.move ? segs[S.from].sig : S.sig;
    S.marks = stopMarks(S, lights).filter((mk) => !(own && own.light === mk.light && own.group === mk.group && (S.move ? mk.s < 2 : mk.s > S.len - 2)));       // (not the lane's own stop line: the grant waits for it)
  }
  // S0007 06: a move whose own light and an inner stop line it crosses are never green together, with no room to wait before that line, is not driven
  const lineGreen = (S: Seg, u: number): boolean => S.marks.every((m) => lightState(m.light, m.group, u) === 0);
  const out = new Set<number>();
  for (const S of segs) {
    if (!S.move || !S.live || !S.marks.length) continue;
    const L = segs[S.from]; let green = false;
    for (let u = 0; u < PHASE.period && !green; u += 0.25) green = (!L.sig || lightState(L.sig.light, L.sig.group, u) === 0) && lineGreen(S, u);
    if (green) continue;
    const tracks = trackStretches(S, rails);
    const room = Math.min(...S.marks.map((mk) => { let clear = 0; for (const c of S.conflicts) if (c.a0 < mk.s) clear = Math.max(clear, c.a1 + 0.5); for (const [z0, z1] of tracks) if (z0 < mk.s) clear = Math.max(clear, z1 + 0.5); return mk.s - STOP_GAP - clear; }));
    if (room < POCKET_MIN) out.add(S.id);
  }
  if (out.size) settle(segs, out, dead);
  planArrows(segs, lights);        // S0007 08
  const sources = segs.filter((s) => !s.move && s.src && s.car).map((s) => s.id);
  return { segs, sources, junctions: new Set(comp).size, ends: runEnds, comp };
}
// ── turn arrows (S0007 08) ──
export const ARROW_MIN = 4, ARROW_LATE = 1;       // s: the shortest arrow worth a lamp (two cars); a car starting from rest before its line needs ARROW_LATE s to cross it
const ARROW_STEP = 0.25;
/** A right turn gets a green arrow only from a right-turn lane (OSM turn:lanes of the lane all 'right'), while its own light is red and the cross street (the other group
 *  of the same light) has green. The walkers on the zebra of the arm it turns into set the rest:
 *   - it lights once the last of them is over. walkNeed is that time, margin included (they start only while that much red is left), so nothing is added to it;
 *   - it goes out so early that the last car over the line has its rear off that zebra before they may start again (arrowRun, from rest at the line).
 *  With a 12 s green of the cross street, whose zebra is let go 2 s after it ends, that leaves 7 to 9 s; a target arm without a signalled zebra leaves the whole green. The car gives way to the cross street and to the walkers of its own
 *  arm as at any green. No left arrows, no permissive lefts. */
function planArrows(segs: Seg[], lights: Light[]): void {
  const n = Math.round(PHASE.period / ARROW_STEP);
  for (const M of segs) {
    if (!M.move || !M.live || !M.car || M.cls !== 1 || M.only || M.fan || M.marks.length) continue;
    const L = segs[M.from], sig = L.sig; if (!sig || !L.allow || !L.allow.split(';').every((x) => /right/.test(x))) continue;
    const zs = targetZebras(M, lights), at = (k: number): number => ((k % n) + n) % n * ARROW_STEP, run = Math.max(0, ...zs.map((z) => arrowRun(M, z.end)));
    const free = (t: number): boolean => zs.every(({ l, a }) => { for (let w = -run; w <= walkNeed(a.walk ?? a.zw) + ARROW_STEP; w += ARROW_STEP) if (walkOpen(l, a, t - w) || walkOpen(l, a, t - w + PHASE.period)) return false; return true; });
    const on = Array.from({ length: n }, (_, k) => lightState(sig.light, sig.group, at(k)) === 2 && lightState(sig.light, (1 - sig.group) as 0 | 1, at(k)) === 0 && free(at(k)));
    let best = 0, start = 0;
    for (let k = 0; k < n; k++) if (on[k] && !on[(k + n - 1) % n]) { let len = 0; while (len < n && on[(k + len) % n]) len++; if (len > best) { best = len; start = k; } }
    if (best * ARROW_STEP >= ARROW_MIN) M.arrow = [start * ARROW_STEP, best * ARROW_STEP];
  }
}
/** The signalled zebras on the second half of move M (those of the arm it turns into) and the arc where it leaves them. */
export function targetZebras(M: Seg, lights: Light[]): { l: Light; a: Light['arms'][number]; end: number }[] {
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, out: { l: Light; a: Light['arms'][number]; end: number }[] = [];
  for (const l of lights) for (const a of l.arms) {
    if (a.zx === undefined || a.zz === undefined || a.zw === undefined) continue;
    let end = -1;
    for (let u = M.len / 2; u <= M.len; u += 0.5) { lineAt(M.p, M.cum, u, pt); const dx = pt.x - a.zx, dz = pt.z - a.zz; if (Math.abs(dx * a.tx + dz * a.tz) < 2.4 && Math.abs(-dx * a.tz + dz * a.tx) < a.zw + 0.3) end = u; }
    if (end >= 0) out.push({ l, a, end });
  }
  return out;
}
/** Seconds a car (5 m) needs from rest at the stop line until its rear is past arc `end` of move M. */
function arrowRun(M: Seg, end: number): number {
  let t = 0, u = 0, v = 0;
  while (u < end + 5 && t < 20) { v = Math.min(v + ACCEL * 0.1, u < M.len ? M.cap[Math.min(M.cap.length - 1, Math.round(u))] : 99, 8); u += v * 0.1; t += 0.1; }
  return t;
}
export const POCKET_MIN = 7;           // m: room before an inner stop line for a car to wait in (a move whose lights are never green together needs it, S0007 06)
/** Which segments are driven: `live`, a way out of the plot can be reached from it (a lane keeps only its live moves), and `car`, a car may take it (no bus or tram segment) and still find a way out without one. */
function settle(segs: Seg[], out: Set<number>, dead: Set<number>): void {
  for (const s of segs) s.live = !s.move && s.sink && !dead.has(s.id);       // (out: moves that are not driven; dead: lanes with a dead end)
  for (let changed = true; changed;) {
    changed = false;
    for (const s of segs) {
      if (s.live || out.has(s.id)) continue;
      if (s.move ? segs[s.to].live : s.next.some((m) => segs[m].live)) { s.live = true; changed = true; }
    }
  }
  for (const s of segs) if (!s.move) s.next = s.next.filter((m) => segs[m].live);
  for (const s of segs) s.car = s.live && !s.only && !s.move && s.sink;       // (a lane is a car's when it leads out of the plot; a car park is a goal on the way, never the only way on: S0007 07)
  for (let changed = true; changed;) {
    changed = false;
    for (const s of segs) {
      if (s.car || !s.live || s.only) continue;
      if (s.move ? segs[s.to].car : s.next.some((m) => segs[m].car && !segs[segs[m].to].hub)) { s.car = true; changed = true; }
    }
  }
}
/** The stretches [a0, a1] of segment S that run over a tram track (within `half` of one of the `rails`). */
export function trackStretches(S: Seg, rails: number[][], half = 2.6): [number, number][] {
  const out: [number, number][] = []; if (!rails.length) return out;
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, near = (x: number, z: number): boolean => rails.some((p) => { for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0; if (Math.hypot(x - ax - dx * u, z - az - dz * u) < half) return true; } return false; });
  let a = -1;
  for (let u = 0; u <= S.len + 0.25; u += 0.5) { lineAt(S.p, S.cum, Math.min(u, S.len), pt); const on = near(pt.x, pt.z); if (on && a < 0) a = u; if (!on && a >= 0) { out.push([a, u]); a = -1; } }
  if (a >= 0) out.push([a, S.len]);
  return out;
}
/** A segment along line p (a lane, or a move when `move`), not linked to anything yet. */
export function newSeg(id: number, p: number[], move: boolean): Seg {
  const cum = cumOf(p);
  return { id, move, p, cum, len: cum[cum.length - 1], cap: capsOf(p, cum), next: [], from: -1, to: -1, into: [], gap: STOP_GAP, src: false, sink: false, extTo: 0, extFrom: 0, sig: null, rank: 1, live: false, junction: -1, turn: 0, cls: 0, conflicts: [], sameIn: [], marks: [], keep: [], cw: -1, d: 0, k: 0, n: 0, only: 0, car: false, tracks: [], lanes: [] };
}
/** The signal stop lines segment S crosses driving along it: an arm it comes in along (heading against the arm) whose stop line it passes within `side` m of the arm's line
 *  (4.5 m: a lane of the arm; a tram track in the median between the two halves of a divided road lies further out). */
export function stopMarks(S: Seg, lights: Light[], side = 4.5): Seg['marks'] {
  const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, n = Math.max(1, Math.ceil(S.len / 0.5)), xs: number[] = [], zs: number[] = [], ts: [number, number][] = [], out: Seg['marks'] = [];
  for (let i = 0; i <= n; i++) { lineAt(S.p, S.cum, S.len * i / n, pt); xs.push(pt.x); zs.push(pt.z); ts.push([pt.tx, pt.tz]); }
  for (const l of lights) for (const a of l.arms) {
    if (a.tram || Math.min(...xs.map((x, i) => Math.hypot(x - l.x, zs[i] - l.z))) > 60) continue;
    for (let i = 0; i < n; i++) {
      const al = (k: number): number => (xs[k] - l.x) * a.tx + (zs[k] - l.z) * a.tz - a.stop, a0 = al(i), a1 = al(i + 1);
      if (!(a0 > 0 && a1 <= 0) || ts[i][0] * a.tx + ts[i][1] * a.tz > -0.85 || Math.abs(-(xs[i + 1] - l.x) * a.tz + (zs[i + 1] - l.z) * a.tx) > side) continue;
      out.push({ s: S.len * (i + a0 / (a0 - a1)) / n, light: l, group: a.group });
    }
  }
  return out.sort((p, q) => p.s - q.s);
}
/** The run-on out of the plot of a line that ends at (lx, lz) beside the end (x, z) of its carriageway's centre line, heading (ox, oz) out, until the centre line is R_OUT
 *  from the plot centre (EXT_MIN to EXT_MAX long): turning over RUN_BEND m to run straight away from the plot centre, or toward `aim`. The line keeps its distance
 *  beside the centre line, so the lanes of a street stay side by side. Points every 2 m, without (lx, lz). */
export const RUN_BEND = 40;
export function runOn(x: number, z: number, ox: number, oz: number, lx = x, lz = z, aim?: [number, number]): number[] {
  const r = Math.hypot(x, z) || 1, [rx, rz] = aim ?? [x / r, z / r], out: number[] = [], off = (lx - x) * -oz + (lz - z) * ox; let px = x, pz = z;
  for (let u = 2; u <= EXT_MAX; u += 2) {
    const w = Math.min(1, u / RUN_BEND), dx = ox * (1 - w) + rx * w, dz = oz * (1 - w) + rz * w, l = Math.hypot(dx, dz) || 1;
    px += dx / l * 2; pz += dz / l * 2; out.push(px - dz / l * off, pz + dx / l * off);
    if (u >= EXT_MIN && Math.hypot(px, pz) >= R_OUT) break;
  }
  return out;
}
/** A run-on beside the line `guide` (a street running out of the plot near the end): the centre line follows it, at least `gap` from it on the side the
 *  end lies (reached over RUN_BEND m), until it is R_OUT from the plot centre; the lane at (lx, lz) keeps its distance beside the centre line. Points every 2 m. */
export function guideOn(x: number, z: number, ox: number, oz: number, lx: number, lz: number, guide: number[], gap: number): number[] {
  const C = cumOf(guide), pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, off = (lx - x) * -oz + (lz - z) * ox, out: number[] = [];
  let g0 = 0, best = Infinity;
  for (let i = 0; i + 3 < guide.length; i += 2) { const ax = guide[i], az = guide[i + 1], dx = guide[i + 2] - ax, dz = guide[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, d = Math.hypot(x - ax - dx * u, z - az - dz * u); if (d < best) { best = d; g0 = C[i / 2] + u * Math.sqrt(l2); } }
  lineAt(guide, C, g0, pt);
  const sg = pt.tx * ox + pt.tz * oz >= 0 ? 1 : -1, d0 = (x - pt.x) * -pt.tz + (z - pt.z) * pt.tx, D = (d0 < 0 ? -1 : 1) * Math.max(Math.abs(d0), gap);
  for (let u = 2; u <= EXT_MAX; u += 2) {
    lineAt(guide, C, g0 + sg * u, pt);
    const dd = d0 + (D - d0) * Math.min(1, u / RUN_BEND), cx = pt.x - pt.tz * dd, cz = pt.z + pt.tx * dd, hx = sg * pt.tx, hz = sg * pt.tz;
    out.push(cx - hz * off, cz + hx * off);
    if (u >= EXT_MIN && Math.hypot(cx, cz) >= R_OUT) break;
  }
  return out;
}
/** Can a car follow this line: no curve tighter than MIN_RADIUS, no loop (the heading turns no more than the move's own turn and a margin). */
/** Can a car follow this line: no curve tighter than MIN_RADIUS, no loop (the heading turns no more than the move's own turn and a margin). The tightest radius, -1 when not. */
function drivable(p: number[], turn: number): number {
  let total = 0, rMin = 1e9;
  for (let i = 2; i + 2 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    const t = angle(ax, az, bx, bz); total += Math.abs(t);
    if (Math.abs(t) > 1e-3) rMin = Math.min(rMin, (la + lb) / 2 / Math.abs(t));
  }
  return rMin >= MIN_RADIUS && total < Math.abs(turn) + 1.2 ? rMin : -1;
}
export const SHAPES = [[0.38, 0.38], [0.3, 0.3], [0.46, 0.46], [0.55, 0.55], [0.25, 0.25], [0.65, 0.65], [0.2, 0.55], [0.55, 0.2], [0.3, 0.7], [0.7, 0.3], [0.15, 0.4], [0.4, 0.15]];       // S0007 07: handle lengths (shares of the chord, at the start and the end) of the curves a move is tried with, in turn
export const BEND_TRIM = [3, 6, 9];  // m: a bend too tight to drive between its lane ends is tried with both lanes this much shorter (S0007 07)
export const ON_ROAD = 1.5;           // m: a curve across a junction complex keeps this close to the edge of a driven carriageway

/** The share of the cars every segment would carry if they spread by the weights of choose (straight 3, a turn 1, shared by the moves of one kind), with each move
 *  weighted by `lift`, from sources weighted by their lanes. */
function flowOf(net: Net, lift: number[], from: number[]): number[] {
  const segs = net.segs, f = segs.map(() => 0), into = segs.map(() => 0), w = segs.map(() => 0);
  for (const S of segs) if (!S.move && !S.hub && !S.bay) {
    const next = S.next.filter((m) => segs[m].car && !segs[segs[m].to].hub), per = [0, 0, 0]; for (const m of next) per[segs[m].cls]++;
    let tot = 0; for (const m of next) tot += w[m] = (segs[m].cls === 0 ? 3 : 1) / per[segs[m].cls] * lift[m]; for (const m of next) w[m] /= tot;
  }
  let n = 0; for (const si of net.sources) n += segs[si].n * from[si];
  for (let it = 0; it < 120; it++) {
    into.fill(0); for (const si of net.sources) into[si] = segs[si].n * from[si] / n;
    for (const S of segs) if (S.move && w[S.id] > 0) into[S.to] += (into[S.id] = f[S.from] * w[S.id]);
    for (let i = 0; i < f.length; i++) f[i] = into[i];
  }
  return f;
}
export const SWING_CLEAR = 4;          // m: a turning bus whose rear is this far into the junction no longer swings over the lane beside it (S0007 08)
export const LIFT_MAX = 6, STARVED = 4;             // S0007 07: a move into a lane with less than 1/STARVED of the median lane's flow is chosen up to LIFT_MAX times more often
/** S0007 07: the weight of every move: a move into a starved lane is lifted (by how much smaller its flow is than a STARVED-th of the median lane's), so every lane sees cars;
 *  a way into a car park is not (S0007 05 keeps its own weight). */
function liftOf(net: Net, pull: number[]): number[] {
  const segs = net.segs, lift = pull.slice(), lanes = segs.filter((S) => !S.move && S.car && !S.hub && !S.bay).map((S) => S.id);
  for (let round = 0; round < 3; round++) {
    const f = flowOf(net, lift, pull), med = lanes.map((i) => f[i]).sort((a, b) => a - b)[lanes.length >> 1] || 1;
    for (const S of segs) if (S.move && S.car && !segs[S.to].hub) lift[S.id] = pull[S.id] * Math.min(LIFT_MAX, Math.max(1, med / STARVED / Math.max(1e-9, f[S.to])));
  }
  return lift;
}

/** S0007 08: how much more often a way on (a move) or a way in (a source lane) is taken because the game camera of the plot sees the streets it leads to: 1 without `view`, up to 1 + view.pull.
 *  A lane is worth the metres of it in the frame, plus VIEW_AHEAD of what the lanes after it are worth. Only the plot's own camera counts (js/config.ts gameFrame), never the live one.
 *  A lane that a tram crosses stays at 1: it shares its green with the trams, and more cars there queue over two minutes (tried on Juzna trieda, L58 and L62). */
export const VIEW_AHEAD = 0.7;
export interface View { pull: number; frames: (x: number, z: number) => boolean }
function pullOf(net: Net, view?: View): number[] {
  const segs = net.segs, out = segs.map(() => 1); if (!view) return out;
  const q: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, lane = (S: Seg): boolean => !S.move && S.car && !S.hub && !S.bay;
  const own = segs.map((S) => { let m = 0; if (lane(S)) for (let u = 1; u < S.len; u += 2) { lineAt(S.p, S.cum, u, q); if (view.frames(q.x, q.z)) m += 2; } return m; });
  let worth = own.slice();
  for (let it = 0; it < 12; it++) worth = segs.map((S, i) => {
    if (!lane(S)) return 0; let sum = 0, tot = 0;
    for (const m of S.next) if (segs[m].car && lane(segs[segs[m].to])) { const w = segs[m].cls === 0 ? 3 : 1; sum += w * worth[segs[m].to]; tot += w; }
    return own[i] + (tot ? VIEW_AHEAD * sum / tot : 0);
  });
  const top = Math.max(1, ...worth);
  for (const S of segs) { const L = S.move ? segs[S.to] : S; if (S.car && L && lane(L) && !L.tracks.length) out[S.id] = 1 + view.pull * worth[L.id] / top; }
  return out;
}

// ── the simulation ──
/** transit: the bus and tram lines and their timetable (js/core/road-transit.ts transitOf); it may add segments (tram tracks) to the net. */
export interface RoadTrafficOptions { half: number; lights?: Light[]; seed?: number; transit?: (net: Net, lights: Light[], half: number) => Transit; rails?: number[][]; view?: View }      // rails: the tram tracks (setRails), known when the net is built
/** Rectangle of a body: centre, unit axis along it, half length and half width (js/core/boxes.ts Rect). */
export interface Body { x: number; z: number; ux: number; uz: number; a: number; b: number }
const SECTIONS = { tram: [[3.0, 15.8, 9.4], [15.8, 24.4, 6.5]] };     // from the front bumper: two points of a section on the path (its chord) and its half length (a tram as js/trams.ts places it; a bus: js/core/bus-pose.ts)
/** The sections of a tram, each on the chord between its two points on the path; `at` gives the path `back` m behind the front bumper. */
export function tramBodies(at: (back: number, out: Pt) => void, wid = 2.65): Body[] {
  const a: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, b: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  return SECTIONS.tram.map(([d0, d1, h]) => {
    at(d0, a); at(d1, b); const ux = a.x - b.x, uz = a.z - b.z, l = Math.hypot(ux, uz) || 1;
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ux: ux / l, uz: uz / l, a: h, b: wid / 2 };
  });
}
/** The point at arc u along line l (its path; past the ends the end segments run on straight). */
export function pathPoint(segs: Seg[], l: Line, u: number, out: Pt): void {
  const st = l.start; let k = 0, hi = st.length - 1;
  while (k < hi) { const m = (k + hi + 1) >> 1; if (st[m] <= u) k = m; else hi = m - 1; }
  const S = segs[l.path[k]]; lineAt(S.p, S.cum, u - st[k], out);
}
export class RoadTraffic {
  readonly net: Net; readonly cars: Car[];
  private veh: Veh[]; private seed: number; private readonly seed0: number;
  private limit = 0; private tramLimit = 0; private steps = 0; private acc = 0; private transit: Transit | null;
  private onSeg: Veh[][] = []; private holders: Veh[][] = []; private head: (Veh | null)[] = [];
  private yieldQuery: YieldQuery | null = null; private obstacles: Obstacle[] = [];
  private p1: Pt = { x: 0, z: 0, tx: 0, tz: 0 }; private p2: Pt = { x: 0, z: 0, tx: 0, tz: 0 }; private q2 = [0, 0];
  private busAt = {} as BusPose; private readonly half: number;
  constructor(plan: RoadPlan, specs: (CarSpec | null)[], opts: RoadTrafficOptions) {
    this.half = opts.half; this.net = buildNet(plan, opts.half, opts.lights ?? [], opts.rails ?? []);
    if (opts.rails) this.setRails(opts.rails);
    this.transit = opts.transit ? opts.transit(this.net, opts.lights ?? [], opts.half) : null;
    // S0007 08: a car waits clear of the tram's crossing, which starts a little before the rails (one that stood in it and the tram waited for each other)
    for (const S of this.net.segs) for (const k of S.keep) for (const c of S.tracks) if (c.a0 < k[0] && c.a1 > k[0]) k[0] = c.a0;
    this.veh = specs.map((s, i) => new Veh(i, s)); this.cars = this.veh;
    this.seed = this.seed0 = (opts.seed ?? 20260524) || 1;       // (the Lehmer generator stays at 0 from 0: S0007 07 review)
    this.onSeg = this.net.segs.map(() => []); this.holders = this.net.segs.map(() => []); this.head = this.net.segs.map(() => null);
    this.pull = pullOf(this.net, opts.view); this.lift = liftOf(this.net, this.pull);
  }
  /** Seconds simulated since the last reset (the clock of the signals). */
  get time(): number { return this.steps * STEP; }
  /** Every car gone, the random stream back at `seed`, the clock at 0. */
  reset(seed = this.seed0): void { this.seed = seed || 1; this.steps = 0; this.acc = 0; for (const v of this.veh) v.clear(); for (const h of this.holders) h.length = 0; this.transit?.reset(); }
  /** Cars and buses may use the slots below n (a slot without a spec is never used); a car above the limit finishes its trip and is not replaced. */
  setTarget(n: number): void { this.limit = n; }
  /** The first n tram slots may run. */
  setTramTarget(n: number): void { this.tramLimit = n; }
  /** The bus and tram lines (empty without a transit). */
  get lines(): Line[] { return this.transit?.lines ?? []; }
  /** A free slot for a vehicle of `kind` within the targets, -1 when none. */
  freeSlot(kind: Kind): number {
    let trams = 0;
    for (const v of this.veh) {
      if (!v.spec || v.kind !== kind) continue;
      if (kind === 'tram') { if (trams++ >= this.tramLimit) return -1; } else if (v.id >= this.limit) return -1;
      if (!v.active) return v.id;
    }
    return -1;
  }
  /** Puts the vehicle of slot `id` at the start of line `l` (its rear at the start of the first lane). False when the lane has no room there. */
  launch(id: number, l: Line): boolean {
    const v = this.veh[id], si = l.path[0], s0 = v.back + 0.5; if (v.active || !v.spec) return false;
    let gap = Infinity, lv = 0;
    for (const o of this.veh) if (o.active && o.seg === si) { const g = o.s - o.back - (s0 + v.fwd); if (g < gap) { gap = g; lv = o.v; } }
    if (gap < 10 || this.trackBusy(si, s0 + v.fwd + 40)) return false;
    v.clear(); v.active = true; v.seg = si; v.s = s0; v.prev = -1; v.line = l; v.pi = 0; v.next = l.path.length > 1 ? l.path[1] : -1;
    v.cruise = v.kind === 'tram' ? CRUISE.tram : CRUISE.bus; v.v = Math.min(v.cruise, safeSpeed(gap - FOLLOW.s0, lv)); v.vt = v.v;
    v.pa = v.ppa = s0; this.poseOf(v); v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz;
    return true;
  }
  setYield(q: YieldQuery | null): void { this.yieldQuery = q; }
  setObstacles(list: Obstacle[]): void { this.obstacles = list; }
  /** Tram track lines (x, z pairs): the stretches of every segment over them are kept clear (a car never comes to a stop on a track). */
  setRails(rails: number[][], half = 2.6): void {
    for (const S of this.net.segs) S.keep = !S.live || S.only === 2 ? [] : trackStretches(S, rails, half);       // (a tram runs on them)
  }
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /** Frame time in: whole steps out (at most MAX_STEPS). `each` runs after every step (the signal heads follow the same clock). Returns the steps done. */
  advance(dt: number, each?: () => void): number {
    this.acc = Math.min(this.acc + Math.max(0, dt), MAX_STEPS * STEP); let n = 0;
    while (this.acc >= STEP * (1 - 1e-9)) { this.acc -= STEP; this.step(); each?.(); n++; }
    return n;
  }
  /** How far the next step is (0..1): the renderer draws between the last two steps. */
  get alpha(): number { return Math.min(1, this.acc / STEP); }
  /** Car i drawn between its last two steps: centre and heading into `out`. */
  pose(i: number, alpha: number, out: { x: number; z: number; hx: number; hz: number }): void {
    const v = this.veh[i], b = alpha, a = 1 - b; out.x = v.px * a + v.x * b; out.z = v.pz * a + v.z * b;
    const hx = v.phx * a + v.hx * b, hz = v.phz * a + v.hz * b, l = Math.hypot(hx, hz) || 1; out.hx = hx / l; out.hz = hz / l;
  }
  /** Signal state of a lane's stop line now: 0 green, 1 amber, 2 red; -1 no signal. */
  phase(seg: number): number { const s = this.net.segs[seg].sig; return s ? lightState(s.light, s.group, this.time) : -1; }
  /** The stop lines the cars obey: end point of every signalled lane, its direction, the light and group. */
  stopLines(): { seg: number; x: number; z: number; tx: number; tz: number; light: Light; group: 0 | 1 }[] {
    return this.net.segs.filter((s) => !s.move && s.sig && s.live).map((s) => { lineAt(s.p, s.cum, s.len, this.p1); return { seg: s.id, x: this.p1.x, z: this.p1.z, tx: this.p1.tx, tz: this.p1.tz, light: (s.sig as { light: Light }).light, group: (s.sig as { group: 0 | 1 }).group }; });
  }
  /** S0007 08: is the green arrow of move m lit at time t? */
  arrowOn(m: number, t: number): boolean {
    const a = this.net.segs[m].arrow; return !!a && arrowLit(a[0], a[1], t);
  }
  /** S0007 08: the green arrows for the signal heads: the light and arm of the turning lanes, right (1) or left (2), when it lights (`at` s of the cycle, for `len` s) and its moves. */
  arrows(): { light: Light; arm: number; cls: 1 | 2; at: number; len: number; moves: number[] }[] {
    const out: { light: Light; arm: number; cls: 1 | 2; at: number; len: number; moves: number[] }[] = [], segs = this.net.segs;
    for (const M of segs) {
      if (!M.arrow) continue;
      const L = segs[M.from], sig = L.sig as NonNullable<Seg['sig']>, ex = L.p[L.p.length - 2], ez = L.p[L.p.length - 1];
      let arm = -1, best = Infinity; sig.light.arms.forEach((a, i) => { if (a.group !== sig.group || a.tram) return; const d = Math.hypot(a.x - ex, a.z - ez); if (d < best) { best = d; arm = i; } });
      if (arm < 0) continue;
      const had = out.find((o) => o.light === sig.light && o.arm === arm && o.cls === M.cls && o.at === M.arrow![0] && o.len === M.arrow![1]);
      if (had) had.moves.push(M.id); else out.push({ light: sig.light, arm, cls: M.cls as 1 | 2, at: M.arrow[0], len: M.arrow[1], moves: [M.id] });
    }
    return out;
  }
  /** Every driving car within r of (x, z) as the walkers at a zebra see it: front bumper, centre, heading, speed. */
  scan(x: number, z: number, r: number, visit: (c: { fx: number; fz: number; mx: number; mz: number; hx: number; hz: number; v: number }) => void): void {
    const o = { fx: 0, fz: 0, mx: 0, mz: 0, hx: 0, hz: 0, v: 0 };
    for (const v of this.veh) { if (!v.active || Math.abs(v.x - x) > r + 5 || Math.abs(v.z - z) > r + 5) continue; o.mx = v.x; o.mz = v.z; o.hx = v.hx; o.hz = v.hz; o.fx = v.x + v.hx * v.fwd; o.fz = v.z + v.hz * v.fwd; o.v = v.v; visit(o); }
  }

  // ── one step ──
  step(): void {
    const segs = this.net.segs, t = this.time;
    for (const l of this.onSeg) l.length = 0;
    for (const v of this.veh) if (v.active) this.onSeg[v.seg].push(v);
    for (let i = 0; i < segs.length; i++) { let h: Veh | null = null; for (const v of this.onSeg[i]) if (!h || v.s > h.s) h = v; this.head[i] = h; }
    for (const v of this.veh) if (v.active) this.plan(v, t);
    for (const v of this.veh) if (v.active) this.move(v);
    this.lots();
    this.transit?.step(this, t);
    this.spawn();
    this.steps++;
  }

  /** The point `u` m along the way of car v from the start of its segment (on into the next segment, back into the one before). */
  private routeAt(v: Veh, u: number, out: Pt): void {
    const segs = this.net.segs, S = segs[v.seg];
    if (u > S.len) { const nx = S.move ? S.to : v.next; if (nx >= 0) { const N = segs[nx]; lineAt(N.p, N.cum, u - S.len, out); return; } }
    else if (u < 0 && v.prev >= 0) { const P = segs[v.prev]; lineAt(P.p, P.cum, P.len + u, out); return; }
    lineAt(S.p, S.cum, u, out);
  }
  /** The segments ahead of car v with the arc of their starts measured on its own segment. */
  private route(v: Veh): [number, number][] {
    const segs = this.net.segs, S = segs[v.seg], out: [number, number][] = [[v.seg, 0]];
    if (S.move) { const L = segs[S.to]; out.push([S.to, S.len]); if (v.next >= 0) out.push([v.next, S.len + L.len]); }
    else if (v.next >= 0) { const M = segs[v.next]; out.push([v.next, S.len], [M.to, S.len + M.len]); }
    return out;
  }
  private leaderGap = 0; private leaderV = 0; private leaderId = -1;
  /** The car in front of v on its way (rear bumper distance from v's front bumper), into leaderGap / leaderV / leaderId. */
  private leader(v: Veh): void {
    const segs = this.net.segs, front = v.s + v.fwd; this.leaderGap = Infinity; this.leaderV = 0; this.leaderId = -1;
    for (const [si, base] of this.route(v)) {
      if (base - front > LOOK) break;
      const consider = (o: Veh, s: number): void => {
        if (o === v || (si === v.seg && (o.s < v.s || (o.s === v.s && o.id > v.id)))) return;
        const gap = base + s - o.back - front; if (gap < this.leaderGap) { this.leaderGap = gap; this.leaderV = o.v; this.leaderId = o.id; }
      };
      for (const o of this.onSeg[si]) consider(o, o.s);
      const S = segs[si];
      if (S.move) {
        for (const q of S.sameIn) for (const o of this.onSeg[q.m]) if (o.s - o.back < q.sep) consider(o, o.s);
        for (const c of S.conflicts) if (c.merge) { const Q = segs[c.m]; for (const o of this.onSeg[c.m]) if (o.s - o.back > c.b0 - 0.5) consider(o, S.len - (Q.len - o.s)); }       // a car in the merged stretch of the other move: compared by the distance to the common end
      }
    }
  }
  private sigState(S: Seg, t: number): number { return S.sig ? lightState(S.sig.light, S.sig.group, t) : 0; }
  /** The signal of move m at time t: its lane's light, or green while its arrow is lit (S0007 08). */
  private moveState(m: number, t: number): number { return this.arrowOn(m, t) ? 0 : this.sigState(this.net.segs[this.net.segs[m].from], t); }

  private plan(v: Veh, t: number): void {
    const segs = this.net.segs, S = segs[v.seg], front = v.s + v.fwd;
    let vt = v.cruise, why: Why = 'free', by = -1, adv = Infinity;
    // curves: the body's own stretch and what is ahead
    for (let u = v.s - v.back; u < front + 40; u += 1) {
      const c = this.capAt(v, u); if (c >= vt) continue;
      const q = Math.sqrt(c * c + 2 * B_COMF * Math.max(0, u - front)); if (q < vt) { vt = q; why = 'curve'; }
    }
    // the car in front
    this.leader(v);
    if (this.leaderGap < LOOK) { const q = safeSpeed(this.leaderGap - FOLLOW.s0, this.leaderV); if (q < vt) { vt = q; why = 'follow'; by = this.leaderId; } adv = Math.min(adv, this.leaderGap - 0.3); }
    // a lane whose ways on were all closed (a full car park) when the car chose: it asks again (S0007 07 review)
    if (!S.move && v.next < 0 && !S.sink && !S.bay && S.next.length && !v.line) v.next = this.choose(v, v.seg);
    // the junction ahead: wait before the stop line until the move is granted
    if (!S.move && v.next >= 0) {
      const dE = S.len - front;
      let ask = v.v * v.v / (2 * B_COMF) + v.v + 3 + S.gap, dW = dE, over = Infinity;       // dW: to where it would wait
      for (const [z0, z1] of S.keep) if (z1 + v.len + 1 > S.len - STOP_GAP) { const c = front < z0 + 0.1 ? undefined : S.tracks.find((q) => q.a0 > z0 && q.a0 < z1 && front < q.a0); if (c || front < z0 + 0.1) ask = Math.max(ask, S.len - z0 + 3); if (c) over = c.a0 - front; dW = Math.min(dW, c ? over : z0 - front); }       // a track too close to the line to wait between: it asks before the track
      // (S0007 08: past z0, where that track still runs along the lane, it waits before the rails cross the lane: one that a tram held there kept its grant and crossed the line on red)
      const clear = dW < dE && dW > -0.1 ? reach(v, dE + 2) + 2 : 0;       // (before such a track: it goes only if the light stays green until it is over the line, S0007 07)
      // amber or red before it got there and it can still stop (before such a track: S0007 07, never on it); before such a track also when the green ends before it would be over
      // the line (S0007 08: one held before the track by a tram started late in the green and crossed the line on red)
      if (v.res >= 0 && v.res === v.next && dW > v.v * v.v / (2 * B_MAX) + 0.3 && (this.moveState(v.next, t) !== 0 || (clear > 0 && !this.greenFor(v.next, t, clear)))) this.release(v);
      if (v.res < 0 && (this.head[v.seg] === v || (clear > 0 && this.nextUp(v))) && dE < ask) { if (!clear || this.greenFor(v.next, t, clear)) this.grant(v, v.next, dE, t); else { v.deny = 'red'; v.denyBy = -1; } }
      else if (v.res !== v.next && v.res >= 0 && v.pres < 0 && this.head[v.seg] === v && dE < ask) {       // S0007 08: it keeps the move behind until its rear is off it (it was let go at the next red light, with the tail of a tram still on it)
        const prev = v.res; v.res = -1; if (!clear || this.greenFor(v.next, t, clear)) this.grant(v, v.next, dE, t); else { v.deny = 'red'; v.denyBy = -1; } if (v.res >= 0) v.pres = prev; else v.res = prev;
      }
      if (v.res !== v.next) { const d = Math.min(dE - S.gap, over - 0.8), q = safeSpeed(d); if (q < vt) { vt = q; why = v.deny; by = v.denyBy; } adv = Math.min(adv, Math.max(0, d)); }
    }
    // signal stop lines on the way (inside a junction too): red stops the car, amber when it still can
    for (const [si, base] of this.route(v)) {
      if (base - front > 60) break;
      for (const mk of segs[si].marks) {
        const d = base + mk.s - front; if (d < -0.05 || d > 60) continue;
        const st = lightState(mk.light, mk.group, t); if (st === 0 || (st === 1 && d < v.v * v.v / (2 * B_MAX) + 0.3)) continue;
        const q = safeSpeed(d - STOP_GAP); if (q < vt) { vt = q; why = 'red'; by = -1; } adv = Math.min(adv, Math.max(0, d - STOP_GAP)); break;
      }
    }
    // tram tracks: no stop on them; a car waits before a crossing until there is room for its whole body beyond it
    {
      let stopAt = Infinity, sWhy: Why = 'follow', sBy = -1;
      if (this.leaderGap < LOOK && this.leaderV < 3) { stopAt = front + this.leaderGap - FOLLOW.s0; sBy = this.leaderId; }
      if (!S.move && v.next >= 0 && v.res !== v.next && S.len - S.gap < stopAt) { stopAt = S.len - S.gap; sWhy = v.deny; sBy = v.denyBy; }
      // (S0007 08: and before a tram crossing where a tram comes: one stopped for it on the stretch where the same track runs along its lane)
      for (const [si, base] of this.route(v)) {
        if (base - front > 50) break;
        for (const c of segs[si].tracks) { const a0 = base + c.a0; if (a0 < front - 0.05 || a0 - 1 >= stopAt) continue; const tram = this.tramNear(c.m, t); if (tram >= 0) { stopAt = a0 - 1; sWhy = 'obstacle'; sBy = tram; } }
      }
      for (const [si, base] of this.route(v)) {
        if (base - front > 50) break;
        for (const [z0, z1] of segs[si].keep) {
          const a0 = base + z0, a1 = base + z1; if (a0 < front - 0.05 || a0 - front > 50) continue;
          if (stopAt > a0 - 0.5 && stopAt < a1 + v.len + 1 && a0 - front > v.v * v.v / (2 * B_MAX)) { const q = safeSpeed(a0 - front - 0.8); if (q < vt) { vt = q; why = sWhy; by = sBy; } adv = Math.min(adv, Math.max(0, a0 - front - 0.5)); }
        }
      }
    }
    // a halt of its line ahead: stop there, stand the dwell, leave when the timetable lets it
    if (v.line && v.halt < v.line.halts.length) {
      const h = v.line.halts[v.halt], d = h.at - (v.pa + v.fwd);
      if (v.dwell >= 0) {
        if (v.dwell >= h.dur && this.transit?.mayLeave(v, v.halt, t) !== false) { v.halt++; v.dwell = -1; }
        else { vt = 0; why = 'stop'; by = -1; adv = 0; }
      } else if (d < 0.4 && v.v < 0.5) { v.dwell = 0; vt = 0; why = 'stop'; by = -1; adv = Math.max(0, Math.min(adv, d)); }
      else if (d < -3) v.halt++;       // (passed it: never stands behind it)
      else if (d < LOOK) { const q = safeSpeed(d); if (q < vt) { vt = q; why = 'stop'; by = -1; } adv = Math.min(adv, Math.max(0, d)); }
    }
    // a tram crossing over a lane ahead (away from a junction): wait before it while a tram holds it or is about to
    for (const [si, base] of this.route(v)) {
      if (base - front > 50) break;
      for (const c of segs[si].tracks) {
        const a0 = base + c.a0, tram = a0 - front < -0.05 || a0 - front > 50 ? -1 : this.tramNear(c.m, t); if (tram < 0) continue;
        if (a0 - front > v.v * v.v / (2 * B_MAX)) { const q = safeSpeed(a0 - front - 1); if (q < vt) { vt = q; why = 'obstacle'; by = tram; } adv = Math.min(adv, Math.max(0, a0 - front - 0.5)); }
      }
    }
    // walkers on a zebra ahead
    if (this.yieldQuery) {
      this.routeAt(v, front, this.p1);
      const d = this.yieldQuery(this.p1.x, this.p1.z, this.p1.tx, this.p1.tz, 30, (L, out) => { this.routeAt(v, front + L, this.p2); out[0] = this.p2.x; out[1] = this.p2.z; });
      if (d < Infinity && d - ZEBRA_GAP > v.v * v.v / (2 * B_MAX) - 1) { const q = safeSpeed(d - ZEBRA_GAP); if (q < vt) { vt = q; why = 'zebra'; by = -1; } }
    }
    // trams and buses
    if (this.obstacles.length) {
      const near = this.obstacles.filter((o) => Math.abs(o.x - v.x) < 40 && Math.abs(o.z - v.z) < 40);
      if (near.length) {
        const inZone = near.some((o) => o.zone && Math.hypot(o.x - v.x, o.z - v.z) < o.r + v.len / 2);
        for (let L = 0; L <= 25; L += 1) {
          this.routeAt(v, front + L, this.p1); const px = this.p1.x, pz = this.p1.z;
          if (near.some((o) => (!o.zone || !inZone) && Math.hypot(px - o.x, pz - o.z) < o.r + v.wid / 2 + 0.3)) { const q = safeSpeed(L - 1); if (q < vt) { vt = q; why = 'obstacle'; by = -1; } adv = Math.min(adv, Math.max(0, L - 0.3)); break; }
        }
      }
    }
    v.vt = Math.max(0, vt); v.why = vt < v.cruise - 0.01 ? why : 'free'; v.blocker = by; v.adv = adv;
    if (v.bay >= 0 || S.cusp !== undefined) this.lotPlan(v);
  }
  private capAt(v: Veh, u: number): number {
    const segs = this.net.segs, S = segs[v.seg];
    if (u < 0) { if (v.prev < 0) return 99; const P = segs[v.prev]; return P.cap[Math.max(0, Math.min(P.cap.length - 1, Math.round(P.len + u)))]; }
    if (u <= S.len) return S.cap[Math.min(S.cap.length - 1, Math.round(u))];
    const nx = S.move ? S.to : v.next; if (nx < 0) return 99;
    const N = segs[nx], w = u - S.len;
    if (w <= N.len) return N.cap[Math.min(N.cap.length - 1, Math.round(w))];
    const nn = N.move ? N.to : S.move ? v.next : -1; if (nn < 0) return 99;
    const M = segs[nn]; return M.cap[Math.max(0, Math.min(M.cap.length - 1, Math.round(w - N.len)))];
  }
  /** Priority of car v on move m: higher wins. A tram first; signalled: straight before right before left; otherwise the higher street first. */
  private prio(m: Seg, signalled: boolean): number { return m.only === 2 ? 99 : (signalled ? 0 : m.rank * 10) + (m.cls === 0 ? 2 : m.cls === 1 ? 1 : 0); }
  /** A tram crossing over lane si starts before arc `upto` and a tram holds it or is about to take it (nobody is born there then). */
  private trackBusy(si: number, upto: number): boolean { return this.net.segs[si].tracks.some((c) => c.a0 < upto && this.tramNear(c.m, this.time) >= 0); }
  /** The tram that holds crossing m, or is about to take it (on its green, less than ETA s away); -1: none. */
  private tramNear(m: number, t: number): number {
    if (this.holders[m].length) return this.holders[m][0].id;
    const Q = this.net.segs[m], o = this.head[Q.from]; if (!o || o.next !== m || o.seg !== Q.from) return -1;
    const L = this.net.segs[Q.from]; if (this.sigState(L, t) !== 0) return -1;
    const dO = L.len - (o.s + o.fwd); return o.v > 1 && dO / o.v < ETA ? o.id : -1;       // (a tram standing before it waits for the stretch to clear)
  }
  /** May car v (front dE m before its stop line) take move m now? Sets v.res, or v.deny and v.denyBy. */
  private grant(v: Veh, m: number, dE: number, t: number): void {
    const segs = this.net.segs, M = segs[m], L = segs[M.from];
    const deny = (why: Why, by = -1): void => { v.deny = why; v.denyBy = by; v.held = why === 'zebra' ? v.held + STEP : 0; };
    const st = this.moveState(m, t);
    if (st === 2 || (st === 1 && dE > v.v * v.v / (2 * B_MAX))) return deny('red');
    if (st === 0 && M.arrow && this.sigState(L, t) !== 0) for (let u = 0; u <= dE / Math.max(3, v.v) + ARROW_LATE; u += 0.25) if (!this.arrowOn(m, t + u)) return deny('red');       // (S0007 08: on an arrow only one that is over the line while it is lit)
    // a stop line inside the junction that shows red: the car may only go on if it can wait before that line, behind the cars already waiting there (S0007 06)
    for (const mk of M.marks) if (lightState(mk.light, mk.group, t) !== 0) {
      let queued = 0; for (const o of this.holders[m]) if (o !== v && (o.seg !== m || o.s < mk.s)) queued += o.len + FOLLOW.s0;
      if (queued + v.len + FOLLOW.s0 > this.pocket(m, mk.s)) return deny('red');
    } else if (v.wait <= FAIR_SIG && this.standsAcross(v, M, mk, t + reach(v, dE + mk.s))) return deny('red');
    for (const c of M.conflicts) for (const o of this.holders[c.m]) {
      if (o.seg === c.m && o.s - o.back > (c.merge ? c.b0 : c.b1) + (M.only === 2 ? 1.5 : 0.5)) continue;       // past the shared stretch; or, where the two merge into one lane, wholly in it (it goes first, this car follows it)
      if (this.heldBack(o, c, v, M, dE, t)) continue;       // waiting before an inner stop line that stays red until this car is through
      return deny('yield', o.id);
    }
    // S0007 07: a bus turning swings its rear over the lane beside it (the right one in a left turn): it waits while a car on that lane goes into the junction (it has
    // its grant, or comes too fast to stop before the line). S0007 08: the lane beside it by where its stop line lies (a bus lane counts its own index, k + 1 was the lane
    // two over), and the cars standing there wait for the bus instead (swingBy): a bus waited for a queue that waited for it.
    if (v.kind === 'bus' && M.cls !== 0) for (const N of this.besideOf(L.id, M.cls === 2 ? 1 : -1)) {
      const NL = segs[N].len;
      for (const o of this.onSeg[N]) if ((o.res >= 0 && o.s - o.back < NL + 1) || (o.v > 1 && o.s + o.fwd + o.v * o.v / (2 * B_COMF) + 1 > NL - segs[N].gap && o.s + o.fwd < NL)) return deny('yield', o.id);
    }
    { const b = this.swingBy(L.id, t); if (b >= 0) return deny('yield', b); }
    // room beyond the junction
    const out = segs[M.to]; let rear = out.len, last = -1;
    for (const o of this.onSeg[M.to]) if (o.s - o.back < rear) { rear = o.s - o.back; last = o.id; }
    let pending = 0; for (const q of out.into) for (const o of this.holders[q]) if (o !== v && o.seg !== M.to) { pending += o.len + ROOM_GAP; if (last < 0) last = o.id; }
    if (!out.bay && rear - pending < Math.min(v.len + ROOM_GAP, out.len - 1)) return deny('room', last);       // (a stretch shorter than a bus: it waits until the stretch is empty)
    // a tram over lanes away from a junction: nobody on that stretch or too close to stop before it
    // (S0007 08: nor one still on the move into that lane: a bus came off its move too fast to stop, stood on the rails for walkers ahead and the tram ran into it)
    for (const c of M.lanes) for (const from of [c.seg, ...segs[c.seg].into]) for (const o of this.onSeg[from]) {
      const [b0, b1] = o.kind === 'car' && c.cars !== undefined ? c.cars ?? [Infinity, -Infinity] : [c.b0, c.b1];
      const s = from === c.seg ? o.s : o.s - segs[from].len, f = s + o.fwd; if (s - o.back > b1 + 1) continue;
      if (f > b0 - 0.5 || (o.v > 0.5 && f + o.v * o.v / (2 * B_COMF) + 1 > b0)) return deny('yield', o.id);
    }
    // walkers, trams
    lineAt(M.p, M.cum, 0, this.p1);
    if (this.yieldQuery) { const far = Math.min(M.len + 8, ZEBRA_FAR), d = this.yieldQuery(this.p1.x, this.p1.z, this.p1.tx, this.p1.tz, far, (Lx, out2) => { this.alongMove(M, Lx, this.p2); out2[0] = this.p2.x; out2[1] = this.p2.z; }); if (d < far) return deny('zebra'); }       // (S0007 08: not those on a zebra 5 s and more ahead: a left turn across a complex, 86 m long, waited for walkers on its far side until its green was gone)
    if (this.obstacles.length) for (const o of this.obstacles) {
      if (Math.abs(o.x - this.p1.x) > M.len + 20 || Math.abs(o.z - this.p1.z) > M.len + 20) continue;
      for (let u = 0; u <= M.len + 6; u += 1) { this.alongMove(M, u, this.p2); if (Math.hypot(this.p2.x - o.x, this.p2.z - o.z) < o.r + v.wid / 2 + 0.5) return deny('obstacle'); }
    }
    // cars with priority that are about to come, and cars that have waited long
    // (a car that has waited long itself still lets one that has waited longer go first: S0007 06, a left turn starved by one car per green)
    {
      const mine = this.prio(M, !!L.sig);
      for (const c of M.conflicts) {
        const Q = segs[c.m], o = this.head[Q.from];
        if (!o || o.next !== c.m || o.res === c.m || o.seg !== Q.from) continue;
        const Lo = segs[Q.from]; if (this.moveState(c.m, t) !== 0) continue;
        const dO = Lo.len - (o.s + o.fwd), theirs = this.prio(Q, !!Lo.sig);
        const longWait = o.v < 0.1 && o.wait > (Lo.sig && o.kind !== 'tram' ? FAIR_SIG : FAIR) && o.wait > v.wait && !(o.deny === 'zebra' && o.held > ZEBRA_HOLD) && !(o.deny === 'room' && !c.merge);       // (S0007 07: not one held by walkers: it goes when they have crossed, the others meanwhile; S0007 08: from ZEBRA_HOLD s on: in the first step of a green the last walkers are still on the zebra, and the others went first every cycle; S0007 08: nor one with no room behind the junction, unless both want that room)
        const coming = v.wait <= (L.sig ? FAIR_SIG : FAIR) && o.v > 1 && dO / o.v < ETA && (theirs > mine || (theirs === mine && o.id < v.id));
        if (longWait || coming) return deny('yield', o.id);
      }
    }
    v.res = m; this.holders[m].push(v); v.deny = 'free'; v.denyBy = -1;
  }
  /** Car o holds move c.m but has an inner stop line before the stretch it shares with car v's move ahead of it, red for longer than v needs to get through that stretch (S0007 06). */
  private heldBack(o: Veh, c: { m: number; a1: number; b0: number }, v: Veh, M: Seg, dE: number, t: number): boolean {
    const Q = this.net.segs[c.m], at = o.seg === c.m ? o.s + o.fwd : -(this.net.segs[o.seg].len - o.s - o.fwd);       // o's front bumper along move Q (negative: still before it)
    // seconds v needs to be wholly past the shared stretch (S0007 08: at its cruise and through the curves of its move; a tram was let go as if it sped up all the way and met the car halfway)
    let need = 2 + (v.cruise - v.v) / (2 * ACCEL) + (dE + v.len) / v.cruise; for (let u = 0; u < c.a1; u += 1) need += 1 / Math.max(1, Math.min(v.cruise, M.cap[Math.min(M.cap.length - 1, Math.floor(u))]));
    for (const mk of Q.marks) {
      if (mk.s < at - 0.05 || mk.s > c.b0) continue;
      let red = 0; while (red < PHASE.period && lightState(mk.light, mk.group, t + red) !== 0) red += 0.25;
      if (red > need && (o.v < 0.5 || mk.s - at > o.v * o.v / (2 * B_COMF))) return true;        // (and o can still stop before it)
    }
    return false;
  }
  /** S0007 08: every vehicle ahead of v on its lane has its grant: v, waiting before a track, may ask as well (it asked only once the one ahead had driven from the track over the
   *  line, and one car or two went per green). */
  private nextUp(v: Veh): boolean { return this.onSeg[v.seg].every((o) => o === v || o.s < v.s || (o.res >= 0 && o.res === o.next)); }
  /** S0007 08: car v, at the inner stop line mk of move M at time at, finds it red and would stand there across a move that has green meanwhile (a car started late in its green
   *  held up a left turn at Terasa through the whole green of that one, cycle after cycle). One that has waited a whole cycle goes all the same: a bus gets to that line only from the first seconds of its green. */
  private standsAcross(v: Veh, M: Seg, mk: Seg['marks'][number], at: number): boolean {
    if (lightState(mk.light, mk.group, at) === 0) return false;
    let queued = 0;
    for (const o of this.holders[M.id]) {
      if (o === v || (o.seg === M.id && o.s + o.fwd >= mk.s)) continue;
      const dO = o.seg === M.id ? mk.s - (o.s + o.fwd) : (this.net.segs[o.seg].len - o.s - o.fwd) + mk.s;
      if (lightState(mk.light, mk.group, this.time + reach(o, dO)) !== 0) queued += o.len + FOLLOW.s0;
    }
    const back = mk.s - STOP_GAP - queued - v.len;
    for (let u = 0; u < PHASE.period && lightState(mk.light, mk.group, at + u) !== 0; u += 1) for (const c of M.conflicts) {
      const Q = this.net.segs[c.m];
      if (c.merge || c.a0 > mk.s || c.a1 + (Q.only === 2 ? 1.5 : 0.5) < back) continue;
      const Lo = this.net.segs[Q.from]; if (this.sigState(Lo, at + u) === 0 && (Lo.sig || Q.only === 2)) return true;
    }
    return false;
  }
  /** Metres a car can stand in on move m before the inner stop line at arc s: from the end of the last stretch it shares with another move or runs over a tram track, to STOP_GAP before the line. */
  pocket(m: number, s: number): number {
    const M = this.net.segs[m]; let clear = 0;
    for (const c of M.conflicts) if (c.a0 < s) clear = Math.max(clear, c.a1 + 0.5);
    for (const [z0, z1] of M.keep) if (z0 < s) clear = Math.max(clear, z1 + 0.5);
    return s - STOP_GAP - clear;
  }
  /** S0007 08: a bus beside lane li that turns away over it (its grant taken, its rear not yet SWING_CLEAR m into the junction): the id, -1 when none. */
  private swingBy(li: number, t: number): number {
    const segs = this.net.segs; void t;
    for (const side of [1, -1] as const) for (const N of this.besideOf(li, side)) {
      const cls = side === 1 ? 1 : 2;       // (a bus on the right of this lane swings over it in a right turn, one on the left in a left turn)
      for (const o of this.onSeg[N]) if (o.kind === 'bus' && o.res >= 0 && segs[o.res].cls === cls) return o.id;
      for (const m of segs[N].next) if (segs[m].cls === cls) for (const o of this.onSeg[m]) if (o.kind === 'bus' && o.s - o.back < SWING_CLEAR) return o.id;
    }
    return -1;
  }
  private besideOf(li: number, side: 1 | -1): number[] { return besideLanes(this.net.segs, li, side); }
  private alongMove(M: Seg, u: number, out: Pt): void { if (u <= M.len) lineAt(M.p, M.cum, u, out); else { const L = this.net.segs[M.to]; lineAt(L.p, L.cum, u - M.len, out); } }
  private release(v: Veh): void { if (v.res < 0) return; const h = this.holders[v.res], i = h.indexOf(v); if (i >= 0) h.splice(i, 1); v.res = -1; }

  private letGo(v: Veh): void { if (v.pres < 0) return; const h = this.holders[v.pres], i = h.indexOf(v); if (i >= 0) h.splice(i, 1); v.pres = -1; }

  private move(v: Veh): void {
    const segs = this.net.segs, dt = STEP, v0 = v.v;
    v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz; v.age += dt;
    let nv = v.vt > v.v ? Math.min(v.vt, v.v + ACCEL * dt) : Math.max(v.vt, v.v - B_MAX * dt);
    let ds = nv * dt; if (ds > v.adv) { ds = Math.max(0, v.adv); nv = ds / dt; }
    v.v = nv; v.s += ds;
    for (;;) {
      const S = segs[v.seg]; if (v.s <= S.len) break;
      if (S.move) { v.s -= S.len; v.prev = v.seg; v.seg = S.to; v.pi++; continue; }
      if (S.sink) break;
      if (v.res !== v.next || v.next < 0) { v.s = S.len; v.v = 0; break; }       // (the clamp keeps an ungranted car before its line)
      v.s -= S.len; v.prev = v.seg; v.seg = v.next; v.pi++;
      if (segs[v.seg].cusp !== undefined && v.bay >= 0) { this.taken.delete(v.bay); v.bay = -1; }       // out of its bay: the bay is free before it chooses its way on (S0007 07 review)
      v.next = this.choose(v, segs[v.seg].to);
    }
    v.ppa = v.pa; if (v.line) v.pa = v.line.start[v.pi] + v.s;
    if (v.dwell >= 0) v.dwell += dt;
    if (v.res >= 0 && v.seg === segs[v.res].to && v.s - v.back > 0) this.release(v);
    if (v.pres >= 0) { const P = segs[v.pres], out = v.seg === P.to ? v.s - v.back : v.seg !== v.pres ? v.s - v.back + segs[P.to].len : -1; if (out > 0) this.letGo(v); }
    const S = segs[v.seg];
    if (S.sink && v.s - v.back > S.len) { this.release(v); this.letGo(v); v.active = false; return; }
    // braking: slowing down, or standing where it has to stand
    const dec = (v0 - v.v) / dt;
    if (dec > 0.5 || (v.v < 0.05 && v.vt < 0.05)) v.braking = true; else if (dec < 0.1) v.braking = false;
    if (v.v < 0.1) v.stood += dt; else v.stood = 0;
    if (v.v < 0.1 && v.dwell < 0 && !S.move && this.head[v.seg] === v && v.res !== v.next && v.next >= 0) v.wait += dt; else if (v.v > 0.5) v.wait = 0;       // (S0007 08: res may be the move its tail is still on: a bus in a lane shorter than itself never counted as waiting, and stood through six greens)
    this.poseOf(v);
  }
  private poseOf(v: Veh): void {
    if (this.lotPose(v)) return;
    const a = v.len * 0.3;
    if (v.line) { this.pathAt(v.line, v.pa + a, this.p1); this.pathAt(v.line, v.pa - a, this.p2); }
    else { this.routeAt(v, v.s + a, this.p1); this.routeAt(v, v.s - a, this.p2); }
    v.x = (this.p1.x + this.p2.x) / 2; v.z = (this.p1.z + this.p2.z) / 2;
    const hx = this.p1.x - this.p2.x, hz = this.p1.z - this.p2.z, l = Math.hypot(hx, hz);
    if (l > 1e-6) { v.hx = hx / l; v.hz = hz / l; }
  }
  /** The next move out of lane `seg` (-1 at a way out): a bus or tram the next one of its path; a car one it can take, straight on three times as likely as a turn. */
  private choose(v: Veh, seg: number): number {
    const segs = this.net.segs, S = segs[seg]; if (S.move || S.sink || !S.next.length) return -1;
    if (v.line) { const p = v.line.path; for (let i = v.pi; i + 1 < p.length; i++) if (p[i] === seg) return p[i + 1]; return -1; }
    if (S.bay) return -1;                                  // S0007 05: a car in a bay stands there until its time is up (lots)
    if (S.hub) return this.parkMove(S, v);
    const next = S.next.filter((m) => segs[m].car); if (!next.length) return -1;
    const per = [0, 0, 0]; for (const m of next) if (!segs[segs[m].to].hub) per[segs[m].cls]++;       // (S0007 07: the moves of one kind share its weight, so fans do not add turns; a way into a car park keeps its own)
    const all = next.map((m) => (segs[m].cls === 0 ? 3 : 1) / (segs[segs[m].to].hub ? 1 : per[segs[m].cls]) * this.lift[m] * this.lotOpen(m)), open = next.filter((_, i) => all[i] > 0), w = all.filter((q) => q > 0);
    if (!open.length) return -1;       // (only into full car parks: it asks again every step, js plan)
    next.length = 0; next.push(...open);
    const tot = w.reduce((a, b) => a + b, 0); let x = this.rnd() * tot, k = 0;
    while (k < w.length - 1 && x >= w[k]) { x -= w[k]; k++; }
    this.reserve(v, next[k]);
    return next[k];
  }
  private pathAt(l: Line, u: number, out: Pt): void { pathPoint(this.net.segs, l, u, out); }
  /** A bus or tram drawn between its last two steps: the arc of its front bumper along its path. */
  noseAt(i: number, alpha: number): number { const v = this.veh[i]; return v.ppa + (v.pa - v.ppa) * alpha + v.fwd; }
  /** A bus or tram drawn between its last two steps: the point `back` m behind its front bumper on its path, and the direction there. False for a car. */
  along(i: number, back: number, alpha: number, out: Pt): boolean {
    const v = this.veh[i]; if (!v.line) return false;
    this.pathAt(v.line, v.ppa + (v.pa - v.ppa) * alpha + v.fwd - back, out); return true;
  }
  /** The body of vehicle i as rectangles: a car or solo bus one, an articulated bus or a tram one per section (each on the chord between its pivots). */
  bodies(i: number, out: Body[], alpha = 1): void {
    const v = this.veh[i];
    if (v.kind === 'bus') { busBodies(busPose((ds, o) => { this.along(i, BUS_AXLES.front + ds, alpha, o); }, v.len > 15, this.busAt), v.wid, out); return; }      // as js/world.ts draws it
    if (v.line && v.kind === 'tram') { out.push(...tramBodies((back, o) => { this.along(i, back, alpha, o); }, v.wid)); return; }
    const o = { x: 0, z: 0, hx: 0, hz: 1 }; this.pose(i, alpha, o);
    out.push({ x: o.x, z: o.z, ux: o.hx, uz: o.hz, a: v.len / 2, b: v.wid / 2 });
  }
  /** Cars in the plot and on their way (not on the run-out of an edge lane). */
  private present(): number { let n = 0; for (const v of this.veh) if (v.active && v.kind === 'car') { const S = this.net.segs[v.seg]; if (!(S.sink && v.s > S.extFrom)) n++; } return n; }
  private freeCar(): Veh | undefined { return this.veh.find((q) => !q.active && q.spec && q.kind === 'car' && q.id < this.limit); }
  private spawn(): void {
    const src = this.net.sources; if (!src.length) return;
    let want = 0; for (const v of this.veh) if (v.spec && v.kind === 'car' && v.id < this.limit) want++;
    if (this.steps === 0) this.seedLanes(want);
    if (this.present() >= want) return;
    const v = this.freeCar(); if (!v) return;
    const segs = this.net.segs, w = src.map((s) => segs[s].rank * segs[s].n * this.pull[s]), tot = w.reduce((a, b) => a + b, 0);
    let x = this.rnd() * tot, k = 0; while (k < src.length - 1 && x >= w[k]) { x -= w[k]; k++; }
    const si = src[k], s0 = v.back + 0.5; let gap = Infinity, lv = 0;
    for (const o of this.veh) if (o.active && o.seg === si) { const g = o.s - o.back - (s0 + v.fwd); if (g < gap) { gap = g; lv = o.v; } }
    if (gap < 10 || this.trackBusy(si, s0 + v.fwd + 40)) return;
    v.clear(); v.active = true; v.seg = si; v.s = s0; v.prev = -1; v.cruise = 7 + this.rnd() * 4; v.bay = -1; v.next = this.choose(v, si);
    v.v = Math.min(v.cruise, safeSpeed(gap - FOLLOW.s0, lv)); v.vt = v.v;
    this.poseOf(v); v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz;
  }
  /** S0007 06: the first step puts the cars of the count on the lanes, as the running simulation spreads them: on the lanes in the plot (a lane's share: its length
   *  there, a main road's twice) and on the lanes outside it (not the run-outs), at the same density (before, every car started far out and the plot stood empty
   *  for a minute). Each drives at the speed it could stop at: before the end of its lane, behind the car in front. */
  private seedLanes(want: number): void {
    const segs = this.net.segs, lanes = segs.filter((S) => !S.move && S.live && S.car && !S.bay && !S.hub && !S.only), h = this.half, q = this.p1;
    const pool: [number[], number[]] = [[], []];      // inside, outside (not the run-outs): lane and arc of every 3 m (twice on a main road)
    for (const S of lanes) for (let u = 4; u < (S.sink ? S.extFrom : S.len) - 4; u += 3) {
      lineAt(S.p, S.cum, u, q); const out = +(Math.max(Math.abs(q.x), Math.abs(q.z)) >= h);
      for (let r = 0; r < (S.rank >= 2 ? 2 : 1); r++) pool[out].push(S.id, u);
    }
    const share = pool[1].length / Math.max(2, pool[0].length);      // cars outside per car in the plot
    const fill = (n: number, P: number[]): void => {
      for (let put = 0, tries = 0; put < n && tries < n * 20 && P.length; tries++) {
        const v = this.freeCar(); if (!v) return;
        const k = Math.floor(this.rnd() * P.length / 2) * 2, S = segs[P[k]], s = P[k + 1] + (this.rnd() - 0.5) * 3;
        if (s - v.back < 1 || s + v.fwd > S.len - 1) continue;
        if ([...S.keep, ...S.tracks.map((c): [number, number] => [c.a0, c.a1])].some(([k0, k1]) => s + v.fwd + 3 > k0 && s - v.back - 3 < k1)) continue;       // (not on or by a tram track)
        if (this.veh.some((o) => o.active && o.seg === S.id && Math.abs(o.s - s) < (s > o.s ? v.back + o.fwd : v.fwd + o.back) + 8)) continue;
        v.clear(); v.active = true; v.seg = S.id; v.s = s; v.prev = -1; v.cruise = 7 + this.rnd() * 4; v.bay = -1; v.next = this.choose(v, S.id);
        this.poseOf(v); put++;
      }
    };
    let free = 0; for (const v of this.veh) if (!v.active && v.spec && v.kind === 'car' && v.id < this.limit) free++;
    const nIn = Math.round(free / (1 + share)); fill(nIn, pool[0]); fill(free - nIn, pool[1]);
    // speeds: from the front car of each lane back
    for (const S of lanes) {
      const on = this.veh.filter((o) => o.active && o.seg === S.id && o.age === 0 && o.kind === 'car' && o.bay < 0).sort((p, q) => q.s - p.s);
      let lead: Veh | null = null;
      for (const v of on) {
        let sp = Math.min(v.cruise, S.cap[Math.min(S.cap.length - 1, Math.floor(v.s))], Math.sqrt(2 * B_COMF * Math.max(0, S.len - v.s - v.fwd - STOP_GAP - 2)));
        if (lead) sp = Math.min(sp, safeSpeed(lead.s - lead.back - (v.s + v.fwd) - FOLLOW.s0, lead.v));
        v.v = v.vt = Math.max(0, sp); this.poseOf(v); v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz; lead = v;
      }
    }
  }
  // ── car parks with life (S0007 05) ──
  private taken = new Map<number, number>();         // bay segment -> the car that has it
  /** How likely move m is taken: a move into a car park only while it has a free bay. */
  private readonly pull: number[]; private readonly lift: number[];
  /** The lane's own light stays green (or it has none) for the next `secs` s. */
  private greenFor(m: number, t: number, secs: number): boolean { for (let u = 0; u <= secs; u += 0.25) if (this.moveState(m, t + u) !== 0) return false; return true; }
  private lotOpen(m: number): number { const segs = this.net.segs, L = segs[segs[m].to]; return !L.hub ? 1 : L.next.some((pm) => !this.taken.has(segs[pm].to)) ? LOT_W : 0; }
  /** Car v takes move m: into a car park it takes a free bay there. */
  private reserve(v: Veh, m: number): void {
    const segs = this.net.segs, L = segs[segs[m].to]; if (!L.hub || v.bay >= 0) return;
    const free = L.next.map((pm) => segs[pm].to).filter((b) => !this.taken.has(b)); if (!free.length) return;
    v.bay = free[Math.min(free.length - 1, Math.floor(this.rnd() * free.length))]; this.taken.set(v.bay, v.id);
  }
  /** Out of the lane into a car park: the move to the car's own bay. */
  private parkMove(S: Seg, v?: Veh): number {
    const segs = this.net.segs;
    if (v && v.bay < 0) { const b = S.next.map((pm) => segs[pm].to).find((q) => !this.taken.has(q)); if (b !== undefined) { v.bay = b; this.taken.set(b, v.id); } }
    return v ? S.next.find((pm) => segs[pm].to === v.bay) ?? -1 : -1;
  }
  /** Into a bay the car stops with its centre on the bay's centre; backing out it slows to a crawl where it changes to forward. */
  private lotPlan(v: Veh): void {
    const segs = this.net.segs, S = segs[v.seg];
    const d = S.bay ? (v.res < 0 ? S.len - v.s : -1) : S.move && segs[S.to].bay ? S.len - v.s + segs[S.to].len : -1;
    if (d >= 0) { v.vt = Math.min(v.vt, Math.sqrt(2 * LOT_B * d)); v.adv = Math.min(v.adv, d); }
    if (S.cusp !== undefined && v.s < S.cusp) v.vt = Math.min(v.vt, LOT_CRAWL + Math.sqrt(2 * LOT_B * (S.cusp - v.s)));
  }
  /** After every step: cars arrive in their bays and stand there a while, then ask for the way out; a car out of the car park frees its bay. The first step fills some bays. */
  private lots(): void {
    const segs = this.net.segs;
    if (this.steps === 0) { this.taken.clear(); for (const v of this.veh) { v.bay = -1; v.park = 0; } this.fillLots(); }
    for (const v of this.veh) {
      if (!v.active || v.bay < 0) continue;
      const S = segs[v.seg];
      if (S.bay && v.next < 0) {
        const was = v.park > 0;       // (the brake lights go out the step after it stops)
        if (v.park <= 0 && v.s > S.len - 0.05 && v.v < 1e-6) { v.park = LOT_DWELL[0] + this.rnd() * (LOT_DWELL[1] - LOT_DWELL[0]); this.release(v); }
        if (v.park > 0) { v.park -= STEP; v.why = 'parked'; v.blocker = -1; if (was) v.braking = false; v.stood = 0; v.wait = 0; if (v.park <= 0) { v.park = 0; v.next = S.next[0] ?? -1; } }
      } else if (!S.move && !S.bay && !S.hub && v.prev >= 0 && segs[v.prev].cusp !== undefined) { this.taken.delete(v.bay); v.bay = -1; }
    }
  }
  private fillLots(): void {
    for (const S of this.net.segs) {
      if (!S.bay || !S.live || this.rnd() < 1 - LOT_FILL) continue;
      const v = this.freeCar(); if (!v) return;
      v.clear(); v.active = true; v.seg = S.id; v.s = S.len; v.prev = -1; v.next = -1; v.cruise = 7 + this.rnd() * 4;
      v.bay = S.id; this.taken.set(S.id, v.id); v.park = this.rnd() * LOT_DWELL[1]; v.why = 'parked'; v.braking = false;
      this.poseOf(v); v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz;
    }
  }
  /** In a bay: on the bay line, heading into the bay. Backing out: the body heads against the way until the cusp. */
  private lotPose(v: Veh): boolean {
    const segs = this.net.segs, S = segs[v.seg], p = this.p1, q = this.p2;
    if (S.bay) { lineAt(S.p, S.cum, v.s, p); v.x = p.x; v.z = p.z; v.hx = p.tx; v.hz = p.tz; return true; }
    if (S.cusp === undefined) return false;
    const a = v.len * 0.3, c = S.cusp, at = (u: number, o: Pt): void => { if (u <= S.len) lineAt(S.p, S.cum, u, o); else this.routeAt(v, u, o); };
    let hx: number, hz: number;
    if (v.s < c) { at(v.s - a, p); at(Math.min(v.s + a, c), q); hx = p.x - q.x; hz = p.z - q.z; } else { at(Math.max(v.s - a, c), p); at(v.s + a, q); hx = q.x - p.x; hz = q.z - p.z; }
    const l = Math.hypot(hx, hz); if (l > 1e-6) { v.hx = hx / l; v.hz = hz / l; }
    at(v.s, p); v.x = p.x; v.z = p.z; return true;
  }
}

// ── car parks with life (S0007 05) ──
export const LOT_B = 1.5;                  // m/s2: braking into a bay and before the cusp
export const LOT_CRAWL = 0.25;             // m/s: through the cusp
export const LOT_V = 4, LOT_REV = 1.5;     // m/s: top speed in a car park, backing out
/** Is (x, z) the end of carriageway cw at a hub of a car park with life? */
function lotEnd(plan: RoadPlan, cw: number, x: number, z: number): boolean {
  return (plan.carParks ?? []).some((cp) => [...cp.hubsIn, ...cp.hubsOut].some((h) => h.cw === cw && Math.hypot(h.x - x, h.z - z) < 6));
}
/** The segments of the car parks with life (js/core/parking.ts): per life bay a bay segment from the stall mouth to its centre,
 *  a move into it from the lane into the car park and one out of it backwards to the cusp, then forward to the lane out (moves of one junction per car park). */
function addCarParks(plan: RoadPlan, segs: Seg[], j0: number): void {
  const make = (p: number[], move: boolean): Seg => {
    const q = dedupe(p), cum = cumOf(q), s: Seg = { id: segs.length, move, p: q, cum, len: cum[cum.length - 1], cap: capsOf(q, cum), next: [], from: -1, to: -1, into: [], gap: STOP_GAP, src: false, sink: false, extTo: 0, extFrom: 0, sig: null, rank: 0, live: false, junction: -1, turn: 0, cls: 0, conflicts: [], sameIn: [], marks: [], keep: [], cw: -1, d: 0, k: 0, n: 0, only: 0, car: false, tracks: [], lanes: [] };
    segs.push(s); return s;
  };
  const laneAt = (cw: number, x: number, z: number, atEnd: boolean): Seg | undefined => segs.find((s) => !s.move && !s.only && s.cw === cw && (atEnd ? s.to : s.from) < 0 && !s.src && !s.sink && Math.hypot((atEnd ? s.p[s.p.length - 2] : s.p[0]) - x, (atEnd ? s.p[s.p.length - 1] : s.p[1]) - z) < 2);
  (plan.carParks ?? []).forEach((cp, ci) => {
    for (const l of cp.life) {
      const b = plan.bays?.[l.bay], H = cp.hubsIn[l.hubIn], O = cp.hubsOut[l.hubOut]; if (!b) continue;
      const inL = laneAt(H.cw, H.x, H.z, true), outL = laneAt(O.cw, O.x, O.z, false); if (!inL || !outL) continue;
      inL.hub = true;
      const bay = make([l.mouth[0], l.mouth[1], b.x, b.z], false); bay.bay = true; bay.cap.fill(LOT_REV);
      const P = make([inL.p[inL.p.length - 2], inL.p[inL.p.length - 1], ...l.park.slice(2, -2), l.mouth[0], l.mouth[1]], true);
      const U = make([b.x, b.z, ...l.unpark.slice(4, -2), outL.p[0], outL.p[1]], true), cusp = l.cusp - 0.5;
      Object.assign(P, { from: inL.id, to: bay.id, junction: j0 + ci }); inL.next.push(P.id); bay.into.push(P.id);
      Object.assign(U, { from: bay.id, to: outL.id, junction: j0 + ci, cusp }); bay.next.push(U.id); outL.into.push(U.id);
      for (let i = 0; i < P.cap.length; i++) P.cap[i] = Math.min(P.cap[i], LOT_V);
      for (let i = 0; i < U.cap.length; i++) U.cap[i] = Math.min(U.cap[i], i < cusp + 1.5 ? LOT_REV : LOT_V);
    }
  });
}
/** In a car park one car moves at a time: every move of it conflicts with every other over its whole length (a car half in its bay still sticks out into the aisle). */
function lotExclusive(segs: Seg[], j0: number): void {
  const lot = segs.filter((s) => s.move && s.live && s.junction >= j0);
  for (const P of lot) { P.sameIn = []; P.conflicts = lot.filter((Q) => Q !== P && Q.junction === P.junction).map((Q) => ({ m: Q.id, a0: 0, a1: P.len, b0: 0, b1: Q.len, merge: false })); }
}
