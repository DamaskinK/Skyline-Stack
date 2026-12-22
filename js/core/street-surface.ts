// What of the streets is drawn, as plain data (S0029): one list of ground surfaces for the near ring (js/near-ring.ts, js/trams.ts, js/street-detail.ts) and for the baked
// city tiles (scripts/corridor-bake.mjs), taken from the finished plan of a near ring. It is the last step of `planNearRing`; nothing is placed or routed from it.
//  - The asphalt is one shape: carriageways, junction fills, car parks, stalls and the joins of service ways. Its outline (js/core/street-outline.ts) is walked and every
//    corner two carriageways cut into the ground beside them is rounded; the noses of the islands are blunt.
//  - Street kerbs follow that outline: they run on without a break along every edge of a street or service way that has ground beyond it, turn the corners with it, and end exactly where a
//    crossing, a driveway, a car park, a cycleway or a track bed begins.
//  - Park kerbs are the edges of the parks where nothing hard lies over them and no street kerb runs beside them.
//  - Footways and sidewalks lie UNDER the asphalt (js/core/layers.ts), so they meet every street exactly at its edge; only where one crosses a grass track bed is it laid on top.
//  - A service way that stops on open ground ends with rounded corners.
// Pure and deterministic. Frame: metres, x east, z south.
import { BoxGrid, boxHit, boxRing, lineLength, offsetLine, offsetMitre, pointInRing, pointLine, pointSeg, ringArea, ringBox, ringRing, roadLine, unpackRing } from './geometry2d.js';
import { clearCourts, walled, withoutAll } from './courts.js';
import type { Line, Ring } from './geometry2d.js';
import { CHAIN_TOL, chainIndex, cornersOf, insideTester, outline, ribbonShape, ribbonQuads, ringShape, wayEnds } from './street-outline.js';
import type { OutlinePiece, Shape } from './street-outline.js';
import { laneJoins } from './road-ends.js';
import { fitSiteOutline, inSite, SITE_GATE_W } from './site-outline.js';
import { buildTramBeds } from './tram-beds.js';
import type { TramBeds } from './tram-beds.js';
import type { Plan } from './placement.js';
import type { OsmRoad } from '../types.js';

export const LOT_MIN = 40;            // m2: a smaller car park polygon is not drawn
export const GATE_REACH = 6;          // m: a service way that ends this close in front of the site gate is drawn on up to it (S0008 06)
export const CORNER_TURN = 32;        // deg: the outline turning more than this within a metre is a corner to round
export const R_STREET = 3.2, R_LANE = 2, R_LOT = 1, R_NOSE = 0.8;      // m: corner radii: street and street, a service way's mouth, a car park, the nose of an island
export const KERB_W = 0.18;           // m: width of a street kerb (js/street-detail.ts `bar`)
export const KERB_PIECE = 3;          // m: the longest straight kerb piece
export const KERB_SHORT = 1.2;        // m: a kerb shorter than this between two things that cut it is left out
export const ZEBRA_CLEAR = 0.12;      // m: a kerb is dropped along a crossing and this much beside its stripes
export const HOLE_MAX = 4;            // m2: a hole in the asphalt smaller than this is closed
export const LOT_GAP = 8;             // m: a car park this close to a carriageway is joined to it
export const BAY_GAP = 0.7;           // m: a row of parking bays this close to a carriageway opens to it without a slit
export const STUB_MAX = 20;           // m: a bit of service way up to this long that no street, car park or other way touches is not drawn
export const WAY_NEAR = 1.5;           // m: a service way this close to a car park leads into it
export const LAWN_MIN = 3;            // m2: a lawn from this size on has its kerb; smaller ones are the pits of trees
export const LAWN_IN = 1.6;            // m: where a footway covers the edge of a lawn up to this deep, the kerb of the lawn stands along the footway
export const TAPER = 3;               // a carriageway narrows over this many times the difference in width
const BED_HALF = 1.6;

export interface Carriage { p: Line; w: number; street: boolean }
export interface StreetSurface {
  cars: Carriage[]; fills: Ring[]; corners: Ring[]; lots: Ring[]; bays: Ring[]; lotCorners: Ring[];     // asphalt: ribbons, street corners and tapers, the corners and ends of service ways, car parks, the parking bays along streets and rows of stalls (they have a kerb), their corners
  beds: TramBeds; paths: { p: Line; w: number }[]; over: { p: Line; w: number }[];      // over: the bits of the footways laid on top of a grass track bed
  cut: Ring[];                                                                 // S0040: what is left of the footways that run into a court, outside it (js/core/courts.ts)
  patches: { k: 'path' | 'road' | 'bed' | 'top'; p: Ring }[];                 // the slits between the surfaces, closed: found offline (js/core/surface-patches.ts), kept in the extract
  kerbs: number[][]; parkKerbs: number[][];                          // straight pieces [x0, z0, x1, z1]
}

const isCar = (r: OsmRoad): boolean => (r.k === 'main' || r.k === 'street' || r.k === 'lane') && r.p.length >= 4;

/** The straight stretches of a segment where `on` is false, found every `step` m and their ends to a centimetre. */
export function freeRuns(x0: number, z0: number, x1: number, z1: number, on: (x: number, z: number) => boolean, step = 0.25): [number, number][] {
  const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / step)), out: [number, number][] = [], f = (t: number): boolean => on(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
  const edge = (a: number, b: number, v: boolean): number => { for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (f(m) === v) a = m; else b = m; } return (a + b) / 2; };
  let prev = f(1e-6), start = prev ? -1 : 0;
  for (let i = 1; i <= n; i++) {
    const t = i === n ? 1 - 1e-6 : i / n, v = f(t);
    if (v !== prev) { const e = edge((i - 1) / n, t, prev); if (v) { out.push([start, e]); start = -1; } else start = e; }
    prev = v;
  }
  if (start >= 0) out.push([start, 1]);
  return out;
}

/** A corner fill of the plan ([corner, the arc from one edge to the other]) is cut for straight edges. Where a street bends inside the corner one of its two straight legs leaves
 *  the edge and the fill shows as a thread of asphalt on the pavement or leaves one of ground in the street: how long its legs are if it does (the outline gets its own curve then), else 0. */
function strays(f: Ring, road: (x: number, z: number) => boolean): number {
  const n = f.length; if (n < 14) return 0;
  const sg = ringArea(f) > 0 ? 1 : -1, legs = [[f[0], f[1], f[2], f[3]], [f[n - 2], f[n - 1], f[0], f[1]]]; let out = 0, shortest = 1e9;
  for (const [x0, z0, x1, z1] of legs) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = dz / l * sg, nz = -dx / l * sg; shortest = Math.min(shortest, l);
    for (const t of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) if (!road(x0 + dx * t + nx * 0.12, z0 + dz * t + nz * 0.12)) out++;
  }
  return out ? shortest : 0;
}

