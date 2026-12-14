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
//  - Cars enter at the plot edges and leave there, on a straight run-on of the lane far out (R_OUT m from the plot centre, in the fog), so nobody sees one
//    appear or go. A lane that leads to no way out (a dead end inside the plot) is not driven.
//  - Gap keeping: the slowest of the cruise speed, the speed for the curves ahead, the speed that stops behind the car in front (safeSpeed), before the
//    junction entry while the move is not granted, before a zebra with walkers (the yield hook) and before a tram or bus (obstacles). A move never runs
//    into the car in front (hard clamp), so bodies cannot overlap on a lane.
//  - Fixed step: `step()` advances STEP seconds; `advance(dt)` accumulates frame time and steps in whole slices, so the frame rate does not change the result.
//    Same plan, seed and hooks -> same traffic.
// Frame: metres, x east, z south; a lateral offset is positive to the right of a line's direction (road-plan.ts).
import { lightState } from './street-detail.js';
import type { Light } from './street-detail.js';
import type { RoadPlan } from './road-plan.js';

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
export const ETA = 3.5;                // s: a car with priority closer than this to its entry is waited for
export const W_CONFLICT = 2.6;         // m: two moves whose lines come closer than this share a stretch (one car at a time)
export const W_FOLLOW = 2.2;           // m: two moves out of one lane run together until they are this far apart (the one in front is followed)
export const MIN_RADIUS = 3;           // m: a move with a tighter curve is not driven

export interface CarSpec { len: number; wid: number }
/** Why a car drives slower than it would like: free road, a car in front, a curve, a red light, a car it gives way to, no room beyond the junction, a zebra with walkers, a tram or bus. */
export type Why = 'free' | 'follow' | 'curve' | 'red' | 'yield' | 'room' | 'zebra' | 'obstacle' | 'parked';      // parked: in a bay of a car park (S0007 05)
/** A tram body or the track it sweeps next (zone), or a bus of the other simulation: cars do not drive into it. */
export interface Obstacle { x: number; z: number; r: number; zone: boolean }
/** Walkers on zebras (js/core/crossings.ts zebraYield): the distance from the front bumper at (x, z), heading (hx, hz), to the zebra it must stop before, Infinity when free;
 *  `probe(L, out)` gives the point L m ahead on the way the car will drive. */
export type YieldQuery = (x: number, z: number, hx: number, hz: number, reach: number, probe?: (ahead: number, out: number[]) => void, strict?: boolean) => number;

interface Seg {
  id: number; move: boolean; p: number[]; cum: number[]; len: number; cap: Float32Array;       // cap: the curve speed at every metre
  next: number[];                      // a lane: its moves; a move: [its out lane]
  from: number; to: number;            // a move: in lane and out lane; a lane: junction at its start and end (-1: a free end)
  into: number[];                      // a lane: the moves that end in it
  src: boolean; sink: boolean; extTo: number; extFrom: number;         // edge lanes: arc where the run-on of a source ends / the one of a sink starts
  sig: { light: Light; group: 0 | 1 } | null; rank: number; live: boolean;
  junction: number; turn: number; cls: 0 | 1 | 2;                     // a move: junction, heading change (positive right), straight / right / left
  conflicts: { m: number; a1: number; b0: number; b1: number; merge: boolean }[];      // moves that share a stretch: where it ends on this move (a1), starts and ends on the other (b0, b1); merge: both end in the same lane
  marks: { s: number; light: Light; group: 0 | 1 }[];                  // signal stop lines this segment crosses (inside a junction too), other than a lane's own at its end
  keep: [number, number][];                                            // stretches over tram tracks: nobody stops there
  sameIn: { m: number; sep: number }[];                                // moves out of the same lane: a car on m whose rear is before `sep` (on m) is still in front of a car on this one
  cw: number; d: number; k: number; n: number;                         // a lane: carriageway, direction along it, index from the right, lanes of its group
  bay?: boolean; hub?: boolean; cusp?: number;                         // S0007 05 car parks: a bay (mouth to centre), the lane into a car park, the arc where a car backing out of a bay stops and drives forward
}

/** A car of the simulation (read only outside). x, z: centre; hx, hz: heading; braking: the brake lights are on. */
export interface Car {
  readonly id: number; readonly len: number; readonly wid: number; readonly active: boolean;
  readonly x: number; readonly z: number; readonly hx: number; readonly hz: number; readonly v: number; readonly braking: boolean;
  readonly why: Why; readonly blocker: number; readonly age: number; readonly seg: number; readonly s: number; readonly stood: number;      // stood: seconds standing in a row
}
class Veh implements Car {
  active = false; seg = -1; s = 0; v = 0; next = -1; prev = -1; res = -1; cruise = 9; wait = 0; age = 0; stood = 0;
  why: Why = 'free'; blocker = -1; braking = false; vt = 0; adv = 0; deny: Why = 'free'; denyBy = -1;
  x = 0; z = 0; hx = 0; hz = 1; px = 0; pz = 0; phx = 0; phz = 1;
  bay = -1; dwell = 0;                 // S0007 05: the bay segment it has taken, seconds it still stands there
  readonly len: number; readonly wid: number; readonly fwd: number; readonly back: number;
  constructor(readonly id: number, readonly spec: CarSpec | null) { this.len = spec?.len ?? 4.4; this.wid = spec?.wid ?? 1.8; this.fwd = this.back = this.len / 2; }
  clear(): void { this.active = false; this.seg = -1; this.s = 0; this.v = 0; this.next = -1; this.prev = -1; this.res = -1; this.wait = 0; this.age = 0; this.stood = 0; this.why = 'free'; this.blocker = -1; this.braking = false; }
}

