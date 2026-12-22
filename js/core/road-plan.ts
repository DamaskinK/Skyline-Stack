/*
 * File:    js/core/road-plan.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Road plan of a plot from OpenStreetMap: carriageways, junctions, markings.
 */
// The road plan of a plot (S0007 01), plain data, no Three.js: the plot's OpenStreetMap extract in, the roads as the player sees them and the vehicles
// follow them out. Everything is read from the OSM data the level build keeps (lanes, lanes:forward/backward, oneway, busway and bus:lanes, cycleway*,
// highway=crossing and highway=traffic_signals nodes, parking polygons, route relations); nothing is guessed that the data says.
//  - Carriageways: the OSM ways of one street joined end to end where they run on into each other (OSM splits a street at every tag change), one centre
//    line each, smoothed at the joints, with the lane list of every part (direction, kind, lateral offset).
//  - Junctions: OSM nodes where three or more carriageways meet (or two meet at an angle), with their arms, the mouth of every arm (where its markings end),
//    and, where OSM has traffic signals, two signal phases.
//  - Crossings: only on OSM crossing nodes; marked ones are zebras, unmarked ones are kept but not drawn.
//  - Markings: centre lines, lane dividers and edge lines as continuous polylines along each carriageway, cut only at junction mouths, crossings, other
//    carriageways, track beds and where the caller wants no paint; stop lines at the signalled arms.
//  - Bike strips: OSM cycleways joined into continuous smooth strips, and the on-street bike lanes OSM tags.
//  - Bus and tram lines and parking bays as OSM has them (the traffic and parking tickets build on them).
// Frame: metres, x east, z south. A lateral offset is positive to the right of a line's direction (offsetLine, the traffic sim's lane offset).
// Deterministic: no random numbers.
import { lineLength, pointInRing, pointLine, pointSeg, ringBox, roadLine } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import { crossingLines, LINE_SKEW, lineOf, MAIN_SKEW, pieces } from './crossing-lines.js';
import { junctionFills } from './junction-fill.js';
import type { OsmExtract, OsmRoad } from '../types.js';
import type { Bay, CarPark } from './parking.js';

export const EDGE_IN = 0.3;          // m: an edge line lies this far inside the carriageway edge
export const DASH: [number, number] = [3, 6];       // m: dash and gap of a centre line or lane divider
export const PAINT_W = 0.14;         // m: width of a painted line
export const JOINT_DEV = 0.25;       // m: how far the centre line may leave the OSM node where two ways of one street meet at an angle (the joint is rounded within it)
export const CONTINUE_DEG = 40;      // two ways that meet at a node and bend less than this are one street
export const BIKE_MIN = 8;          // m: the shortest cycleway piece drawn
export const FORK_DEG = 35;          // an arm closer than this to another one at a junction forks off it (a slip road): no mouth between the two
export const MIN_PIECE = 1.5;        // m: a marking piece shorter than this after the cuts is left out (no loose fragments)
export const ZEBRA_DEPTH = 3.4;      // m: depth of the zebra stripes along the street
export const MOVE_MAX = 12;          // m: a crossing OSM tags on a junction node is drawn at most this far out on an arm
export const STOP_GAP = 1.1;         // m: a stop line lies this far before the stripes (S0040: everywhere, parallel to them)
export const LINE_SHIFT = 5;         // m: a crossing line moves at most this far along its street to a place where its ends meet the kerbs
export const STRAY_REACH = 14;       // m: a crossing node no footway runs over gives way to a real crossing of the same carriageway this close
export const ZEBRA_MIN_W = 2.4;      // m: a zebra squeezed narrower than this (a track bed beside it) is not drawn
export const STOP_MIN = 1.5;         // m: a stop line squeezed shorter than this by a track bed is not drawn
export const BIKE_W = 1.5, BIKE_OFF = 0.15 + BIKE_W / 2;      // an on-street bike lane: width, and its centre from the carriageway edge (outside the kerb, the street profile of S0004 18)
const STEP = 0.5;                    // m: sampling step of the cuts along a line

export type Dir = 1 | -1 | 0;        // along the carriageway line, against it, both ways (a single shared lane)
export interface PlanLane { dir: Dir; kind: 'general' | 'bus'; off: number; w: number; turn?: string }       // turn: the turns OSM allows from the lane (turn:lanes, e.g. 'left;through'), S0007 08
export interface CarriagewayPart { road: number; s0: number; s1: number; lanes: PlanLane[] }
export interface Carriageway { id: number; k: OsmRoad['k']; roads: number[]; p: Line; w: number; oneway: boolean; closed: boolean; parts: CarriagewayPart[]; ends: [EndKind, EndKind]; name?: string }
/** What a carriageway's start and end lead to (S0007 02): a junction, out of the extract, into a car park (a parking polygon or a service road at its end: traffic enters and
 *  leaves there), or nowhere (a street that stops at a pedestrian zone; a loop has none). */
export type EndKind = 'junction' | 'edge' | 'parking' | 'dead';
export interface JunctionArm { cw: number; s: number; sign: 1 | -1; tx: number; tz: number; w: number; clear: number; mouth: number; right: number; left: number; group: 0 | 1; stop?: number; sx?: number; sz?: number }    // s: arc of the node on the carriageway, sign: the arm runs toward +s or -s; clear: where its edges leave the other arms, mouth: where its lane lines start, right / left: where its edge line on that side starts (seen along the arm)
export interface RoadJunction { x: number; z: number; arms: JunctionArm[]; signal: boolean; cluster: number }
export interface RoadCrossing { x: number; z: number; rot: number; w: number; tx: number; tz: number; kind: 'zebra' | 'unmarked'; signal: boolean; node: [number, number]; road: number; cw: number; s: number; junction: number; arm: number; moved?: boolean; reach?: number[]; line?: number; pad?: number }      // moved: OSM put the node in the middle of the junction, the zebra lies on the arm the footway crosses; line: S0040, the crossing line it is a piece of; pad: m a vehicle stops farther out because the stripes lie askew to its lanes; reach: the OSM roads of other carriageways its stripes run onto (a crossing at a corner)
export interface StopLine { x: number; z: number; rot: number; w: number; junction: number; arm: number }       // x, z: the end of the line at the carriageway centre; it runs `w` m to the left of `rot` (the incoming lanes)
export interface Marking { kind: 'centre' | 'lane' | 'edge'; cw: number; p: Line; w: number; dash?: [number, number]; phase?: number; bus?: boolean }
export interface BikeStrip { p: Line; w: number; cycleway: boolean; ow?: boolean }       // ow: a one-way cycleway, ridden along p (S0007 09)
export interface TransitLine { k: 'bus' | 'tram'; ref: string; from?: string; to?: string; p: Line[] }
export interface ParkingBay { ring: Ring; kind: 'lot' | 'kerb' }
export interface RoadPlan {
  carriageways: Carriageway[]; junctions: RoadJunction[]; crossings: RoadCrossing[]; stopLines: StopLine[]; markings: Marking[]; bikes: BikeStrip[];
  skipped: [number, number][];      // marked OSM crossings not drawn: on a junction node with no arm that has room for the stripes clear of the other carriageways, or squeezed by a track bed under ZEBRA_MIN_W
  lines: TransitLine[]; parking: ParkingBay[];
  bays?: Bay[]; carParks?: CarPark[];      // S0007 05: the parking bays and the car parks with life (js/core/parking.ts, filled by the near-ring plan)
}
export interface RoadPlanOptions { clear?: (x: number, z: number) => boolean }       // clear: no lines or on-street bike lanes here (the construction site, the edge of the extract); cycleways follow their OSM ways

const isCar = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street' || r.k === 'lane';
const isMarked = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street';
const isCycleway = (r: OsmRoad): boolean => r.bike === 2 && (r.k === 'path' || r.k === 'walk');
const keyOf = (x: number, z: number): string => `${Math.round(x * 5)},${Math.round(z * 5)}`;
const rev = (p: Line): Line => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
const cumOf = (p: Line): number[] => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return c; };
const int = (v: string | undefined): number => { const n = parseInt(v ?? '', 10); return n > 0 ? n : 0; };

// ── a line with its arc lengths and its mitred normals (right of the direction), for points at an arc and a lateral offset ──
interface Path { p: Line; cum: number[]; len: number; nx: number[]; nz: number[]; mk: number[]; sx: number[]; sz: number[] }     // nx, nz, mk: mitred normal and its length factor at each vertex; sx, sz: right normal of each segment
function pathOf(p: Line): Path {
  const n = p.length / 2, cum = cumOf(p), sx: number[] = [], sz: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1], l = Math.hypot(dx, dz);
    if (l > 1e-9) { sx.push(-dz / l); sz.push(dx / l); } else { sx.push(sx.length ? sx[sx.length - 1] : 0); sz.push(sz.length ? sz[sz.length - 1] : 1); }
  }
  const nx: number[] = [], nz: number[] = [], mk: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 2, i);
    let mx = sx[a] + sx[b], mz = sz[a] + sz[b]; const ml = Math.hypot(mx, mz);
    if (ml < 1e-9) { mx = sx[a]; mz = sz[a]; } else { mx /= ml; mz /= ml; }
    nx.push(mx); nz.push(mz); mk.push(1 / Math.max(0.5, mx * sx[a] + mz * sz[a]));
  }
  return { p, cum, len: cum[cum.length - 1], nx, nz, mk, sx, sz };
}
/** Segment index k (from vertex k to k + 1) and fraction of arc s. */
function locate(P: Path, s: number): [number, number] {
  const c = P.cum; let lo = 1, hi = c.length - 1;
  if (s <= 0) return [0, 0];
  if (s >= P.len) return [c.length - 2, 1];
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; }
  const l = c[lo] - c[lo - 1]; return [lo - 1, l > 1e-9 ? (s - c[lo - 1]) / l : 0];
}
/** The point at arc s, `off` m to the right (on the parallel of its segment; at a vertex the mitre point, where the parallels of both segments meet); its unit direction. */
function pointAt(P: Path, s: number, off = 0): [number, number, number, number] {
  const [k, f] = locate(P, s), p = P.p, x0 = p[2 * k], z0 = p[2 * k + 1], x1 = p[2 * k + 2], z1 = p[2 * k + 3], l = Math.hypot(x1 - x0, z1 - z0) || 1;
  const v = f <= 1e-9 ? k : f >= 1 - 1e-9 ? k + 1 : -1, nx = v >= 0 ? P.nx[v] * P.mk[v] : P.sx[k], nz = v >= 0 ? P.nz[v] * P.mk[v] : P.sz[k];
  return [x0 + (x1 - x0) * f + nx * off, z0 + (z1 - z0) * f + nz * off, (x1 - x0) / l, (z1 - z0) / l];
}
/** The offset line between arcs a and b: the end points interpolated, the vertices between moved along their mitred normals. */
function offsetRun(P: Path, a: number, b: number, off: number): Line {
  const out: number[] = [], [x0, z0] = pointAt(P, a, off); out.push(x0, z0);
  for (let i = 1; i + 1 < P.cum.length; i++) if (P.cum[i] > a + 1e-6 && P.cum[i] < b - 1e-6) out.push(P.p[2 * i] + P.nx[i] * P.mk[i] * off, P.p[2 * i + 1] + P.nz[i] * P.mk[i] * off);
  const [x1, z1] = pointAt(P, b, off); out.push(x1, z1);
  return fine(tidy(unfold(tidy(out))));       // (fine: a vertex left turning more than FINE_DEG where unfold dropped one, rounded a few cm deep)
}
/** Drops a vertex within 5 cm of the one before (a run that ends right beside a mitred vertex): such a stub would turn the line at random. The end points stay. */
function tidy(p: Line): Line {
  const o = [p[0], p[1]], n = p.length / 2;
  for (let i = 1; i < n; i++) {
    const x = p[2 * i], z = p[2 * i + 1], near = Math.hypot(x - o[o.length - 2], z - o[o.length - 1]) < 0.05;
    if (!near) o.push(x, z); else if (i === n - 1 && o.length > 2) { o[o.length - 2] = x; o[o.length - 1] = z; }
  }
  return o.length >= 4 ? o : p;
}
/** Drops the vertices where an offset line turns back (more than 90 degrees) over a stretch of under 0.5 m: the parallel of a segment overshoots the mitre point on the inner
 *  side of a bend when a run ends just short of a vertex there. */
