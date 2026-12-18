// Parking bays of a plot's road plan (S0007 05), plain data, no Three.js. Parked cars stand only in these bays, and no bay reaches onto a running lane (any
// carriageway, car park aisles included), a track bed, a zebra, a junction, a house or another bay.
//  - Lot bays: stalls (BAY_W x BAY_L) on both sides of the carriageways that run through a car park (OSM `amenity=parking` with parking=surface or none) and of
//    the OSM parking aisles; a car park without a way through it gets rows of stalls along its long axis (row, aisle, two rows back to back, aisle ...).
//  - Kerb bays: in the street-side car parks OSM draws beside a street (parking=street_side, lane, on_kerb, half_on_kerb), just outside the carriageway:
//    stalls across the street where the strip is deep enough, else parallel bays in the travel direction of the near side.
//  - Car parks with life: an access (a carriageway that ends in the car park, the other end at a junction with a street) gives in and out hubs; a few lot
//    bays near the hubs are life bays, with the path a car drives into the bay (nose first) and the path it backs out and drives to the out hub. Static
//    bays that a life path would touch are left out. The traffic simulation (js/core/road-traffic.ts) drives these paths.
// Frame: metres, x east, z south. A bay's `rot` is the heading of the car in it (x = sin rot, z = cos rot), as the parked cars of the near ring.
// Deterministic: no random numbers (a hash of the position flips some cars).
import { boxRing, pointInRing, pointLine, ringBox } from './geometry2d.js';
import type { Line, Ring } from './geometry2d.js';
import type { RoadPlan } from './road-plan.js';
import { ZEBRA_DEPTH } from './road-plan.js';
import { rectsOverlap } from './boxes.js';
import type { OsmExtract } from '../types.js';

export const BAY_W = 2.5, BAY_L = 5.0;         // m: a stall across the aisle (width along the aisle, depth)
export const PAR_W = 2.2, PAR_L = 5.8;         // m: a parallel kerb bay
export const AISLE_GAP = 0.25;                 // m: a stall starts this far from the edge of the carriageway it lies along
export const LANE_GAP = 0.2, BED_GAP = 0.2, ZEBRA_GAP = 0.3, HOUSE_GAP = 0.2, BAY_TOUCH = 0.01;      // (stalls side by side share their line)
export const BED_HALF = 1.6;                   // m: half width of a track bed (road-plan.ts)
export const JUNCTION_PAD = 4;                 // m: no bay within the widest arm's half width plus this of a junction node (the corner fills)
export const LIFE_R = 26;                      // m: life bays lie at most this far from an in hub
export const LIFE_R_FAR = 45;                  // m: the same in a big car park the caller names (S0008 07: Galeria, entered at the corner of its aisle grid)
export const LIFE_N = 4;                       // life bays per car park at most
export const LIFE_CLEAR = 1.25;                // m: a life path keeps every other bay this far from its line (a car is under 1 m half wide)

export interface Bay { x: number; z: number; rot: number; w: number; l: number; kind: 'lot' | 'kerb'; into?: number; way?: number; at?: number; side?: 1 | -1; life?: boolean }
// w across the car, l along it; a stall along a carriageway: into: the heading from it into the stall, way: the carriageway, at: arc of the stall's middle on it, side: + left of its direction
/** Where cars come into a car park (in) or leave it (out): the end of the lane on the access carriageway `cw` (`end` 0: its start, 1: its end), the travel direction there. */
export interface Hub { cw: number; end: 0 | 1; x: number; z: number; tx: number; tz: number; off: number }
/** A life bay: `park` from the in hub to the stall mouth (the car then drives into the stall), `unpark` from the stall backwards out into the lot up to `cusp` (arc), then forward to the out hub. */
export interface LifeBay { bay: number; hubIn: number; hubOut: number; park: Line; unpark: Line; cusp: number; mouth: [number, number]; end: [number, number] }
export interface CarPark { hubsIn: Hub[]; hubsOut: Hub[]; life: LifeBay[] }
export interface ParkingPlan { bays: Bay[]; carParks: CarPark[] }
export interface ParkingOptions { free?: (ring: Ring, x: number, z: number) => boolean; far?: Ring[] }      // the caller's veto (construction site, landmark models that draw their own cars, plazas); far: car parks whose life bays may lie LIFE_R_FAR from the in hub