export const safeSpeed = (d: number, vl = 0, f = FOLLOW): number => { const k = f.b * f.tau; return -k + Math.sqrt(k * k + vl * vl + 2 * f.b * Math.max(0, d)); };

// ── polylines ──
const cumOf = (p: number[]): number[] => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return c; };
type Pt = { x: number; z: number; tx: number; tz: number };
/** The point at arc s of a polyline (past its ends the end segments run on straight) and its direction. */
function lineAt(p: number[], cum: number[], s: number, out: Pt): void {
  const n = cum.length; let k = 1;
  if (s >= cum[n - 1]) k = n - 1; else if (s > 0) { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; } k = lo; }
  const x0 = p[2 * k - 2], z0 = p[2 * k - 1], x1 = p[2 * k], z1 = p[2 * k + 1], l = cum[k] - cum[k - 1] || 1e-9, f = (s - cum[k - 1]) / l;
  out.tx = (x1 - x0) / l; out.tz = (z1 - z0) / l; out.x = x0 + (x1 - x0) * f; out.z = z0 + (z1 - z0) * f;
}
const dedupe = (p: number[]): number[] => { const o = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - o[o.length - 2], p[i + 1] - o[o.length - 1]) > 0.02) o.push(p[i], p[i + 1]); return o; };
const angle = (ax: number, az: number, bx: number, bz: number): number => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);       // positive: b turns right of a (x east, z south)
/** Curve speed (m/s) every metre along a line: sqrt(A_LAT x radius), the radius from the turn over 3 m around the point. */
function capsOf(p: number[], cum: number[]): Float32Array {
  const len = cum[cum.length - 1], n = Math.max(1, Math.ceil(len) + 1), out = new Float32Array(n), a: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, b: Pt = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 0; i < n; i++) {
    lineAt(p, cum, Math.max(0, i - 1.5), a); lineAt(p, cum, Math.min(len, i + 1.5), b);
    const turn = Math.abs(angle(a.tx, a.tz, b.tx, b.tz)), span = Math.min(len, i + 1.5) - Math.max(0, i - 1.5);
    out[i] = turn < 1e-4 ? 99 : Math.sqrt(A_LAT * span / turn);
  }
  return out;
}

// ── the lane network from the plan ──
interface Group { lanes: number[]; from: number; to: number; internal: boolean; link: number; d: number }      // the lanes of one direction of one stretch, from the right
interface LaneG { p: number[]; cw: number; d: number; k: number; n: number; from: number; to: number; group: number; internal: boolean; src: boolean; sink: boolean; dead: boolean; extTo: number; extFrom: number; sig: Seg['sig']; rank: number }
export interface Net { segs: Seg[]; sources: number[]; junctions: number }