function unfold(p: Line): Line {
  const o = p.slice();
  for (let guard = 0; guard < 50; guard++) {
    let hit = -1;
    for (let i = 1; i + 1 < o.length / 2; i++) {
      const ax = o[2 * i] - o[2 * i - 2], az = o[2 * i + 1] - o[2 * i - 1], bx = o[2 * i + 2] - o[2 * i], bz = o[2 * i + 3] - o[2 * i + 1];
      if (ax * bx + az * bz < 0 && Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) < 0.5) { hit = i; break; }
    }
    if (hit < 0) break;
    o.splice(2 * hit, 2);
  }
  return o;
}
/** Arc of the point on the path nearest to (x, z), and its distance. */
function project(P: Path, x: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity }; const p = P.p;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best.d) best = { s: P.cum[i / 2] + t * Math.sqrt(l2), d };
  }
  return best;
}

// ── a grid of line segments, for "is this point on another carriageway" ──
interface SegGrid { cell: number; map: Map<string, number[]>; segs: number[][] }       // segs: x0, z0, x1, z1, half width, owner, square start, square end
function segGrid(lines: { p: Line; h: number; owner: number }[], cell = 12): SegGrid {
  const map = new Map<string, number[]>(), segs: number[][] = [];
  for (const { p, h, owner } of lines) for (let i = 0; i + 3 < p.length; i += 2) {
    const k = segs.length; segs.push([p[i], p[i + 1], p[i + 2], p[i + 3], h, owner, i === 0 ? 1 : 0, i + 4 >= p.length ? 1 : 0]);
    const m = h + 1, x0 = Math.floor((Math.min(p[i], p[i + 2]) - m) / cell), x1 = Math.floor((Math.max(p[i], p[i + 2]) + m) / cell), z0 = Math.floor((Math.min(p[i + 1], p[i + 3]) - m) / cell), z1 = Math.floor((Math.max(p[i + 1], p[i + 3]) + m) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const key = `${gx},${gz}`; const l = map.get(key); if (l) l.push(k); else map.set(key, [k]); }
  }
  return { cell, map, segs };
}
/** Is (x, z) within the half width (+ grow) of a segment whose owner passes `skip`? */
function onGrid(g: SegGrid, x: number, z: number, grow: number, skip: (owner: number) => boolean): boolean {
  const l = g.map.get(`${Math.floor(x / g.cell)},${Math.floor(z / g.cell)}`); if (!l) return false;
  for (const k of l) {
    const s = g.segs[k]; if (skip(s[5])) continue;
    if (s[6] || s[7]) {       // a ribbon ends square at the end of its line
      const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz, t = l2 > 1e-12 ? ((x - s[0]) * dx + (z - s[1]) * dz) / l2 : 0;
      if ((s[6] && t < 0) || (s[7] && t > 1)) continue;
    }
    if (pointSeg(x, z, s[0], s[1], s[2], s[3]) < s[4] + grow) return true;
  }
  return false;
}

// ── lanes from the OSM tags ──
/** The lanes of a road as OSM tags them, seen along the road's own line: forward lanes on the right, backward lanes on the left (right-hand traffic). */
export function roadLanes(r: OsmRoad, w = r.w): PlanLane[] {
  const t = r.tg ?? {}, oneway = !!r.ow;
  let fw: number, bw: number, shared = false;
  const n = int(t.lanes) || r.ln || 0;
  if (oneway) fw = n || Math.max(1, Math.round(w / 3.4)), bw = 0;
  else {
    const lf = int(t['lanes:forward']), lb = int(t['lanes:backward']);
    if (lf && lb) { fw = lf; bw = lb; } else if (lf) { fw = lf; bw = Math.max(n - lf, 1); } else if (lb) { bw = lb; fw = Math.max(n - lb, 1); }
    else if (n === 1) { fw = 1; bw = 0; shared = true; } else if (n) { fw = Math.ceil(n / 2); bw = n - fw; } else { fw = 1; bw = 1; }
  }
  // travel lanes, left to right across the road (seen along the road line); for a one-way against its line (ow -1) the travel direction is -1
  const tdir: Dir = oneway ? (r.ow === -1 ? -1 : 1) : 1, total = fw + bw, lw = w / total, out: PlanLane[] = [];
  for (let i = 0; i < total; i++) {
    const dir: Dir = shared ? 0 : oneway ? tdir : i < bw ? -1 : 1;
    out.push({ dir, kind: 'general', off: -w / 2 + (i + 0.5) * lw, w: lw });
  }
  if (oneway && r.ow === -1) out.reverse();        // keep the list left to right
  markBusLanes(t, out, oneway, r.ow === -1);
  return out;
}
/** Bus lanes: bus:lanes / psv:lanes (one value per lane, left to right along the travel direction), lanes:bus / lanes:psv (count of right-most lanes), busway=lane / busway:<side>=lane. */
function markBusLanes(t: Record<string, string>, lanes: PlanLane[], oneway: boolean, against: boolean): void {
  const bus = (v: string): boolean => /^(designated|yes|permissive)$/.test(v.trim());
  const byDir = (d: Dir): PlanLane[] => { const l = lanes.filter((q) => q.dir === d); return d === -1 || (oneway && against) ? l.slice().reverse() : l; };     // left to right along the travel direction
  const travel = (fwd: boolean): Dir => (oneway ? (against ? -1 : 1) : fwd ? 1 : -1);
  for (const [suffix, fwd] of [['', true], [':forward', true], [':backward', false]] as const) {
    if (suffix === '' && !oneway) continue;
    const list = byDir(travel(fwd));
    for (const key of [`bus:lanes${suffix}`, `psv:lanes${suffix}`]) { const v = t[key]; if (v) v.split('|').forEach((x, i) => { if (list[i] && bus(x)) list[i].kind = 'bus'; }); }
    for (const key of [`lanes:bus${suffix}`, `lanes:psv${suffix}`]) { const k = int(t[key]); for (let i = 0; i < k && i < list.length; i++) list[list.length - 1 - i].kind = 'bus'; }
  }
  const side = (s: 'right' | 'left'): void => {       // a side of the way: right = the forward lanes (or the travel lanes of a one-way along its line)
    const fwd = s === 'right'; const list = oneway ? byDir(travel(true)) : byDir(fwd ? 1 : -1);
    if (!list.length) return; (oneway ? (fwd !== against ? list[list.length - 1] : list[0]) : list[list.length - 1]).kind = 'bus';
  };
  if (t.busway === 'lane' || t['busway:both'] === 'lane') { side('right'); if (!oneway) side('left'); }
  if (t['busway:right'] === 'lane') side('right');
  if (t['busway:left'] === 'lane') side('left');
  // S0007 08: turn:lanes (one value per lane, left to right along the travel direction), as bus:lanes
  for (const [suffix, fwd] of [['', true], [':forward', true], [':backward', false]] as const) {
    if (suffix === '' && !oneway) continue;
    const v = t[`turn:lanes${suffix}`], list = byDir(travel(fwd)); if (!v) continue;
    v.split('|').forEach((x, i) => { if (list[i] && x.trim()) list[i].turn = x.trim(); });
  }
}