const isLot = (tag: string): boolean => tag === 'lot' || tag === 'bay';
interface ChainPt { x: number; z: number; tag: string }       // tag: of the piece that starts here
/** One outline with its corners rounded: the new outline and the asphalt that fills the corners. A closed outline (its last point repeats the first) is read from the middle of its longest edge, so no corner sits at its ends. */
export function roundCorners(c0: ChainPt[], closed: boolean, blocked: (x: number, z: number) => boolean, hints: { x: number; z: number; t: number }[] = []): { line: ChainPt[]; fills: { r: Ring; tag: string }[] } {
  let c = c0; const fills: { r: Ring; tag: string }[] = [];
  if (c.length < 3) return { line: c, fills };
  if (closed) {
    let k = 0, best = -1; for (let i = 0; i + 1 < c.length; i++) { const l = Math.hypot(c[i + 1].x - c[i].x, c[i + 1].z - c[i].z); if (l > best) { best = l; k = i; } }
    const mid: ChainPt = { x: (c[k].x + c[k + 1].x) / 2, z: (c[k].z + c[k + 1].z) / 2, tag: c[k].tag };
    c = [mid, ...c.slice(k + 1, -1), ...c.slice(0, k + 1), { ...mid }];
  }
  const n = c.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[i].x - c[i - 1].x, c[i].z - c[i - 1].z));
  const L = cum[n - 1]; if (L < 0.5) return { line: c0, fills };
  const seg = (s: number): number => { let a = 1, b = n - 1; while (a < b) { const m = (a + b) >> 1; if (cum[m] < s) a = m + 1; else b = m; } return a - 1; };
  const at = (s0: number): [number, number] => { const s = Math.max(0, Math.min(L, s0)), a = seg(s), l = cum[a + 1] - cum[a], t = l > 1e-9 ? (s - cum[a]) / l : 0; return [c[a].x + (c[a + 1].x - c[a].x) * t, c[a].z + (c[a + 1].z - c[a].z) * t]; };
  const tagAt = (s: number): string => c[seg(Math.max(0, Math.min(L, s)))].tag;
  const all = cornersOf(c.flatMap((v) => [v.x, v.z]), cum, CORNER_TURN), corners = all.filter((q) => q.turn > 0 && q.a > 0.05 && L - q.b > 0.05).map((q) => ({ ...q, t: 0 })), bulges = all.filter((q) => q.turn < 0);
  if (!corners.length) return { line: c0, fills };
  // the nearest corner of the asphalt itself on either side (the mouth of a slit): a curve never reaches past it
  const before = (s: number): number => Math.max(0, ...bulges.filter((q) => q.b < s).map((q) => q.b)), after = (s: number): number => Math.min(L, ...bulges.filter((q) => q.a > s).map((q) => q.a));
  for (const h of corners) {
    const a = tagAt(h.a - 0.3), b = tagAt(h.b + 0.3), th = Math.max(0.05, Math.PI - h.turn * Math.PI / 180);
    const R = th < 1.0 ? R_NOSE : isLot(a) || isLot(b) ? R_LOT : a === 'street' && b === 'street' ? R_STREET : R_LANE;
    const [hx, hz] = at(h.a), hint = hints.find((q) => Math.hypot(q.x - hx, q.z - hz) < 1.5);
    h.t = Math.min(hint ? Math.max(hint.t, R / Math.tan(th / 2)) : R / Math.tan(th / 2), 14, Math.max(0, h.a - before(h.a)) + 0.02, Math.max(0, after(h.b) - h.b) + 0.02, h.a - 0.02, L - h.b - 0.02);
  }
  for (let k = 0; k + 1 < corners.length; k++) { const p = corners[k], q = corners[k + 1], gap = q.a - p.b - 0.1; if (p.t + q.t > gap) { const f = Math.max(0, gap) / (p.t + q.t); p.t *= f; q.t *= f; } }      // neighbouring corners share the edge between them
  const cuts: { a: number; b: number; pts: ChainPt[] }[] = [];
  for (const h of corners) for (let f = 1; f > 0.2; f *= 0.6) {
    const t = h.t * f; if (t < 0.12) break;
    const s0 = h.a - t, s1 = h.b + t, [ax, az] = at(s0), [bx, bz] = at(s1), [a2x, a2z] = at(s0 - 0.25), [b2x, b2z] = at(s1 + 0.25);
    // the curve between the two tangent points is a quadratic Bezier (within a few cm of the arc) whose handle is where the tangents meet, or the corner itself on a bent edge
    let px = (c[h.i0].x + c[h.i1].x) / 2, pz = (c[h.i0].z + c[h.i1].z) / 2; const ux = ax - a2x, uz = az - a2z, vx = bx - b2x, vz = bz - b2z, det = ux * vz - uz * vx;
    if (Math.abs(det) > 1e-6) { const k = ((bx - ax) * vz - (bz - az) * vx) / det, qx = ax + ux * k, qz = az + uz * k; if (k > 0 && Math.hypot(qx - px, qz - pz) < t * 0.6 + 0.2) { px = qx; pz = qz; } }
    const N = Math.max(3, Math.ceil(h.turn / 14)), curve: [number, number][] = []; let ok = true;
    if (h.turn > 100) {       // the nose of an island: a round one between the two edges, not a point
      const w = Math.hypot(bx - ax, bz - az), k = w * 0.66, la = Math.hypot(px - ax, pz - az) || 1, lb = Math.hypot(px - bx, pz - bz) || 1, h1x = ax + (px - ax) / la * k, h1z = az + (pz - az) / la * k, h2x = bx + (px - bx) / lb * k, h2z = bz + (pz - bz) / lb * k;
      for (let i = 0; i <= N; i++) { const u = i / N, v = 1 - u, w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u; curve.push([w0 * ax + w1 * h1x + w2 * h2x + w3 * bx, w0 * az + w1 * h1z + w2 * h2z + w3 * bz]); }
    } else for (let k = 0; k <= N; k++) { const u = k / N, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u; curve.push([w0 * ax + w1 * px + w2 * bx, w0 * az + w1 * pz + w2 * bz]); }
    for (const [x, z] of curve) if (blocked(x, z)) ok = false;
    if (!ok) continue;
    const ring: number[] = curve.flat(); for (let i = n - 1; i >= 0; i--) if (cum[i] > s0 + 1e-4 && cum[i] < s1 - 1e-4) ring.push(c[i].x, c[i].z);
    if (Math.abs(ringArea(ring)) < 0.004) break;
    const tag = tagAt(s0 + 0.01) === 'street' || tagAt(s1 - 0.01) === 'street' ? 'street' : tagAt(s0 + 0.01);
    fills.push({ r: ring, tag }); cuts.push({ a: s0, b: s1, pts: curve.map(([x, z], k) => ({ x, z, tag: k === N ? tagAt(s1 + 0.01) : tag })) });
    break;
  }
  if (!cuts.length) return { line: c0, fills };
  const line: ChainPt[] = []; let k = 0;
  for (let i = 0; i < n; i++) {
    while (k < cuts.length && cuts[k].a <= cum[i]) line.push(...cuts[k++].pts);
    if (!cuts.some((q) => cum[i] > q.a - 1e-3 && cum[i] < q.b + 1e-3)) line.push(c[i]);
  }
  return { line, fills };
}