const LOT = new Set(['surface', '']), KERB = new Set(['street_side', 'lane', 'on_kerb', 'half_on_kerb']);
const hash = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
const cumOf = (p: Line): number[] => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return c; };
/** Point, unit tangent at arc s of a polyline. */
function at(p: Line, cum: number[], s: number): [number, number, number, number] {
  const n = cum.length; let k = 1; while (k < n - 1 && cum[k] < s) k++;
  const x0 = p[2 * k - 2], z0 = p[2 * k - 1], x1 = p[2 * k], z1 = p[2 * k + 1], l = cum[k] - cum[k - 1] || 1e-9, f = Math.max(0, Math.min(1, (s - cum[k - 1]) / l));
  return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, (x1 - x0) / l, (z1 - z0) / l];
}
/** Arc of the point of a polyline nearest to (x, z). */
function project(p: Line, cum: number[], x: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - ax - dx * u, z - az - dz * u); if (d < best.d) best = { s: cum[i / 2] + u * Math.sqrt(l2), d };
  }
  return best;
}
const rectOf = (b: Bay) => ({ x: b.x, z: b.z, ux: Math.sin(b.rot), uz: Math.cos(b.rot), a: b.l / 2, b: b.w / 2 });
const ringOf = (b: Bay): Ring => boxRing(b.x, b.z, b.w / 2, b.l / 2, b.rot);
/** Points of the bay's rectangle every 0.4 m, its edges included. */
function samplesOf(b: Bay): number[] {
  const out: number[] = [], hx = Math.sin(b.rot), hz = Math.cos(b.rot), nu = Math.max(1, Math.ceil(b.l / 0.4)), nv = Math.max(1, Math.ceil(b.w / 0.4));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = -b.l / 2 + b.l * i / nu, v = -b.w / 2 + b.w * j / nv; out.push(b.x + hx * u + hz * v, b.z + hz * u - hx * v); }
  return out;
}