export function buildNet(plan: RoadPlan, half: number, lights: Light[]): Net {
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
  // the general lanes of direction d at arc s, from the right of the travel direction (their offsets in the carriageway frame)
  const lanesAt = (ci: number, s: number, d: number): number[] => {
    const c = cws[ci], ss = wrap(ci, s), part = c.parts.find((q) => ss >= q.s0 - 1e-6 && ss <= q.s1 + 1e-6) ?? c.parts[c.parts.length - 1];
    return part.lanes.filter((l) => l.dir === d && l.kind === 'general').map((l) => l.off).sort((a, b) => (d > 0 ? b - a : a - b));
  };
  const armOf = (ji: number, ci: number, s: number, sign: number): number => J[ji].arms.findIndex((a) => a.cw === ci && a.sign === sign && (Math.abs(a.s - s) < 0.6 || (cws[ci].closed && Math.abs(Math.abs(a.s - s) - cwLen[ci]) < 0.6)));
  const mouthOf = (ji: number, ai: number): number => { const a = J[ji].arms[ai]; return Math.min(20, Math.max(a.mouth, a.clear) + 0.5); };
  const entryOf = (ji: number, ai: number): number => {
    const a = J[ji].arms[ai]; if (a.stop !== undefined) return a.stop;
    let e = mouthOf(ji, ai);
    for (const c of plan.crossings) if (c.kind === 'zebra' && c.junction === ji && c.arm === ai) { const along = (c.s - a.s) * a.sign; if (along > 0 && along < e + 10) e = Math.max(e, along + 1.7 + 1.1); }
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
  const countOf = (k: number, d: number): number => { const q = links[k]; let n = 99; for (let s = q.sA; s <= q.sB; s += Math.max(1, (q.sB - q.sA) / 12)) n = Math.min(n, lanesAt(q.cw, s, d).length); return n === 99 ? 0 : n; };
  // junctions: nodes joined by a stretch too short for a car
  const uf = J.map((_, i) => i), find = (i: number): number => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i]; } return i; };
  links.forEach((q, k) => {
    if (q.A < 0 || q.B < 0) return;
    let short = false;
    for (const d of [1, -1]) { if (!countOf(k, d)) continue; const [a, b] = ends(k, d, false); if ((b - a) * d < MIN_LINK) short = true; }
    if (short) { q.internal = true; uf[find(q.A)] = find(q.B); }
  });
  const comp = J.map((_, i) => find(i));
  // the lanes
  const lanes: LaneG[] = [], groups: Group[] = [];
  const edgeAt = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) > half - EDGE_IN;
  links.forEach((q, k) => {
    for (const d of [1, -1]) {
      const n = countOf(k, d); if (!n) continue;
      let [s0, s1] = ends(k, d, q.internal);
      if (lotWays.has(q.cw) && (q.A < 0) !== (q.B < 0) && (s1 - s0) * d < 2) { const f = q.A < 0 ? q.sA : q.sB, g = f + (q.A < 0 ? 2 : -2); [s0, s1] = d * (g - f) > 0 ? [f, g] : [g, f]; }      // S0007 05: a short way out of a car park keeps 2 m of lane at the car park
      if ((s1 - s0) * d < 0.2) continue;
      const g: Group = { lanes: [], from: d > 0 ? q.A : q.B, to: d > 0 ? q.B : q.A, internal: q.internal, link: k, d }; groups.push(g);
      const steps = Math.max(1, Math.ceil(Math.abs(s1 - s0))), ss: number[] = []; for (let i = 0; i <= steps; i++) ss.push(s0 + (s1 - s0) * i / steps);
      for (let kk = 0; kk < n; kk++) {
        const raw = ss.map((s) => { const l = lanesAt(q.cw, s, d); return l[Math.min(kk, l.length - 1)]; }), off = raw.slice();
        if (raw.some((o) => Math.abs(o - raw[0]) > 0.05)) for (let i = 0; i < raw.length; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - 10); j <= Math.min(raw.length - 1, i + 10); j++) { sum += raw[j]; c++; } off[i] = sum / c; }       // a 20 m box filter: a step becomes a ramp
        let p: number[] = []; ss.forEach((s, i) => { const [x, z] = cwPoint(q.cw, s, off[i]); p.push(x, z); }); p = dedupe(p);
        if (p.length < 4) continue;
        const ln: LaneG = { p, cw: q.cw, d, k: kk, n, from: g.from, to: g.to, group: groups.length - 1, internal: q.internal, src: false, sink: false, dead: false, extTo: 0, extFrom: 0, sig: null, rank: cws[q.cw].k === 'main' ? 2 : cws[q.cw].k === 'lane' ? 0 : 1 };
        // the free ends: at the plot edge a straight run-on out into the fog (a source or a sink), inside the plot a dead end
        if (g.from < 0) {
          const x = p[0], z = p[1], tl = Math.hypot(p[2] - x, p[3] - z), tx = (p[2] - x) / tl, tz = (p[3] - z) / tl;
          let L = EXT_MIN; while (L < EXT_MAX && Math.hypot(x - tx * L, z - tz * L) < R_OUT) L += 5;
          if (lotEnd(plan, q.cw, x, z)) { /* S0007 05: a car park with life */ } else if (!edgeAt(x, z) || Math.hypot(x - tx * L, z - tz * L) < Math.hypot(x, z)) ln.dead = true;
          else { const pre: number[] = []; for (let u = L; u > 0.5; u -= 2) pre.push(x - tx * u, z - tz * u); ln.p = p = [...pre, ...p]; ln.src = true; ln.extTo = cumOf(p)[pre.length / 2]; }
        }
        if (g.to < 0) {
          const m = p.length, x = p[m - 2], z = p[m - 1], tl = Math.hypot(x - p[m - 4], z - p[m - 3]), tx = (x - p[m - 4]) / tl, tz = (z - p[m - 3]) / tl;
          let L = EXT_MIN; while (L < EXT_MAX && Math.hypot(x + tx * L, z + tz * L) < R_OUT) L += 5;
          if (lotEnd(plan, q.cw, x, z)) { /* S0007 05: a car park with life */ } else if (!edgeAt(x, z) || Math.hypot(x + tx * L, z + tz * L) < Math.hypot(x, z)) ln.dead = true;
          else { const c0 = cumOf(p); ln.extFrom = c0[c0.length - 1]; for (let u = 2; u < L + 1; u += 2) p.push(x + tx * Math.min(u, L), z + tz * Math.min(u, L)); ln.sink = true; }
        }
        if (g.to >= 0 && !q.internal && J[g.to].signal) {
          const ai = armOf(g.to, q.cw, d > 0 ? wrap(q.cw, q.sB) : q.sA, d > 0 ? -1 : 1), a = ai >= 0 ? J[g.to].arms[ai] : null, j = J[g.to];
          const light = a && a.stop !== undefined ? lights.find((l) => Math.abs(l.x - j.x) < 0.5 && Math.abs(l.z - j.z) < 0.5) : undefined;
          if (a && light) ln.sig = { light, group: a.group };
        }
        g.lanes.push(lanes.length); lanes.push(ln);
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
  const segs: Seg[] = [], segOf = new Map<number, number>();
  const blank = (p: number[], move: boolean): Seg => { const cum = cumOf(p); return { id: segs.length, move, p, cum, len: cum[cum.length - 1], cap: capsOf(p, cum), next: [], from: -1, to: -1, into: [], src: false, sink: false, extTo: 0, extFrom: 0, sig: null, rank: 1, live: false, junction: -1, turn: 0, cls: 0, conflicts: [], sameIn: [], marks: [], keep: [], cw: -1, d: 0, k: 0, n: 0 }; };
  lanes.forEach((ln, i) => {
    if (ln.internal) return;
    const s = blank(ln.p, false); Object.assign(s, { from: ln.from, to: ln.to, src: ln.src, sink: ln.sink, extTo: ln.extTo, extFrom: ln.extFrom || s.len, sig: ln.sig, rank: ln.rank, cw: ln.cw, d: ln.d, k: ln.k, n: ln.n, live: ln.sink });
    if (ln.dead) s.live = false;
    segOf.set(i, segs.length); segs.push(s);
  });
  const tanEnd = (p: number[]): [number, number] => { const m = p.length, l = Math.hypot(p[m - 2] - p[m - 4], p[m - 1] - p[m - 3]) || 1; return [(p[m - 2] - p[m - 4]) / l, (p[m - 1] - p[m - 3]) / l]; };
  const tanStart = (p: number[]): [number, number] => { const l = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1; return [(p[2] - p[0]) / l, (p[3] - p[1]) / l]; };
  const bez = (out: number[], x0: number, z0: number, t0: [number, number], x3: number, z3: number, t3: [number, number]): void => {
    const ch = Math.hypot(x3 - x0, z3 - z0); if (ch < 0.05) return;
    const k = ch * 0.38, ax = x0 + t0[0] * k, az = z0 + t0[1] * k, bx = x3 - t3[0] * k, bz = z3 - t3[1] * k, N = Math.max(2, Math.ceil(ch / 0.5));
    for (let i = 1; i <= N; i++) { const u = i / N, w = 1 - u; out.push(w * w * w * x0 + 3 * w * w * u * ax + 3 * w * u * u * bx + u * u * u * x3, w * w * w * z0 + 3 * w * w * u * az + 3 * w * u * u * bz + u * u * u * z3); }
  };
  const groupsFrom = new Map<number, number[]>(); groups.forEach((g, gi) => { if (g.from >= 0) { const l = groupsFrom.get(g.from) ?? []; l.push(gi); groupsFrom.set(g.from, l); } });
  const firstLane = (gi: number): LaneG => lanes[groups[gi].lanes[0]];
  const U_MAX = 150 * Math.PI / 180;
  lanes.forEach((L, li) => {
    if (L.internal || L.to < 0 || L.dead) return;
    const sIn = segOf.get(li) as number, tIn = tanEnd(L.p), C = comp[L.to];
    // the ways through the junction: group paths over its inner stretches, the fewest first
    type Q = { node: number; tan: [number, number]; link: number; d: number; chain: number[] };
    const todo: Q[] = [{ node: L.to, tan: tIn, link: groups[L.group].link, d: L.d, chain: [] }], seen = new Set<number>(), found = new Map<number, number[]>();
    while (todo.length) {
      const q = todo.shift() as Q; if (q.chain.length > 5) continue;
      for (const gi of groupsFrom.get(q.node) ?? []) {
        const g = groups[gi]; if (g.link === q.link && g.d === -q.d) continue;               // back along the same street
        const ts = tanStart(firstLane(gi).p); if (Math.abs(angle(q.tan[0], q.tan[1], ts[0], ts[1])) > U_MAX) continue;
        if (g.internal) { if (seen.has(gi) || g.to < 0 || comp[g.to] !== C) continue; seen.add(gi); todo.push({ node: g.to, tan: tanEnd(firstLane(gi).p), link: g.link, d: g.d, chain: [...q.chain, gi] }); }
        else if (!found.has(gi)) found.set(gi, q.chain);
      }
    }
    // straight on into the lane of the same index (an extra lane on the way in is a turn lane); two lanes merge into one only where a lane would have no way on
    for (const merge of [false, true]) for (const [go, chain] of found) {
      if (merge && segs[sIn].next.length) break;
      const G = groups[go], tOut = tanStart(firstLane(go).p), turn = angle(tIn[0], tIn[1], tOut[0], tOut[1]);
      if (Math.abs(turn) > U_MAX) continue;
      const cls: 0 | 1 | 2 = turn > 0.6 ? 1 : turn < -0.6 ? 2 : 0, m = G.lanes.length;
      const outK = cls === 1 ? (L.k === 0 ? 0 : -1) : cls === 2 ? (L.k === L.n - 1 ? m - 1 : -1) : merge || L.k < m ? Math.min(L.k, m - 1) : -1;
      if (outK < 0) continue;
      const Lo = lanes[G.lanes[outK]], so = segOf.get(G.lanes[outK]); if (so === undefined || Lo.dead) continue;
      // the line: Bezier at every node, the inner stretches between
      const p = [L.p[L.p.length - 2], L.p[L.p.length - 1]]; let tan = tIn;
      for (const gi of chain) {
        const I = groups[gi], li2 = I.lanes[cls === 1 ? 0 : cls === 2 ? I.lanes.length - 1 : Math.min(L.k, I.lanes.length - 1)], ip = lanes[li2].p;
        bez(p, p[p.length - 2], p[p.length - 1], tan, ip[0], ip[1], tanStart(ip));
        for (let i = 2; i < ip.length; i += 2) p.push(ip[i], ip[i + 1]);
        tan = tanEnd(ip);
      }
      bez(p, p[p.length - 2], p[p.length - 1], tan, Lo.p[0], Lo.p[1], tOut);
      const line = dedupe(p); if (line.length < 4) line.push(Lo.p[0] + tOut[0] * 0.1, Lo.p[1] + tOut[1] * 0.1);
      if (!drivable(line, turn)) continue;
      const M = blank(line, true); Object.assign(M, { from: sIn, to: so, junction: C, turn, cls, rank: L.rank });
      segs[sIn].next.push(M.id); segs[so].into.push(M.id); segs.push(M);
    }
  });
  addCarParks(plan, segs, J.length);        // S0007 05
  // live: a lane from which a way out of the plot can be reached
  for (let changed = true; changed;) {
    changed = false;
    for (const s of segs) {
      if (s.live) continue;
      if (s.move ? segs[s.to].live : s.next.some((m) => segs[m].live)) { s.live = true; changed = true; }
    }
  }
  for (const s of segs) if (!s.move) s.next = s.next.filter((m) => segs[m].live);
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
      if (A.box[0] - W_CONFLICT > B.box[2] || B.box[0] - W_CONFLICT > A.box[2] || A.box[1] - W_CONFLICT > B.box[3] || B.box[1] - W_CONFLICT > A.box[3]) continue;
      if (P.from === Q.from) {       // out of one lane: the two run together at first, then part
        const sepOn = (X: typeof A, Y: typeof A): number => { for (let k = 0; k < X.a.length; k++) { let d = 1e9; for (let l = 0; l < Y.a.length; l++) d = Math.min(d, Math.hypot(X.x[k] - Y.x[l], X.z[k] - Y.z[l])); if (d > W_FOLLOW) return X.a[k]; } return X.a[X.a.length - 1]; };
        P.sameIn.push({ m: Q.id, sep: sepOn(B, A) }); Q.sameIn.push({ m: P.id, sep: sepOn(A, B) });
        continue;
      }
      let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
      for (let k = 0; k < A.a.length; k++) for (let l = 0; l < B.a.length; l++) if (Math.hypot(A.x[k] - B.x[l], A.z[k] - B.z[l]) < W_CONFLICT) { a0 = Math.min(a0, A.a[k]); a1 = Math.max(a1, A.a[k]); b0 = Math.min(b0, B.a[l]); b1 = Math.max(b1, B.a[l]); }
      if (a1 < 0) continue;
      const merge = P.to === Q.to;
      P.conflicts.push({ m: Q.id, a1, b0, b1, merge }); Q.conflicts.push({ m: P.id, a1: b1, b0: a0, b1: a1, merge });
    }
  }
  lotExclusive(segs, J.length);        // S0007 05
  // the stop lines of the lights on every segment: where its line crosses the stop line of an arm it drives in along (the test of the browser audit)
  for (const S of segs) {
    if (!S.live) continue;
    const own = S.move ? segs[S.from].sig : S.sig, n = Math.max(1, Math.ceil(S.len / 0.5)), xs: number[] = [], zs: number[] = [], ts: [number, number][] = [];
    for (let i = 0; i <= n; i++) { lineAt(S.p, S.cum, S.len * i / n, pt); xs.push(pt.x); zs.push(pt.z); ts.push([pt.tx, pt.tz]); }
    for (const l of lights) for (const a of l.arms) {
      if (a.tram || Math.min(...xs.map((x, i) => Math.hypot(x - l.x, zs[i] - l.z))) > 60) continue;
      for (let i = 0; i < n; i++) {
        const al = (k: number): number => (xs[k] - l.x) * a.tx + (zs[k] - l.z) * a.tz - a.stop, a0 = al(i), a1 = al(i + 1);
        if (!(a0 > 0 && a1 <= 0) || ts[i][0] * a.tx + ts[i][1] * a.tz > -0.85 || Math.abs(-(xs[i + 1] - l.x) * a.tz + (zs[i + 1] - l.z) * a.tx) > 4.5) continue;
        const sm = S.len * (i + a0 / (a0 - a1)) / n;
        if (own && own.light === l && own.group === a.group && (S.move ? sm < 2 : sm > S.len - 2)) continue;       // the lane's own stop line (the grant waits for it)
        S.marks.push({ s: sm, light: l, group: a.group });
      }
    }
    S.marks.sort((p, q) => p.s - q.s);
  }
  const sources = segs.filter((s) => !s.move && s.src && s.live).map((s) => s.id);
  return { segs, sources, junctions: new Set(comp).size };
}
/** Can a car follow this line: no curve tighter than MIN_RADIUS, no loop (the heading turns no more than the move's own turn and a margin). */
function drivable(p: number[], turn: number): boolean {
  let total = 0;
  for (let i = 2; i + 2 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    const t = angle(ax, az, bx, bz); total += Math.abs(t);
    if (Math.abs(t) > 1e-3 && (la + lb) / 2 / Math.abs(t) < MIN_RADIUS) return false;
  }
  return total < Math.abs(turn) + 1.2;
}