// ── carriageways: ways joined end to end ──
interface Piece { road: number; flip: boolean }
function joinStrands(roads: OsmRoad[], pick: (r: OsmRoad) => boolean, canJoin: (a: OsmRoad, b: OsmRoad, dot: number, aEnd: boolean, bEnd: boolean) => boolean): Piece[][] {
  const ends = new Map<string, { i: number; end: boolean; dx: number; dz: number }[]>(), through = new Map<string, number>();
  roads.forEach((r, i) => {
    if (!pick(r) || r.p.length < 4) return;
    const n = r.p.length, add = (x: number, z: number, ax: number, az: number, end: boolean): void => { const l = Math.hypot(ax - x, az - z) || 1, k = keyOf(x, z), o = ends.get(k) || []; o.push({ i, end, dx: (ax - x) / l, dz: (az - z) / l }); ends.set(k, o); };
    add(r.p[0], r.p[1], r.p[2], r.p[3], false); add(r.p[n - 2], r.p[n - 1], r.p[n - 4], r.p[n - 3], true);
    for (let k = 2; k + 2 < n; k += 2) { const key = keyOf(r.p[k], r.p[k + 1]); through.set(key, (through.get(key) || 0) + 1); }
  });
  const next = new Map<string, { i: number; end: boolean }>();      // `${road}:${end}` -> the end it joins
  for (const [key, o] of ends) {
    // at a junction node every end runs on with its straightest partner only (the street through a T junction is one carriageway, the side street ends there)
    if (through.has(key) && o.length < 2) continue;
    const cand: { a: number; b: number; dot: number }[] = [];
    for (let a = 0; a < o.length; a++) for (let b = a + 1; b < o.length; b++) {
      const A = o[a], B = o[b], dot = A.dx * B.dx + A.dz * B.dz;
      if (A.i !== B.i && canJoin(roads[A.i], roads[B.i], dot, A.end, B.end)) cand.push({ a, b, dot });
    }
    const used = new Set<number>();
    for (const c of cand.sort((p, q) => p.dot - q.dot)) {
      if (used.has(c.a) || used.has(c.b)) continue;
      used.add(c.a); used.add(c.b); const A = o[c.a], B = o[c.b];
      next.set(`${A.i}:${A.end}`, { i: B.i, end: B.end }); next.set(`${B.i}:${B.end}`, { i: A.i, end: A.end });
    }
  }
  const used = new Set<number>(), out: Piece[][] = [];
  const walk = (start: number, flip: boolean): Piece[] => {
    const chain: Piece[] = [{ road: start, flip }]; used.add(start);
    for (;;) {
      const last = chain[chain.length - 1], exitEnd = !last.flip, nx = next.get(`${last.road}:${exitEnd}`);
      if (!nx || used.has(nx.i)) break;
      used.add(nx.i); chain.push({ road: nx.i, flip: nx.end });       // entering at its end: run it backwards
    }
    return chain;
  };
  roads.forEach((r, i) => {        // open chains first: start at a road end that joins nothing
    if (used.has(i) || !pick(r) || r.p.length < 4) return;
    if (!next.has(`${i}:false`)) out.push(walk(i, false)); else if (!next.has(`${i}:true`)) out.push(walk(i, true));
  });
  roads.forEach((r, i) => { if (!used.has(i) && pick(r) && r.p.length >= 4) out.push(walk(i, false)); });       // what is left are loops
  return out;
}
/** The joined line of a chain: every way's own street line (roadLine, the line the asphalt is drawn along), turned as the chain runs, only the joints rounded
 *  (within JOINT_DEV of the node; the rest of each line is already smooth). A chain whose ends meet is a loop and its closing joint is rounded too. */
function chainLine(roads: OsmRoad[], chain: Piece[], line: (r: OsmRoad) => Line): { p: Line; closed: boolean } {
  const pts: number[] = [], joints: number[] = [];
  chain.forEach((c, k) => {
    const l = line(roads[c.road]), q = c.flip ? rev(l) : l;
    if (k > 0) joints.push(pts.length / 2 - 1);
    pts.push(...(k > 0 ? q.slice(2) : q));
  });
  let p = dedupe(pts);
  const n = p.length, closed = n >= 8 && Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]) < 0.3;
  if (closed) {        // a loop (a roundabout): start it half way round so the closing joint is an inner vertex like the others
    const m = n / 2 - 1, h = Math.floor(m / 2), ring = p.slice(0, n - 2), rot = [...ring.slice(2 * h), ...ring.slice(0, 2 * h + 2)];
    return { p: fine(roundJoints(rot, [m - h, ...nearIdx(rot, pts, joints)])), closed };
  }
  return { p: fine(roundJoints(p, nearIdx(p, pts, joints))), closed };
}
/** A smoothed corner of a street line can still turn more than FINE_DEG at a vertex (the middle of a tight Bezier): those vertices are rounded once more, a few cm deep. */
export const FINE_DEG = 8;
function fine(p: Line): Line {
  for (let pass = 0; pass < 3; pass++) {
    const at: number[] = [];
    for (let i = 1; i + 1 < p.length / 2; i++) {
      const ax = p[2 * i] - p[2 * i - 2], az = p[2 * i + 1] - p[2 * i - 1], bx = p[2 * i + 2] - p[2 * i], bz = p[2 * i + 3] - p[2 * i + 1];
      if (Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) > FINE_DEG * Math.PI / 180) at.push(i);
    }
    if (!at.length) break;
    p = roundJoints(p, at, 0.05);
  }
  return p;
}
const dedupe = (p: Line): Line => { const o = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - o[o.length - 2], p[i + 1] - o[o.length - 1]) > 0.004) o.push(p[i], p[i + 1]); return o; };
/** The indices in `p` of the joint vertices given by their index in `src`. */
function nearIdx(p: Line, src: Line, idx: number[]): number[] {
  return idx.map((k) => { const x = src[2 * k], z = src[2 * k + 1]; let best = -1, d = 0.05; for (let i = 1; i + 1 < p.length / 2; i++) { const e = Math.hypot(p[2 * i] - x, p[2 * i + 1] - z); if (e < d) { d = e; best = i; } } return best; }).filter((i) => i > 0);
}
/** Rounds the vertices `at` of a polyline with a quadratic Bezier whose middle lies at most `JOINT_DEV` off the vertex (smoothLine of geometry2d, at chosen vertices only). */
function roundJoints(p: Line, at: number[], dev = JOINT_DEV): Line {
  const set = new Set(at), out = [p[0], p[1]], n = p.length / 2;
  for (let i = 1; i < n - 1; i++) {
    const vx = p[2 * i], vz = p[2 * i + 1];
    if (!set.has(i)) { out.push(vx, vz); continue; }
    const ax = vx - p[2 * i - 2], az = vz - p[2 * i - 1], bx = p[2 * i + 2] - vx, bz = p[2 * i + 3] - vz, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    const phi = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    if (phi < 0.02 || la < 1e-6 || lb < 1e-6) { out.push(vx, vz); continue; }
    const t = Math.min(2 * dev / Math.max(0.05, Math.sin(phi / 2)), 0.45 * la, 0.45 * lb);
    const x0 = vx - ax / la * t, z0 = vz - az / la * t, x1 = vx + bx / lb * t, z1 = vz + bz / lb * t, N = Math.max(2, Math.ceil(phi / 0.12));
    for (let k = 0; k <= N; k++) { const u = k / N, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u; out.push(w0 * x0 + w1 * vx + w2 * x1, w0 * z0 + w1 * vz + w2 * z1); }
  }
  out.push(p[2 * n - 2], p[2 * n - 1]);
  return dedupe(out);
}

// ── the plan ──
export function buildRoadPlan(osm: OsmExtract, opts: RoadPlanOptions = {}): RoadPlan {
  const roads = osm.roads, clear = opts.clear ?? ((): boolean => false);
  const plan: RoadPlan = { carriageways: [], junctions: [], crossings: [], stopLines: [], markings: [], bikes: [], skipped: [], lines: [], parking: [] };

  // carriageways: car ways joined where two ways of one street meet (same kind of way, both two-way or one-way the same way round, a bend under CONTINUE_DEG)
  const cosJoin = Math.cos((180 - CONTINUE_DEG) * Math.PI / 180);
  const chains = joinStrands(roads, isCar, (a, b, dot, aEnd, bEnd) => {
    if (dot > cosJoin || isMarked(a) !== isMarked(b) || Math.abs(a.w - b.w) > 0.3) return false;      // a width change ends the carriageway (its edge lines step there)
    if (!a.ow !== !b.ow) return false;
    if (a.ow && b.ow) { const aOut = aEnd ? a.ow > 0 : a.ow < 0, bOut = bEnd ? b.ow > 0 : b.ow < 0; if (aOut === bOut) return false; }       // one leaves the node, the other comes in
    return true;
  });
  const cwOf = new Map<number, number>();
  for (const chain of chains) {
    // a one-way chain runs in its travel direction
    const r0 = roads[chain[0].road];
    let ch = chain;
    if (r0.ow && ((r0.ow > 0) === chain[0].flip)) ch = chain.slice().reverse().map((c) => ({ road: c.road, flip: !c.flip }));
    const w = Math.max(...ch.map((c) => roads[c.road].w));
    const { p, closed } = chainLine(roads, ch, (r) => roadLine(r.p, r.w));
    const P = pathOf(p), id = plan.carriageways.length;
    const parts: CarriagewayPart[] = [];
    let s = 0;
    ch.forEach((c, k) => {
      const r = roads[c.road], last = k === ch.length - 1;
      const end = last ? P.len : project(P, c.flip ? r.p[0] : r.p[r.p.length - 2], c.flip ? r.p[1] : r.p[r.p.length - 1]).s;
      let lanes = roadLanes(r, w);
      if (c.flip) lanes = lanes.map((l) => ({ ...l, dir: (-l.dir) as Dir, off: -l.off })).reverse();
      parts.push({ road: c.road, s0: s, s1: Math.max(s, end), lanes }); s = Math.max(s, end);
      cwOf.set(c.road, id);
    });
    plan.carriageways.push({ id, k: r0.k, roads: ch.map((c) => c.road), p, w, oneway: !!r0.ow, closed, parts, ends: ['dead', 'dead'], ...(r0.n ? { name: r0.n } : {}) });
  }
  const paths = plan.carriageways.map((c) => pathOf(c.p));

  planJunctions(plan, roads, paths, cwOf);
  planEnds(plan, osm);
  planCrossings(plan, osm, paths, cwOf);
  planSignals(plan, osm, paths);
  planMarkings(plan, osm, paths, clear);
  plan.bikes = planBikes(osm, plan, paths, clear);
  plan.lines = (osm.routes ?? []).map((r) => ({ k: r.k, ref: r.ref, ...(r.from ? { from: r.from } : {}), ...(r.to ? { to: r.to } : {}), p: r.p.map((q) => q.slice()) }));
  plan.parking = (osm.parking ?? []).map((g) => ({ ring: g.p.slice(), kind: g.pk === 'street_side' || g.pk === 'lane' || g.pk === 'on_kerb' || g.pk === 'half_on_kerb' ? 'kerb' : 'lot' }));
  return plan;
}

