// Junctions for the traffic (S0006 24). Every street of an extract is a route of its own, so a vehicle that came to the end of one used to turn round on the spot
// (a jump of one lane width, in view). Now the ends that touch another street, or a free end, get connector routes: a curve in absolute coordinates that starts as the
// verbatim tail of the street the vehicle comes from (so its body is on the road behind it), turns, and ends as the verbatim head of the street it goes on into.
// A vehicle switches onto the connector when its front reaches `Exit.at`, and onto the next street when its front reaches the end of the connector; the position and the
// heading are continuous at both switches, so nothing jumps. A free end of a two-way street gets a U-turn connector (a hairpin into the other lane, slow).

import { routeAt, busOk, refLane } from './traffic.js';
import { pointInRing } from './geometry2d.js';
import type { Route, Exit, At } from './traffic.js';

export const TAIL = 22;         // metres of the street kept on both sides of the curve: longer than the longest bus (18.75 m), so the body is never off the connector
export const LEAD = 10;         // metres before the end of a street where its vehicles leave it
export const TOUCH = 2.2;       // metres between the end of a street and the street it joins
export const STRAIGHT = 0.5;       // cos of the sharpest bend that a car drives on through (60 degrees). Corner turns were tried for cars too (right turns, up to 100 degrees): at 60 vehicles in view they made queues of 30 to 60 standing cars on two plots, so a car at a street end that has no straight way on turns round; buses (10 of 90) do take the corners, they run on bus lines
export const MAX_TURN_DOT = -0.6;       // cos of the sharpest turn (about 127 degrees) a car takes (a bus takes up to BUS_TURN, about 97 degrees, of what the connector turns)
export const MAX_EXITS = 4;
export const GAP_MAX = 30;      // metres of gap in the data that a street is bridged over to the end of a street that goes on in line with it (S0006 34: nobody turns round, so a street that stops short of its own continuation would be a dead end)
export const BUS_TURN = 1.7;       // a bus takes a turn of up to 97 degrees within its length (the curve is rounded to the width of the street)
const SWEPT = 2.8;       // metres between a standing body and the path of a vehicle that drives by
const CLEAR = 3.4;       // metres between the centre of a waiting nose and the centre of a lane it must not stand in (bodies are 2 m wide and meet at an angle on a fork)
const FORK_CLEAR = 1.6;       // metres between an exit mark's lane and an opposing street lane below which a waiting vehicle stands head-on in the oncoming lane
const LAT_ACC = 2.4, V_MIN = 2.6, V_MAX = 14;       // lateral acceleration (m/s2) that sets the speed in a curve

const at0: At = { x: 0, z: 0, tx: 0, tz: 1 };
const lanePoint = (r: Route, s: number, d: number): [number, number, number, number] => { routeAt(r, s, d, refLane(r), at0); return [at0.x, at0.z, at0.tx, at0.tz]; };
/** Nearest point of a route to (x, z): arc length and distance. */
export function nearest(r: Route, x: number, z: number): { s: number; dist: number } {
  let best = 1e9, bs = 0;
  for (let i = 0; i + 3 < r.p.length; i += 2) {
    const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bs = r.cum[i / 2] + t * Math.sqrt(l2); }
  }
  return { s: bs, dist: best };
}
function sharpest(p: number[], cum: number[], win: number): number {
  const n = cum.length - 1, hd = (i: number) => Math.atan2(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]); let worst = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n && cum[j] - cum[i] < win; j++) { const a = hd(j) - hd(i); worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); }
  return worst;
}
/** A house or landmark: its ring and bounding box (x0, z0, x1, z1). */
export interface Solid { r: number[]; box: [number, number, number, number] }
interface Plan { a: Route; end: 0 | 1; b: Route; db: number; sb: number; uturn: boolean; turn?: boolean; shallow?: boolean; free?: boolean }       // shallow: a short loop (2 m); free: not checked against houses