/** The end of a service way that stops on open ground: the ribbon cut back and closed with two rounded corners. */
function roundEnd(p: Line, w: number, end: boolean): { p: Line; cap: Ring } | null {
  const q = p.slice(), n = q.length, e = end ? n - 2 : 0, f = end ? n - 4 : 2, r = Math.min(1.2, w * 0.35), l = Math.hypot(q[e] - q[f], q[e + 1] - q[f + 1]); if (l < r + 0.5) return null;
  const tx = (q[e] - q[f]) / l, tz = (q[e + 1] - q[f + 1]) / l, nx = -tz, nz = tx, x = q[e] - tx * r, z = q[e + 1] - tz * r, cap: number[] = [x - tx * 0.02 + nx * w / 2, z - tz * 0.02 + nz * w / 2];
  for (const sd of [1, -1]) for (let k = 0; k <= 5; k++) { const a = (sd > 0 ? k : 5 - k) / 5 * Math.PI / 2, u = (w / 2 - r + r * Math.cos(a)) * sd, v = r * Math.sin(a); cap.push(x + nx * u + tx * v, z + nz * u + tz * v); }
  cap.push(x - tx * 0.02 - nx * w / 2, z - tz * 0.02 - nz * w / 2);
  q[e] = x; q[e + 1] = z; return { p: q, cap };
}

/** A car park or a row of stalls that no carriageway touches: the strip between it and the carriageway beside it is asphalt too. Up to LOT_GAP m; where the two lie close side by
 *  side the whole length is joined, further apart a driveway. OpenStreetMap often leaves that bit out, and the asphalt lay on its own on the grass. */
function joinLots(cars: Carriage[], lots: Ring[], fills: Ring[], no: (x: number, z: number) => boolean): void {
  const road = insideTester([...cars.map((c) => ribbonShape('c', c.p, c.w)), ...fills.map((f) => ringShape('f', f))]), lotIn = insideTester(lots.map((l) => ringShape('l', l)));
  const add: Carriage[] = [];
  lots.forEach((r, li) => {
    const n = r.length / 2, sg = ringArea(r) > 0 ? 1 : -1, runs: { d: number; a: number[]; b: number[]; nx: number; nz: number }[] = []; let hit = false;
    for (let i = 0; i < n && !hit; i++) {
      const j = (i + 1) % n, x0 = r[2 * i], z0 = r[2 * i + 1], dx = r[2 * j] - x0, dz = r[2 * j + 1] - z0, l = Math.hypot(dx, dz); if (l < 0.3) continue;
      const nx = dz / l * sg, nz = -dx / l * sg, k = Math.max(1, Math.round(l / 0.5)); let run: { d: number; t: number }[] = [];
      const flush = (): void => {
        if (run.length && l * run.length / k >= 1.8) {       // the part of the edge that lies nearest to the carriageway
          const d = Math.min(...run.map((q) => q.d)), near = run.filter((q) => q.d <= d + 0.8), t0 = near[0].t, t1 = near[near.length - 1].t, w = Math.max(1.8, (t1 - t0) * l + l / k), max = d < 1.6 ? 1e9 : 4.5, tm = (t0 + t1) / 2, h = Math.min(w, max) / 2 / l;
          runs.push({ d: Math.max(...near.map((q) => q.d)), a: [x0 + dx * (tm - h), z0 + dz * (tm - h)], b: [x0 + dx * (tm + h), z0 + dz * (tm + h)], nx, nz });
        }
        run = [];
      };
      for (let s = 0; s < k; s++) {
        const t = (s + 0.5) / k, x = x0 + dx * t, z = z0 + dz * t; if (road(x + nx * 0.15, z + nz * 0.15) || road(x, z) || lotIn(x + nx * 0.15, z + nz * 0.15, (q) => q === li)) { hit = true; break; }
        let d = 0.25; while (d <= LOT_GAP && !road(x + nx * d, z + nz * d)) { if (no(x + nx * d, z + nz * d)) d = 1e9; d += 0.25; }
        if (d > LOT_GAP) flush(); else run.push({ d, t });
      }
      flush();
    }
    if (hit || !runs.length) return;
    const q = runs.reduce((a, b) => (b.d < a.d - 0.01 ? b : a)), mx = (q.a[0] + q.b[0]) / 2, mz = (q.a[1] + q.b[1]) / 2, e = q.d + 0.6;
    add.push({ p: [mx - q.nx * 0.3, mz - q.nz * 0.3, mx + q.nx * e, mz + q.nz * e], w: Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), street: false });
  });
  cars.push(...add);
}
/** Where two carriageways of different widths meet end to end the wider one narrows over TAPER times the difference: no step in the edge. (The streets have theirs from the plan already; one laid twice does no harm.) */
function tapers(cars: Carriage[], walls: (x: number, z: number) => boolean): Ring[] {
  const out: Ring[] = [], ends = new BoxGrid<{ i: number; end: boolean }>(4);
  cars.forEach((c, i) => { const n = c.p.length; for (const end of [false, true]) { const e = end ? n - 2 : 0; ends.add({ i, end }, [c.p[e], c.p[e + 1], c.p[e], c.p[e + 1]], 0.5); } });
  cars.forEach((c, i) => {       // c: the narrow one
    for (const end of [false, true]) {
      const n = c.p.length, e = end ? n - 2 : 0, x = c.p[e], z = c.p[e + 1], l = ends.at(x, z); if (!l) continue;
      const line: Line = []; if (end) for (let k = n - 2; k >= 0; k -= 2) line.push(c.p[k], c.p[k + 1]); else line.push(...c.p);
      const l0 = Math.hypot(line[2] - x, line[3] - z) || 1, tx = (line[2] - x) / l0, tz = (line[3] - z) / l0;
      for (let k = 0; k < l.length; k++) {
        const o = ends.item(l[k]), q = cars[o.i]; if (o.i === i || q.w <= c.w + 0.15) continue;
        const m = q.p.length, a = o.end ? m - 2 : 0, b = o.end ? m - 4 : 2, d = Math.hypot(q.p[a] - q.p[b], q.p[a + 1] - q.p[b + 1]) || 1, ux = (q.p[a] - q.p[b]) / d, uz = (q.p[a + 1] - q.p[b + 1]) / d;
        if (Math.hypot(q.p[a] - x, q.p[a + 1] - z) > 0.4 || ux * tx + uz * tz < 0.94) continue;
        const len = Math.min(TAPER * (q.w - c.w), lineLength(line) * 0.8), part: Line = [x, z]; let s = 0;
        for (let v = 2; v < line.length && s < len; v += 2) { const g = Math.hypot(line[v] - line[v - 2], line[v + 1] - line[v - 1]), f = Math.min(1, (len - s) / (g || 1)); part.push(line[v - 2] + (line[v] - line[v - 2]) * f, line[v - 1] + (line[v + 1] - line[v - 1]) * f); s += g; }
        const L = ribbonQuads(part, c.w); if (!L.length) continue;
        for (const sd of [1, -1]) {       // on either side: from the corner of the wide one to the edge of the narrow one
          const ax = q.p[a] + -uz * sd * q.w / 2, az = q.p[a + 1] + ux * sd * q.w / 2, px = part[part.length - 2], pz = part[part.length - 1], g = Math.hypot(px - part[part.length - 4], pz - part[part.length - 3]) || 1, vx = (px - part[part.length - 4]) / g, vz = (pz - part[part.length - 3]) / g;
          const bx = px - vz * sd * c.w / 2, bz = pz + vx * sd * c.w / 2, mid = [(ax + bx) / 2, (az + bz) / 2];
          if (walls(mid[0], mid[1]) || walls(ax * 0.8 + bx * 0.2, az * 0.8 + bz * 0.2)) continue;
          out.push([ax - ux * 0.05, az - uz * 0.05, bx, bz, px, pz, x, z]);
        }
      }
    }
  });
  return out.filter((r) => Math.abs(ringArea(r)) > 0.1);
}