// ── junctions: where carriageways meet ──
const radius = (w: number): number => (w >= 10 ? 6 : w >= 7 ? 4.5 : 3.2);     // the corner radius of junction-fill.ts
function planJunctions(plan: RoadPlan, roads: OsmRoad[], paths: Path[], cwOf: Map<number, number>): void {
  // arms of the marked carriageways at every OSM node they pass or end at
  const nodes = new Map<string, { x: number; z: number; arms: JunctionArm[] }>();
  // a way that ends on the line of another carriageway between its nodes (a tail cut at the street it merges into, as Juzna trieda by trimJuzna, S0007 02) meets it there too
  const marked = roads.map((r, ri) => ({ r, ri, cw: cwOf.get(ri), box: ringBox(r.p) })).filter((o) => isMarked(o.r) && o.r.p.length >= 4 && o.cw !== undefined);
  const extra = new Map<number, [number, number][]>();
  for (const a of marked) for (const [x, z] of [[a.r.p[0], a.r.p[1]], [a.r.p[a.r.p.length - 2], a.r.p[a.r.p.length - 1]]]) for (const b of marked) {
    if (b.cw === a.cw || x < b.box[0] - 1 || x > b.box[2] + 1 || z < b.box[1] - 1 || z > b.box[3] + 1 || pointLine(x, z, b.r.p) > 0.3) continue;
    let vertex = false; for (let i = 0; i < b.r.p.length; i += 2) if (Math.hypot(b.r.p[i] - x, b.r.p[i + 1] - z) < 0.3) vertex = true;
    if (!vertex) { const l = extra.get(b.ri) ?? []; l.push([x, z]); extra.set(b.ri, l); }
  }
  roads.forEach((r, ri) => {
    if (!isMarked(r) || r.p.length < 4) return;
    const cw = cwOf.get(ri); if (cw === undefined) return;
    const P = paths[cw], c = plan.carriageways[cw], pts = [...r.p, ...(extra.get(ri) ?? []).flat()], n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const x = pts[2 * i], z = pts[2 * i + 1], key = keyOf(x, z);
      const { s } = project(P, x, z);
      const nd = nodes.get(key) || nodes.set(key, { x, z, arms: [] }).get(key) as { x: number; z: number; arms: JunctionArm[] };
      for (const sign of [1, -1] as const) {
        const far = s + sign * 6;
        if (!c.closed && (far < -1e-6 || far > P.len + 1e-6)) { if ((sign > 0 && P.len - s < 1) || (sign < 0 && s < 1)) continue; }
        const [qx, qz] = pointAt(P, Math.max(0, Math.min(P.len, s + sign * Math.min(6, sign > 0 ? P.len - s : s)))), l = Math.hypot(qx - x, qz - z); if (l < 0.5) continue;
        if (nd.arms.some((a) => a.cw === cw && a.sign === sign && Math.abs(a.s - s) < 0.5)) continue;       // two ways of one carriageway share the node: its arms are counted once
        nd.arms.push({ cw, s, sign, tx: (qx - x) / l, tz: (qz - z) / l, w: c.w, clear: 0, mouth: 0, right: 0, left: 0, group: 0 });
      }
    }
  });
  for (const nd of nodes.values()) {
    const cws = new Set(nd.arms.map((a) => a.cw));
    if (nd.arms.length < 3 && cws.size < 2) continue;         // a plain point of one carriageway
    if (nd.arms.length < 2) continue;
    // the mouth of every arm: where its edge on the side of another arm clears that arm's carriageway (the corner of the two edge lines), plus the tangent of the
    // rounded corner. An arm that forks off at a narrow angle (a slip road) sets no mouth: the lines are cut only where they run over its carriageway.
    for (const A of nd.arms) {
      let cl = 0, right = 0, left = 0;
      for (const B of nd.arms) {
        if (B === A || (B.cw === A.cw && B.sign === -A.sign && Math.abs(B.s - A.s) < 0.5)) continue;       // itself, or its own carriageway running on through the node
        const cos = A.tx * B.tx + A.tz * B.tz, th = Math.acos(Math.max(-1, Math.min(1, cos)));
        if (th > 170 * Math.PI / 180) continue;                // the same street running on
        const sin = Math.sin(th), hA = A.w / 2, hB = B.w / 2, t = Math.max(0, (hB + hA * cos) / sin), tau = th < 150 * Math.PI / 180 ? Math.min(8, radius(Math.max(A.w, B.w)) / Math.tan(th / 2)) : 0;
        cl = Math.max(cl, Math.min(25, t));
        if (th < FORK_DEG * Math.PI / 180) continue;           // a fork: its asphalt is clear of the lines (see planMarkings), no mouth
        const m = Math.min(25, t + tau) + 0.5;
        if (-A.tz * B.tx + A.tx * B.tz > 0) right = Math.max(right, m); else left = Math.max(left, m);
      }
      A.clear = cl; A.right = right; A.left = left; A.mouth = Math.max(right, left);
    }
    plan.junctions.push({ x: nd.x, z: nd.z, arms: nd.arms, signal: false, cluster: -1 });
  }
}

/** The end kinds of every carriageway: a junction node with another carriageway's arm, beyond the extract (2 m inside its edge), a car park (within PARK_REACH of a parking
 *  polygon, or touching a service road that is not part of a junction), else dead. */
export const PARK_REACH = 8;
function planEnds(plan: RoadPlan, osm: OsmExtract): void {
  const lots = (osm.parking ?? []).filter((g) => g.p.length >= 6).map((g) => ({ r: g.p, loop: [...g.p, g.p[0], g.p[1]], box: ringBox(g.p) }));
  plan.carriageways.forEach((c, ci) => {
    if (c.closed) { c.ends = ['junction', 'junction']; return; }
    c.ends = ([false, true] as const).map((atEnd): EndKind => {
      const x = atEnd ? c.p[c.p.length - 2] : c.p[0], z = atEnd ? c.p[c.p.length - 1] : c.p[1];
      if (Math.max(Math.abs(x), Math.abs(z)) > osm.half - 2) return 'edge';
      if (plan.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < 1 && j.arms.some((a) => a.cw !== ci))) return 'junction';
      if (lots.some((g) => x > g.box[0] - PARK_REACH && x < g.box[2] + PARK_REACH && z > g.box[1] - PARK_REACH && z < g.box[3] + PARK_REACH && (pointInRing(g.r, x, z) || pointLine(x, z, g.loop) < PARK_REACH))) return 'parking';
      if (plan.carriageways.some((o, oi) => oi !== ci && o.k === 'lane' && pointLine(x, z, o.p) < 1)) return 'parking';
      if (plan.carriageways.some((o, oi) => oi !== ci && pointLine(x, z, o.p) < 1)) return 'junction';       // a service road meeting a service road, a lane at a street (no marked junction there)
      return 'dead';
    }) as [EndKind, EndKind];
  });
}