export function planParking(osm: OsmExtract, plan: RoadPlan, opts: ParkingOptions = {}): ParkingPlan {
  const cws = plan.carriageways.map((c) => ({ c, cum: cumOf(c.p), box: ringBox(c.p) }));
  const rails = (osm.rails ?? []).map((r) => ({ p: r.p, box: ringBox(r.p) }));
  const houses = osm.buildings.map((b) => ({ r: b.p, box: ringBox(b.p) }));
  const zebras = plan.crossings.filter((c) => c.kind === 'zebra').map((c) => ({ x: c.x, z: c.z, r: { x: c.x, z: c.z, ux: Math.sin(c.rot), uz: Math.cos(c.rot), a: ZEBRA_DEPTH / 2 + ZEBRA_GAP, b: c.w / 2 + ZEBRA_GAP } }));
  // (a zebra's `rot` turns its depth along the street: ZEBRA_DEPTH runs along (sin rot, cos rot), the width across; both inflated, the test is symmetric enough)
  const nodes = plan.junctions.map((j) => ({ x: j.x, z: j.z, r: Math.max(...j.arms.map((a) => a.w / 2)) + JUNCTION_PAD }));
  const bays: Bay[] = [];
  const near = (box: number[], x: number, z: number, m: number): boolean => x > box[0] - m && x < box[2] + m && z > box[1] - m && z < box[3] + m;
  /** Is the bay clear of every running lane, track bed, zebra, junction, house and bay so far, and does the caller allow it? */
  const fits = (b: Bay): boolean => {
    const pts = samplesOf(b), R = Math.hypot(b.w, b.l) / 2;
    for (const q of cws) if (near(q.box, b.x, b.z, q.c.w / 2 + R + 1)) for (let i = 0; i < pts.length; i += 2) if (pointLine(pts[i], pts[i + 1], q.c.p) < q.c.w / 2 + LANE_GAP) return false;
    for (const r of rails) if (near(r.box, b.x, b.z, BED_HALF + R + 1)) for (let i = 0; i < pts.length; i += 2) if (pointLine(pts[i], pts[i + 1], r.p) < BED_HALF + BED_GAP) return false;
    for (const n of nodes) if (Math.hypot(n.x - b.x, n.z - b.z) < n.r + R) for (let i = 0; i < pts.length; i += 2) if (Math.hypot(pts[i] - n.x, pts[i + 1] - n.z) < n.r) return false;
    const me = rectOf(b);
    for (const zb of zebras) if (Math.hypot(zb.x - b.x, zb.z - b.z) < 12 && rectsOverlap(me, zb.r)) return false;
    for (const h of houses) if (near(h.box, b.x, b.z, R + HOUSE_GAP)) { for (let i = 0; i < pts.length; i += 2) if (pointInRing(h.r, pts[i], pts[i + 1])) return false; if (pointLineRing(h.r, b.x, b.z) < Math.min(b.w, b.l) / 2 + HOUSE_GAP && pointInRing(h.r, b.x, b.z)) return false; }
    for (const o of bays) if (Math.abs(o.x - b.x) < 7 && Math.abs(o.z - b.z) < 7 && rectsOverlap(me, rectOf(o), BAY_TOUCH)) return false;
    return !opts.free || opts.free(ringOf(b), b.x, b.z);
  };
  const put = (b: Bay): boolean => { if (!fits(b)) return false; bays.push(b); return true; };
  const inOrNear = (ring: Ring, x: number, z: number, m: number): boolean => pointInRing(ring, x, z) || pointLineRing(ring, x, z) < m;
  const cornersIn = (ring: Ring, b: Bay, m: number): boolean => { const r = ringOf(b); for (let i = 0; i < r.length; i += 2) if (!inOrNear(ring, r[i], r[i + 1], m)) return false; return true; };
  /** Stalls across carriageway q on both sides between arcs a and b; `keep` decides about each stall. */
  const alongWay = (q: typeof cws[number], a: number, b: number, kind: Bay['kind'], keep: (bay: Bay) => boolean): void => {
    for (const side of [1, -1]) for (let s = a + BAY_W / 2; s <= b - BAY_W / 2; s += BAY_W) {
      const [x, z, tx, tz] = at(q.c.p, q.cum, s), nx = -tz * side, nz = tx * side, d = q.c.w / 2 + AISLE_GAP + LANE_GAP + BAY_L / 2;
      const flip = hash(x * 1.3 + side, z * 0.7) < 0.25 ? Math.PI : 0;
      const bay: Bay = { x: x + nx * d, z: z + nz * d, rot: Math.atan2(nx, nz) + flip, w: BAY_W, l: BAY_L, kind, into: Math.atan2(nx, nz), way: q.c.id, at: s, side: side as 1 | -1 };
      if (keep(bay)) put(bay);
    }
  };

  // ── lot bays ──
  const lots = (osm.parking ?? []).map((g, i) => ({ g, i })).filter(({ g }) => LOT.has(g.pk ?? '') && g.p.length >= 6);
  const aisleIn = new Set<number>();
  for (const { g } of lots) {
    const box = ringBox(g.p);
    // the carriageways through the car park: the stretches of their centre lines inside it, stalls along them
    let any = false;
    for (const q of cws) {
      if (!near(box, q.box[0], q.box[1], 0) && !(q.box[0] < box[2] && q.box[2] > box[0] && q.box[1] < box[3] && q.box[3] > box[1])) continue;
      const L = q.cum[q.cum.length - 1]; let s0 = -1;
      for (let s = 0; s <= L + 0.5; s += 0.5) {
        const [x, z] = at(q.c.p, q.cum, Math.min(s, L)), inside = s <= L && pointInRing(g.p, x, z);
        if (inside && s0 < 0) s0 = s;
        if ((!inside || s > L) && s0 >= 0) { if (s - s0 >= 6) { any = true; if (q.c.k === 'lane') aisleIn.add(q.c.id); alongWay(q, s0 - 3, s, 'lot', (b) => pointInRing(g.p, b.x, b.z) && cornersIn(g.p, b, 0.6)); } s0 = -1; }
      }
    }
    if (!any) rows(g.p);
  }
  // OSM parking aisles outside any drawn car park (a car park mapped by its aisles only)
  for (const q of cws) {
    if (q.c.k !== 'lane' || aisleIn.has(q.c.id) || !q.c.roads.some((r) => osm.roads[r].tg?.service === 'parking_aisle')) continue;
    alongWay(q, 1, q.cum[q.cum.length - 1] - 1, 'lot', () => true);
  }
  /** A car park with no way through it: rows of stalls along its long axis. */
  function rows(ring: Ring): void {
    const n = ring.length / 2; let cx = 0, cz = 0, sxx = 0, szz = 0, sxz = 0;
    for (let i = 0; i < n; i++) { cx += ring[2 * i]; cz += ring[2 * i + 1]; } cx /= n; cz /= n;
    for (let i = 0; i < n; i++) { const dx = ring[2 * i] - cx, dz = ring[2 * i + 1] - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
    const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let i = 0; i < n; i++) { const dx = ring[2 * i] - cx, dz = ring[2 * i + 1] - cz, u = dx * ux + dz * uz, v = dx * vx + dz * vz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const inside = (b: Bay): boolean => cornersIn(ring, b, 0.15) && pointInRing(ring, b.x, b.z);
    if (v1 - v0 < BAY_L + 0.4) {         // a narrow car park: parallel bays along it
      for (let u = u0 + PAR_L / 2 + 0.2; u <= u1 - PAR_L / 2; u += PAR_L + 0.4) { const v = (v0 + v1) / 2, x = cx + ux * u + vx * v, z = cz + uz * u + vz * v; const b: Bay = { x, z, rot: Math.atan2(ux, uz) + (hash(x, z) < 0.5 ? 0 : Math.PI), w: PAR_W, l: PAR_L, kind: 'lot' }; if (inside(b)) put(b); }
      return;
    }
    // row, aisle, two rows back to back, aisle, ...: the heading points away from the aisle the row opens onto
    const lines: [number, number][] = []; let v = v0 + 0.3, k = 0;
    while (v + BAY_L <= v1 - 0.3) { const toAisle = k % 2 === 0 ? 1 : -1; lines.push([v + BAY_L / 2, -toAisle]); v += BAY_L; if (k % 2 === 0) v += 6; k++; }
    for (const [vc, dir] of lines) for (let u = u0 + BAY_W / 2 + 0.3; u <= u1 - BAY_W / 2; u += BAY_W) {
      const x = cx + ux * u + vx * vc, z = cz + uz * u + vz * vc, flip = hash(x * 1.3, z * 0.7) < 0.25 ? -1 : 1;
      const b: Bay = { x, z, rot: Math.atan2(vx * dir * flip, vz * dir * flip), w: BAY_W, l: BAY_L, kind: 'lot', into: Math.atan2(vx * dir, vz * dir) }; if (inside(b)) put(b);
    }
  }

  // ── kerb bays: beside the street the strip lies along ──
  for (const g of osm.parking ?? []) {
    if (!KERB.has(g.pk ?? '') || g.p.length < 6) continue;
    const n = g.p.length / 2; let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += g.p[2 * i]; cz += g.p[2 * i + 1]; } cx /= n; cz /= n;
    // the street the strip lies along: near it and running the same way as the strip's long side
    let lx = 0, lz = 0, ll = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = g.p[2 * j] - g.p[2 * i], dz = g.p[2 * j + 1] - g.p[2 * i + 1], l = Math.hypot(dx, dz); if (l > ll) { ll = l; lx = dx / l; lz = dz / l; } }
    let best: { q: typeof cws[number]; s: number; score: number } | null = null;
    for (const q of cws) {
      if (q.c.k === 'lane' && q.c.w < 4) continue;
      const pr = project(q.c.p, q.cum, cx, cz); if (pr.d > 25) continue;
      const [, , tx, tz] = at(q.c.p, q.cum, pr.s), score = pr.d - q.c.w / 2 + 12 * (1 - Math.abs(tx * lx + tz * lz));
      if (!best || score < best.score) best = { q, s: pr.s, score };
    }
    if (!best) continue;
    const q = best.q, [px, pz, tx, tz] = at(q.c.p, q.cum, best.s), side = (cx - px) * -tz + (cz - pz) * tx >= 0 ? 1 : -1;
    let sa = Infinity, sb = -Infinity;
    for (let i = 0; i < n; i++) { const pr = project(q.c.p, q.cum, g.p[2 * i], g.p[2 * i + 1]); sa = Math.min(sa, pr.s); sb = Math.max(sb, pr.s); }
    // the strip across the street at arc s: from its near edge (not over the carriageway) to its far edge, along the normal on its side
    const span = (s: number): [number, number] | null => {
      const [x, z, ttx, ttz] = at(q.c.p, q.cum, s), nx = -ttz * side, nz = ttx * side; let t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = g.p[2 * i] - x, az = g.p[2 * i + 1] - z, bx = g.p[2 * j] - x, bz = g.p[2 * j + 1] - z;
        const ca = ax * ttx + az * ttz, cb = bx * ttx + bz * ttz;       // along the street: the edge crosses the normal line through (x, z)
        if ((ca > 0) === (cb > 0)) continue;
        const f = ca / (ca - cb), t = (ax + (bx - ax) * f) * nx + (az + (bz - az) * f) * nz; t0 = Math.min(t0, t); t1 = Math.max(t1, t);
      }
      if (t1 < 0) return null;
      return [Math.max(q.c.w / 2 + LANE_GAP + 0.05, t0 + 0.15), t1];
    };
    const depths: number[] = []; for (let s = sa; s <= sb; s += 1) { const sp = span(s); if (sp) depths.push(sp[1] - sp[0]); }
    if (!depths.length) continue;
    depths.sort((u, v) => u - v);
    const typical = depths[depths.length >> 1];
    if (typical < PAR_W - 0.6) continue;
    // stalls across the street where the strip is deep enough; parallel bays where it is shallow or the stalls would reach a footway or a house
    const lay = (across: boolean): [number, number] => {
      const bw = across ? BAY_W : PAR_L, bl = across ? BAY_L : PAR_W, pitch = across ? BAY_W : PAR_L + 0.4; let slots = 0, got = 0;
      for (let s = sa + bw / 2; s <= sb - bw / 2; s += pitch) {
        const sp = span(s); if (!sp || sp[1] - sp[0] < bl - 1) continue;          // (the bay may reach up to a metre over the pavement beyond the strip)
        const [x, z, ttx, ttz] = at(q.c.p, q.cum, s), nx = -ttz * side, nz = ttx * side, d = sp[0] + bl / 2;
        const bx = x + nx * d, bz = z + nz * d;
        const rot = across ? Math.atan2(nx, nz) + (hash(bx, bz) < 0.3 ? Math.PI : 0) : Math.atan2(ttx * side, ttz * side) + (q.c.oneway && hash(bx, bz) < 0.5 ? Math.PI : 0);
        if (!inOrNear(g.p, bx, bz, 0.6)) continue;
        slots++; if (put({ x: bx, z: bz, rot, w: across ? BAY_W : PAR_W, l: across ? BAY_L : PAR_L, kind: 'kerb' })) got++;
      }
      return [got, slots];
    };
    const before = bays.length;
    if (typical >= BAY_L - 0.6) { const [got, slots] = lay(true); if (got >= 0.4 * slots) continue; bays.length = before; }
    lay(false);
  }
  return planLife(plan, cws, bays, rails, houses, opts.far ?? []);
}