/** The ring of a row of bays with every long edge that lies up to BAY_GAP m short of a carriageway moved onto it. */
export function openTo(r: Ring, road: (x: number, z: number) => boolean): Ring {
  const n = r.length / 2, sg = ringArea(r) > 0 ? 1 : -1, out = r.slice();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = r[2 * i], z0 = r[2 * i + 1], dx = r[2 * j] - x0, dz = r[2 * j + 1] - z0, l = Math.hypot(dx, dz); if (l < 1.5) continue;
    const nx = dz / l * sg * BAY_GAP, nz = -dx / l * sg * BAY_GAP;       // out of the ring
    if (![0.1, 0.3, 0.5, 0.7, 0.9].every((t) => road(x0 + dx * t + nx, z0 + dz * t + nz))) continue;
    for (const k of [i, j]) { out[2 * k] = r[2 * k] + nx; out[2 * k + 1] = r[2 * k + 1] + nz; }
  }
  return out;
}

/** Takes out the loose bits of service way: groups of up to STUB_MAX m that touch nothing else (what is left of a way that runs on through a house or a square). A way that leaves the plot stays, and one with a crossing painted on it. */
export function dropStubs(cars: Carriage[], lots: Ring[], edgeOf: (x: number, z: number) => number, zebras: { x: number; z: number }[] = []): void {
  const parts = [...cars.map((c) => ribbonQuads(c.p, c.w)), ...lots.map((l) => [l])], box = parts.map((q) => ringBox(q.flat())), grid = new BoxGrid<number>(8), root = parts.map((_, i) => i);
  const find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  parts.forEach((q, i) => {
    if (!q.length) return;
    grid.some(box[i][0], box[i][1], box[i][2], box[i][3], (j) => { if (find(i) !== find(j) && boxHit(box[i], box[j], 0.1) && q.some((a) => parts[j].some((b) => ringRing(a, b) < 0.1))) root[find(i)] = find(j); return false; });
    grid.add(i, box[i], 0.1);
  });
  const keep = new Set<number>(), len = new Map<number, number>();
  parts.forEach((_, i) => {
    const r = find(i), c = cars[i]; if (!c || c.street || c.p.some((_v, k) => k % 2 === 0 && edgeOf(c.p[k], c.p[k + 1]) < 3) || zebras.some((q) => pointLine(q.x, q.z, c.p) < c.w / 2)) { keep.add(r); return; }
    len.set(r, (len.get(r) ?? 0) + lineLength(c.p));
  });
  for (let i = cars.length - 1; i >= 0; i--) { const r = find(i); if (!keep.has(r) && (len.get(r) ?? 0) <= STUB_MAX) cars.splice(i, 1); }
}

/** A car park the site lies across: the part behind a side of the site that hangs on the rest only through the site, with no way and no stall on it (`used`), is cut off along that side. */
export function cutBehindSite(r: Ring, site: { x0: number; z0: number; x1: number; z1: number }, used: (part: Ring) => boolean): Ring {
  for (const [axis, at, sg, lo, hi] of [[0, site.x0, -1, site.z0, site.z1], [0, site.x1, 1, site.z0, site.z1], [1, site.z0, -1, site.x0, site.x1], [1, site.z1, 1, site.x0, site.x1]]) {
    const half = (keep: number, line: number): Ring => {       // the ring on one side of the line
      const out: Ring = [];
      for (let i = 0, n = r.length; i < n; i += 2) {
        const j = (i + 2) % n, a = (r[i + axis] - line) * keep, b = (r[j + axis] - line) * keep;
        if (a >= 0) out.push(r[i], r[i + 1]);
        if (a * b < 0) { const t = a / (a - b); out.push(r[i] + (r[j] - r[i]) * t, r[i + 1] + (r[j + 1] - r[i + 1]) * t); }
      }
      return out;
    };
    const part = half(sg, at); if (part.length < 6 || part.length === r.length && part.every((v, i) => v === r[i])) continue;
    const seam = part.filter((_, i) => i % 2 !== axis && Math.abs(part[i - i % 2 + axis] - at) < 1e-6);
    if (seam.length < 2 || Math.min(...seam) < lo || Math.max(...seam) > hi || used(part)) continue;
    const rest = half(-sg, at - sg * 2); if (rest.length >= 6) r = rest;       // the cut lies under the slab of the site
  }
  return r;
}