/** The connector from the street `a` (leaving at its `end`) onto `b` (at arc length sb, direction db). */
function connector(pl: Plan, solids: Solid[]): Route | null {
  const { a, b, db, sb } = pl, da = pl.end ? 1 : -1, sa = pl.end ? a.len - LEAD : LEAD;
  const tailA = Math.min(TAIL, pl.end ? sa : a.len - sa); let head = Math.min(TAIL, db > 0 ? b.len - sb - 2 : sb - 2);
  if (b.len >= LEAD + 14) { const lim = db > 0 ? b.len - LEAD - sb : sb - LEAD; head = Math.min(head, Math.max(Math.min(lim, 6), lim - 1)); }       // the vehicle lands before the mark where b's own vehicles leave it (landing at or past it means a jump back to the next connector)
  if (head < 6) return null;
  const pts: number[] = [];
  for (let k = Math.ceil(tailA / 2); k >= 1; k--) { const q = lanePoint(a, sa - da * Math.min(tailA, k * 2), da); pts.push(q[0], q[1]); }
  const iP0 = pts.length / 2, P0 = lanePoint(a, sa, da), P1 = lanePoint(b, sb, db), L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), k = Math.max(2.5, Math.min(0.42 * L, 14));
  if (pl.uturn) {      // straight on for 4.5 m, a half circle across the carriageway, straight back
    const f = pl.shallow ? 2 : 4.5, rho = L / 2, nx = (P1[0] - P0[0]) / (L || 1), nz = (P1[1] - P0[1]) / (L || 1), cx = (P0[0] + P1[0]) / 2 + P0[2] * f, cz = (P0[1] + P1[1]) / 2 + P0[3] * f;
    pts.push(P0[0], P0[1]);
    for (let d = 0.5; d < f; d += 0.5) pts.push(P0[0] + P0[2] * d, P0[1] + P0[3] * d);
    const M = Math.max(10, Math.ceil(Math.PI * rho / 0.4));
    for (let i = 0; i <= M; i++) { const th = Math.PI * i / M, ca = Math.cos(th), sa2 = Math.sin(th); pts.push(cx - nx * rho * ca + P0[2] * rho * sa2, cz - nz * rho * ca + P0[3] * rho * sa2); }
    for (let d = f - 0.5; d > 0.01; d -= 0.5) pts.push(P1[0] + P0[2] * d, P1[1] + P0[3] * d);
    pts.push(P1[0], P1[1]);
  } else {
    const c0: [number, number] = [P0[0] + P0[2] * k, P0[1] + P0[3] * k], c1: [number, number] = [P1[0] - P1[2] * k, P1[1] - P1[3] * k], N = Math.max(14, Math.ceil((L + 2 * k) / 0.7));
    for (let i = 0; i <= N; i++) { const u = i / N, w0 = (1 - u) ** 3, w1 = 3 * u * (1 - u) ** 2, w2 = 3 * u * u * (1 - u), w3 = u ** 3; pts.push(w0 * P0[0] + w1 * c0[0] + w2 * c1[0] + w3 * P1[0], w0 * P0[1] + w1 * c0[1] + w2 * c1[1] + w3 * P1[1]); }
  }
  // the curve itself (not the tails, which are the street) must not run into a house or landmark, a car's half width either side
  for (let i = iP0; !pl.free && i * 2 + 3 < pts.length; i++) {
    const x = pts[2 * i], z = pts[2 * i + 1], tx = pts[2 * i + 2] - x, tz = pts[2 * i + 3] - z, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
    for (const q of solids) for (const o of pl.uturn ? [-0.3, 0, 0.3] : [-0.9, 0, 0.9]) { const px = x + nx * o, pz = z + nz * o; if (px > q.box[0] && px < q.box[2] && pz > q.box[1] && pz < q.box[3] && pointInRing(q.r, px, pz)) return null; }
  }
  const iEnd = pts.length / 2 - 1, headN = Math.ceil(head / 2);
  for (let i = 1; i <= headN; i++) { const q = lanePoint(b, sb + db * Math.min(head, i * 2), db); pts.push(q[0], q[1]); }
  const cum = [0]; for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  // the speed in the tightest bend of the curve itself
  let rmin = 1e9; for (let i = 2; i + 3 < pts.length; i += 2) { const a1 = Math.atan2(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]), a2 = Math.atan2(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]), dth = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1))), ds = (cum[i / 2 + 1] - cum[i / 2 - 1]) / 2; if (dth > 1e-4) rmin = Math.min(rmin, ds / dth); }
  const vmax = Math.max(V_MIN, Math.min(V_MAX, Math.sqrt(LAT_ACC * rmin)));
  const w = Math.min(a.w, b.w);
  const c: Route = { p: pts, raw: pts, cum, len: cum[cum.length - 1], ow: 1, w, ln: 1, turn: sharpest(pts, cum, 18), wide: 0, stops: [], vmax, enter: cum[iP0], curve: [cum[iP0], cum[iEnd]], rank: a.rank ?? 1, bend: Math.atan2(P0[2] * P1[3] - P0[3] * P1[2], P0[2] * P1[2] + P0[3] * P1[3]), link: { to: -1, s: sb + db * head, d: db, lane: refLane(b), rl: b.ow ? b.ln - 1 : 0 } };
  return c;
}