// ── crossings: on the OSM crossing nodes of the carriageways ──
export const markedCrossing = (c: { c: string; m?: string; r?: string }): boolean => {
  if (c.m === 'no' || /^(unmarked|no|informal)$/.test(c.c)) return false;
  return /^(marked|zebra|uncontrolled|traffic_signals)$/.test(c.c) || (!!c.m && c.m !== 'no') || c.r === 'zebra';
};
function planCrossings(plan: RoadPlan, osm: OsmExtract, paths: Path[], cwOf: Map<number, number>): void {
  const rails = segGrid((osm.rails ?? []).map((r, i) => ({ p: r.p, h: 1.6, owner: i })));
  const foot = osm.roads.filter((r) => r.k === 'path' || r.k === 'walk');
  const cars = osm.roads.flatMap((r, ri) => { const cw = cwOf.get(ri); if (!isCar(r) || cw === undefined) return []; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (let i = 0; i < r.p.length; i += 2) { x0 = Math.min(x0, r.p[i]); x1 = Math.max(x1, r.p[i]); z0 = Math.min(z0, r.p[i + 1]); z1 = Math.max(z1, r.p[i + 1]); } return [{ ri, p: roadLine(r.p, r.w), h: r.w / 2, cw, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2 + r.w }]; });      // (the street line as drawn)
  const houses = (osm.buildings ?? []).filter((b) => b.p.length >= 6).map((b) => ({ r: b.p, loop: [...b.p, b.p[0], b.p[1]], box: ringBox(b.p) }));
  for (const q of osm.crossings ?? []) {
    const [x, z] = q.p;
    // the carriageway the node lies on (the node is a vertex of the OSM way)
    let best: { ri: number; d: number } | null = null;
    osm.roads.forEach((r, ri) => { if (!isCar(r) || !cwOf.has(ri)) return; const d = pointLine(x, z, r.p); if (d < 0.6 && (!best || d < best.d)) best = { ri, d }; });
    if (!best) continue;
    const road0 = (best as { ri: number }).ri, kind = markedCrossing(q) ? 'zebra' : 'unmarked', signal = q.c === 'traffic_signals';
    // the stripes across carriageway cw at arc sA: they stop short of a track bed and a house wall (a service road into a courtyard, S0007 02), and of another carriageway's
    // asphalt beside the crossing (the other half of a dual carriageway, a street at the corner) unless that would leave less than 60 % of the width
    const walls = houses.filter((b) => x > b.box[0] - 15 && x < b.box[2] + 15 && z > b.box[1] - 15 && z < b.box[3] + 15);
    const off = (px: number, pz: number): boolean => walls.every((b) => !pointInRing(b.r, px, pz) && pointLine(px, pz, b.loop) > 0.25);
    const across = (cw: number, sA: number, others: boolean): { cx: number; cz: number; tx: number; tz: number; lo: number; hi: number; h: number } => {
      const P = paths[cw], c = plan.carriageways[cw], h = c.w / 2 - 0.35, [cx, cz, tx, tz] = pointAt(P, Math.max(0, Math.min(P.len, sA))), rx = -tz, rz = tx;
      // (a carriageway that passes within the zebra's depth of the OSM node is one the crossing reaches at a corner: the stripes may run onto it)
      const near = cars.filter((o) => o.cw !== cw && Math.abs(o.x - cx) < o.r + c.w && Math.abs(o.z - cz) < o.r + c.w && pointLine(x, z, o.p) >= o.h + ZEBRA_DEPTH / 2);
      const stretch = (withCars: boolean): [number, number] => {
        const free = (u: number): boolean => [-1, -0.5, 0, 0.5, 1].every((f) => { const v = f * ZEBRA_DEPTH / 2, px = cx + rx * u + tx * v, pz = cz + rz * u + tz * v; return !onGrid(rails, px, pz, 0.15, () => false) && off(px, pz) && (!withCars || near.every((o) => pointLine(px, pz, o.p) > o.h + 0.15)); });
        let u0 = 0;            // from the node out (from the nearest free point when the node itself lies on the bed)
        for (let k = 1; !free(u0) && k <= 2 * h / 0.1; k++) { const u = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1; if (Math.abs(u) <= h && free(u)) u0 = u; }
        if (!free(u0)) return [0, 0];
        let lo = u0, hi = u0;
        while (hi + 0.1 <= h && free(hi + 0.1)) hi += 0.1;
        while (lo - 0.1 >= -h && free(lo - 0.1)) lo -= 0.1;
        if (hi + 0.1 > h && free(h)) hi = h;            // free up to the kerb: the stripes end 0.35 m inside it, as on every zebra
        if (lo - 0.1 < -h && free(-h)) lo = -h;
        return [lo, hi];
      };
      let [lo, hi] = others ? stretch(true) : [0, 0];
      if (hi - lo < 1.2 * h) [lo, hi] = stretch(false);
      if (hi - lo < 1) { lo = -h; hi = h; }
      return { cx, cz, tx, tz, lo, hi, h };
    };
    const push = (cw: number, sA: number, road: number, A: ReturnType<typeof across>, moved: boolean): void => {
      const mid = (A.lo + A.hi) / 2;
      plan.crossings.push({ x: A.cx - A.tz * mid, z: A.cz + A.tx * mid, rot: Math.atan2(A.tx, A.tz), w: A.hi - A.lo, tx: A.tx, tz: A.tz, kind, signal, node: [x, z], road, cw, s: sA, junction: -1, arm: -1, ...(moved ? { moved } : {}) });
    };
    // OSM sometimes tags the junction node itself: the zebra goes onto the arm the footway through the node crosses, just outside the junction, on out along
    // that arm (or the next most crossing one) until its stripes clear the other carriageways
    const j = plan.junctions.find((o) => Math.hypot(o.x - x, o.z - z) < 0.3);
    if (!j) {
      const cw = cwOf.get(road0) as number, P = paths[cw];
      // a zebra whose end touches a house wall (a service road into a courtyard) steps along its street, at most 0.3 m, until it clears the wall
      const wallFree = (s: number): boolean => { const [cx, cz, tx, tz] = pointAt(P, s); return [-1, -0.5, 0, 0.5, 1].every((f) => off(cx + tx * f * ZEBRA_DEPTH / 2, cz + tz * f * ZEBRA_DEPTH / 2)); };
      let sA = project(P, x, z).s;
      if (!wallFree(sA)) { const d = [0.1, -0.1, 0.2, -0.2, 0.3, -0.3].find((e) => wallFree(sA + e)); if (d !== undefined) sA += d; }
      const A = across(cw, sA, true);
      if (kind === 'zebra' && A.hi - A.lo < ZEBRA_MIN_W) { plan.skipped.push([x, z]); continue; }      // a sliver beside a track bed (S0007 02): no zebra
      push(cw, sA, road0, A, false); continue;
    }
    const fw = foot.find((r) => { for (let i = 0; i < r.p.length; i += 2) if (Math.hypot(r.p[i] - x, r.p[i + 1] - z) < 0.3) return true; return false; });
    let fx = 0, fz = 0;
    if (fw) { let k = 0; for (let i = 0; i < fw.p.length; i += 2) if (Math.hypot(fw.p[i] - x, fw.p[i + 1] - z) < 0.3) k = i; const a = Math.max(0, k - 2), b = Math.min(fw.p.length - 2, k + 2), l = Math.hypot(fw.p[b] - fw.p[a], fw.p[b + 1] - fw.p[a + 1]) || 1; fx = (fw.p[b] - fw.p[a]) / l; fz = (fw.p[b + 1] - fw.p[a + 1]) / l; }
    let placed = false;
    for (const arm of j.arms.slice().sort((A, B) => Math.abs(A.tx * fx + A.tz * fz) - Math.abs(B.tx * fx + B.tz * fz))) {
      for (let k = 0; k <= 8 && !placed; k++) {
        const sA = arm.s + arm.sign * (arm.clear + ZEBRA_DEPTH / 2 + 0.3 + k * 0.5), A = across(arm.cw, sA, true);
        if (sA < 0 || sA > paths[arm.cw].len || Math.hypot(A.cx - x, A.cz - z) > MOVE_MAX) break;       // (further out it is not the crossing of this node: a node inside a big junction gets none)
        if (A.hi - A.lo >= 1.6 * A.h - 0.01 && cars.every((o) => o.cw === arm.cw || pointLine(A.cx, A.cz, o.p) > o.h + ZEBRA_DEPTH / 2)) { push(arm.cw, sA, plan.carriageways[arm.cw].roads[0], A, true); placed = true; }
      }
      if (placed) break;
    }
    if (!placed && kind === 'zebra') plan.skipped.push([x, z]);
  }
  layLines(plan, osm, paths, cwOf, cars.map((o) => ({ p: o.p, h: o.h })), (px, pz) => !onGrid(rails, px, pz, 0.15, () => false), houses);
  // two zebras of one carriageway closer than their depth (a crossing drawn twice) are one, between them
  const out: RoadCrossing[] = [];
  for (const c of plan.crossings) {
    const twin = c.kind === 'zebra' ? out.find((o) => o.kind === 'zebra' && o.cw === c.cw && Math.abs(o.s - c.s) < ZEBRA_DEPTH + 0.6 && !(c.line !== undefined && c.line === o.line)) : undefined;
    if (!twin) { out.push(c); continue; }
    twin.signal ||= c.signal;
    if (twin.line !== undefined) continue;                      // (a piece of a crossing line stays as it lies)
    if (c.line !== undefined) { Object.assign(twin, c, { signal: twin.signal }); continue; }
    if (c.moved) continue;                                      // a crossing moved off the junction node gives way to a real one beside it
    if (twin.moved) { Object.assign(twin, c, { signal: twin.signal }); continue; }
    twin.s = (twin.s + c.s) / 2; twin.x = (twin.x + c.x) / 2; twin.z = (twin.z + c.z) / 2;
  }
  plan.crossings = out;
  // two zebras over carriageways that meet (OSM nodes a few metres apart at a fork or a corner) must not lie on each other: the stripes of one stop short of the other,
  // keeping its OSM node. Where neither can (the two ways of a fork still overlap there, S0007 02) and the stripes of one cover the node of the other, the two are one
  // crossing: the one that covers the other's node is kept.
  const zs = plan.crossings.filter((c) => c.kind === 'zebra'), gone = new Set<RoadCrossing>();
  const covers = (a: RoadCrossing, b: RoadCrossing): boolean => { const dx = b.node[0] - a.x, dz = b.node[1] - a.z; return Math.abs(dx * a.tx + dz * a.tz) <= ZEBRA_DEPTH / 2 && Math.abs(-dx * a.tz + dz * a.tx) <= a.w / 2; };
  for (let i = 0; i < zs.length; i++) for (let k = 0; k < i; k++) {
    const A = zs[i], B = zs[k];
    if (gone.has(A) || gone.has(B) || !zebraOverlap(A, B, 0.05)) continue;
    if (A.line !== undefined && B.line !== undefined) { if (A.line === B.line) continue; }
    else if (A.line !== undefined || B.line !== undefined) { const [own, o] = A.line !== undefined ? [B, A] : [A, B]; if (!trimZebra(own, o, true) && !trimZebra(own, o)) { o.signal ||= own.signal; gone.add(own); } continue; }      // (the line keeps its pieces)
    if (trimZebra(A, B, true) || trimZebra(B, A, true)) continue;
    const keep = [A, B].filter((c) => covers(c, c === A ? B : A)).sort((p, q) => q.w - p.w)[0];
    if (keep) { const drop = keep === A ? B : A; keep.signal ||= drop.signal; gone.add(drop); continue; }
    if (!trimZebra(A, B)) trimZebra(B, A);
  }
  if (gone.size) plan.crossings = plan.crossings.filter((c) => !gone.has(c));
  // the other carriageways a zebra's stripes run onto (where OSM puts the crossing at a corner and the stripes could not stop short of it)
  for (const c of plan.crossings) {
    if (c.kind !== 'zebra') continue;
    const rx = -c.tz, rz = c.tx, reach = new Set<number>();
    for (const o of cars) {
      if (o.cw === c.cw || Math.abs(o.x - c.x) > o.r + c.w || Math.abs(o.z - c.z) > o.r + c.w) continue;
      for (let u = -c.w / 2; u <= c.w / 2 + 1e-6 && !reach.has(o.ri); u += Math.max(0.1, c.w / 20)) for (const f of [-1, -0.5, 0, 0.5, 1]) {
        const v = f * ZEBRA_DEPTH / 2; if (pointLine(c.x + rx * u + c.tx * v, c.z + rz * u + c.tz * v, o.p) < o.h + 0.05) { reach.add(o.ri); break; }
      }
    }
    if (reach.size) c.reach = [...reach].sort((a, b) => a - b);
  }
  // the lines of an arm with a zebra inside its mouth start right after the zebra
  for (const j of plan.junctions) for (const a of j.arms) for (const c of plan.crossings) {
    if (c.kind !== 'zebra' || c.cw !== a.cw) continue;
    const along = (c.s - a.s) * a.sign; if (along <= a.clear) continue;
    const m = Math.max(a.clear, along - ZEBRA_DEPTH / 2); a.mouth = Math.min(a.mouth, m); a.right = Math.min(a.right, m); a.left = Math.min(a.left, m);
  }
}

/** S0040: the zebras of the crossing nodes strung along one straight footway become one crossing: one line, one direction, the pieces on one grid of stripes from kerb to kerb and a
 *  refuge at every island. The line stands where OSM has it, or up to LINE_SHIFT m along the street where its ends meet a kerb (not in the mouth of a slip road). A crossing node that no
 *  footway runs over (a signal tagged as a crossing on the junction) gives way to a real crossing of the same carriageway beside it. */