/** Everything drawn on the ground of the streets, from a finished plan. */
export function streetSurface(plan: Plan): StreetSurface {
  const osm = plan.osm, H = osm.half, site = fitSiteOutline(plan), gate = site.gate, edgeOf = (x: number, z: number): number => H - Math.max(Math.abs(x), Math.abs(z));
  // ── carriageways: every way, the ways that lead to the site gate, and the joins of the ones that stop short of a street ──
  const cars: Carriage[] = osm.roads.filter(isCar).map((r) => ({ p: roadLine(r.p, r.w), w: r.w, street: r.k !== 'lane' }));
  for (const r of osm.roads) if (r.k === 'lane' && r.p.length >= 4) for (const e of [0, r.p.length - 2]) {
    const x = r.p[e], z = r.p[e + 1], gx = gate.at[0] + gate.nx * 0.3, gz = gate.at[1] + gate.nz * 0.3, along = (x - gx) * gate.nx + (z - gz) * gate.nz, across = Math.abs((x - gx) * gate.nz - (z - gz) * gate.nx);
    if (along > 0.2 && along < GATE_REACH && across < SITE_GATE_W / 2 - r.w / 2 + 0.6) cars.push({ p: [x, z, x - gate.nx * along, z - gate.nz * along], w: r.w, street: false });
  }
  for (const j of laneJoins(osm.roads, (x, z) => inSite(site, x, z, 4) || edgeOf(x, z) < 2)) cars.push({ p: j.p, w: j.w, street: false });
  const drawn = (osm.parking ?? []).filter((g) => g.pk !== 'underground' && Math.abs(ringArea(g.p)) > LOT_MIN), parks = drawn.filter((g) => g.pk === 'surface').map((g) => g.p), lots = [...parks, ...drawn.filter((g) => g.pk !== 'surface').map((g) => g.p)];       // the car parks first, then the bays
  {
    const ways = cars.flatMap((c) => ribbonQuads(c.p, c.w)), stalls = plan.roads?.bays ?? [], used = (part: Ring): boolean => ways.some((q) => ringRing(q, part) < WAY_NEAR) || stalls.some((b) => pointInRing(part, b.x, b.z));
    for (let i = 0; i < lots.length; i++) lots[i] = cutBehindSite(lots[i], site, used);
  }
  for (const row of stallRows(plan.roads?.bays ?? [])) if (!lots.some((g) => row.stalls.every((s) => s.every((_, i) => i % 2 || pointInRing(g, s[i], s[i + 1]))))) lots.push(row.ring);       // S0007 06: a row of stalls that no drawn car park holds whole gets its own asphalt
  {       // the bays run right up to the carriageway they open to
    const road = insideTester(cars.map((c) => ribbonShape('c', c.p, c.w)));
    for (let i = parks.length; i < lots.length; i++) lots[i] = openTo(lots[i], road);
  }
  const beds = buildTramBeds(osm, plan), bedRings = [...beds.runs.flatMap((b) => ribbonQuads(b.p, 2 * BED_HALF)), ...beds.pavedAprons, ...beds.grassAprons];
  const walls = insideTester([...plan.site.buildings, ...plan.site.landmarks].map((b) => ringShape('wall', b.r))), onBed = insideTester(bedRings.map((r) => ringShape('bed', r)));
  const bare = insideTester(cars.map((c) => ribbonShape('c', c.p, c.w))), hints: { x: number; z: number; t: number }[] = [], fills = plan.fills.filter((f) => { const t = strays(f, bare); if (t > 0) hints.push({ x: f[0], z: f[1], t }); return t <= 0; }), corners: Ring[] = [], lotCorners: Ring[] = [];
  joinLots(cars, lots, fills, (x, z) => walls(x, z) || onBed(x, z) || inSite(site, x, z, 0.5));
  dropStubs(cars, lots, edgeOf, plan.detail.zebras);
  corners.push(...tapers(cars, walls));
  // ── service ways that stop on open ground ──
  const ends: { x: number; z: number; tx: number; tz: number; w: number }[] = [];       // where a service way ends: a kerb runs along it, not across its end
  for (const c of cars) if (!c.street) for (const [e, f] of [[0, 2], [c.p.length - 2, c.p.length - 4]]) { const l = Math.hypot(c.p[e] - c.p[f], c.p[e + 1] - c.p[f + 1]) || 1; ends.push({ x: c.p[e], z: c.p[e + 1], tx: (c.p[e] - c.p[f]) / l, tz: (c.p[e + 1] - c.p[f + 1]) / l, w: c.w }); }
  const acrossEnd = wayEnds(ends);
  {
    const all = insideTester([...cars.map((c) => ribbonShape('c', c.p, c.w)), ...fills.map((f) => ringShape('f', f)), ...lots.map((l) => ringShape('l', l))]);
    cars.forEach((c, ci) => {
      if (c.street) return;
      for (const end of [false, true]) {
        const n = c.p.length, e = end ? n - 2 : 0, f = end ? n - 4 : 2, x = c.p[e], z = c.p[e + 1], l = Math.hypot(x - c.p[f], z - c.p[f + 1]) || 1, tx = (x - c.p[f]) / l, tz = (z - c.p[f + 1]) / l;
        if (edgeOf(x, z) < 3 || inSite(site, x, z, 1.5)) continue;
        let open = true; for (const u of [-0.5, 0, 0.5]) for (const v of [0.15, 0.5]) { const px = x - tz * c.w * u + tx * v, pz = z + tx * c.w * u + tz * v; if (all(px, pz, (s) => s === ci) || onBed(px, pz) || walls(px, pz)) open = false; }
        const q = open ? roundEnd(c.p, c.w, end) : null; if (q) { c.p = q.p; corners.push(q.cap); }
      }
    });
  }
  // ── the outline, its corners rounded ──
  const solidObj = new BoxGrid<Ring>(8); for (const o of plan.placed) if (SOLID.has(o.kind)) solidObj.add(o.ring, ringBox(o.ring), 0.2);
  const blocked = (x: number, z: number): boolean => walls(x, z) || inSite(site, x, z, 0.3) || solidObj.some(x, z, x, z, (r) => pointInRing(r, x, z) || pointLine(x, z, [...r, r[0], r[1]]) < 0.2);
  const shapesNow = (): Shape[] => [...cars.map((c) => ribbonShape(c.street ? 'street' : 'lane', c.p, c.w)), ...fills.map((f) => ringShape('street', f)), ...lots.map((l, i) => ringShape(i < parks.length ? 'lot' : 'bay', l))];
  const bedShapes = bedRings.map((r) => ringShape('bed', r)), base = shapesNow(), extra = corners.map((f) => ringShape('lane', f));
  let chains = tagged(outline([...base, ...extra], bedShapes));
  chains = chains.filter((q) => {       // a hole smaller than a flower bed between the ribbons is asphalt too
    const r = q.c.slice(0, q.closed ? -1 : undefined).flatMap((v) => [v.x, v.z]); if (!q.closed || r.length < 6 || Math.abs(ringArea(r)) > HOLE_MAX || q.c.every((v) => v.tag !== 'street')) return true;
    fills.push(r); return false;
  });
  for (let pass = 0; pass < 2; pass++) {
    const next: { c: ChainPt[]; closed: boolean }[] = []; let any = 0;
    for (const q of chains) { const r = roundCorners(q.c, q.closed, blocked, hints); any += r.fills.length; for (const f of r.fills) (f.tag === 'street' ? fills : f.tag === 'lot' ? lotCorners : corners).push(f.r); next.push({ c: r.line, closed: q.closed }); }
    chains = next; if (!any) break;
  }
  // ── street kerbs along the outline ──
  const zebras = plan.detail.zebras.map((z) => ({ x: z.x, z: z.z, tx: Math.sin(z.rot), tz: Math.cos(z.rot), hw: z.w / 2 + 0.6, hd: 1.5 + ZEBRA_CLEAR })), onBike = insideTester(plan.bikeLanes.filter((b) => b.p.length >= 4).map((b) => ribbonShape('bike', b.p, b.w)));
  const onZebra = (x: number, z: number): boolean => zebras.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.tx + dz * b.tz) < b.hd && Math.abs(-dx * b.tz + dz * b.tx) < b.hw; });
  const P = plan.site.pad, onPad = (x: number, z: number): boolean => !!P && x > P[0] - 2 && x < P[2] + 2 && z > P[1] - 2 && z < P[3] + 2, onLot = insideTester(lots.map((l) => ringShape('lot', l)));
  const kerbs: number[][] = [], onRoad = insideTester([...cars.map((c) => ribbonShape('c', c.p, c.w)), ...[...fills, ...corners, ...lots.slice(parks.length)].map((f) => ringShape('f', f))]);
  for (const { c } of chains) {
    let run: Line = [];
    const flush = (): void => {
      if (run.length >= 4 && lineLength(run) >= KERB_SHORT) {
        const e = kerbLine(run);
        for (let i = 0; i + 3 < e.length; i += 2) { const l = Math.hypot(e[i + 2] - e[i], e[i + 3] - e[i + 1]), k = Math.max(1, Math.ceil(l / KERB_PIECE)); if (l < 1e-3) continue; for (let s = 0; s < k; s++) kerbs.push([e[i] + (e[i + 2] - e[i]) * s / k, e[i + 1] + (e[i + 3] - e[i + 1]) * s / k, e[i] + (e[i + 2] - e[i]) * (s + 1) / k, e[i + 1] + (e[i + 3] - e[i + 1]) * (s + 1) / k]); }
      }
      run = [];
    };
    for (let i = 0; i + 1 < c.length; i++) {
      const x0 = c[i].x, z0 = c[i].z, x1 = c[i + 1].x, z1 = c[i + 1].z, l = Math.hypot(x1 - x0, z1 - z0); if (l < 1e-6) continue;
      const ox = -(z1 - z0) / l, oz = (x1 - x0) / l;       // outward
      if (acrossEnd((x0 + x1) / 2, (z0 + z1) / 2, ox, oz)) { flush(); continue; }
      const lot = c[i].tag === 'lot', off = (x: number, z: number): boolean => edgeOf(x, z) < -1 || (lot && !onRoad(x - ox, z - oz)) || onZebra(x, z) || onPad(x, z) || onBed(x + ox * 0.2, z + oz * 0.2) || onBike(x + ox * 0.2, z + oz * 0.2) || walls(x + ox * 0.02, z + oz * 0.02) || onLot(x + ox * 0.35, z + oz * 0.35) || onRoad(x + ox * 0.35, z + oz * 0.35) || (!lot && ![0.3, 0.45, 0.6].some((d) => onRoad(x - ox * d, z - oz * d)));       // (the last two: a tongue of ground narrower than two kerbs, a thread of asphalt narrower than one; a car park has no kerb of its own, but where a street runs along inside its edge the kerb stands there)
      const free = freeRuns(x0, z0, x1, z1, off);
      if (!free.length || free[0][0] > 1e-4) flush();
      free.forEach(([a, b], k) => {
        if (k) flush();
        if (!run.length) run.push(x0 + (x1 - x0) * a, z0 + (z1 - z0) * a);
        run.push(x0 + (x1 - x0) * b, z0 + (z1 - z0) * b);
        if (b < 1 - 1e-4) flush();
      });
    }
    flush();
  }
  // ── footways ──
  const paths = [...osm.roads.filter((r) => (r.k === 'walk' || r.k === 'path') && r.bike !== 2 && r.p.length >= 4 && !plan.noWalks?.has(r)).map((r) => ({ p: roadLine(r.p, r.w, false), w: r.w })), ...[...plan.walks, ...(plan.walkEnds ?? [])].filter((w) => w.p.length >= 4).map((w) => ({ p: w.p, w: w.w }))]
    .filter((q) => !insideSquare(plan, q.p));
  const over: StreetSurface['over'] = [];
  const grass = insideTester([...beds.runs.filter((b) => !b.paved).flatMap((b) => ribbonQuads(b.p, 2 * BED_HALF)), ...beds.grassAprons].map((r) => ringShape('g', r))), pavedBed = insideTester([...beds.runs.filter((b) => b.paved).flatMap((b) => ribbonQuads(b.p, 2 * BED_HALF)), ...beds.pavedAprons].map((r) => ringShape('b', r)));
  if (beds.runs.some((b) => !b.paved)) for (const q of paths) {
    let run: Line = []; const flush = (): void => { if (run.length >= 4 && lineLength(run) > 0.3) over.push({ p: run, w: q.w }); run = []; };
    for (let i = 0; i + 3 < q.p.length; i += 2) {
      const [x0, z0, x1, z1] = q.p.slice(i, i + 4), on = freeRuns(x0, z0, x1, z1, (x, z) => !grass(x, z) || pavedBed(x, z));
      if (!on.length || on[0][0] > 1e-4) flush();
      on.forEach(([a, b], k) => { if (k) flush(); if (!run.length) run.push(x0 + (x1 - x0) * a, z0 + (z1 - z0) * a); run.push(x0 + (x1 - x0) * b, z0 + (z1 - z0) * b); if (b < 1 - 1e-4) flush(); });
    }
    flush();
  }
  // S0040: the courts of the landmarks own their ground: footways end at their edge; the planting islands of a car park are lawn, its asphalt leaves them free
  const off = clearCourts(paths, (plan.site.courts ?? []).map((c) => c.r)), isles = plan.site.islands ?? [];
  const surf: StreetSurface = { cars, fills, corners, lots: [...(isles.length ? parks.flatMap((g) => withoutAll(g, isles)) : parks), ...(plan.site.yards ?? [])], bays: lots.slice(parks.length), lotCorners, beds, paths: off.paths, over, cut: off.pieces, patches: (osm.patches ?? []).map((q) => ({ k: q.k, p: unpackRing(q.p, 10) })), kerbs, parkKerbs: [] };
  surf.parkKerbs = parkKerbs(plan, surf, chains.map((q) => q.c));
  return surf;
}
/** The parking stalls as rows (stalls side by side with one edge each in common): one ring per row, so its front and back are straight lines and not a saw (S0029). */
export function stallRows(bays: { x: number; z: number; rot: number; w: number; l: number }[]): { ring: Ring; stalls: Ring[] }[] {
  const used = new Set<number>(), side = (i: number, sg: number): number => {       // the stall that shares the edge on side sg
    const b = bays[i], rx = Math.cos(b.rot) * sg, rz = -Math.sin(b.rot) * sg, x = b.x + rx * b.w, z = b.z + rz * b.w;
    return bays.findIndex((q, k) => k !== i && Math.hypot(q.x - x, q.z - z) < 0.5 && Math.cos(q.rot - b.rot) > 0.99 && Math.abs(q.w - b.w) < 0.05 && Math.abs(q.l - b.l) < 0.05);
  };
  const out: { ring: Ring; stalls: Ring[] }[] = [];
  bays.forEach((_, s) => {
    if (used.has(s)) return; let first = s; const back = new Set([s]); for (;;) { const k = side(first, -1); if (k < 0 || back.has(k) || used.has(k)) break; back.add(k); first = k; }
    const row = [first]; used.add(first); for (;;) { const k = side(row[row.length - 1], 1); if (k < 0 || used.has(k)) break; used.add(k); row.push(k); }
    // the two long edges, the corners two stalls share taken in the middle
    const front: number[][] = [], rear: number[][] = [], at = (b: { x: number; z: number; rot: number; w: number; l: number }, u: number, v: number): number[] => [b.x + Math.cos(b.rot) * u * b.w / 2 + Math.sin(b.rot) * v * b.l / 2, b.z - Math.sin(b.rot) * u * b.w / 2 + Math.cos(b.rot) * v * b.l / 2];
    row.forEach((i, k) => {
      const b = bays[i], p = k ? bays[row[k - 1]] : null;
      for (const [list, v] of [[front, 1], [rear, -1]] as const) { const q = at(b, -1, v), e = p ? at(p, 1, v) : q; list.push([(q[0] + e[0]) / 2, (q[1] + e[1]) / 2]); if (k === row.length - 1) list.push(at(b, 1, v)); }
    });
    const thin = (l: number[][]): number[][] => l.filter((q, k) => !k || k === l.length - 1 || pointSeg(q[0], q[1], l[k - 1][0], l[k - 1][1], l[k + 1][0], l[k + 1][1]) > 0.02);
    out.push({ ring: [...thin(front).flat(), ...thin(rear).reverse().flat()], stalls: row.map((i) => boxRing(bays[i].x, bays[i].z, bays[i].w / 2, bays[i].l / 2, bays[i].rot)) });
  });
  return out;
}
const SOLID = new Set(['tree', 'lamp', 'bench', 'bin', 'bollard', 'rack', 'planter', 'kiosk', 'stop', 'sign', 'terrace', 'busker', 'tlight', 'squarebench', 'bed', 'bush', 'hedge']);