// ── the simulation ──
export interface RoadTrafficOptions { half: number; lights?: Light[]; seed?: number }
export class RoadTraffic {
  readonly net: Net; readonly cars: Car[];
  private veh: Veh[]; private seed: number; private readonly seed0: number;
  private limit = 0; private steps = 0; private acc = 0;
  private onSeg: Veh[][] = []; private holders: Veh[][] = []; private head: (Veh | null)[] = [];
  private yieldQuery: YieldQuery | null = null; private obstacles: Obstacle[] = [];
  private p1: Pt = { x: 0, z: 0, tx: 0, tz: 0 }; private p2: Pt = { x: 0, z: 0, tx: 0, tz: 0 }; private q2 = [0, 0];
  constructor(plan: RoadPlan, specs: (CarSpec | null)[], opts: RoadTrafficOptions) {
    this.net = buildNet(plan, opts.half, opts.lights ?? []);
    this.veh = specs.map((s, i) => new Veh(i, s)); this.cars = this.veh;
    this.seed = this.seed0 = opts.seed ?? 20260524;
    this.onSeg = this.net.segs.map(() => []); this.holders = this.net.segs.map(() => []); this.head = this.net.segs.map(() => null);
  }
  /** Seconds simulated since the last reset (the clock of the signals). */
  get time(): number { return this.steps * STEP; }
  /** Every car gone, the random stream back at `seed`, the clock at 0. */
  reset(seed = this.seed0): void { this.seed = seed; this.steps = 0; this.acc = 0; for (const v of this.veh) v.clear(); for (const h of this.holders) h.length = 0; }
  /** Cars may use the slots below n (a slot without a spec is never used); a car above the limit finishes its trip and is not replaced. */
  setTarget(n: number): void { this.limit = n; }
  setYield(q: YieldQuery | null): void { this.yieldQuery = q; }
  setObstacles(list: Obstacle[]): void { this.obstacles = list; }
  /** Tram track lines (x, z pairs): the stretches of every segment over them are kept clear (a car never comes to a stop on a track). */
  setRails(rails: number[][], half = 2.6): void {
    const pt: Pt = { x: 0, z: 0, tx: 0, tz: 0 }, near = (x: number, z: number): boolean => rails.some((p) => { for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0; if (Math.hypot(x - ax - dx * u, z - az - dz * u) < half) return true; } return false; });
    for (const S of this.net.segs) {
      S.keep = []; if (!S.live || !rails.length) continue; let a = -1;
      for (let u = 0; u <= S.len + 0.25; u += 0.5) { lineAt(S.p, S.cum, Math.min(u, S.len), pt); const on = near(pt.x, pt.z); if (on && a < 0) a = u; if (!on && a >= 0) { S.keep.push([a, u]); a = -1; } }
      if (a >= 0) S.keep.push([a, S.len]);
    }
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
    // the junction ahead: wait before the stop line until the move is granted
    if (!S.move && v.next >= 0) {
      const dE = S.len - front;
      if (v.res >= 0 && this.sigState(S, t) !== 0 && dE > v.v * v.v / (2 * B_MAX) + 0.3) this.release(v);       // amber or red before it got there and it can still stop
      if (v.res < 0 && this.head[v.seg] === v && dE < v.v * v.v / (2 * B_COMF) + v.v + 4) this.grant(v, v.next, dE, t);
      if (v.res < 0) { const q = safeSpeed(dE - STOP_GAP); if (q < vt) { vt = q; why = v.deny; by = v.denyBy; } adv = Math.min(adv, dE - STOP_GAP); }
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
      if (!S.move && v.next >= 0 && v.res < 0 && S.len - STOP_GAP < stopAt) { stopAt = S.len - STOP_GAP; sWhy = v.deny; sBy = v.denyBy; }
      for (const [si, base] of this.route(v)) {
        if (base - front > 50) break;
        for (const [z0, z1] of segs[si].keep) {
          const a0 = base + z0, a1 = base + z1; if (a0 < front - 0.05 || a0 - front > 50) continue;
          if (stopAt > a0 - 0.5 && stopAt < a1 + v.len + 1 && a0 - front > v.v * v.v / (2 * B_MAX)) { const q = safeSpeed(a0 - front - 0.8); if (q < vt) { vt = q; why = sWhy; by = sBy; } adv = Math.min(adv, Math.max(0, a0 - front - 0.5)); }
        }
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
    if (v.bay >= 0) this.lotPlan(v);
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
  /** Priority of car v on move m: higher wins. Signalled: straight before right before left; otherwise the higher street first. */
  private prio(m: Seg, signalled: boolean): number { return (signalled ? 0 : m.rank * 10) + (m.cls === 0 ? 2 : m.cls === 1 ? 1 : 0); }
  /** May car v (front dE m before its stop line) take move m now? Sets v.res, or v.deny and v.denyBy. */
  private grant(v: Veh, m: number, dE: number, t: number): void {
    const segs = this.net.segs, M = segs[m], L = segs[M.from];
    const deny = (why: Why, by = -1): void => { v.deny = why; v.denyBy = by; };
    const st = this.sigState(L, t);
    if (st === 2 || (st === 1 && dE > v.v * v.v / (2 * B_MAX))) return deny('red');
    for (const mk of M.marks) if (lightState(mk.light, mk.group, t) !== 0) return deny('red');      // a stop line inside the junction that shows red: it would stop in there
    for (const c of M.conflicts) for (const o of this.holders[c.m]) {
      if (o.seg === c.m && o.s - o.back > (c.merge ? c.b0 : c.b1) + 0.5) continue;       // past the shared stretch; or, where the two merge into one lane, wholly in it (it goes first, this car follows it)
      return deny('yield', o.id);
    }
    // room beyond the junction
    const out = segs[M.to]; let rear = out.len, last = -1;
    for (const o of this.onSeg[M.to]) if (o.s - o.back < rear) { rear = o.s - o.back; last = o.id; }
    let pending = 0; for (const q of out.into) for (const o of this.holders[q]) if (o !== v && o.seg !== M.to) { pending += o.len + ROOM_GAP; if (last < 0) last = o.id; }
    if (!out.bay && rear - pending < v.len + ROOM_GAP) return deny('room', last);
    // walkers, trams
    lineAt(M.p, M.cum, 0, this.p1);
    if (this.yieldQuery) { const d = this.yieldQuery(this.p1.x, this.p1.z, this.p1.tx, this.p1.tz, M.len + 8, (Lx, out2) => { this.alongMove(M, Lx, this.p2); out2[0] = this.p2.x; out2[1] = this.p2.z; }); if (d < M.len + 8) return deny('zebra'); }
    if (this.obstacles.length) for (const o of this.obstacles) {
      if (Math.abs(o.x - this.p1.x) > M.len + 20 || Math.abs(o.z - this.p1.z) > M.len + 20) continue;
      for (let u = 0; u <= M.len + 6; u += 1) { this.alongMove(M, u, this.p2); if (Math.hypot(this.p2.x - o.x, this.p2.z - o.z) < o.r + v.wid / 2 + 0.5) return deny('obstacle'); }
    }
    // cars with priority that are about to come, and cars that have waited long
    if (v.wait <= FAIR) {
      const mine = this.prio(M, !!L.sig);
      for (const c of M.conflicts) {
        const Q = segs[c.m], o = this.head[Q.from];
        if (!o || o.next !== c.m || o.res >= 0 || o.seg !== Q.from) continue;
        const Lo = segs[Q.from]; if (this.sigState(Lo, t) !== 0) continue;
        const dO = Lo.len - (o.s + o.fwd), theirs = this.prio(Q, !!Lo.sig);
        const longWait = o.v < 0.1 && o.wait > FAIR && o.wait > v.wait;
        const coming = o.v > 1 && dO / o.v < ETA && (theirs > mine || (theirs === mine && o.id < v.id));
        if (longWait || coming) return deny('yield', o.id);
      }
    }
    v.res = m; this.holders[m].push(v); v.deny = 'free'; v.denyBy = -1;
  }
  private alongMove(M: Seg, u: number, out: Pt): void { if (u <= M.len) lineAt(M.p, M.cum, u, out); else { const L = this.net.segs[M.to]; lineAt(L.p, L.cum, u - M.len, out); } }
  private release(v: Veh): void { if (v.res < 0) return; const h = this.holders[v.res], i = h.indexOf(v); if (i >= 0) h.splice(i, 1); v.res = -1; }

  private move(v: Veh): void {
    const segs = this.net.segs, dt = STEP, v0 = v.v;
    v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz; v.age += dt;
    let nv = v.vt > v.v ? Math.min(v.vt, v.v + ACCEL * dt) : Math.max(v.vt, v.v - B_MAX * dt);
    let ds = nv * dt; if (ds > v.adv) { ds = Math.max(0, v.adv); nv = ds / dt; }
    v.v = nv; v.s += ds;
    for (;;) {
      const S = segs[v.seg]; if (v.s <= S.len) break;
      if (S.move) { v.s -= S.len; v.prev = v.seg; v.seg = S.to; continue; }
      if (S.sink) break;
      if (v.res !== v.next || v.next < 0) { v.s = S.len; v.v = 0; break; }       // (the clamp keeps an ungranted car before its line)
      v.s -= S.len; v.prev = v.seg; v.seg = v.next; v.next = this.choose(segs[v.seg].to, v);
    }
    if (v.res >= 0 && v.seg === segs[v.res].to && v.s - v.back > 0) this.release(v);
    const S = segs[v.seg];
    if (S.sink && v.s - v.back > S.len) { this.release(v); v.active = false; return; }
    // braking: slowing down, or standing where it has to stand
    const dec = (v0 - v.v) / dt;
    if (dec > 0.5 || (v.v < 0.05 && v.vt < 0.05)) v.braking = true; else if (dec < 0.1) v.braking = false;
    if (v.v < 0.1) v.stood += dt; else v.stood = 0;
    if (v.v < 0.1 && !S.move && this.head[v.seg] === v && v.res < 0 && v.next >= 0) v.wait += dt; else if (v.v > 0.5) v.wait = 0;
    this.poseOf(v);
  }
  private poseOf(v: Veh): void {
    if (this.lotPose(v)) return;
    const a = v.len * 0.3; this.routeAt(v, v.s + a, this.p1); this.routeAt(v, v.s - a, this.p2);
    v.x = (this.p1.x + this.p2.x) / 2; v.z = (this.p1.z + this.p2.z) / 2;
    const hx = this.p1.x - this.p2.x, hz = this.p1.z - this.p2.z, l = Math.hypot(hx, hz);
    if (l > 1e-6) { v.hx = hx / l; v.hz = hz / l; }
  }
  /** The next move out of lane `seg` (-1 at a way out): straight on three times as likely as a turn. */
  private choose(seg: number, v?: Veh): number {
    const segs = this.net.segs, S = segs[seg]; if (S.move || S.sink || !S.next.length) return -1;
    if (S.bay) return -1;                                  // S0007 05: a car in a bay stands there until its time is up (lots)
    if (S.hub) return this.parkMove(S, v);
    const w = S.next.map((m) => (segs[m].cls === 0 ? 3 : 1) * this.lotOpen(m)), tot = w.reduce((a, b) => a + b, 0); let x = this.rnd() * tot, k = 0;
    while (k < w.length - 1 && x >= w[k]) { x -= w[k]; k++; }
    if (v) this.reserve(v, S.next[k]);
    return S.next[k];
  }
  /** Cars in the plot (not on the run-on out of it). */
  private present(): number { let n = 0; for (const v of this.veh) if (v.active) { const S = this.net.segs[v.seg]; if (!(S.sink && v.s > S.extFrom)) n++; } return n; }
  private spawn(): void {
    const src = this.net.sources; if (!src.length) return;
    let want = 0; for (const v of this.veh) if (v.spec && v.id < this.limit) want++;
    if (this.present() >= want) return;
    const v = this.veh.find((q) => !q.active && q.spec && q.id < this.limit); if (!v) return;
    const segs = this.net.segs, w = src.map((s) => segs[s].rank * segs[s].n), tot = w.reduce((a, b) => a + b, 0);
    let x = this.rnd() * tot, k = 0; while (k < src.length - 1 && x >= w[k]) { x -= w[k]; k++; }
    const si = src[k], s0 = v.back + 0.5; let gap = Infinity, lv = 0;
    for (const o of this.veh) if (o.active && o.seg === si) { const g = o.s - o.back - (s0 + v.fwd); if (g < gap) { gap = g; lv = o.v; } }
    if (gap < 10) return;
    v.clear(); v.active = true; v.seg = si; v.s = s0; v.prev = -1; v.cruise = 7 + this.rnd() * 4; v.bay = -1; v.next = this.choose(si, v);
    v.v = Math.min(v.cruise, safeSpeed(gap - FOLLOW.s0, lv)); v.vt = v.v;
    this.poseOf(v); v.px = v.x; v.pz = v.z; v.phx = v.hx; v.phz = v.hz;
  }
  // ── car parks with life (S0007 05) ──
  private taken = new Map<number, number>();         // bay segment -> the car that has it
  /** How likely move m is taken: a move into a car park only while it has a free bay. */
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
    if (this.steps === 0) { this.taken.clear(); for (const v of this.veh) { v.bay = -1; v.dwell = 0; } this.fillLots(); }
    for (const v of this.veh) {
      if (!v.active || v.bay < 0) continue;
      const S = segs[v.seg];
      if (S.bay && v.next < 0) {
        const was = v.dwell > 0;       // (the brake lights go out the step after it stops)
        if (v.dwell <= 0 && v.s > S.len - 0.05 && v.v < 1e-6) { v.dwell = LOT_DWELL[0] + this.rnd() * (LOT_DWELL[1] - LOT_DWELL[0]); this.release(v); }
        if (v.dwell > 0) { v.dwell -= STEP; v.why = 'parked'; v.blocker = -1; if (was) v.braking = false; v.stood = 0; v.wait = 0; if (v.dwell <= 0) { v.dwell = 0; v.next = S.next[0] ?? -1; } }
      } else if (!S.move && !S.bay && !S.hub && v.prev >= 0 && segs[v.prev].cusp !== undefined) { this.taken.delete(v.bay); v.bay = -1; }
    }
  }
  private fillLots(): void {
    for (const S of this.net.segs) {
      if (!S.bay || !S.live || this.rnd() < 1 - LOT_FILL) continue;
      const v = this.veh.find((q) => !q.active && q.spec && q.id < this.limit); if (!v) return;
      v.clear(); v.active = true; v.seg = S.id; v.s = S.len; v.prev = -1; v.next = -1; v.cruise = 7 + this.rnd() * 4;
      v.bay = S.id; this.taken.set(S.id, v.id); v.dwell = this.rnd() * LOT_DWELL[1]; v.why = 'parked'; v.braking = false;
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
export const LOT_W = 6;                    // weight of the way into a car park with a free bay (a turn is 1, straight on 3)
export const LOT_DWELL = [20, 70];         // s: a car stands in its bay this long (evenly between)
export const LOT_FILL = 0.6;               // share of the bays with a car at the start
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
    const q = dedupe(p), cum = cumOf(q), s: Seg = { id: segs.length, move, p: q, cum, len: cum[cum.length - 1], cap: capsOf(q, cum), next: [], from: -1, to: -1, into: [], src: false, sink: false, extTo: 0, extFrom: 0, sig: null, rank: 0, live: false, junction: -1, turn: 0, cls: 0, conflicts: [], sameIn: [], marks: [], keep: [], cw: -1, d: 0, k: 0, n: 0 };
    segs.push(s); return s;
  };
  const laneAt = (cw: number, x: number, z: number, atEnd: boolean): Seg | undefined => segs.find((s) => !s.move && s.cw === cw && (atEnd ? s.to : s.from) < 0 && !s.src && !s.sink && Math.hypot((atEnd ? s.p[s.p.length - 2] : s.p[0]) - x, (atEnd ? s.p[s.p.length - 1] : s.p[1]) - z) < 2);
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
  for (const P of lot) { P.sameIn = []; P.conflicts = lot.filter((Q) => Q !== P && Q.junction === P.junction).map((Q) => ({ m: Q.id, a1: P.len, b0: 0, b1: Q.len, merge: false })); }
}