/** Metres from the tower beyond which the end of a street is the end of the loaded city: the street goes on out of sight there (placement keeps the streets whose nearest point lies within 330 m, so the neighbours of a kept street that were left out start about here). Without this only the few ends on the rim of the bounding box counted as edges and the whole near network was judged a trap. */
export const EDGE_RADIUS = 70;
/** Adds the connectors of every end to `routes` (in place; earlier connectors are dropped first) and sets `exits` on the streets. `edge(x, z)` tells a point at the edge of the extract. */
export function linkRoutes(routes: Route[], solids: Solid[] = [], rails: number[][] = []): void {
  for (let i = routes.length - 1; i >= 0; i--) if (routes[i].link) routes.splice(i, 1);
  const streets = routes.length, add = (c: Route | null, to: Route): number => { if (!c) return -1; (c.link as { to: number }).to = routes.indexOf(to); routes.push(c); return routes.length - 1; };
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let k = 0; k < streets; k++) { const r = routes[k]; r.exits = [[], []]; r.zones = undefined; r.railZones = undefined; r.merges = undefined; for (let i = 0; i < r.raw.length; i += 2) { x0 = Math.min(x0, r.raw[i]); x1 = Math.max(x1, r.raw[i]); z0 = Math.min(z0, r.raw[i + 1]); z1 = Math.max(z1, r.raw[i + 1]); } }
  const atEdge = (x: number, z: number): boolean => Math.min(x - x0, x1 - x, z - z0, z1 - z) < 6;       // the street goes on out of the extract there
  for (let k = 0; k < streets; k++) { const r = routes[k]; r.edge = [atEdge(r.raw[0], r.raw[1]), atEdge(r.raw[r.raw.length - 2], r.raw[r.raw.length - 1])]; }
  for (let k = 0; k < streets; k++) {
    const a = routes[k], found: Plan[][] = [[], []];
    for (const end of [0, 1] as const) {
      if (a.ow && end === 0) continue;                       // a one-way street is left at its exit only
      const ex = a.raw[end ? a.raw.length - 2 : 0], ez = a.raw[end ? a.raw.length - 1 : 1], da = end ? 1 : -1;
      if (a.len < LEAD + 14) continue;
      const hA = lanePoint(a, end ? a.len - LEAD : LEAD, da);
      for (let j = 0; j < streets; j++) {
        if (j === k) continue; const b = routes[j], nr = nearest(b, ex, ez); if (nr.dist > GAP_MAX) continue;
        const gap = nr.dist > TOUCH;       // a gap in the data: only the very end of another street that goes on in line with this one is joined
        if (gap && !(nr.s < 3 || nr.s > b.len - 3)) continue;
        for (const db of b.ow ? [1] : [1, -1]) {
          if (gap && (nr.s < 3) !== (db > 0)) continue;
          const sb = nr.s + db * LEAD; if (sb < 4 || sb > b.len - 4) continue;
          if (b.len >= LEAD + 14 && (db > 0 ? sb > b.len - LEAD - 0.5 : sb < LEAD + 0.5)) continue;       // not past the mark where b's own vehicles leave it: a vehicle landing there would have to jump back to the connector of the next junction       // the street goes on 10 m past the junction in the direction of travel
          const hB = lanePoint(b, sb, db);
          const dot = hA[2] * hB[2] + hA[3] * hB[3]; if (dot < MAX_TURN_DOT) continue;
          if (gap) { const gx = nr.dist ? (hB[0] - hA[0]) : 0, gz = hB[1] - hA[1], gl = Math.hypot(gx, gz) || 1; if (dot < 0.85 || (gx * hA[2] + gz * hA[3]) / gl < 0.8) continue; }
          if ((db > 0 ? b.len - sb : sb) < 8) continue;
          const P1 = lanePoint(b, sb, db); if ((P1[0] - hA[0]) * hA[2] + (P1[1] - hA[1]) * hA[3] < (dot < 0 ? 1 : 4)) continue;       // the street it goes on into must lie ahead
          found[end].push({ a, end, b, db, sb, uturn: false, turn: dot < STRAIGHT });
        }
      }
      const straightness = (p: Plan): number => { const h = lanePoint(p.b, p.sb, p.db); return h[2] * hA[2] + h[3] * hA[3]; };
      found[end].sort((p, q) => Number(!!p.turn) - Number(!!q.turn) || straightness(q) - straightness(p));       // straight ways first
      found[end].length = Math.min(found[end].length, MAX_EXITS);
    }
    for (const end of [0, 1] as const) {
      const out = (a.exits as [Exit[], Exit[]])[end];
      for (const pl of found[end]) { const c = connector(pl, solids), ci = add(c, pl.b); if (c) c.tail = { r: k, d: end ? 1 : -1, at: end ? a.len - LEAD : LEAD }; if (ci >= 0) out.push({ conn: ci, at: end ? a.len - LEAD : LEAD, bus: false, uturn: false, turn: !!pl.turn }); }
    }
  }
  // S0006 47: a free end beyond EDGE_RADIUS (no connector found) is the end of the loaded city too: the street goes on out of sight, vehicles run on there until nobody sees them
  for (let k = 0; k < streets; k++) { const r = routes[k], e = r.edge as [boolean, boolean]; for (const end of [0, 1] as const) { const x = r.raw[end ? r.raw.length - 2 : 0], z = r.raw[end ? r.raw.length - 1 : 1]; if (!e[end] && !(r.exits as [Exit[], Exit[]])[end].length && x * x + z * z > EDGE_RADIUS * EDGE_RADIUS) e[end] = true; } }
  // S0006 36: an exit whose mark stands in an opposing street lane (acute fork where two opposing lanes come within FORK_CLEAR) cannot be waited at without blocking oncoming traffic nose-to-nose: undriveable
  const undrive = new Set<Exit>();
  for (let k = 0; k < streets; k++) for (const end of [0, 1] as const) {
    const a = routes[k], da = end ? 1 : -1;
    for (const e of (a.exits as [Exit[], Exit[]])[end]) {
      const lk = routes[e.conn].link as { to: number; d: number }, [ax, az, atx, atz] = lanePoint(a, e.at, da);
      for (let j = 0; j < streets; j++) {
        if (j === k) continue; const b = routes[j], nr = nearest(b, ax, az); if (nr.dist > 6) continue;
        for (const db of b.ow ? [1] : [1, -1]) {
          if (j === lk.to && db === lk.d) continue;
          const [bx, bz, btx, btz] = lanePoint(b, nr.s, db);
          if (Math.hypot(ax - bx, az - bz) < FORK_CLEAR && atx * btx + atz * btz < -0.5) { undrive.add(e); break; }
        }
        if (undrive.has(e)) break;
      }
    }
  }
  // Which ends can reach an edge of the city (S0006 34, 36): nobody turns round, so neither a dead end nor a closed sink cycle of streets with no way out is driven by cars.
  // Buses keep loop routes and two-way edge exits; if a district has only divided one-way arterials (e.g. Juzna), allow one-way exits at `edge[1]` so buses still run. Cars take every driveable connector; buses take the corners a bus can (and only bus streets).
  const target = (e: Exit): Route => routes[(routes[e.conn].link as { to: number }).to];
  const targetEnd = (e: Exit): number => ((routes[e.conn].link as { d: number }).d > 0 ? 1 : 0);
  const idx = new Map<Route, number>(); for (let k = 0; k < streets; k++) idx.set(routes[k], k);
  const okTurn = (e: Exit): boolean => routes[e.conn].turn <= BUS_TURN;
  const carLive = new Uint8Array(streets * 2);
  for (let k = 0; k < streets; k++) for (const end of [0, 1]) if (!(routes[k].ow && end === 0) && routes[k].edge?.[end]) carLive[k * 2 + end] = 1;
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 0; k < streets; k++) for (const end of [0, 1]) {
      const r = routes[k], list = (r.exits as [Exit[], Exit[]])[end];
      if (!carLive[k * 2 + end] && !(r.ow && end === 0) && list.some((e) => !undrive.has(e) && carLive[idx.get(target(e)) as number * 2 + targetEnd(e)])) { carLive[k * 2 + end] = 1; changed = true; }
    }
  }
  const solveBusLive = (allowOwEdge: boolean): Uint8Array => {
    const live = new Uint8Array(streets * 2);
    for (let k = 0; k < streets; k++) for (const end of [0, 1]) {
      const r = routes[k];
      if (busOk(r) && !(r.ow && end === 0) && (allowOwEdge || !(r.ow && r.edge?.[1]))) live[k * 2 + end] = 1;
    }
    for (let changed = true; changed;) {
      changed = false;
      for (let k = 0; k < streets; k++) for (const end of [0, 1]) {
        const r = routes[k], list = (r.exits as [Exit[], Exit[]])[end];
        if (live[k * 2 + end] && !(r.edge?.[end] && (allowOwEdge ? !(r.ow && end === 0) : !r.ow)) && !list.some((e) => !undrive.has(e) && okTurn(e) && live[idx.get(target(e)) as number * 2 + targetEnd(e)])) { live[k * 2 + end] = 0; changed = true; }
      }
    }
    return live;
  };
  let busLive = solveBusLive(false);
  if (!busLive.some(Boolean)) busLive = solveBusLive(true);
  for (let k = 0; k < streets; k++) {
    const r = routes[k]; r.live = [carLive[k * 2] === 1, carLive[k * 2 + 1] === 1]; r.liveBus = [busLive[k * 2] === 1, busLive[k * 2 + 1] === 1];
    r.trap = !!r.ow && !r.live[1]; r.carTrap = r.trap; r.busRoute = r.liveBus[0] || r.liveBus[1];
    for (const end of [0, 1] as const) for (const e of (r.exits as [Exit[], Exit[]])[end]) {
      const ti = idx.get(target(e)) as number * 2 + targetEnd(e);
      e.car = !undrive.has(e) && !!carLive[ti]; e.bus = !undrive.has(e) && !!busLive[ti] && okTurn(e); e.noCar = !e.car;
    }
  }
  // which connectors cross each other: their paths (all of it, tail and head included) come within 3.2 m of each other. Not counted: two tails of one street (they part there) and two heads on one street (they merge there)
  const cs = routes.slice(streets), srcOf = new Map<number, Route>();
  for (let k = 0; k < streets; k++) for (const l of routes[k].exits as [Exit[], Exit[]]) for (const e of l) srcOf.set(e.conn, routes[k]);
  const samples = cs.map((c) => { const out: number[] = [], [a0, a1] = c.curve as [number, number]; for (let s = 0; s <= c.len; s += 1.2) { routeAt(c, s, 1, 0, at0); out.push(at0.x, at0.z, s < a0 ? 0 : s > a1 ? 2 : 1, at0.tx, at0.tz); } return out; });
  cs.forEach((c) => { c.conflicts = []; });
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const A = samples[i], B = samples[j], sameSrc = srcOf.get(streets + i) === srcOf.get(streets + j), sameDst = (cs[i].link as { to: number }).to === (cs[j].link as { to: number }).to; let hit = false;
    for (let p = 0; p < A.length && !hit; p += 5) for (let q = 0; q < B.length; q += 5) {
      if ((A[p] - B[q]) ** 2 + (A[p + 1] - B[q + 1]) ** 2 >= 3.2 * 3.2) continue;
      if (A[p + 3] * B[q + 3] + A[p + 4] * B[q + 4] > 0.92) continue;       // side by side in one direction (one lane after the other, or a merge): following and merging are the agents' business, not a crossing
      if (sameSrc && A[p + 2] === 0 && B[q + 2] === 0) continue; if (sameDst && A[p + 2] === 2 && B[q + 2] === 2) continue;
      if (sameSrc && (A[p + 2] === 0 || B[q + 2] === 0) && Math.hypot(A[p] - B[q], A[p + 1] - B[q + 1]) < 3.2 && (A[p + 2] === 0 && B[q + 2] === 1 || A[p + 2] === 1 && B[q + 2] === 0)) continue;       // the first metres of a curve are still close to the tail they leave
      hit = true; break;
    }
    if (hit) {
      (cs[i].conflicts as number[]).push(streets + j); (cs[j].conflicts as number[]).push(streets + i);
      // where along each of the two the paths meet (S0006 36): a vehicle that stands in this stretch is in the way of the other, wherever its bend is
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (let p = 0; p < A.length; p += 5) for (let q = 0; q < B.length; q += 5) {
        if ((A[p] - B[q]) ** 2 + (A[p + 1] - B[q + 1]) ** 2 >= 3.2 * 3.2 || A[p + 3] * B[q + 3] + A[p + 4] * B[q + 4] > 0.92) continue;
        const sa = p / 5 * 1.2, sb = q / 5 * 1.2; a0 = Math.min(a0, sa); a1 = Math.max(a1, sa); b0 = Math.min(b0, sb); b1 = Math.max(b1, sb);
      }
      (cs[i].cspan ??= {})[streets + j] = [a0, a1]; (cs[j].cspan ??= {})[streets + i] = [b0, b1];
    }
  }
  // which street lanes a connector crosses (S0006 36): the oncoming lane of the street a left turn joins, a street that runs straight through the junction (its own vehicles have no exit there). Not the lane the
  // connector leaves (its tail) or joins (its head), nor a lane it runs beside in the same direction.
  const srcEnd = new Map<number, [number, number]>();
  for (let k = 0; k < streets; k++) for (const end of [0, 1]) for (const e of (routes[k].exits as [Exit[], Exit[]])[end]) srcEnd.set(e.conn, [k, end ? 1 : -1]);
  const box = routes.slice(0, streets).map((r) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < r.p.length; i += 2) { a = Math.min(a, r.p[i]); c = Math.max(c, r.p[i]); b = Math.min(b, r.p[i + 1]); d = Math.max(d, r.p[i + 1]); } return [a - 10, b - 10, c + 10, d + 10]; });
  cs.forEach((c, i) => {
    c.through = []; const lk = c.link as { to: number; d: number; s: number }, src = srcEnd.get(streets + i), pts: number[] = [];
    for (let s = c.enter ?? 0; s <= c.len; s += 1.2) { routeAt(c, s, 1, 0, at0); pts.push(at0.x, at0.z, at0.tx, at0.tz); }
    { const r = routes[lk.to];       // where the connector first runs beside the lane it joins (3.2 m of its centre, in its direction): a vehicle standing in the lane that far before the mouth is in its way
      for (let q = 0; q < pts.length; q += 4) {
        const nr = nearest(r, pts[q], pts[q + 1]); if (nr.dist > 8) continue;
        routeAt(r, nr.s, lk.d, refLane(r), at0); if (Math.hypot(pts[q] - at0.x, pts[q + 1] - at0.z) < 3.2 && pts[q + 2] * at0.tx + pts[q + 3] * at0.tz > 0.5) { c.merge = Math.min(60, Math.abs(nr.s - lk.s)); break; }
      } }
    for (let k = 0; k < streets; k++) {
      const r = routes[k], b = box[k];
      for (const d of r.ow ? [1] : [1, -1]) {
        if ((k === lk.to && d === lk.d) || (src && k === src[0] && d === src[1])) continue;
        let n = 0, s0 = 1e9, s1 = -1e9, c1 = 0;
        for (let q = 0; q < pts.length; q += 4) {
          const x = pts[q], z = pts[q + 1]; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
          const nr = nearest(r, x, z); if (nr.dist > 8 || nr.s < 0.05 || nr.s > r.len - 0.05) continue;
          routeAt(r, nr.s, d, refLane(r), at0); const lx = at0.x, lz = at0.z, ltx = at0.tx, ltz = at0.tz;
          if (Math.hypot(x - lx, z - lz) > (r.ow ? r.w / r.ln / 2 : r.w / 4) + 1.0 || pts[q + 2] * ltx + pts[q + 3] * ltz > 0.92) continue;
          n++; s0 = Math.min(s0, nr.s); s1 = Math.max(s1, nr.s); c1 = Math.max(c1, (c.enter ?? 0) + (q / 4) * 1.2);
        }
        if (n >= 2) (c.through as { r: number; d: number; s0: number; s1: number; c1: number }[]).push({ r: k, d, s0, s1, c1 });
      }
    }
    // where the vehicle waits before the connector (S0006 36): its nose must be clear of the lanes the connector crosses (two bodies side by side need 2.5 m between the lane centres), else the vehicle that has the way
    // ends up nose to nose with the one that waits for it, and neither can move. On a sharp fork the waiting place lies further back than the mark.
    if (src && (c.through as unknown[]).length) {
      const e = routes[src[0]].exits?.[src[1] > 0 ? 1 : 0].find((q) => q.conn === streets + i);
      if (e) {
        let back = 0;
        for (; back < 14; back += 1) {
          const [nx, nz] = lanePoint(routes[src[0]], e.at - src[1] * (0.6 + back), src[1]); let clear = true;
          for (const t of c.through as { r: number; d: number }[]) { if (t.r === src[0]) continue; const nq = nearest(routes[t.r], nx, nz); if (nq.dist > 6) continue; const [lx, lz] = lanePoint(routes[t.r], nq.s, t.d); if (Math.hypot(lx - nx, lz - nz) < CLEAR) { clear = false; break; } }
          if (clear) break;
        }
        if (back > 0) e.back = back;
      }
    }
  });
  // the crossings of other connectors on a lane (S0006 36): a vehicle that waits before its connector must not stand with its body in a stretch that another connector sweeps (a vehicle that crosses there would
  // touch its nose, and the two would wait for each other for ever). The waiting place moves back in front of the first such stretch.
  const zones = new Map<string, [number, number][]>(), merges = new Map<string, { conn: number; at: number }[]>();
  cs.forEach((c) => { for (const t of c.through ?? []) { const k = `${t.r}:${t.d}`; (zones.get(k) ?? zones.set(k, []).get(k) as [number, number][]).push([t.s0, t.s1]); } });
  for (let k = 0; k < streets; k++) for (const end of [0, 1]) for (const e of (routes[k].exits as [Exit[], Exit[]])[end]) {
    if (!e.car && !e.bus) continue;
    const c = routes[e.conn], lk = c.link as { to: number; d: number; s: number };
    if (c.merge === undefined) continue;
    const mk = `${lk.to}:${lk.d}`;
    (merges.get(mk) ?? merges.set(mk, []).get(mk) as { conn: number; at: number }[]).push({ conn: e.conn, at: lk.s - lk.d * c.merge });
  }
  const CAR = 5, M = 2.0;
  for (let k = 0; k < streets; k++) {
    const a = zones.get(`${k}:-1`), b = zones.get(`${k}:1`), ma = merges.get(`${k}:-1`), mb = merges.get(`${k}:1`);
    if (a || b) routes[k].zones = [a ?? [], b ?? []];
    if (ma || mb) routes[k].merges = [ma ?? [], mb ?? []];
  }
  for (let k = 0; k < streets; k++) for (const end of [0, 1]) {
    const d = end ? 1 : -1, zs = zones.get(`${k}:${d}`); if (!zs) continue;
    for (const e of (routes[k].exits as [Exit[], Exit[]])[end]) {
      let back = e.back ?? 0;
      for (let it = 0; it < 6; it++) {
        const sn = e.at - d * (0.6 + back); let moved = false;
        for (const [z0, z1] of zs) {
          const lo = Math.min(z0, z1) - M, hi = Math.max(z0, z1) + M, a = d > 0 ? sn - CAR : sn, b = d > 0 ? sn : sn + CAR;       // the stretch the waiting body covers (a car; a bus is longer, it just stands further out)
          if (b <= lo || a >= hi) continue;       // clear of the zone (before it, or past it)
          const need = d > 0 ? (e.at - 0.6) - lo : hi - (e.at + 0.6);       // the nose before the zone entry
          if (need > back) { back = need; moved = true; }
        }
        if (!moved) break;
      }
      if (back > (e.back ?? 0) && back <= 16) e.back = Math.ceil(back);
    }
  }
  // the swept paths of the other connectors (S0006 36): the body that waits at the mark (a car of 4.8 m with its mirrors) must not stand within 2.2 m of the path of a connector that leaves another lane or lands in this one
  // (it would touch the vehicle that is on its way across, and the two wait for each other). It waits further back, in front of the first free place.
  const sweep = cs.map((c) => { const out: number[] = []; const [c0, c1] = c.curve as [number, number]; for (let s = c0; s <= c1 + 1; s += 1.5) { routeAt(c, s, 1, 0, at0); out.push(at0.x, at0.z); } return out; });       // the curve itself: before and after it the connector is the street lane
  const railSweep = rails.map((p) => {
    const out: number[] = [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(l / 1.5));
      for (let s = 0; s < n; s++) out.push(p[i] + dx * s / n, p[i + 1] + dz * s / n);
    }
    if (p.length >= 2) out.push(p[p.length - 2], p[p.length - 1]);
    return out;
  });
  for (let k = 0; k < streets; k++) for (const end of [0, 1]) {
    const d = end ? 1 : -1;
    for (const e of (routes[k].exits as [Exit[], Exit[]])[end]) {
      const [mx, mz] = lanePoint(routes[k], e.at, d); const near: number[][] = [], nearRail: number[][] = [];
      cs.forEach((c, j) => { const sj = srcEnd.get(streets + j); if (streets + j === e.conn || (sj && sj[0] === k && sj[1] === d)) return; const w = sweep[j]; for (let q = 0; q < w.length; q += 2) if (Math.hypot(w[q] - mx, w[q + 1] - mz) < 40) { near.push(w); return; } });
      for (const w of railSweep) for (let q = 0; q < w.length; q += 2) if (Math.hypot(w[q] - mx, w[q + 1] - mz) < 30) { nearRail.push(w); break; }
      let back = e.back ?? 0;
      if (near.length) {
        let b0 = back;
        for (; b0 <= 16; b0++) {
          const [ax, az] = lanePoint(routes[k], e.at - d * (0.6 + b0), d), [bx, bz] = lanePoint(routes[k], e.at - d * (0.6 + b0 + 4.8), d), sx = bx - ax, sz = bz - az, l2 = sx * sx + sz * sz || 1; let hit = false;
          for (const w of near) { for (let q = 0; q < w.length && !hit; q += 2) { const t = Math.max(0, Math.min(1, ((w[q] - ax) * sx + (w[q + 1] - az) * sz) / l2)); if (Math.hypot(w[q] - ax - sx * t, w[q + 1] - az - sz * t) < SWEPT) hit = true; } if (hit) break; }
          if (!hit) break;
        }
        if (b0 > back && b0 <= 16) back = b0;
      }
      if (nearRail.length) {
        const r = routes[k], offs = r.ow && r.ln > 1 ? [-refLane(r), refLane(r)] : [refLane(r)];
        const minRailDist = (bVal: number): number => {
          let best = 1e9;
          for (const off of offs) {
            routeAt(r, e.at - d * (0.6 + bVal), d, off, at0); const ax = at0.x, az = at0.z;
            routeAt(r, e.at - d * (0.6 + bVal + 4.8), d, off, at0); const bx = at0.x, bz = at0.z;
            const sx = bx - ax, sz = bz - az, l2 = sx * sx + sz * sz || 1;
            for (const w of nearRail) for (let q = 0; q < w.length; q += 2) { const t = Math.max(0, Math.min(1, ((w[q] - ax) * sx + (w[q + 1] - az) * sz) / l2)); best = Math.min(best, Math.hypot(w[q] - ax - sx * t, w[q + 1] - az - sz * t)); }
          }
          return best;
        };
        if (minRailDist(back) < 2.45) {
          let b1 = back;
          for (; b1 <= 16; b1++) if (minRailDist(b1) >= 2.65) break;
          const stopAt = e.at - d * (0.6 + b1), ms = merges.get(`${k}:${d}`) ?? [];
          const crossesMerge = ms.some((m) => (stopAt - m.at) * d < 2 && (e.at - m.at) * d > -2);
          const room = d > 0 ? e.at - (0.6 + b1 + 4.8) : routes[k].len - (e.at + 0.6 + b1 + 4.8);
          if (b1 > back && b1 <= 16 && room >= 4 && !crossesMerge) back = b1;
        }
      }
      if (back > (e.back ?? 0)) e.back = back;
    }
  }
  if (railSweep.length) {
    const railBoxes = railSweep.map((w) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < w.length; i += 2) { a = Math.min(a, w[i]); c = Math.max(c, w[i]); b = Math.min(b, w[i + 1]); d = Math.max(d, w[i + 1]); } return [a - 8, b - 8, c + 8, d + 8]; });
    for (let k = 0; k < routes.length; k++) {
      const r = routes[k];
      let rx0 = 1e9, rz0 = 1e9, rx1 = -1e9, rz1 = -1e9;
      for (let i = 0; i < r.p.length; i += 2) { rx0 = Math.min(rx0, r.p[i]); rx1 = Math.max(rx1, r.p[i]); rz0 = Math.min(rz0, r.p[i + 1]); rz1 = Math.max(rz1, r.p[i + 1]); }
      const nearW = railSweep.filter((_, ri) => { const rb = railBoxes[ri]; return rx1 >= rb[0] && rx0 <= rb[2] && rz1 >= rb[1] && rz0 <= rb[3]; });
      if (!nearW.length) continue;
      const offs = r.link ? [0] : r.ow && r.ln > 1 ? [-refLane(r), refLane(r)] : [refLane(r)];
      const rzs: [number, number][][] = [[], []];
      for (const d of r.link || r.ow ? [1] : [-1, 1]) {
        const list: [number, number][] = [];
        let start = -1, last = -1;
        for (let s = 0; s <= r.len + 0.5; s += 1.5) {
          const ss = Math.min(s, r.len); let hit = false;
          for (const off of offs) {
            routeAt(r, ss, d, off, at0);
            for (const w of nearW) for (let q = 0; q < w.length && !hit; q += 2) if (Math.hypot(w[q] - at0.x, w[q + 1] - at0.z) < 2.65) hit = true;
            if (hit) break;
          }
          if (hit) { if (start < 0) start = ss; last = ss; }
          else if (start >= 0) { if (last - start <= 18) list.push([start, last]); start = -1; }
        }
        if (start >= 0 && last - start <= 18) list.push([start, last]);
        if (list.length) rzs[d > 0 ? 1 : 0] = list;
      }
      if (rzs[0].length || rzs[1].length) r.railZones = rzs;
    }
  }
}