/** Outline pieces as chains of points that keep the name of the shape each stretch belongs to. */
function tagged(pieces: OutlinePiece[]): { c: ChainPt[]; closed: boolean }[] {
  return chainIndex(pieces).map((idx) => {
    const c: ChainPt[] = []; let last: OutlinePiece | null = null;
    for (const i of idx) { const p = pieces[i]; if (c.length && Math.hypot(p.x0 - c[c.length - 1].x, p.z0 - c[c.length - 1].z) < 0.02) { c[c.length - 1].tag = p.tag; } else c.push({ x: p.x0, z: p.z0, tag: p.tag }); c.push({ x: p.x1, z: p.z1, tag: p.tag }); last = p; }
    // vertices closer than 2 cm to the one before are one
    const q: ChainPt[] = []; for (const v of c) { const e = q[q.length - 1]; if (e && Math.hypot(e.x - v.x, e.z - v.z) < 0.02) e.tag = v.tag; else q.push({ ...v }); }
    const closed = !!last && q.length > 3 && Math.hypot(q[0].x - (last as OutlinePiece).x1, q[0].z - (last as OutlinePiece).z1) < CHAIN_TOL;
    if (closed) { const e = q[q.length - 1]; if (Math.hypot(e.x - q[0].x, e.z - q[0].z) < 0.02) { e.x = q[0].x; e.z = q[0].z; } else q.push({ ...q[0] }); }
    return { c: q, closed };
  });
}
/** The middle line of the kerb along a stretch of the outline: half a kerb outside it. */
function kerbLine(run: Line): Line {
  const closed = Math.hypot(run[0] - run[run.length - 2], run[1] - run[run.length - 1]) < 0.02, o = offsetLine(run, KERB_W / 2);
  const e = Math.abs(lineLength(o) - lineLength(run)) > 0.3 * lineLength(run) + 0.5 ? offsetMitre(run, KERB_W / 2) : o;
  if (closed && e.length > 6) { const mx = (e[0] + e[e.length - 2]) / 2, mz = (e[1] + e[e.length - 1]) / 2; if (Math.hypot(e[0] - mx, e[1] - mz) < 0.3) { e[0] = e[e.length - 2] = mx; e[1] = e[e.length - 1] = mz; } }
  return e;
}
/** S0006 44: a footway that lies wholly inside a paved square (1.5 m in from its edge) is not drawn on it: the square is open. */
function insideSquare(plan: Plan, p: Line): boolean {
  return (plan.site.paved ?? []).some((g) => { const loop = [...g.r, g.r[0], g.r[1]]; for (let i = 0; i < p.length; i += 2) if (!pointInRing(g.r, p[i], p[i + 1]) || pointLine(p[i], p[i + 1], loop) < 1.5) return false; return true; });
}