function layLines(plan: RoadPlan, osm: OsmExtract, paths: Path[], cwOf: Map<number, number>, cars: { p: Line; h: number }[], free: (x: number, z: number) => boolean, houses: { r: Ring; loop: Line; box: Box4 }[]): void {
  const foot = osm.roads.filter((r) => r.k === 'path' || r.k === 'walk').map((r) => r.p), marked = (osm.crossings ?? []).filter(markedCrossing);
  const roadsOf = marked.map((q) => osm.roads.flatMap((r, ri) => (isCar(r) && cwOf.has(ri) && pointLine(q.p[0], q.p[1], r.p) < 0.6 ? [ri] : [])));
  const nodes = marked.map((q, i) => ({ x: q.p[0], z: q.p[1], rail: !roadsOf[i].length }));
  const at = (c: RoadCrossing): string => `${c.node[0]},${c.node[1]}`, onFoot = new Set<string>();
  marked.forEach((q) => { if (foot.some((p) => { for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i] - q.p[0], p[i + 1] - q.p[1]) < 0.3) return true; return false; })) onFoot.add(`${q.p[0]},${q.p[1]}`); });
  const fills = junctionFills(osm.roads, osm.half).map((f) => ({ r: f.ring, box: ringBox(f.ring) }));
  const groups = crossingLines(nodes, foot), taken = new Set<string>(), made: RoadCrossing[] = [];
  groups.forEach((g0, line) => {
    // the carriageway of every node: at a junction node the one the line crosses most squarely
    const a = nodes[g0[0]], b = nodes[g0[g0.length - 1]], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux0 = (b.x - a.x) / l, uz0 = (b.z - a.z) / l;
    const on = g0.filter((k) => !nodes[k].rail).flatMap((k) => {
      const best = [...new Set(roadsOf[k].map((ri) => cwOf.get(ri) as number))].map((cw) => { const [, , tx, tz] = pointAt(paths[cw], project(paths[cw], nodes[k].x, nodes[k].z).s); return { node: k, cw, tx, tz, w: plan.carriageways[cw].w }; }).sort((p, q) => Math.abs(p.tx * ux0 + p.tz * uz0) - Math.abs(q.tx * ux0 + q.tz * uz0))[0];
      return best && Math.abs(best.tx * ux0 + best.tz * uz0) < Math.sin(LINE_SKEW * Math.PI / 180) ? [best] : [];
    }).filter((o, i, all) => all.findIndex((q) => q.cw === o.cw) === i);
    if (on.length < 2) return;
    const L0 = lineOf(nodes, g0, on), L = { ...L0 }, near = cars.filter((o) => pointLine(L.x, L.z, o.p) < 45), nearFills = fills.filter((f) => f.box[0] < L.x + 45 && f.box[2] > L.x - 45 && f.box[1] < L.z + 45 && f.box[3] > L.z - 45);
    const walls = houses.filter((h) => h.box[0] < L.x + 45 && h.box[2] > L.x - 45 && h.box[1] < L.z + 45 && h.box[3] > L.z - 45);
    const asphalt = (x: number, z: number): boolean => near.some((o) => pointLine(x, z, o.p) < o.h) || nearFills.some((f) => x > f.box[0] && x < f.box[2] && z > f.box[1] && z < f.box[3] && pointInRing(f.r, x, z));
    const open = (x: number, z: number): boolean => asphalt(x, z) && free(x, z) && walls.every((h) => !pointInRing(h.r, x, z) && pointLine(x, z, h.loop) > 0.25);
    let best: { cost: number; out: RoadCrossing[] } | null = null;
    for (let k = 0; k <= 4 * LINE_SHIFT; k++) {
      const v = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5; Object.assign(L, L0);
      let tx = L.uz, tz = -L.ux, lx = L.x + tx * v, lz = L.z + tz * v;
      if (best && Math.abs(v) * 0.6 >= best.cost) break;
      const hits = () => on.flatMap((o) => { const hit = crossAt(paths[o.cw], lx, lz, L.ux, L.uz, (nodes[o.node].x - lx) * L.ux + (nodes[o.node].z - lz) * L.uz); return hit ? [{ ...o, ...hit }] : []; });
      let spots = hits();
      if (v) { const at = lineOf(nodes, g0, spots); L.ux = at.ux; L.uz = at.uz; tx = L.uz; tz = -L.ux; lx = L.x + tx * v; lz = L.z + tz * v; spots = hits(); }      // (square to the street where the line now lies)
      spots.sort((p, q) => p.u - q.u);
      // the widest street is crossed square, or nearly so; a slip road beside it may lie askew
      const skew = (o: { tx: number; tz: number }): number => Math.asin(Math.min(1, Math.abs(o.tx * L.ux + o.tz * L.uz))) * 180 / Math.PI, half = (o: { tx: number; tz: number; w: number }): number => o.w / 2 / Math.cos(skew(o) * Math.PI / 180);
      if (spots.length !== on.length || spots.some((o) => skew(o) > LINE_SKEW) || skew(spots.slice().sort((p, q) => q.w - p.w)[0]) > MAIN_SKEW) continue;
      const P = (u: number, f: number): [number, number] => [lx + L.ux * u + tx * f * ZEBRA_DEPTH / 2, lz + L.uz * u + tz * f * ZEBRA_DEPTH / 2];
      const all = (u: number): boolean => [-1, -0.5, 0, 0.5, 1].every((f) => open(...P(u, f)));
      let cost = Math.abs(v) * 0.6; const out: RoadCrossing[] = [];
      for (let i = 0; i < spots.length;) {
        // the asphalt from the first carriageway on, over every next one that joins it
        const s0 = spots[i], cap0 = s0.u - half(s0) - 2; let lo = s0.u, hi = s0.u, n = i;
        while (lo - 0.1 >= cap0 && all(lo - 0.1)) lo -= 0.1;
        if (!all(s0.u)) cost += 6;
        for (;;) { const cap = spots[n].u + half(spots[n]) + 2; while (hi + 0.1 <= cap && all(hi + 0.1)) hi += 0.1; if (n + 1 < spots.length && spots[n + 1].u - half(spots[n + 1]) < hi + 0.3 && all(spots[n + 1].u)) { n++; hi = Math.max(hi, spots[n].u); } else break; }
        // an end that finds no kerb (the asphalt of the junction runs on), and one that meets it askew
        if (all(lo - 0.6)) cost += 4; else cost += 1.2 * [-1, 1].filter((f) => asphalt(...P(lo - 0.8, f))).length;
        if (all(hi + 0.6)) cost += 4; else cost += 1.2 * [-1, 1].filter((f) => asphalt(...P(hi + 0.8, f))).length;
        const run = spots.slice(i, n + 1), cut = pieces(lo + 0.3, hi - 0.3, run.map((q) => q.u), run.map(half));
        if (!cut) cost += 8;
        else run.forEach((q, m) => {
          const mid = (cut[m][0] + cut[m][1]) / 2, sg = q.tx * tx + q.tz * tz >= 0 ? 1 : -1, c = Math.min(1, Math.abs(q.tx * tx + q.tz * tz)), node = marked[q.node];
          out.push({ x: lx + L.ux * mid, z: lz + L.uz * mid, rot: Math.atan2(tx * sg, tz * sg), w: cut[m][1] - cut[m][0], tx: tx * sg, tz: tz * sg, kind: 'zebra', signal: node.c === 'traffic_signals', node: node.p, road: roadsOf[q.node].find((ri) => cwOf.get(ri) === q.cw) as number, cw: q.cw, s: q.s, junction: -1, arm: -1, line, pad: Math.min(3, (ZEBRA_DEPTH / 2) * (1 / c - 1) + (q.w / 2) * Math.sqrt(Math.max(0, 1 - c * c)) / c) });
        });
        i = n + 1;
      }
      if (out.length >= 2 && (!best || cost < best.cost - 1e-6)) best = { cost, out };
    }
    if (!best) return;
    for (const c of best.out) made.push(c);
    for (const o of on) taken.add(`${marked[o.node].p[0]},${marked[o.node].p[1]}`);
  });
  const real = [...made, ...plan.crossings.filter((c) => c.kind === 'zebra' && !taken.has(at(c)) && !c.moved && onFoot.has(at(c)))];
  plan.crossings = [...plan.crossings.filter((c) => !taken.has(at(c)) && !(c.kind === 'zebra' && !onFoot.has(at(c)) && real.some((o) => o.cw === c.cw && Math.abs(o.s - c.s) < STRAY_REACH))), ...made];
}
/** Where a line through (x, z) along (ux, uz) crosses a path, the place nearest to `u0` along it: the distance along the line, the arc and the path's direction there. */
function crossAt(P: Path, x: number, z: number, ux: number, uz: number, u0: number): { u: number; s: number; tx: number; tz: number } | null {
  let best: { u: number; s: number; tx: number; tz: number } | null = null; const p = P.p;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], det = ux * dz - uz * dx, l = Math.hypot(dx, dz); if (Math.abs(det) < 1e-9 || l < 1e-9) continue;
    const ax = p[i] - x, az = p[i + 1] - z, u = (ax * dz - az * dx) / det, t = (ax * uz - az * ux) / det; if (t < -1e-6 || t > 1 + 1e-6) continue;
    if (!best || Math.abs(u - u0) < Math.abs(best.u - u0)) best = { u, s: P.cum[i / 2] + t * l, tx: dx / l, tz: dz / l };
  }
  return best && Math.abs(best.u - u0) < 12 ? best : null;
}

/** Do the stripe rectangles of two zebras overlap (each grown `grow` m)? Separating axes: the two along and the two across directions. */
export function zebraOverlap(a: RoadCrossing, b: RoadCrossing, grow = 0): boolean {
  const axes = [[a.tx, a.tz], [-a.tz, a.tx], [b.tx, b.tz], [-b.tz, b.tx]], half = (c: RoadCrossing, ax: number[]): number => Math.abs(ax[0] * c.tx + ax[1] * c.tz) * (ZEBRA_DEPTH / 2 + grow) + Math.abs(ax[0] * -c.tz + ax[1] * c.tx) * (c.w / 2 + grow);
  return axes.every((ax) => Math.abs((b.x - a.x) * ax[0] + (b.z - a.z) * ax[1]) < half(a, ax) + half(b, ax));
}
/** Shortens zebra `c` across its street to the stretch that stays 0.15 m off zebra `o` (the stretch around its OSM node, else the longest, or with `withNode` none); false (and `c` unchanged) when less than 40 % would be left. */
function trimZebra(c: RoadCrossing, o: RoadCrossing, withNode = false): boolean {
  const rx = -c.tz, rz = c.tx, h = c.w / 2, inO = (x: number, z: number): boolean => { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.tx + dz * o.tz) < ZEBRA_DEPTH / 2 + 0.15 && Math.abs(-dx * o.tz + dz * o.tx) < o.w / 2 + 0.15; };
  const free = (u: number): boolean => [-1, -0.5, 0, 0.5, 1].every((f) => !inO(c.x + rx * u + c.tx * f * ZEBRA_DEPTH / 2, c.z + rz * u + c.tz * f * ZEBRA_DEPTH / 2));
  const spans: [number, number][] = []; let a = NaN;
  for (let u = -h; u <= h + 1e-9; u += 0.05) { if (free(u)) { if (isNaN(a)) a = u; } else if (!isNaN(a)) { spans.push([a, u - 0.05]); a = NaN; } }
  if (!isNaN(a)) spans.push([a, h]);
  const un = (c.node[0] - c.x) * rx + (c.node[1] - c.z) * rz;
  const best = spans.find(([p, q]) => un >= p && un <= q) ?? (withNode ? undefined : spans.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0]);
  if (!best || best[1] - best[0] < 0.4 * c.w) return false;
  const mid = (best[0] + best[1]) / 2; c.x += rx * mid; c.z += rz * mid; c.w = best[1] - best[0];
  return true;
}