/** Distance from (x, z) to the outline of a ring. */
function pointLineRing(r: Ring, x: number, z: number): number { return pointLine(x, z, [...r, r[0], r[1]]); }

// ── car parks with life ──
/** A cubic Bezier from (x0, z0) heading t0 to (x3, z3) heading t3, sampled every half metre (the first point left out). */
function bez(out: number[], x0: number, z0: number, t0: [number, number], x3: number, z3: number, t3: [number, number], k = 0.38): void {
  const ch = Math.hypot(x3 - x0, z3 - z0); if (ch < 0.05) return;
  const kk = ch * k, ax = x0 + t0[0] * kk, az = z0 + t0[1] * kk, bx = x3 - t3[0] * kk, bz = z3 - t3[1] * kk, N = Math.max(2, Math.ceil(ch / 0.5));
  for (let i = 1; i <= N; i++) { const u = i / N, w = 1 - u; out.push(w * w * w * x0 + 3 * w * w * u * ax + 3 * w * u * u * bx + u * u * u * x3, w * w * w * z0 + 3 * w * w * u * az + 3 * w * u * u * bz + u * u * u * z3); }
}
/** The tightest radius along a line and the total heading change (a loop turns far more than the line's own end-to-end turn). */
function curveOf(p: Line): { r: number; turn: number } {
  let r = Infinity, turn = 0;
  for (let i = 2; i + 2 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    const t = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); turn += t;
    if (t > 1e-3) r = Math.min(r, (la + lb) / 2 / t);
  }
  return { r, turn };
}
export const LIFE_RADIUS = 3.4;      // m: no life path turns tighter than this
export const FAR_IN = 1.3;       // m: a car in an aisle drives on its far line, this far in from the far edge (its body clear of the stalls there)
export const BACK_E = 0.25;      // m: backing out, the car centre goes this far out of the stall mouth before it turns
export const LIFE_LEADS = [3, 6, 9, 12];      // m: life paths join an aisle this far from where it meets the access (the first that gives gentle curves)
function planLife(plan: RoadPlan, cws: { c: RoadPlan['carriageways'][number]; cum: number[]; box: number[] }[], bays: Bay[], rails: { p: Line; box: number[] }[], houses: { r: Ring; box: number[] }[], far: Ring[] = []): ParkingPlan {
  // the hubs: the lane ends of every carriageway that ends in a car park (a street, or an access way whose other end meets a street at a junction)
  const marked = (ci: number): boolean => plan.carriageways[ci].k === 'main' || plan.carriageways[ci].k === 'street';
  const hubs: { h: Hub; dir: 'in' | 'out' }[] = [];
  for (const q of cws) {
    const c = q.c; if (c.closed) continue;
    for (const end of [0, 1] as const) {
      if (c.ends[end] !== 'parking') continue;
      if (c.k === 'lane') {
        if (c.ends[1 - end] !== 'junction') continue;
        const L = q.cum[q.cum.length - 1], s = end ? 0 : L, [ox, oz] = at(c.p, q.cum, s);
        const j = plan.junctions.find((jj) => Math.hypot(jj.x - ox, jj.z - oz) < 1.5 && jj.arms.some((a) => marked(a.cw)));
        if (!j) continue;
      }
      const L = q.cum[q.cum.length - 1], [ex, ez, tx, tz] = at(c.p, q.cum, end ? L : 0), part = end ? c.parts[c.parts.length - 1] : c.parts[0];
      const gen = part.lanes.filter((l) => l.kind === 'general' && l.dir !== 0);
      const arrive = gen.filter((l) => l.dir === (end ? 1 : -1)), leave = gen.filter((l) => l.dir === (end ? -1 : 1));
      const right = (ls: typeof gen, d: number): number | null => (ls.length ? (d > 0 ? Math.max(...ls.map((l) => l.off)) : Math.min(...ls.map((l) => l.off))) : null);
      const offIn = right(arrive, end ? 1 : -1), offOut = right(leave, end ? -1 : 1), sg = end ? 1 : -1;
      if (offIn !== null) hubs.push({ dir: 'in', h: { cw: c.id, end, x: ex - tz * offIn, z: ez + tx * offIn, tx: tx * sg, tz: tz * sg, off: offIn } });
      if (offOut !== null) hubs.push({ dir: 'out', h: { cw: c.id, end, x: ex - tz * offOut, z: ez + tx * offOut, tx: -tx * sg, tz: -tz * sg, off: offOut } });
    }
  }
  // car parks: hubs within 30 m of each other
  const uf = hubs.map((_, i) => i), find = (i: number): number => { while (uf[i] !== i) i = uf[i] = uf[uf[i]]; return i; };
  for (let i = 0; i < hubs.length; i++) for (let j = i + 1; j < hubs.length; j++) if (Math.hypot(hubs[i].h.x - hubs[j].h.x, hubs[i].h.z - hubs[j].h.z) < 30) uf[find(i)] = find(j);
  const groups = new Map<number, number[]>(); hubs.forEach((_, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), i]); });
  const carParks: CarPark[] = [], dropped = new Set<number>(), rect = (b: Bay) => ({ x: b.x, z: b.z, ux: Math.sin(b.rot), uz: Math.cos(b.rot), a: b.l / 2, b: b.w / 2 });
  const lifeOf = new Map<number, number>();       // life bay -> car park
  const nearOther = (x: number, z: number, own: number, gap: number): number[] => {
    const out: number[] = [];
    bays.forEach((b, i) => { if (i === own || Math.abs(b.x - x) > 6 || Math.abs(b.z - z) > 6) return; const r = rect(b), dx = x - r.x, dz = z - r.z, u = Math.abs(dx * r.ux + dz * r.uz) - r.a, v = Math.abs(-dx * r.uz + dz * r.ux) - r.b; if (Math.hypot(Math.max(0, u), Math.max(0, v)) < gap) out.push(i); });
    return out;
  };
  for (const list of groups.values()) {
    const ins = list.filter((i) => hubs[i].dir === 'in').map((i) => hubs[i].h), outs = list.filter((i) => hubs[i].dir === 'out').map((i) => hubs[i].h);
    if (!ins.length || !outs.length) continue;
    const cp: CarPark = { hubsIn: ins, hubsOut: outs, life: [] };
    // the aisles out of each in hub: a lot carriageway (other than the access) that starts or passes within 4 m of the access's end, either way along it from there
    type Way = { q: typeof cws[number]; s0: number; dir: 1 | -1; hi: number };
    const ways: Way[] = [];
    ins.forEach((H, hi) => {
      const a = cws.find((q) => q.c.id === H.cw) as typeof cws[number], [px, pz] = at(a.c.p, a.cum, H.end ? a.cum[a.cum.length - 1] : 0);
      for (const q of cws) {
        if (q.c.id === H.cw || q.c.k !== 'lane' || q.c.closed) continue;
        const pr = project(q.c.p, q.cum, px, pz), L = q.cum[q.cum.length - 1]; if (pr.d > 4) continue;
        for (const dir of [1, -1] as const) if ((dir > 0 ? L - pr.s : pr.s) > 8) ways.push({ q, s0: pr.s, dir, hi });
      }
    });
    const reach = ins.some((H) => far.some((r) => pointInRing(r, H.x, H.z) || pointLineRing(r, H.x, H.z) < 6)) ? LIFE_R_FAR : LIFE_R;
    const cand = bays.map((b, i) => ({ b, i })).filter(({ b, i }) => b.kind === 'lot' && b.way !== undefined && !lifeOf.has(i) && !dropped.has(i))
      .flatMap(({ b, i }) => ways.filter((w) => w.q.c.id === b.way && (b.at as number - w.s0) * w.dir > LIFE_LEADS[0] + 2 && Math.abs(b.at as number - w.s0) < reach).map((w) => ({ b, i, w, d: Math.abs(b.at as number - w.s0) })))
      .sort((a, b) => a.d - b.d || a.i - b.i);
    for (const { b, i, w } of cand) {
      if (cp.life.length >= LIFE_N || lifeOf.has(i)) continue;
      const H = ins[w.hi], q = w.q, L = q.cum[q.cum.length - 1], half = q.c.w / 2, sd = b.side as number, dir = w.dir;
      const hx = Math.sin(b.into as number), hz = Math.cos(b.into as number), mx = b.x - hx * b.l / 2, mz = b.z - hz * b.l / 2;
      const far = -(half - FAR_IN), R = half + AISLE_GAP + LANE_GAP - far, R2 = R - BACK_E;       // the far line (lateral, + towards the bay), the radius in and backing out
      if (R < LIFE_RADIUS || R2 < LIFE_RADIUS) continue;
      const line = (sa: number, sb: number, off: number, out: number[]): void => {      // along the aisle from arc sa to sb at lateral off (+ towards the bay's side), every 0.5 m
        const n = Math.max(1, Math.ceil(Math.abs(sb - sa) / 0.5));
        for (let k = 0; k <= n; k++) { const ss = Math.max(0, Math.min(L, sa + (sb - sa) * k / n)), [x, z, tx, tz] = at(q.c.p, q.cum, ss); out.push(x - tz * sd * off, z + tx * sd * off); }
      };
      let best: { life: LifeBay; hit: number[] } | null = null;
      for (const lead of LIFE_LEADS) {
      if (best) break;
      const sStart = w.s0 + dir * lead, sTurn = (b.at as number) - dir * R, sCusp = (b.at as number) + dir * R2;
      if ((sTurn - sStart) * dir < 1 || sCusp < 0 || sCusp > L) continue;
      const [ax, az, atx, atz] = at(q.c.p, q.cum, sStart), tdx = atx * dir, tdz = atz * dir, fx = ax - atz * sd * far, fz = az + atx * sd * far;
      const arc = (out: number[], x: number, z: number, ex: number, ez: number, nx: number, nz: number, r: number): void => {      // a quarter circle from (x, z) heading e, turning towards n
        const n = Math.ceil(r * Math.PI / 2 / 0.4); for (let k = 1; k <= n; k++) { const th = k / n * Math.PI / 2; out.push(x + ex * r * Math.sin(th) + nx * r * (1 - Math.cos(th)), z + ez * r * Math.sin(th) + nz * r * (1 - Math.cos(th))); }
      };
      // in: from the hub onto the far line of the aisle, along it, a quarter turn into the stall mouth
      const park = [H.x, H.z]; bez(park, H.x, H.z, [H.tx, H.tz], fx, fz, [tdx, tdz]);
      const run: number[] = []; line(sStart, sTurn, far, run); park.push(...run.slice(2));
      { const [, , tx, tz] = at(q.c.p, q.cum, sTurn); arc(park, park[park.length - 2], park[park.length - 1], tx * dir, tz * dir, -tz * sd, tx * sd, R); }
      park.push(mx, mz);
      // out: straight back out of the stall, a quarter turn backwards onto the far line (the rear away from the hub), forward along it and out to the out hub
      const un = [b.x, b.z]; for (let u = 0.5; u < b.l / 2 + BACK_E; u += 0.5) un.push(b.x - hx * u, b.z - hz * u);
      const rx = b.x - hx * (b.l / 2 + BACK_E), rz = b.z - hz * (b.l / 2 + BACK_E); un.push(rx, rz);
      { const [, , tx, tz] = at(q.c.p, q.cum, b.at as number); arc(un, rx, rz, -hx, -hz, tx * dir, tz * dir, R2); }
      const cusp = cumOf(un)[un.length / 2 - 1];
      outs.forEach((O, oi) => {
        const back: number[] = []; line(sCusp, sStart, far, back);
        const unpark = [...un, ...back.slice(2)]; bez(unpark, fx, fz, [-tdx, -tdz], O.x, O.z, [O.tx, O.tz]);
        const c1 = curveOf(park), c2 = curveOf(unpark.slice(un.length));
        if (c1.r < LIFE_RADIUS * 0.95 || c2.r < LIFE_RADIUS * 0.95 || c1.turn > Math.PI * 1.2 || c2.turn > Math.PI * 1.2) return;
        // clear of houses, track beds, the streets (but near the hubs) and the other life bays; the static bays it touches are given up (at most 3)
        const hit = new Set<number>(); let bad = false;
        for (const [pp, from] of [[park, H], [unpark, O]] as const) for (let k = 0; k < pp.length && !bad; k += 2) {
          const x = pp[k], z = pp[k + 1];
          if (houses.some((h) => near4(h.box, x, z, 1.2) && (pointInRing(h.r, x, z) || pointLine(x, z, [...h.r, h.r[0], h.r[1]]) < 1.1))) bad = true;
          else if (rails.some((r) => near4(r.box, x, z, 3) && pointLine(x, z, r.p) < BED_HALF + 1.1)) bad = true;
          else if (Math.hypot(x - from.x, z - from.z) > 6 && Math.hypot(x - H.x, z - H.z) > 6 && cws.some((o) => o.c.k !== 'lane' && o.c.id !== from.cw && o.c.id !== H.cw && near4(o.box, x, z, o.c.w / 2 + 1) && pointLine(x, z, o.c.p) < o.c.w / 2 + 0.9)) bad = true;
          else for (const o of nearOther(x, z, i, LIFE_CLEAR)) { if (lifeOf.has(o)) { bad = true; break; } hit.add(o); }
        }
        if (bad || hit.size > 3 || best) return;
        best = { life: { bay: i, hubIn: w.hi, hubOut: oi, park, unpark, cusp, mouth: [mx, mz], end: [b.x, b.z] }, hit: [...hit] };
      });
      }
      if (!best) continue;
      const found = best as { life: LifeBay; hit: number[] }, mine = rect(b);
      // the paths of the life bays found so far may not run through this one
      if (cp.life.some((l) => [l.park, l.unpark].some((pp) => { for (let k = 0; k < pp.length; k += 2) { const dx = pp[k] - mine.x, dz = pp[k + 1] - mine.z, u = Math.abs(dx * mine.ux + dz * mine.uz) - mine.a, v = Math.abs(-dx * mine.uz + dz * mine.ux) - mine.b; if (Math.hypot(Math.max(0, u), Math.max(0, v)) < LIFE_CLEAR) return true; } return false; }))) continue;
      // a life bay keeps the stalls beside it empty (the nose swings while it backs out) and is never next to another life bay
      const side = nearOther(b.x, b.z, i, BAY_L).filter((o) => rectGap(rect(bays[o]), mine) < 0.6);
      if (side.some((o) => lifeOf.has(o)) || [...lifeOf.keys()].some((o) => rectGap(rect(bays[o]), mine) < BAY_W + 0.6)) continue;
      cp.life.push(found.life); lifeOf.set(i, carParks.length); for (const h of [...found.hit, ...side]) dropped.add(h);
      b.life = true; b.rot = b.into as number;
    }
    if (cp.life.length) carParks.push(cp);
  }
  // the static bays under a life path are given up; indices of the life bays follow
  const keep = bays.map((_, i) => !dropped.has(i) || lifeOf.has(i)), index: number[] = []; let k = 0;
  for (let i = 0; i < bays.length; i++) index.push(keep[i] ? k++ : -1);
  for (const cp of carParks) for (const l of cp.life) l.bay = index[l.bay];
  return { bays: bays.filter((_, i) => keep[i]), carParks };
}
/** Gap between two boxes (0 when they touch or overlap), sampled on the corners and edge middles of each against the other. */
function rectGap(p: { x: number; z: number; ux: number; uz: number; a: number; b: number }, q: typeof p): number {
  const d = (r: typeof p, x: number, z: number): number => { const dx = x - r.x, dz = z - r.z, u = Math.abs(dx * r.ux + dz * r.uz) - r.a, v = Math.abs(-dx * r.uz + dz * r.ux) - r.b; return Math.hypot(Math.max(0, u), Math.max(0, v)); };
  let g = Infinity;
  for (const [r, o] of [[p, q], [q, p]]) for (const [fu, fv] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) g = Math.min(g, d(o, r.x + r.ux * r.a * fu - r.uz * r.b * fv, r.z + r.uz * r.a * fu + r.ux * r.b * fv));
  return g;
}
const near4 = (box: number[], x: number, z: number, m: number): boolean => x > box[0] - m && x < box[2] + m && z > box[1] - m && z < box[3] + m;