/** The kerbs of the parks: their edges, except inside another park, under the plaza, on or beside anything hard, and beside a street edge (that one has its own kerb). */
function parkKerbs(plan: Plan, s: StreetSurface, chains: ChainPt[][]): number[][] {
  const parks = plan.osm.parks.filter((g) => Math.abs(ringArea(g.p)) >= LAWN_MIN), P = plan.site.pad, out: number[][] = [];
  const hard = insideTester([...s.cars.map((c) => ribbonShape('c', c.p, c.w)), ...[...s.fills, ...s.corners, ...s.lots, ...s.bays, ...s.lotCorners, ...s.beds.pavedAprons, ...s.beds.grassAprons].map((r) => ringShape('r', r)), ...s.beds.runs.map((b) => ribbonShape('b', b.p, 2 * BED_HALF)), ...plan.bikeLanes.filter((b) => b.p.length >= 4).map((b) => ribbonShape('l', b.p, b.w)), ...s.paths.map((q) => ribbonShape('p', q.p, q.w)), ...s.cut.map((r) => ringShape('p', r))]);
  const onPath = insideTester([...s.paths.map((q) => ribbonShape('p', q.p, q.w)), ...s.cut.map((r) => ringShape('p', r))]), inPark = insideTester(parks.map((g) => ringShape('park', g.p))), walls = insideTester([...plan.site.buildings, ...walled(plan.site.landmarks, plan.site.open, plan.site.courts)].map((b) => ringShape('w', b.r)));
  const edges = new BoxGrid<number[]>(6); for (const c of chains) for (let i = 0; i + 1 < c.length; i++) if (c[i].tag !== 'lot') { const e = [c[i].x, c[i].z, c[i + 1].x, c[i + 1].z]; edges.add(e, ringBox(e), 0.8); }
  for (const k of s.kerbs) edges.add(k, ringBox(k), 0.8);
  parks.forEach((g, gi) => {
    const n = g.p.length / 2, ccw = ringArea(g.p) > 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = g.p[2 * i], z0 = g.p[2 * i + 1], x1 = g.p[2 * j], z1 = g.p[2 * j + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.02) continue;
      const nx = (z1 - z0) / l * (ccw ? 1 : -1), nz = -(x1 - x0) / l * (ccw ? 1 : -1);       // out of the park
      const off = (x: number, z: number): boolean => (!!P && Math.abs(x) < 14.6 && Math.abs(z) < 14.6) || inPark(x + nx * 0.05, z + nz * 0.05, (k) => k === gi) || hard(x - nx * 0.25, z - nz * 0.25) || hard(x - nx * 0.5, z - nz * 0.5) || walls(x, z)
        || edges.some(x, z, x, z, (e) => pointSeg(x, z, e[0], e[1], e[2], e[3]) < 0.7);
      // where a footway covers the edge, the kerb goes on along the footway: `depth` is how far into the lawn (-1: no kerb here; a thread of lawn under a metre wide has none)
      const depth = (x: number, z: number): number => { if (!onPath(x - nx * 0.25, z - nz * 0.25)) return -1; for (let d = 0.05; d <= LAWN_IN; d += 0.05) { const px = x - nx * d, pz = z - nz * d; if (!hard(px - nx * 0.25, pz - nz * 0.25)) return off(px, pz) || ![0.25, 0.6, 1].every((q) => inPark(px - nx * q, pz - nz * q) && !hard(px - nx * q, pz - nz * q)) ? -1 : d; } return -1; };
      const pts: { t: number; d: number }[] = []; let at = 0;
      const covered = (a: number, b: number): void => { const m = Math.max(1, Math.round((b - a) * l / 0.25)); for (let s = 0; s <= m; s++) { const t = a + (b - a) * s / m; pts.push({ t, d: depth(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) }); } };
      for (const [a, b] of freeRuns(x0, z0, x1, z1, off)) { if (a > at + 1e-4) covered(at, a); pts.push({ t: a, d: 0 }, { t: b, d: 0 }); at = b; }
      if (at < 1 - 1e-4) covered(at, 1);
      let run: Line = [], last = -1;
      const flush = (): void => { const e = simplify(run, 0.04); for (let k = 0; k + 3 < e.length; k += 2) if (Math.hypot(e[k + 2] - e[k], e[k + 3] - e[k + 1]) > 0.02) out.push(e.slice(k, k + 4)); run = []; };
      for (const { t, d } of pts) { if (d < 0 || (run.length && Math.abs(d - last) > 0.3)) flush(); if (d >= 0) run.push(x0 + (x1 - x0) * t - nx * d, z0 + (z1 - z0) * t - nz * d); last = d; }
      flush();
    }
  });
  // stretches shorter than a metre and a half with nothing at either end are left out
  return joinShort(out, 1.5);
}
/** The line without the points that lie within `tol` m of the straight between the ones that stay. */
export function simplify(p: Line, tol: number): Line {
  const n = p.length / 2; if (n < 3) return p;
  let far = 0, at = 0; for (let i = 1; i < n - 1; i++) { const d = pointSeg(p[2 * i], p[2 * i + 1], p[0], p[1], p[2 * n - 2], p[2 * n - 1]); if (d > far) { far = d; at = i; } }
  return far <= tol ? [p[0], p[1], p[2 * n - 2], p[2 * n - 1]] : [...simplify(p.slice(0, 2 * at + 2), tol).slice(0, -2), ...simplify(p.slice(2 * at), tol)];
}
/** Drops the runs of touching pieces that are shorter than `min` m in all. */
function joinShort(list: number[][], min: number): number[][] {
  const out: number[][] = []; let run: number[][] = [], len = 0;
  const flush = (): void => { if (len >= min) out.push(...run); run = []; len = 0; };
  for (const k of list) { const e = run[run.length - 1]; if (e && Math.hypot(e[2] - k[0], e[3] - k[1]) > 0.03) flush(); run.push(k); len += Math.hypot(k[2] - k[0], k[3] - k[1]); }
  flush(); return out;
}