// ── signals: a junction with an OSM traffic signal on one of its arms (or a signalled crossing near it) runs two phases ──
export const SIGNAL_REACH = 30;      // m beyond the mouth: a signal node or signalled crossing this close on an arm belongs to the junction
function planSignals(plan: RoadPlan, osm: OsmExtract, paths: Path[]): void {
  const rails = segGrid((osm.rails ?? []).map((r, i) => ({ p: r.p, h: 1.6, owner: i })));
  const others = segGrid(plan.carriageways.map((c, i) => ({ p: c.p, h: c.w / 2, owner: i })));
  const service = new Set(plan.carriageways.filter((c) => c.k === 'lane').map((c) => c.id));
  const zebras = plan.crossings.filter((c) => c.kind === 'zebra');
  const onZebra = (px: number, pz: number, pad: number): boolean => zebras.some((zb) => { const dx = px - zb.x, dz = pz - zb.z; return Math.abs(dx * zb.tx + dz * zb.tz) < ZEBRA_DEPTH / 2 + pad && Math.abs(-dx * zb.tz + dz * zb.tx) < zb.w / 2 + pad; });
  const sigs = (osm.signals ?? []).map((g) => g.p), onArm = (j: RoadJunction, a: JunctionArm, x: number, z: number): number => {
    const P = paths[a.cw], q = project(P, x, z); if (q.d > a.w / 2 + 1) return -1;
    const along = (q.s - a.s) * a.sign; return along > -1 && along < a.mouth + SIGNAL_REACH ? along : -1;
  };
  plan.junctions.forEach((j, ji) => {
    j.signal = j.arms.some((a) => sigs.some(([x, z]) => onArm(j, a, x, z) >= 0) || plan.crossings.some((c) => c.signal && c.cw === a.cw && onArm(j, a, c.x, c.z) >= 0));
    if (!j.signal) return;
    const f = j.arms[0];
    for (const a of j.arms) a.group = Math.abs(a.tx * f.tx + a.tz * f.tz) > 0.6 ? 0 : 1;
    void ji;
  });
  // signalled junctions close together (the nodes of two divided roads crossing) are one junction: one cycle, the phases referred to one direction
  const sig = plan.junctions.map((j, i) => ({ j, i })).filter((o) => o.j.signal);
  let next = 0;
  for (const { j } of sig) {
    if (j.cluster >= 0) continue;
    const id = next++, todo = [j]; j.cluster = id; const ref = j.arms[0];
    while (todo.length) {
      const a = todo.pop() as RoadJunction;
      for (const { j: b } of sig) if (b.cluster < 0 && Math.hypot(a.x - b.x, a.z - b.z) < 25) { b.cluster = id; todo.push(b); }
    }
    for (const o of sig) if (o.j.cluster === id) for (const a of o.j.arms) a.group = Math.abs(a.tx * ref.tx + a.tz * ref.tz) > 0.6 ? 0 : 1;
  }
  // crossings on the arms of a junction belong to it; at a signalled one the stop line of the arm stands before the zebra
  plan.crossings.forEach((c, ci) => {
    let best = Infinity;
    plan.junctions.forEach((j, ji) => j.arms.forEach((a, ai) => {
      if (a.cw !== c.cw) return;
      const along = (c.s - a.s) * a.sign; if (along < 0 || along > a.mouth + SIGNAL_REACH || along >= best) return;
      best = along; c.junction = ji; c.arm = ai;
    }));
    void ci;
  });
  plan.junctions.forEach((j, ji) => {
    if (!j.signal) return;
    j.arms.forEach((a, ai) => {
      // an arm that leads to another node of the same signalled junction (the strip between the two halves of a divided road) has no stop line: it is inside the junction
      if (plan.junctions.some((k) => k !== j && k.cluster === j.cluster && k.arms.some((b) => b.cw === a.cw && (b.s - a.s) * a.sign > 0.5 && (b.s - a.s) * a.sign < 25))) return;
      const zb = plan.crossings.filter((c) => c.junction === ji && c.arm === ai && c.kind === 'zebra').sort((p, q) => (p.s - q.s) * a.sign)[0], z = zb && (zb.s - a.s) * a.sign;
      // (S0040: a line parallel to stripes that lie askew to the lanes stands the same way before them at every lane)
      const cosZ = zb ? Math.max(0.5, Math.abs(zb.tx * pointAt(paths[a.cw], zb.s)[2] + zb.tz * pointAt(paths[a.cw], zb.s)[3])) : 1;
      const stop = z !== undefined ? z + (ZEBRA_DEPTH / 2 + STOP_GAP) / cosZ : Math.max(a.mouth, a.clear) + 1;        // (clear: a fork has no mouth, its stop line stands where it leaves the other arm)
      const P = paths[a.cw], c = plan.carriageways[a.cw], s = a.s + a.sign * stop; if (s < 0 || s > P.len) return;
      const [cx, cz, tx, tz] = pointAt(P, s);
      a.stop = stop + (zb?.pad ?? 0); a.sx = cx; a.sz = cz;          // the stop distance (arc) and the point on the centre line where the stop line crosses it
      // the incoming lanes: the lanes whose traffic runs toward the junction (against the arm)
      const part = c.parts.find((q) => s >= q.s0 - 1e-6 && s <= q.s1 + 1e-6) ?? c.parts[0], inc = part.lanes.filter((l) => l.dir === -a.sign || l.dir === 0);
      if (!inc.length) return;
      // Do not paint a white stop bar inside another junction node, across another carriageway, or on an interior fork link whose stop distance lands inside the next junction.
      if (plan.junctions.some((k) => k !== j && k.arms.some((b) => {
        if (b.cw !== a.cw) return false;
        const d = (b.s - a.s) * a.sign;
        if (d <= 0.5) return false;
        if (k.cluster === j.cluster && d < Math.max(25, stop + 10)) return true;
        return stop >= d - Math.max(b.clear, 2.5);
      }))) return;
      if (z === undefined && (onGrid(others, cx, cz, 0.2, (o) => o === a.cw || service.has(o)) || plan.junctions.some((k) => k !== j && Math.hypot(k.x - cx, k.z - cz) < Math.max(4, Math.max(...k.arms.map((b) => b.w)) / 2 + 1)))) return;
      const o0 = Math.min(...inc.map((l) => l.off - l.w / 2)), o1 = Math.max(...inc.map((l) => l.off + l.w / 2));
      // in the arm's frame (away from the junction) the right normal is the path's right normal times sign
      const lo = a.sign > 0 ? o0 : -o1, hi = a.sign > 0 ? o1 : -o0;            // offsets right of the arm direction
      const along = zb?.line !== undefined, sgn = along && zb.tx * tx + zb.tz * tz < 0 ? -a.sign : a.sign, ax = (along ? zb.tx : tx) * sgn, az = (along ? zb.tz : tz) * sgn, rx = -az, rz = ax;
      let inner = Math.max(lo, -c.w / 2 + EDGE_IN), outer = Math.min(hi, c.w / 2 - EDGE_IN);
      const fork = new Set(along ? j.arms.filter((b) => b.cw !== a.cw && b.tx * a.tx + b.tz * a.tz > 0.6).map((b) => b.cw) : []);      // (a crossing line over both ways of a fork: its stop line runs on over the slip road beside)
      // Keep stop lines off track beds, crossing carriageways and zebra stripes: keep the longest clear stretch, none under STOP_MIN
      const free = (u: number): boolean => {
        const px = cx + rx * u, pz = cz + rz * u;
        return !onGrid(rails, px, pz, 0.15, () => false) && !onGrid(others, px, pz, 0.15, (o) => o === a.cw || service.has(o) || fork.has(o)) && !onZebra(px, pz, 0.25);
      };
      let best: [number, number] = [0, 0];
      for (let u = inner; u <= outer + 1e-6;) {
        if (!free(u)) { u += 0.05; continue; }
        let v = u; while (v + 0.05 <= outer + 1e-6 && free(v + 0.05)) v += 0.05;
        if (v - u > best[1] - best[0]) best = [u, v];
        u = v + 0.05;
      }
      [inner, outer] = best;
      if (outer - inner < STOP_MIN) return;
      // the renderer draws a stop line from (x, z) toward the left of rot over w: start at the right-most offset
      plan.stopLines.push({ x: cx + rx * outer, z: cz + rz * outer, rot: Math.atan2(ax, az), w: outer - inner, junction: ji, arm: ai });
    });
  });
}

// ── markings ──
interface Cut { s0: number; s1: number; on: 'lanes' | 1 | -1 }       // an arc stretch of a carriageway without paint: the centre and lane lines, or the right (1) / left (-1) edge line
function planMarkings(plan: RoadPlan, osm: OsmExtract, paths: Path[], clear: (x: number, z: number) => boolean): void {
  const roads = osm.roads;
  const others = segGrid(plan.carriageways.map((c, i) => ({ p: c.p, h: c.w / 2, owner: i })));
  const drawnCars = segGrid(roads.flatMap((r, ri) => (isCar(r) && r.p.length >= 4 ? [{ p: roadLine(r.p, r.w), h: r.w / 2, owner: ri }] : [])));
  const fillets = junctionFills(roads, osm.half).filter((f) => f.kind === 'fillet').map((f) => ({ r: f.ring, box: ringBox(f.ring) }));
  const service = new Set(plan.carriageways.filter((c) => c.k === 'lane').map((c) => c.id));
  const rails = segGrid((osm.rails ?? []).map((r, i) => ({ p: r.p, h: 1.6, owner: i })));
  const zebras = plan.crossings.filter((c) => c.kind === 'zebra');
  const cuts: Cut[][] = plan.carriageways.map(() => []);
  for (const j of plan.junctions) for (const a of j.arms) {
    const P = paths[a.cw], span = (m: number): [number, number] => (a.sign > 0 ? [a.s, Math.min(P.len, a.s + m)] : [Math.max(0, a.s - m), a.s]);
    const add = (m: number, on: Cut['on']): void => { if (m <= 0) return; const [s0, s1] = span(m); cuts[a.cw].push({ s0, s1, on }); };
    add(a.mouth, 'lanes');
    add(a.right, a.sign > 0 ? 1 : -1);        // the arm's right is the carriageway's right when the arm runs along it
    add(a.left, a.sign > 0 ? -1 : 1);
  }
  plan.carriageways.forEach((c, ci) => {
    if (!(c.k === 'main' || c.k === 'street')) return;
    const P = paths[ci], ownRoads = new Set(c.roads);
    // the lines: lane boundaries part by part (joined where the next part has the same boundary), edge lines over the whole carriageway
    type Line0 = { kind: Marking['kind']; off: number; s0: number; s1: number; bus?: boolean };
    const lines: Line0[] = [];
    for (const part of c.parts) {
      const L = part.lanes;
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1], off = (a.off + a.w / 2 + b.off - b.w / 2) / 2, kind: Marking['kind'] = a.dir !== b.dir ? 'centre' : 'lane', bus = a.kind === 'bus' || b.kind === 'bus';
        const prev = lines.find((q) => q.kind === kind && Math.abs(q.off - off) < 0.05 && Math.abs(q.s1 - part.s0) < 0.05);
        if (prev) prev.s1 = part.s1; else lines.push({ kind, off, s0: part.s0, s1: part.s1, ...(bus ? { bus } : {}) });
      }
    }
    for (const side of [1, -1]) lines.push({ kind: 'edge', off: side * (c.w / 2 - EDGE_IN), s0: 0, s1: P.len });
    for (const ln of lines) {
      const mine = ln.kind === 'edge' ? (ln.off > 0 ? 1 : -1) : 'lanes';
      const off = (s: number): boolean => {
        for (const k of cuts[ci]) if (s >= k.s0 && s <= k.s1 && k.on === mine) return true;
        const [x, z] = pointAt(P, s, ln.off);
        if (clear(x, z)) return true;
        if (onGrid(others, x, z, 0.3, (o) => o === ci || (service.has(o) && ln.kind !== 'edge'))) return true;
        if (onGrid(drawnCars, x, z, 0.2, (ri) => ownRoads.has(ri) || (roads[ri].k === 'lane' && ln.kind !== 'edge'))) return true;
        for (const fl of fillets) if (x >= fl.box[0] && x <= fl.box[2] && z >= fl.box[1] && z <= fl.box[3] && pointInRing(fl.r, x, z)) return true;
        if (onGrid(rails, x, z, 0.2, () => false)) return true;
        for (const zb of zebras) { const dx = x - zb.x, dz = z - zb.z; if (Math.abs(dx * zb.tx + dz * zb.tz) < ZEBRA_DEPTH / 2 + 0.6 && Math.abs(-dx * zb.tz + dz * zb.tx) < zb.w / 2 + 0.6) return true; }
        return false;
      };
      for (const [a, b] of runs(ln.s0, ln.s1, (s) => off(s) || folds(P, s, ln.off))) {
        if (b - a < MIN_PIECE) continue;
        const m: Marking = { kind: ln.kind, cw: ci, p: offsetRun(P, a, b, ln.off), w: PAINT_W };
        if (ln.kind === 'centre' || (ln.kind === 'lane' && !ln.bus)) { m.dash = DASH; m.phase = a; }       // edge lines and the bus-lane divider are solid
        if (ln.bus) m.bus = true;
        plan.markings.push(m);
      }
    }
  });
}
/** Does the line `off` m beside the path fold at arc s? On the inner side of a bend whose radius (the turn within 1 m either side) is under the offset plus
 *  FOLD_MARGIN the offset line would run backwards: such a stretch gets no paint (the kerb turns the corner, the line stops before it). */
export const FOLD_MARGIN = 0.8;
function folds(P: Path, s: number, off: number): boolean {
  if (Math.abs(off) < 0.5) return false;
  const p = P.p, c = P.cum; let turn = 0;
  for (let i = 1; i + 1 < c.length; i++) {
    if (c[i] < s - 1 || c[i] > s + 1) continue;
    const ax = p[2 * i] - p[2 * i - 2], az = p[2 * i + 1] - p[2 * i - 1], bx = p[2 * i + 2] - p[2 * i], bz = p[2 * i + 3] - p[2 * i + 1];
    if (Math.hypot(ax, az) < 1e-9 || Math.hypot(bx, bz) < 1e-9) continue;
    turn += Math.atan2(ax * bz - az * bx, ax * bx + az * bz);        // positive: toward the right (+offset) side
  }
  if (turn * off <= 0) return false;
  const span = Math.min(s + 1, P.len) - Math.max(s - 1, 0);
  return span / Math.abs(turn) < Math.abs(off) + FOLD_MARGIN;
}
/** The stretches of [s0, s1] where `off` is false, sampled every STEP and the ends found to a few cm. */
function runs(s0: number, s1: number, off: (s: number) => boolean): [number, number][] {
  const out: [number, number][] = []; let start = -1, prevS = s0, prevOff = true;
  const edge = (a: number, b: number, aOff: boolean): number => { for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (off(m) === aOff) a = m; else b = m; } return (a + b) / 2; };
  const n = Math.max(1, Math.ceil((s1 - s0) / STEP));
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, o = off(s);
    if (!o && start < 0) start = i === 0 ? s0 : edge(prevS, s, prevOff);
    if (o && start >= 0) { out.push([start, edge(prevS, s, false)]); start = -1; }
    prevS = s; prevOff = o;
  }
  if (start >= 0) out.push([start, s1]);
  return out;
}

/** The dashes of a dashed marking (pieces of its polyline), the rhythm kept along the carriageway: a dash starts every dash + gap metres counted from `phase`. */
export function dashPieces(m: Marking): Line[] {
  const P = pathOf(m.p), [on, gapL] = m.dash ?? [P.len, 0], per = on + gapL, out: Line[] = [];
  if (!m.dash) return [m.p.slice()];
  const ph = m.phase ?? 0, first = Math.ceil((ph - 1e-6) / per) * per - ph;       // arc of the first dash start on this piece (dashes start at multiples of the period along the carriageway)
  for (let s = first - per; s < P.len; s += per) {
    const a = Math.max(0, s), b = Math.min(P.len, s + on); if (b - a < 1) continue;
    out.push(offsetRun(P, a, b, 0));
  }
  return out;
}

// ── bike strips ──
function planBikes(osm: OsmExtract, plan: RoadPlan, paths: Path[], clear: (x: number, z: number) => boolean): BikeStrip[] {
  const roads = osm.roads, out: BikeStrip[] = [], zebras = plan.crossings.filter((c) => c.kind === 'zebra');
  // cycleways: ways joined where exactly two of them meet, at any angle (a path turning a corner), rounded. A strip ends only where its OSM ways end, at a zebra
  // (the cyclists cross on it) or at the edge of a carriageway; a piece shorter than BIKE_MIN left between two of those is not drawn
  const cars = segGrid(plan.carriageways.map((c, i) => ({ p: c.p, h: c.w / 2, owner: i })));
  const chains = joinStrands(roads, isCycleway, () => true);
  for (const ch of chains) {
    const w = Math.max(...ch.map((c) => roads[c.road].w));
    const { p } = chainLine(roads, ch, (r) => roadLine(r.p, r.w, false));
    // S0007 09: a cycleway whose OSM ways are all one-way runs the way they do (the line turned round if the first way runs against it); it has no centre line
    const ow = ch.every((c) => roads[c.road].ow), back = ow && (roads[ch[0].road].ow ?? 1) * (ch[0].flip ? -1 : 1) < 0;
    const P = pathOf(back ? rev(p) : p);
    const onZebra = (x: number, z: number): boolean => zebras.some((zb) => { const dx = x - zb.x, dz = z - zb.z; return Math.abs(dx * zb.tx + dz * zb.tz) < ZEBRA_DEPTH / 2 + w / 2 + 0.3 && Math.abs(-dx * zb.tz + dz * zb.tx) < zb.w / 2 + w / 2 + 0.3; });
    for (const [a, b] of runs(0, P.len, (s) => { const [x, z] = pointAt(P, s); return onZebra(x, z) || onGrid(cars, x, z, w / 2, () => false); })) if (b - a >= BIKE_MIN) out.push({ p: offsetRun(P, a, b, 0), w, cycleway: true, ...(ow ? { ow: true } : {}) });
  }
  // on-street bike lanes: where OSM tags them (cycleway, cycleway:right / :left / :both = lane or track), outside the kerb
  const others = segGrid(plan.carriageways.map((c, i) => ({ p: c.p, h: c.w / 2, owner: i })));
  plan.carriageways.forEach((c, ci) => {
    if (!(c.k === 'main' || c.k === 'street')) return;
    const P = paths[ci];
    for (const side of [1, -1] as const) {
      const has = (part: CarriagewayPart): boolean => {
        const r = roads[part.road], t = r.tg ?? {}, flip = c.roads.indexOf(part.road) >= 0 && isFlipped(c, part, roads), lane = (v?: string): boolean => !!v && /^(lane|track|shared_lane)$/.test(v);
        const wayRight = flip ? side < 0 : side > 0;     // this side seen along the way
        if (lane(t['cycleway:both'])) return true;
        if (lane(t[wayRight ? 'cycleway:right' : 'cycleway:left'])) return true;
        if (lane(t.cycleway)) return !c.oneway || side > 0;
        return false;
      };
      for (const part of c.parts) {
        if (!has(part)) continue;
        const off = side * (c.w / 2 + BIKE_OFF);
        const cut = (s: number): boolean => {
          for (const j of plan.junctions) for (const a of j.arms) if (a.cw === ci && (s - a.s) * a.sign >= 0 && (s - a.s) * a.sign <= a.mouth) return true;
          const [x, z] = pointAt(P, s, off); return clear(x, z) || onGrid(others, x, z, 0.4, (o) => o === ci);
        };
        for (const [a, b] of runs(part.s0, part.s1, cut)) if (b - a >= 8) out.push({ p: offsetRun(P, a, b, off), w: BIKE_W, cycleway: false });
      }
    }
  });
  return out;
}
/** Does the carriageway run against the OSM way of this part? */
function isFlipped(c: Carriageway, part: CarriagewayPart, roads: OsmRoad[]): boolean {
  const r = roads[part.road], P = pathOf(c.p), a = project(P, r.p[0], r.p[1]).s, b = project(P, r.p[r.p.length - 2], r.p[r.p.length - 1]).s;
  return a > b;
}

/** Total length of a plan's paint (for the counts). */
export const paintLength = (plan: RoadPlan): number => plan.markings.reduce((s, m) => s + lineLength(m.p), 0);
