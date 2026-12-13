// Traffic rules without a renderer (S0005 07): cars and buses drive along street routes (flat [x, z, ...] polylines of the OSM extract).
//  - Routes get their corners rounded (quadratic Beziers), so a bus follows an arc inside the carriageway, not the kerb of a sharp OSM corner.
//  - A vehicle is a chain of discs along its path (a bus is a snake: every disc sits on the route, so the rear follows the front).
//  - Gap keeping and junctions: each vehicle looks ahead along its own lane. A blocker in the lane (same or opposite direction) always stops it;
//    a vehicle on a crossing path is yielded to when it has the right of way (lower id) or stands still. Speed never exceeds what stops
//    2.2 m short of the blocker. Last line: a move that would overlap another vehicle is not made at all (so overlaps cannot happen).
//  - Spawn and despawn only where the camera cannot see (View.hidden: outside the frustum with a margin, or occluded), against the camera
//    of this very frame. A stuck vehicle that is hidden is taken away; the next one appears at a hidden free spot.
// Deterministic: same routes, same seed, same dt, same view -> same traffic.

import { carriageDev, smoothLine } from './geometry2d.js';
import { linkRoutes } from './junctions.js';
import type { Signals } from './signals.js';
import type { Solid } from './junctions.js';
import { bodyRects, rectsOverlap } from './boxes.js';
import type { Rect } from './boxes.js';

/** A bus stop on a route (S0005 09): the front axle of a bus going in direction d stops at arc length s; `id` is the stop's index in the list the stops came from. */
export interface StopMark { s: number; d: number; id: number }
/** A way off a street at one of its ends (js/core/junctions.ts): `conn` is the index of the connector route, `at` the arc length where a vehicle goes over to it, `bus` when a bus may take it. */
export interface Exit { conn: number; at: number; back?: number; bus: boolean; uturn: boolean; turn: boolean; noCar?: boolean; car?: boolean }       // car / bus: a vehicle of that kind may take it (the street it leads into can be driven on to a way out, no U-turn ever)
/** A connector route (S0006 24): `link` is where its vehicles go on (route index, arc length of the front, direction, lane offset and lane there), `enter` the arc length where they start, `vmax` the speed in its bend. */
/** A lane of a street that a connector crosses (not the lane it leaves or joins): the stretch [s0, s1] of the street where the paths meet. */
export interface Through { r: number; d: number; s0: number; s1: number; c1?: number }
export interface Link { to: number; s: number; d: number; lane: number; rl: number }
export interface Route { p: number[]; raw: number[]; cum: number[]; len: number; ow: number; w: number; ln: number; turn: number; wide: number; stops: StopMark[]; d?: number; line?: boolean; dead?: boolean; edgeExit?: boolean; endsHere?: boolean; exits?: [Exit[], Exit[]]; conflicts?: number[]; curve?: [number, number]; trap?: boolean; carTrap?: boolean; busRoute?: boolean; edge?: [boolean, boolean]; link?: Link; enter?: number; vmax?: number; live?: [boolean, boolean]; liveBus?: [boolean, boolean]; rank?: number; bend?: number; tight?: number; through?: Through[]; zones?: [number, number][][]; railZones?: [number, number][][]; merges?: { conn: number; at: number }[][]; cspan?: Record<number, [number, number]>; merge?: number; tail?: { r: number; d: number; at: number } }   // through: the street lanes a connector crosses (S0006 36)   // dead: a one-way street whose exit leads nowhere (a free end inside the extract): nothing drives there, a vehicle that came to its end would stand in view for good   // line: lies on a real bus line (undefined: no bus line data)
export interface RouteInfo { ow?: number; w?: number; ln?: number; endsHere?: boolean; rank?: number }      // endsHere: set by extendOneWay when no one-way street goes on from the exit
export type At = { x: number; z: number; tx: number; tz: number };

export const DWELL_MIN = 8, DWELL_MAX = 15;      // seconds a bus stands at a stop
export const STUCK_FAR = 38, FAR_RECYCLE = 190;      // a gridlock breaker for the far fog: a vehicle that has stood this many seconds, farther than this many metres from the camera (a few pixels in the haze), is taken away although the frustum holds it
export const MUTUAL_MAX = 10;      // seconds two vehicles may stand in each other's way (neither can move without touching the other) before one is taken away
export const RING_MAX = 20;       // seconds a ring of vehicles that wait for each other may stand (each of them at least 2 s) before the one with the highest id is taken away
export const STUCK_MAX = 20;      // seconds after which a standing vehicle that nobody sees is recycled
export const RUN_ON = 400;      // metres a vehicle may drive on past the exit of a one-way street at the edge of the extract
export const HAIRPIN = 1.95;     // radians within 18 m (112 degrees): a street that bends harder than this turns the vehicle round on its own (a loop, a turning head); such streets are not driven (S0006 34: no U-turns anywhere)
export const TIGHT_WIN = 6, TIGHT_TURN = 1.3;     // a corner that turns a vehicle by more than 74 degrees within 6 m (radius under 4.7 m) folds the lanes of a wide street over each other (the inner lane runs backwards): bodies of vehicles in a queue overlap there and never get free (S0006 36); not driven
export const WIDE_WIN = 36, WIDE_TURN = 2.6;     // a street that turns a vehicle by more than 149 degrees within 36 m (a U made of two corners, a loop road) turns it round in about 3 s at cruising speed: not driven either (S0006 46)
export const ROUTE_END = 4;     // metres kept free at both ends of a route (the tower's pad, the edge of the extract)

export { smoothLine };

export function makeRoute(raw: number[], info: RouteInfo = {}): Route {
  const w = info.w || 7, ln = info.ln || 2, ow = info.ow || 0;
  const p = smoothLine(raw, carriageDev(w));
  const cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  const mid = cum[cum.length - 1] * 0.5; let k = 1; while (k < cum.length - 1 && cum[k] < mid) k++;
  const seg = cum[k] - cum[k - 1] || 1, f = (mid - cum[k - 1]) / seg;
  const d = p.length >= 4 ? Math.hypot(p[2 * k - 2] + (p[2 * k] - p[2 * k - 2]) * f, p[2 * k - 1] + (p[2 * k + 1] - p[2 * k - 1]) * f) : p.length === 2 ? Math.hypot(p[0], p[1]) : 0;
  return { p, raw, cum, len: cum[cum.length - 1], d, ow, w, ln, turn: sharpestTurn(p, cum, 18), wide: sharpestTurn(p, cum, WIDE_WIN), tight: sharpestTurn(p, cum, TIGHT_WIN), stops: [], endsHere: info.endsHere, rank: info.rank ?? 1 };
}
/** The biggest change of heading (radians) between two points of the path less than `win` metres apart: what a bus as long as `win` has to get round. */
function sharpestTurn(p: number[], cum: number[], win: number): number {
  const n = cum.length - 1, hd = (i: number) => Math.atan2(p[2 * i + 2] - p[2 * i], p[2 * i + 3] - p[2 * i + 1]); let worst = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n && cum[j] - cum[i] < win; j++) { const a = hd(j) - hd(i); worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); }
  return worst;
}
/** Marks the one-way routes whose exit leads into no other one-way route and lies inside the extract (not at its edge): the streets that end in a car park, a courtyard or
 *  on a two-way street. */
export function markDeadEnds(routes: Route[]): void {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of routes) for (let i = 0; i < r.raw.length; i += 2) { x0 = Math.min(x0, r.raw[i]); x1 = Math.max(x1, r.raw[i]); z0 = Math.min(z0, r.raw[i + 1]); z1 = Math.max(z1, r.raw[i + 1]); }
  routes.forEach((r, k) => {
    r.dead = false; r.edgeExit = false; if (!r.ow || r.link) return;
    const e = r.ow > 0 ? [r.raw[r.raw.length - 2], r.raw[r.raw.length - 1]] : [r.raw[0], r.raw[1]];
    if (Math.min(e[0] - x0, x1 - e[0], e[1] - z0, z1 - e[1]) < 6) { r.edgeExit = true; return; }       // at the edge of the extract: the street goes on out of sight
    if (r.exits?.[1].length) return;                     // a connector leads on (S0006 24)
    if (r.edge?.[r.ow > 0 ? 1 : 0]) { r.edgeExit = true; return; }       // S0006 47: a free end far from the tower is the end of the loaded city too (js/core/junctions.ts EDGE_RADIUS)
    if (r.exits) { r.dead = true; return; }               // linked, and no way on
    if (r.endsHere !== undefined) { r.dead = r.endsHere; return; }
    const mate = routes.some((o, j) => j !== k && (o.ow ? [[o.raw[0], o.raw[1]]] : []).some((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 1.5));       // a one-way street the vehicle runs on into
    r.dead = !mate;
  });
}
/** One-way streets run on into the one-way street their exit joins (a vehicle that came to the end of a piece in view would stand there for good): every one-way route is
 *  returned as a polyline in its direction of travel (info.ow = 1) with the best-aligned continuation chained on, up to `hops` pieces. Two-way routes stay as they are. */
export function extendOneWay(list: number[][], info: RouteInfo[], hops = 8, maxLen = 1500): { list: number[][]; info: RouteInfo[] } {
  const ends = (p: number[]): [number[], number[]] => [[p[0], p[1], p[2] - p[0], p[3] - p[1]], [p[p.length - 2], p[p.length - 1], p[p.length - 4] - p[p.length - 2], p[p.length - 3] - p[p.length - 1]]];
  const rev = (p: number[]): number[] => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
  const outList: number[][] = [], outInfo: RouteInfo[] = [];
  list.forEach((raw, k) => {
    const inf = info[k] || {};
    if (!inf.ow) { outList.push(raw); outInfo.push(inf); return; }
    let p = inf.ow > 0 ? raw.slice() : rev(raw), w = inf.w || 7, ln = inf.ln || 2, endsHere = false; const used = new Set([k]);
    for (let h = 0; h < hops && routeLength(p) < maxLen; h++) {
      const ex = p[p.length - 2], ez = p[p.length - 1], hx = ex - p[p.length - 4], hz = ez - p[p.length - 3], hl = Math.hypot(hx, hz) || 1;
      let best: { j: number; flip: boolean; dot: number } | null = null;
      list.forEach((q, j) => {
        if (used.has(j) || q.length < 4) return;
        const oi = info[j] || {}, [a, b] = ends(q);
        for (const flip of [false, true]) {
          const e = flip ? b : a; if (Math.hypot(e[0] - ex, e[1] - ez) > 1.5) continue;
          if (!oi.ow || (oi.ow > 0) === flip) continue;                    // only one-way streets are chained (a two-way street has its own lanes) and only at their own start
          const dl = Math.hypot(e[2], e[3]) || 1, dot = (hx * -e[2] + hz * -e[3]) / (hl * dl);       // e[2..3] points into the street, away from its end
          if (dot < -0.35 || (best && dot <= best.dot)) continue;          // no U-turn: corners up to about 110 degrees (the carriageway is rounded by makeRoute)
          best = { j, flip, dot };
        }
      });
      if (!best) { endsHere = true; break; }
      const { j, flip } = best as { j: number; flip: boolean }, o = info[j] || {}, q = flip ? rev(list[j]) : list[j];
      p = p.concat(q.slice(2)); used.add(j); w = Math.min(w, o.w || 7); ln = Math.min(ln, o.ln || 2);
    }
    outList.push(p); outInfo.push({ ow: 1, w, ln, endsHere, rank: Math.max(inf.rank ?? 1, ...[...used].map((j) => info[j]?.rank ?? 1)) });
  });
  return { list: outList, info: outInfo };
}
export const BUS_MAX_TURN = 0.8;      // 46 degrees within a bus length: sharper corners are for cars (an 18 m bus cannot take them inside the carriageway)
/** Can a bus drive this route: a carriageway of 6 m or more without a corner a bus cannot take, on a real bus line where the extract has them. */
export const busOk = (r: Route): boolean => r.w >= 6 && r.turn <= BUS_MAX_TURN && r.line !== false;
export function routeLength(raw: number[]): number { let l = 0; for (let i = 2; i < raw.length; i += 2) l += Math.hypot(raw[i] - raw[i - 2], raw[i + 1] - raw[i - 1]); return l; }
/** The right-most lane of a street: where a vehicle leaves it for a connector and joins it from one (js/core/junctions.ts). */
export const refLane = (r: Route): number => r.ow ? (r.ln - 0.5) * r.w / r.ln - r.w / 2 : Math.min(4, Math.max(1.7, r.w / 4));
/** The lane of a vehicle: metres to the right of its direction of travel. */
export function laneOffset(r: Route, rl: number): number {
  return r.ow ? (rl + 0.5) * r.w / r.ln - r.w / 2 : Math.min(4, Math.max(1.7, r.w / 4));
}

/** The point at arc length s of route r (past the ends the end segment goes on), `off` metres to the right of direction d, and that direction. */
export function routeAt(r: Route, s: number, d: number, off: number, out: At): void {
  const c = r.cum; let lo = 1, hi = c.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; }
  const k = lo, l = c[k] - c[k - 1] || 1, f = (s - c[k - 1]) / l, x0 = r.p[2 * k - 2], z0 = r.p[2 * k - 1], x1 = r.p[2 * k], z1 = r.p[2 * k + 1];
  out.tx = (x1 - x0) / l * d; out.tz = (z1 - z0) / l * d;
  out.x = x0 + (x1 - x0) * f - out.tz * off; out.z = z0 + (z1 - z0) * f + out.tx * off;
}

// ── what the camera sees ──
/** The six planes (nx, ny, nz, c; inside when n.p + c >= 0) of a column-major view-projection matrix (THREE: camera.projectionMatrix x matrixWorldInverse). */
export function frustumPlanes(m: ArrayLike<number>): number[][] {
  const row = (r: number, sign: number) => [0, 1, 2, 3].map((c) => m[c * 4 + 3] + sign * m[c * 4 + r]);
  const planes = [row(0, 1), row(0, -1), row(1, 1), row(1, -1), row(2, 1), row(2, -1)];
  return planes.map((q) => { const l = Math.hypot(q[0], q[1], q[2]) || 1; return q.map((v) => v / l); });
}
export interface View { hidden(x: number, z: number, r: number, margin?: number): boolean; dist?(x: number, z: number): number }
export const FOG_FAR = 320;      // metres: the fog of every weather has swallowed everything beyond this distance from the camera (js/config.ts, the widest is 320), so nobody sees a vehicle there
export const VIEW_MARGIN = 10;      // metres of safety around the frustum (the camera moves between the check and the frame)
/** A view from frustum planes in the frame of the traffic shifted by (ox, oz) into the world. A thing is hidden when its sphere (centre 1 m up, radius r + margin) lies wholly outside one plane. */
export function viewFromPlanes(planes: number[][], ox = 0, oz = 0, occluded?: (x: number, z: number) => boolean, eye?: { x: number; z: number }): View {
  return {
    dist: eye ? (x, z) => Math.hypot(x + ox - eye.x, z + oz - eye.z) : undefined,
    hidden(x, z, r, margin = VIEW_MARGIN) {
      const wx = x + ox, wz = z + oz, rr = r + margin;
      if (eye && Math.hypot(wx - eye.x, wz - eye.z) > FOG_FAR + rr) return true;       // S0006 24: in the fog (a street end 400 m away is not seen, whatever the frustum says)
      for (const q of planes) if (q[0] * wx + q[1] * 1 + q[2] * wz + q[3] < -rr) return true;
      return occluded ? occluded(wx, wz) : false;
    },
  };
}
export const NO_VIEW: View = { hidden: () => true };      // nobody looks (tests, a loading screen)

// ── vehicles ──
/** Something that is not a vehicle of this simulation but must not be driven into (S0006 24): a disc of a tram body, or (zone) a disc of the track it will sweep in the next seconds. A vehicle that stands in a zone drives on to clear it. */
export interface Obstacle { x: number; z: number; r: number; zone: boolean }
export interface Spec { bus: boolean; art: boolean; len?: number; wid?: number }   // len, wid: a car's length and width in metres (js/core/car-mix.ts); the old box car without them
/** Distances from the reference point of the vehicle (a car's centre, a bus's front axle) to the bumpers, and half the width. Bus numbers: js/buses.ts. */
export function dims(s: Spec): { fwd: number; back: number; half: number } {
  if (s.bus) return { fwd: 2.75, back: (s.art ? 18.75 : 12.1) - 2.75, half: 1.3 };
  return { fwd: (s.len ?? 4.2) / 2, back: (s.len ?? 4.2) / 2, half: s.wid ? s.wid / 2 + 0.07 : 0.95 };
}
const FAIR = 8;      // seconds: a vehicle that has stood this long at its mark goes before a stream that has priority over it (first come, first served), or the side street starves
const SOFT = 0.04;
const TOKEN_AT = 30;      // seconds standing before a vehicle may take the right of way that a gridlock would not give it
const SPILL = 45;      // metres of the street beyond a junction mouth that a standing queue must leave free before another vehicle is let in (the box rule: nobody enters a junction that it cannot leave)
const MERGE_ZONE = 14;      // metres of the lane before the end of a connector where it runs beside the lane it joins: a vehicle standing there is in its way
const SAME_MOUTH = 14;      // metres: two connectors end in 'the same lane' only when their ends lie this close (S0006 39: a connector joining the street 90 m farther on held vehicles for ever)
const GO_AFTER = 4;      // seconds a vehicle waits at a junction before it takes the gap it has the right of way for or not (plus id % 4: two that wait for each other do not start together)
const PATIENCE = 8;      // seconds after which a vehicle no longer yields to a standing vehicle with a higher id on a crossing path
const LAT_RATE = 1.3;      // m/s: how fast a vehicle moves over to the lane of the street it joined
const RING_SOFT = 3;      // seconds a vehicle has stood before a ring of waiting vehicles is broken by the one that may go
const ZONE_M = 1.5;      // metres before a stretch that another connector crosses where a vehicle stops short of it when it could not leave it
const BODY_LOOK = 8;      // metres ahead up to which the exact body test is used
const MAX_DISCS = 12, LOOK = 22, STOP = 2.2, BRAKE = 5, ACCEL = 3, HARD = 9;
export const FOLLOW = { s0: 2, tau: 0.6, b: 3.2 };      // following (S0006 34): the gap a car keeps when it stands, the reaction time and the braking it plans for
export const LINE_GAP = 1.2, ZEBRA_GAP = 1.6, YIELD_REACH = 45, SPAWN_ZEBRA = 14;      // metres before a stop line / a zebra where the front bumper stops
/** The fastest speed (m/s) that still stops within `d` metres behind a leader that goes `vl` m/s (0: a stop line, a standing car): collision free if the leader brakes no harder than `b`, with the reaction time `tau`. */
export function safeSpeed(d: number, vl = 0, f = FOLLOW): number { const k = f.b * f.tau; return -k + Math.sqrt(k * k + vl * vl + 2 * f.b * Math.max(0, d)); }
/** Who has the right of way at a junction (S0006 34): with lights, going straight beats turning right beats turning left; without, the higher street (main road) goes, then the one that comes from the
 *  right; the rest (head on, the same rank) goes straight before turning, then the lower id. `ho`, `hv`: unit headings of the two; `bo`, `bv`: bend of their paths (positive right). */
export function hasPriority(o: { hx: number; hz: number; rank: number; bend: number; id: number }, v: { hx: number; hz: number; rank: number; bend: number; id: number }, signalled: boolean): boolean {
  const cls = (b: number): number => Math.abs(b) < 0.5 ? 0 : b > 0 ? 1 : 2;
  if (signalled) { if (cls(o.bend) !== cls(v.bend)) return cls(o.bend) < cls(v.bend); }
  else if (o.rank !== v.rank) return o.rank > v.rank;
  const fromRight = -v.hz * o.hx + v.hx * o.hz;       // the heading of o along the right of v: negative = o drives toward v's left = comes from the right
  if (fromRight < -0.35) return true; if (fromRight > 0.35) return false;
  if (cls(o.bend) !== cls(v.bend)) return cls(o.bend) < cls(v.bend);
  return o.id < v.id;
}
export type AgentState = 'drive' | 'follow' | 'brake' | 'wait' | 'cross' | 'dwell';
/** Hooks of other systems: signals (lights), a query for walkers on a zebra ahead (ticket 36: distance to the zebra a vehicle must stop before, Infinity when free). */
export type YieldQuery = (x: number, z: number, hx: number, hz: number, reach: number, probe?: (ahead: number, out: number[]) => void, strict?: boolean) => number;       // strict: asked for a vehicle that appears (a waiting walker at a signalled zebra counts too); probe(L, out): the point L m in front of the bumper on the way the vehicle will drive (a turn included)
class Veh {
  waitFor = -1; active = false; r = 0; s = 0; d = 1; rl = 0; off = 2; lane = 2; pick = -1; v = 0; cruise = 8; stuck = 0; age = 0;
  state: AgentState = 'drive'; leaderV = 0; wait = 0; holdWhy = 0; blockWhy = 0; zw = 0; holdBy = -1; yieldT = 0; touchId = -1; vt = 0; why = '';       // state: what the agent does now (js/core/traffic.ts header); wait: seconds it has stood still in a row at a junction
  dwell = 0; dur = 0; at = -1; served = -1; token = false;                  // bus at a stop: seconds left and total, the stop it stands at (id), the stop it served last (-1: none)
  readonly fwd: number; readonly back: number; readonly half: number; readonly n: number;
  /** Back to the state of a vehicle that was never spawned (S0006 46: nothing of an earlier plot or run may stay behind). */
  clear(): void {
    this.waitFor = -1; this.active = false; this.r = 0; this.s = 0; this.d = 1; this.rl = 0; this.off = 2; this.lane = 2; this.pick = -1; this.v = 0; this.cruise = 8; this.stuck = 0; this.age = 0;
    this.state = 'drive'; this.leaderV = 0; this.wait = 0; this.holdWhy = 0; this.blockWhy = 0; this.zw = 0; this.holdBy = -1; this.yieldT = 0; this.touchId = -1; this.vt = 0; this.why = '';
    this.dwell = 0; this.dur = 0; this.at = -1; this.served = -1; this.token = false; this.boxes = []; this.ghost = false; this.hx = 0; this.hz = 1; this.mx = 0; this.mz = 0; this.rad = 0; this.dx.fill(0); this.dz.fill(0);
  }
  boxes: Rect[] = [];       // the oriented boxes of the body (js/core/boxes.ts): what the last-resort overlap test compares
  ghost = false;       // S0006 47: past the end of its street (running on out of the loaded city): the others neither yield to it nor touch it
  hx = 0; hz = 1; mx = 0; mz = 0; rad = 0;                 // heading of the front, centre and bounding radius of the discs
  dx = new Float64Array(MAX_DISCS); dz = new Float64Array(MAX_DISCS);
  constructor(readonly id: number, readonly spec: Spec) {
    const k = dims(spec); this.fwd = k.fwd; this.back = k.back; this.half = k.half;
    this.n = Math.min(MAX_DISCS, Math.ceil((k.fwd + k.back - 2 * k.half) / (k.half * 1.5)) + 1);
  }
}
export interface Stats { deadlocks: number; flips: number; spawned: number; spawnedVisible: number; despawned: number; despawnedVisible: number; blocked: number; overlaps: number; minGap: number; waiting: number; active: number; stuckVisible: number; longestStuckVisible: number }

const v0dx = new Float64Array(0), v0dz = new Float64Array(0);
export class TrafficSim {
  readonly veh: Veh[] = [];
  obstacles: Obstacle[] = [];
  deadLog: { kind: string; t: number; ids: string[] }[] = [];       // the last deadlocks taken away (audits): which vehicles stood in which rule
  private clockT = 0;
  flipLog: { r: number; s: number; d: number; bus: boolean; exits: number; pick: number }[] = [];
  private local: Obstacle[] = []; private inZone = false;
  routes: Route[] = [];
  target = 0;
  readonly stats: Stats = { deadlocks: 0, flips: 0, spawned: 0, spawnedVisible: 0, despawned: 0, despawnedVisible: 0, blocked: 0, overlaps: 0, minGap: 1e9, waiting: 0, active: 0, stuckVisible: 0, longestStuckVisible: 0 };
  private seed: number; private readonly seed0: number; blockerId = -1; leaderV = 0;
  signals: Signals | null = null; yieldQuery: YieldQuery | null = null;
  /** The lights the agents obey (js/core/signals.ts signalHook), or null. */
  setSignals(s: Signals | null): void { this.signals = s; }
  /** Ticket 36: where walkers stand on a zebra ahead of a vehicle; the vehicle stops before it. */
  setYield(q: YieldQuery | null): void { this.yieldQuery = q; }
  /** Every driving vehicle within `r` m of (x, z) (S0006 36: the walkers at a zebra look at the cars): front bumper, centre, heading, speed. The object is reused between calls. */
  scan(x: number, z: number, r: number, visit: (c: { fx: number; fz: number; mx: number; mz: number; hx: number; hz: number; v: number; dx: ArrayLike<number>; dz: ArrayLike<number>; n: number; half: number }) => void): void {
    const o = { fx: 0, fz: 0, mx: 0, mz: 0, hx: 0, hz: 0, v: 0, dx: v0dx, dz: v0dz, n: 0, half: 0 };
    for (const v of this.veh) {
      if (!v.active || Math.abs(v.mx - x) > r + 10 || Math.abs(v.mz - z) > r + 10) continue;
      o.fx = v.dx[0] + v.hx * v.half; o.fz = v.dz[0] + v.hz * v.half; o.mx = v.mx; o.mz = v.mz; o.hx = v.hx; o.hz = v.hz; o.v = v.v; o.dx = v.dx; o.dz = v.dz; o.n = v.n; o.half = v.half; visit(o);
    }
  }
  /** Which vehicle vehicle i is waiting for right now (-1: none); for the checks. */
  blocker(i: number): number { this.freeAhead(this.veh[i]); return this.blockerId; }
  private at: At = { x: 0, z: 0, tx: 0, tz: 1 }; private at2: At = { x: 0, z: 0, tx: 0, tz: 1 };
  private tx = new Float64Array(MAX_DISCS); private tz = new Float64Array(MAX_DISCS);
  private px = new Float64Array(MAX_DISCS); private pz = new Float64Array(MAX_DISCS); private pbox: Rect[] = [];       // the body of the vehicle moved L metres on (freeAhead)

  constructor(specs: Spec[], seed = 20260524) { this.seed = this.seed0 = seed; specs.forEach((s, i) => this.veh.push(new Veh(i, s))); }
  /** The simulation as it was built (S0006 46): every vehicle gone, the random stream back at `seed`, the statistics at zero. Called on every plot load and at the start of a soak, so a run depends on nothing that came before it. */
  reset(seed = this.seed0): void {
    this.seed = seed; for (const v of this.veh) v.clear();
    const st = this.stats; st.flips = st.spawned = st.spawnedVisible = st.despawned = st.despawnedVisible = st.blocked = st.overlaps = st.waiting = st.active = st.stuckVisible = st.longestStuckVisible = 0; st.minGap = 1e9;
    this.blockerId = -1; this.leaderV = 0; this.flipLog.length = 0; this.deadLog.length = 0; this.clockT = 0;
  }
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /** S0007 03: the slots this simulation may fill (null: all). On a plot whose cars run on the road plan (js/core/road-traffic.ts) only the buses are driven here. */
  slots: ((id: number) => boolean) | null = null;
  junctions = true; private solids: Solid[] = []; private rails: number[][] = [];
  /** Junction connectors on (the game) or off (the behaviour of before S0006 24, for the browser checks to compare with). */
  setJunctions(on: boolean): void {
    this.junctions = on; const R = this.routes; for (let i = R.length - 1; i >= 0; i--) if (R[i].link) R.splice(i, 1);
    for (const r of R) { r.exits = undefined; r.edge = undefined; r.busRoute = undefined; r.trap = undefined; r.zones = undefined; r.railZones = undefined; r.merges = undefined; }
    if (on) linkRoutes(R, this.solids, this.rails);
    markDeadEnds(R); for (const v of this.veh) v.active = false;
  }
  setRoutes(routes: Route[], solids: Solid[] = [], rails: number[][] = []): void { for (let i = routes.length - 1; i >= 0; i--) if (!routes[i].link && (routes[i].turn > HAIRPIN || routes[i].wide > WIDE_TURN || (routes[i].tight ?? 0) > TIGHT_TURN)) routes.splice(i, 1); this.routes = routes; this.solids = solids; this.rails = rails; if (this.junctions) linkRoutes(routes, solids, rails); markDeadEnds(routes); this.reset(); }
  setTarget(n: number): void { this.target = n; }
  setObstacles(list: Obstacle[]): void { this.obstacles = list; }

  /** Discs of vehicle v standing at (r, s, d, off) into (xs, zs); returns the heading of the front and fills the vehicle's centre. */
  private discs(v: Veh, r: Route, s: number, d: number, off: number, xs: Float64Array, zs: Float64Array): void {
    const at = this.at, a = -(v.fwd - v.half), b = v.back - v.half;      // ds behind the reference point: negative = ahead of it
    for (let k = 0; k < v.n; k++) { routeAt(r, s - d * (v.n > 1 ? a + (b - a) * k / (v.n - 1) : 0), d, off, at); xs[k] = at.x; zs[k] = at.z; }
  }
  private commit(v: Veh): void {
    const r = this.routes[v.r]; v.ghost = !r.link && (v.s > r.len + 1 || v.s < -1); this.discs(v, r, v.s, v.d, v.off, v.dx, v.dz);
    const at = this.at; routeAt(r, v.s - v.d * -(v.fwd - v.half), v.d, v.off, at); v.hx = at.tx; v.hz = at.tz;
    v.mx = (v.dx[0] + v.dx[v.n - 1]) / 2; v.mz = (v.dz[0] + v.dz[v.n - 1]) / 2; v.rad = Math.hypot(v.dx[0] - v.mx, v.dz[0] - v.mz) + v.half;
    bodyRects(v.dx, v.dz, v.n, v.half, v.hx, v.hz, v.boxes);
  }
  /** The oriented boxes of vehicle i (a car one, a bus a chain), for the audits. */
  rects(i: number, out: Rect[]): void { const v = this.veh[i]; bodyRects(v.dx, v.dz, v.n, v.half, v.hx, v.hz, out); }
  private cand: Rect[] = [];
  /** Would v, moved to the discs (xs, zs), touch the box of any other vehicle (0.05 m of play)? This is what the audits count as an overlap. */
  private touches(v: Veh, xs: Float64Array, zs: Float64Array, mx: number, mz: number, rad: number): boolean {
    let hx = 0, hz = 1; if (v.n > 1) { hx = xs[0] - xs[1]; hz = zs[0] - zs[1]; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; }
    bodyRects(xs, zs, v.n, v.half, hx, hz, this.cand);
    for (const o of this.veh) {
      if (o === v || !o.active || o.ghost) continue;
      const lim = rad + o.rad + 1.0; if (Math.abs(o.mx - mx) > lim || Math.abs(o.mz - mz) > lim) continue;
      let hit = false; for (const a of this.cand) for (const b of o.boxes) if (rectsOverlap(a, b, 0.05)) hit = true;
      if (!hit) continue;
      v.touchId = o.id; return true;
    }
    return false;
  }
  /** Where vehicle i is now: its reference point, heading and lane offset (the render side places the models from this). */
  sample(i: number, ds: number, out: At): void { const v = this.veh[i]; routeAt(this.routes[v.r], v.s - v.d * ds, v.d, v.off, out); }

  /** Do the discs (xs, zs) of v overlap those of any other active vehicle? `gap` is extra clearance. */
  private overlaps(v: Veh, xs: Float64Array, zs: Float64Array, gap: number, mx: number, mz: number, rad: number, vg = gap): boolean {
    for (const o of this.obstacles) { if (o.zone && gap === 0) continue; if (Math.abs(o.x - mx) > rad + o.r + gap + 1 || Math.abs(o.z - mz) > rad + o.r + gap + 1) continue; for (let a = 0; a < v.n; a++) if (Math.hypot(xs[a] - o.x, zs[a] - o.z) < v.half + o.r + gap) return !o.zone || gap > 0; }
    for (const o of this.veh) {
      if (o === v || !o.active || o.ghost) continue;
      const lim = rad + o.rad + vg; if (Math.abs(o.mx - mx) > lim || Math.abs(o.mz - mz) > lim) continue;
      const rr = v.half + o.half + vg - (vg === 0 ? SOFT : 0);       // two that touch diagonally must still be able to move on (a few cm of play)
      for (let a = 0; a < v.n; a++) for (let b = 0; b < o.n; b++) { const dx = xs[a] - o.dx[b], dz = zs[a] - o.dz[b]; if (dx * dx + dz * dz < rr * rr) { if (gap === 0) v.touchId = o.id; return true; } }
    }
    return false;
  }
  private lr = -1; private ld = 0; private ls = 0;
  /** The street lane vehicle o is on, in this.lr / this.ld / this.ls (street, direction, arc length of its reference point): its own street; on a connector, the street lane it ends in (the head) or leaves (the tail); false in the curve itself. */
  private laneOf(o: Veh): boolean {
    const orr = this.routes[o.r];
    if (!orr.link) { this.lr = o.r; this.ld = o.d; this.ls = o.s; return true; }
    if (o.s >= (orr.curve?.[1] ?? 1e9)) { const k = orr.link; this.lr = k.to; this.ld = k.d; this.ls = k.s + (o.s - orr.len) * k.d; return true; }
    if (o.s <= (orr.enter ?? -1e9) && orr.tail) { this.lr = orr.tail.r; this.ld = orr.tail.d; this.ls = orr.tail.at - orr.tail.d * ((orr.enter ?? 0) - o.s); return true; }
    return false;
  }
  /** May v take the connector of exit `e` now? 0: yes. 1: a vehicle is in the junction on a path that crosses it. 2: no room to leave it (the lane beyond is taken for the length of v). 3: a vehicle that has the
   *  right of way is about to cross (it comes closer than 4.5 s from its own mark). The junction box rule: nobody enters without room behind it. */
  private holdAt(v: Veh, r: Route, e: Exit): number {
    const R = this.routes, ci = e.conn, c = R[ci], lk = c.link as Link, cf = c.conflicts ?? [], need = v.fwd + v.back + 1.5, tc = Math.min(6, 1.5 + (c.len - (c.enter ?? 0)) / Math.max(4, Math.min(c.vmax ?? 8, v.cruise)));       // tc: seconds to get across and into the lane
    let sig = false; if (this.signals) { routeAt(r, e.at, v.d, 0, this.at); sig = this.signals.signalled(this.at.x, this.at.z); }
    let worst = 0;
    const rest = lk.d > 0 ? R[lk.to].len - lk.s : lk.s, spill = Math.min(SPILL, Math.max(need + 10, rest * 0.55));       // the queue-free stretch beyond the mouth: 45 m, but on a short street (a queue at its own junction is always near) about half of what is left of it, never less than the vehicle and 10 m
    const mz = Math.max(MERGE_ZONE, c.merge ?? 0);       // metres of the landing lane before its mouth where the connector already runs beside it
    for (const o of this.veh) {
      if (o === v || !o.active || o.ghost) continue;
      const orr = R[o.r];
      if (c.through?.length) {       // S0006 36: a lane the connector crosses (an oncoming lane of the street it joins, a street that runs straight through): nobody enters while a vehicle stands or drives over the crossing
        const lr = this.laneOf(o) ? this.lr : -1, ld = this.ld, ls = this.ls;       // the street lane o is on: its own, or (on a connector) the head it ends in / the tail it leaves
        const t = lr >= 0 && !(o.r === v.r && o.d === v.d) && o.r !== ci ? c.through.find((q) => q.r === lr && q.d === ld) : undefined;
        if (t) {
          const a0 = ls + ld * o.fwd, a1 = ls - ld * o.back, lo = Math.min(a0, a1), hi = Math.max(a0, a1), m = v.half + o.half + 0.8;
          if (hi > t.s0 - m && lo < t.s1 + m) { v.holdBy = o.id; return o.v < 1 ? 2 : 1; }
          const dist = ld > 0 ? t.s0 - m - a0 : a0 - (t.s1 + m);
          if (o.v > 1 && dist > 0 && dist < o.v * tc + 3 && (c.rank ?? 1) <= (R[lr].rank ?? 1) && !(v.wait > FAIR && v.wait > o.wait + FAIR / 2)) { worst = 3; v.holdBy = o.id; }
        }
      }
      if (o.v < 0.5 && o.stuck > RING_SOFT && this.chainWaits(o, v)) continue;       // it stands, and so do all the ones between it and v: it waits for v (a ring that v can break by going; not one that stands on the crossing itself, that is in the way)
      if (orr.link) {
        if (o.r !== ci && cf.includes(o.r) && o.s <= Math.max(orr.curve?.[1] ?? 0, orr.cspan?.[ci]?.[1] ?? 0) + o.back + 1 && o.s >= (orr.curve?.[0] ?? 0) - o.fwd - 1.5) {       // between the start and the end of its curve (the straight tail before it is still street)
         v.holdBy = o.id; return 1; }       // until its tail has left the curve
        if (o.r === ci && (o.s - (c.enter ?? 0) < o.back + v.fwd + 2.5 || (o.v < 1 && o.s <= c.len + o.back))) { v.holdBy = o.id; return 1; }       // one at a time onto a connector (never enter while another vehicle stands stopped anywhere on it)
        const ol = orr.link as Link; if (o.r !== ci && ol.to === lk.to && ol.d === lk.d && Math.abs(ol.s - lk.s) < SAME_MOUTH && o.s <= orr.len + o.back + 1) { v.holdBy = o.id; return 1; }       // and one at a time into a street (two connectors that end in the same lane)
      }
      if (!orr.link && o.r === v.r && o.d === v.d && o.pick >= 0 && o.rl !== v.rl && orr.exits) {       // the next lane of the same street, on its way to the same connector: the one further on goes first (they would meet on it)
        const oe = orr.exits[o.d > 0 ? 1 : 0][o.pick];
        if (oe && oe.conn === ci) { const dmo = (oe.at - o.s) * o.d, dmv = (e.at - v.s) * v.d; if (dmo < 14 && (dmo < dmv - 0.5 || (Math.abs(dmo - dmv) <= 0.5 && o.id < v.id))) { v.holdBy = o.id; return 1; } }
      }
      if (o.r === lk.to && o.d === lk.d) {
        const a = (o.s - lk.s) * lk.d; if ((a - o.back < need + (o.v < 1 ? 6 : 0) && a + o.fwd > -mz) || (o.v < 0.6 && a > -mz && a < spill)) { v.holdBy = o.id; return 2; }       // a standing, crawling or merging vehicle inside the mouth/merge zone is in the way (the gap upstream is judged by time, below)
        if (a < 0 && a > -150 && (c.rank ?? 1) <= (R[lk.to].rank ?? 1) && -a < o.fwd + 3 + o.v * tc && (v.yieldT < GO_AFTER + (v.id % 4) || o.v > 1) && !orr.link) { worst = 3; v.holdBy = o.id; }       // joining a street: its own traffic goes first, if it would reach the junction before the vehicle has joined
      }
      else if (!orr.link && o.pick >= 0 && orr.exits && (v.yieldT < GO_AFTER + (v.id % 4) || o.v > 1) && !(o.r === v.r && o.d === v.d) && o.waitFor !== v.id && !(o.waitFor >= 0 && this.veh[o.waitFor].waitFor === v.id)) {       // not one that stands behind v (or waits for one that waits for v): it cannot go before v
        const oe = orr.exits[o.d > 0 ? 1 : 0][o.pick];
        if (oe && oe.conn !== ci) {
          const cfHit = cf.includes(oe.conn), oel = R[oe.conn].link, sameMouth = !!oel && oel.to === lk.to && oel.d === lk.d && Math.abs(oel.s - lk.s) < SAME_MOUTH;
          if (cfHit || sameMouth) {
            const dmo = (oe.at - o.s) * o.d, fair = o.wait > FAIR && o.wait > v.wait + FAIR / 2;
            if (dmo > -1 && dmo < 30 && dmo / Math.max(o.v, 2.5) < 4.5 && !(v.wait > FAIR && v.wait > o.wait + FAIR / 2) && (fair || (cfHit && hasPriority({ hx: o.hx, hz: o.hz, rank: R[oe.conn].rank ?? 1, bend: R[oe.conn].bend ?? 0, id: o.id }, { hx: v.hx, hz: v.hz, rank: c.rank ?? 1, bend: c.bend ?? 0, id: v.id }, sig)))) { worst = 3; v.holdBy = o.id; }
          }
        }
      }
    }
    return worst;
  }
  /** The point `ahead` metres in front of the reference point of v along the way it will drive: on to the connector it has picked, and from a connector on into the next street. */
  private ahead(v: Veh, r: Route, ahead: number, out: At): void {
    let s = v.s + v.d * ahead, rr = r, d = v.d, off = v.off;
    if (r.link) { if (s > r.len) { const k = r.link; rr = this.routes[k.to]; s = k.s + (s - r.len) * k.d; d = k.d; off = v.off + k.lane; } }
    else if (r.exits && v.pick >= 0) { const e = r.exits[v.d > 0 ? 1 : 0][v.pick]; if (e && (e.at - s) * v.d <= 0) { rr = this.routes[e.conn]; s = (rr.enter ?? 0) + Math.abs(s - e.at); d = 1; off = v.off - refLane(r); } }
    routeAt(rr, s, d, off, out);
  }
  /** Has v stood still longer than every other vehicle within 30 m? */
  private oldestNear(v: Veh): boolean { for (const o of this.veh) if (o !== v && o.active && !o.ghost && o.stuck > v.stuck - (o.id < v.id ? 0.001 : 0) && Math.abs(o.mx - v.mx) < 30 && Math.abs(o.mz - v.mz) < 30) return false; return true; }
  /** A vehicle that stands in the lane of v within 60 m ahead (a queue: nobody appears at the end of one). */
  private queuedAhead(v: Veh): boolean { for (const o of this.veh) if (o !== v && o.active && !o.ghost && o.r === v.r && o.d === v.d && (o.s - v.s) * v.d > 0 && (o.s - v.s) * v.d < 60 && o.v < 1) return true; return false; }
  /** The speed that stops v before a stretch that another connector crosses or merges into on its lane while a vehicle is crossing/merging or standing in it (Infinity: the way is free, or v is past the entry already). */
  private zoneBlocked(v: Veh, vr: number, vs: number, vd: number): number {
    const r = this.routes[vr], dir = vd > 0 ? 1 : 0, zs = r.zones?.[dir] ?? [], ms = r.merges?.[dir] ?? [], nose = vs + vd * v.fwd, at = this.at2;
    const ex = vr === v.r && v.pick >= 0 && r.exits ? r.exits[dir][v.pick] : undefined, waitAt = ex ? ex.at - vd * (0.6 + (ex.back ?? 0)) : Infinity;
    const beforeExit = (entry: number): boolean => !ex || (entry - waitAt) * vd < 0;
    for (const m of ms) {
      const entry = m.at - vd * ZONE_M, toEntry = (entry - nose) * vd; if (toEntry < -0.5 || toEntry > 40 || !beforeExit(entry)) continue;
      for (const o of this.veh) {
        if (o === v || !o.active || o.ghost || o.r !== m.conn) continue; const orr = this.routes[o.r];
        if (o.s <= (orr.curve?.[1] ?? orr.len) + o.back + 1) return safeSpeed(toEntry - LINE_GAP);
      }
    }
    for (const [z0, z1] of zs) {
      const entry = vd > 0 ? z0 - ZONE_M : z1 + ZONE_M, toEntry = (entry - nose) * vd; if (toEntry < -0.5 || toEntry > 40 || !beforeExit(entry)) continue;
      for (const o of this.veh) {       // a vehicle that has taken a connector across this stretch goes first (it was let in because the way was free): the street vehicle waits for it before the stretch
        if (o === v || !o.active || o.ghost) continue; const orr = this.routes[o.r];
        if (orr.link) { const th = orr.through?.find((t) => t.r === vr && t.d === vd && t.s0 === z0 && t.s1 === z1); if (th && o.s <= Math.max(orr.curve?.[1] ?? 0, th.c1 ?? 0) + o.back + 1) return safeSpeed(toEntry - LINE_GAP); }
      }
      const a = vd > 0 ? z0 : z1, b = vd > 0 ? z1 + 8 : z0 - 8;       // from the entry to a body length beyond the exit
      for (let k = 0; k <= 6; k++) {
        routeAt(r, a + (b - a) * k / 6, vd, v.off + (vr === v.r ? 0 : (this.routes[v.r].link as Link).lane), at); const px = at.x, pz = at.z;
        for (const o of this.veh) {
          if (o === v || !o.active || o.ghost || o.v >= 0.5 || Math.abs(o.mx - px) > 9 || Math.abs(o.mz - pz) > 9) continue;
          if (o.r === vr && (o.d !== vd || (o.s - vs) * vd < 0)) continue;       // the other lane of the street, or behind me
          for (let q = 0; q < o.n; q++) if (Math.hypot(px - o.dx[q], pz - o.dz[q]) < o.half + v.half + 1.6) return safeSpeed(toEntry - LINE_GAP);
        }
      }
    }
    return Infinity;
  }
  /** Does o wait for v through a chain of up to five vehicles (each stands for the next: it yields to it, holds for it, or is blocked by its body)? */
  private chainWaits(o: Veh, v: Veh): boolean {
    let q = o;
    for (let k = 0; k < 12; k++) {
      const nx = q.waitFor >= 0 ? q.waitFor : q.holdWhy > 0 ? q.holdBy : q.blockWhy > 0 ? q.touchId : -1;
      if (nx < 0 || nx >= this.veh.length) return false;
      if (nx === v.id) return true;
      q = this.veh[nx]; if (!q.active || q.ghost || q.v >= 0.5) return false;
    }
    return false;
  }
  /** Does o stand still for v: it yields to it in the lane (waitFor) or holds before its connector for it (holdBy)? */
  private waitsFor(o: Veh, v: Veh): boolean { return o.waitFor === v.id || (o.holdWhy > 0 && o.holdBy === v.id); }
  /** Distance along its lane to the nearest thing v has to yield to (LOOK when the way is free). */
  private freeAhead(v: Veh): number {
    const r = this.routes[v.r], at = this.at, f = v.fwd - v.half, pr = v.half + 0.15; this.blockerId = -1;
    if (!r.link && (v.s > r.len + 1 || v.s < -1)) return LOOK;       // S0006 47: running on past the end of its street (out of the loaded city): nothing to yield to, and nobody yields to it (below)
    const loc = this.local; loc.length = 0; this.inZone = false;
    if (this.obstacles.length) {
      for (const o of this.obstacles) if (Math.abs(o.x - v.mx) < LOOK + 30 && Math.abs(o.z - v.mz) < LOOK + 30) { loc.push(o); if (o.zone && Math.hypot(o.x - v.mx, o.z - v.mz) < o.r + v.rad) for (let b = 0; b < v.n; b++) if (Math.hypot(o.x - v.dx[b], o.z - v.dz[b]) < o.r + v.half) { this.inZone = true; break; } }
    }
    this.leaderV = 0;
    for (let L = 0.5; L <= LOOK; L += 1) {
      this.ahead(v, r, f + L, at); const px = at.x, pz = at.z;
      for (const o of loc) if ((!o.zone || !this.inZone) && Math.hypot(px - o.x, pz - o.z) < (o.zone ? pr : v.half * Math.SQRT2 + 0.15) + o.r) { this.blockerId = -2; return L; }       // a tram: always yielded to
      let pm = false, pmx = 0, pmz = 0, prad = 0;
      if (L <= BODY_LOOK) {       // S0006 36: the whole body moved L metres on along the way it will drive (the exact test the move itself ends in): what the point probe misses at an angle or in a bend
        const a = v.fwd - v.half, step = (v.fwd + v.back - 2 * v.half) / Math.max(1, v.n - 1);
        for (let k = 0; k < v.n; k++) { this.ahead(v, r, L + a - k * step, this.at2); this.px[k] = this.at2.x; this.pz[k] = this.at2.z; }
        let hx = 0, hz = 1; if (v.n > 1) { hx = this.px[0] - this.px[1]; hz = this.pz[0] - this.pz[1]; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; } else { hx = at.tx; hz = at.tz; }
        bodyRects(this.px, this.pz, v.n, v.half, hx, hz, this.pbox);
        pmx = (this.px[0] + this.px[v.n - 1]) / 2; pmz = (this.pz[0] + this.pz[v.n - 1]) / 2; prad = Math.hypot(this.px[0] - pmx, this.pz[0] - pmz) + v.half; pm = true;
      }
      for (const o of this.veh) {
        if (o === v || !o.active || o.ghost) continue;
        let bodyHit = false;
        if (pm && Math.abs(o.mx - pmx) < prad + o.rad + 1 && Math.abs(o.mz - pmz) < prad + o.rad + 1) { for (const a of this.pbox) { for (const b of o.boxes) if (rectsOverlap(a, b, 0.05)) { bodyHit = true; break; } if (bodyHit) break; } if (bodyHit) { for (const a of v.boxes) { for (const b of o.boxes) if (rectsOverlap(a, b, 0.05)) { bodyHit = false; break; } if (!bodyHit) break; } } }       // not one it touches already (that is not a new meeting)
                const lim = o.rad + pr + 0.3; if (!bodyHit && (Math.abs(o.mx - px) > lim || Math.abs(o.mz - pz) > lim)) continue;
        let hit = false; const rr = pr + o.half;
        for (let b = 0; b < o.n; b++) { const dx = px - o.dx[b], dz = pz - o.dz[b]; if (dx * dx + dz * dz < rr * rr) { hit = true; break; } }
        if (!hit) for (const q of o.boxes) { const ex = px - q.x, ez = pz - q.z, ax = Math.max(0, Math.abs(ex * q.ux + ez * q.uz) - q.a), bz = Math.max(0, Math.abs(-ex * q.uz + ez * q.ux) - q.b); if (ax * ax + bz * bz < (pr - 0.15) * (pr - 0.15)) { hit = true; break; } }       // S0006 36: the corners of an angled body reach beyond its discs (two cars that meet on a fork touched with the discs apart)
        if (!hit && !bodyHit) continue;
        const dot = at.tx * o.hx + at.tz * o.hz;
        if (this.waitsFor(o, v) && v.id < o.id && o.v < 0.4) continue;       // we wait for each other (two connectors that meet): the lower id goes
        if (dot > 0.55 || dot < -0.55) { const sameWay = dot > 0 && (o.r === v.r || r.link?.to === o.r || this.routes[o.r].link?.to === v.r || (v.pick >= 0 && r.exits?.[v.d > 0 ? 1 : 0][v.pick]?.conn === o.r)); this.blockerId = o.id; this.leaderV = sameWay ? o.v : 0; return L; }       // in my lane (or head on)
        // crossing: I yield to a lower id, and to one that stands in the way - unless it waits for me (then I go first), or I have waited so long that it is a jam (the move itself
        // is still refused when the bodies would touch)
        if (o.id < v.id || (o.v < 0.4 && !this.waitsFor(o, v) && !(v.stuck > PATIENCE && o.id > v.id))) { this.blockerId = o.id; return L; }
      }
    }
    return LOOK;
  }

  private logDead(kind: string, a: Veh, b: Veh | undefined): void {
    if (this.deadLog.length >= 60) return;
    const R = this.routes, d = (v: Veh): string => `#${v.id} r${v.r}${R[v.r].link ? 'L' : ''} s${Math.round(v.s)} d${v.d} v${Math.round(v.v * 10) / 10} ${v.state} hw${v.holdWhy} hb${v.holdBy} bw${v.blockWhy} wf${v.waitFor} st${Math.round(v.stuck)} @${Math.round(v.mx)},${Math.round(v.mz)}`;
    const ids = [d(a)]; if (b) ids.push(d(b));
    for (const o of this.veh) if (o.active && o !== a && o !== b && Math.hypot(o.mx - a.mx, o.mz - a.mz) < 25) ids.push(d(o));
    this.deadLog.push({ kind, t: Math.round(this.clockT * 10) / 10, ids });
  }
  private hiddenVeh(v: Veh, xs: Float64Array, zs: Float64Array, view: View, margin?: number): boolean {
    for (let k = 0; k < v.n; k++) if (!view.hidden(xs[k], zs[k], v.half, margin)) return false;
    return true;
  }
  private despawn(v: Veh, view: View): void {
    this.stats.despawned++; if (!this.hiddenVeh(v, v.dx, v.dz, view, 0)) this.stats.despawnedVisible++;
    v.active = false;
  }
  private trySpawn(v: Veh, view: View): boolean {
    const R = this.routes; if (!R.length) return false;
    const dense = this.target <= 35, mid = this.target <= 75, bus = v.spec.bus, carW = (r: Route): number => {
      if (!dense && !mid) return r.len;
      const rank = r.rank ?? 1, dist = r.d ?? 0;
      const rk = dense ? (rank >= 2 ? 4.8 : rank === 1 ? 1.2 : 0.22) : (rank >= 2 ? 2.4 : rank === 1 ? 1.0 : 0.35);
      const near = dist <= 155 ? (dense ? 3.2 : 2.0) : rank >= 2 ? (dense ? 0.65 : 0.75) : (dense ? 0.25 : 0.5);
      return Math.min(r.len, dense ? 160 : 200) * rk * near;
    };
    const busW = (r: Route): number => (r.busRoute ?? busOk(r)) ? r.len * (r.stops.length ? 4 : 1) * (dense && (r.d ?? 0) <= 155 ? 3 : 1) : 0;
    const weight = (r: Route): number => r.link || r.dead || (!bus && r.carTrap) || (!bus && r.live && !r.live[0] && !r.live[1]) || (bus && r.ow > 0 && r.edgeExit) ? 0 : bus ? busW(r) : carW(r);      // a bus fits neither a narrow lane nor a tight corner; streets with stops are where buses are seen; cars favour main roads and central streets over lanes and the edge
    const liveOf = (r: Route, d: number): boolean => { const l = bus ? r.liveBus : r.live; return l ? l[d > 0 ? 1 : 0] : true; };
    let tot = 0; for (const r of R) tot += weight(r);
    if (tot <= 0) return false;
    for (let attempt = 0; attempt < 12; attempt++) {
      let x = this.rnd() * tot, k = 0; while (k < R.length - 1 && x > weight(R[k])) { x -= weight(R[k]); k++; }
      const r = R[k]; if (!weight(r)) continue;
      const nl = r.ow ? r.ln : 1, want = this.rnd() < 0.5 ? 1 : -1, d = r.ow || (liveOf(r, want) ? want : -want); if (!liveOf(r, d)) continue; const rl = r.ow ? (bus ? nl - 1 : Math.min(nl - 1, Math.floor(this.rnd() * nl))) : 0, off = laneOffset(r, rl);      // a bus keeps to the right-hand lane (the stops are there)
      // the whole body inside the route: the tail of a bus (16 m) must not hang out over the end of the street
      let lo = ROUTE_END + 2 + (d > 0 ? v.back : 0), hi = r.len - ROUTE_END - 2 - (d < 0 ? v.back : 0);
      let bk = 0;
      const marks = r.exits?.[d > 0 ? 1 : 0]; if (marks?.length) { bk = Math.max(0, ...marks.map((m) => m.back ?? 0)); if (d > 0) hi = Math.min(hi, marks[0].at - 1 - bk); else lo = Math.max(lo, marks[0].at + 1 + bk); }       // never inside a junction or across its waiting stop-back zone: before the mark of the way out
      if (hi <= lo || (bk > 0 && hi - lo < 10)) continue;
      const s = lo + this.rnd() * (hi - lo);
      this.discs(v, r, s, d, off, this.tx, this.tz);
      if (!this.hiddenVeh(v, this.tx, this.tz, view)) continue;
      const mx = (this.tx[0] + this.tx[v.n - 1]) / 2, mz = (this.tz[0] + this.tz[v.n - 1]) / 2, rad = Math.hypot(this.tx[0] - mx, this.tz[0] - mz) + v.half;
      if (this.overlaps(v, this.tx, this.tz, 6, mx, mz, rad)) continue;
      if (this.obstacles.some((o) => { for (let b = 0; b < v.n; b++) if (Math.hypot(o.x - this.tx[b], o.z - this.tz[b]) < o.r + v.half + 1) return true; return false; })) continue;       // S0006 39: never appear inside a tram or its sweep
      v.clear();       // S0006 46: nothing of the vehicle's earlier trip stays (a stale yieldT made it skip the yield, a stale waitFor/holdBy confused the others)
      Object.assign(v, { r: k, s, d, rl, off, lane: off, active: true });
      v.cruise = (9 + this.rnd() * 7) * (v.spec.bus ? 0.7 : 1) * 0.7; v.v = 0;
      this.commit(v);
      if (this.freeAhead(v) < LOOK * 0.6 || this.queuedAhead(v) || (this.signals && this.signals.stopDistance(v.mx + v.hx * v.fwd, v.mz + v.hz * v.fwd, v.hx, v.hz, 0, 18) < Infinity)) { v.active = false; continue; }       // S0006 46: asked with the speed 0 (a vehicle that appears is judged as a creeping one): at 9 m/s an amber arm let it pass, but it appears at 0.6 of its cruise speed (<= 7 m/s, stopping <= 14 m) and reached the line on red
      if (this.yieldQuery) { const back = v.fwd + v.back + 8, d = this.yieldQuery(v.mx + v.hx * (v.fwd - back), v.mz + v.hz * (v.fwd - back), v.hx, v.hz, YIELD_REACH + back, (L, out) => { this.ahead(v, R[v.r], v.fwd - back + L, this.at2); out[0] = this.at2.x; out[1] = this.at2.z; }, true); if (d - back - ZEBRA_GAP < SPAWN_ZEBRA) { v.active = false; continue; } }       // S0006 36: nobody appears on or in front of a zebra that walkers are on (or wait at): it would reach them at its start speed
      v.v = v.cruise * 0.6;
      this.stats.spawned++; if (!this.hiddenVeh(v, v.dx, v.dz, view, 0)) this.stats.spawnedVisible++;
      return true;
    }
    return false;
  }

  /** The way out of its street a vehicle takes (40 m before the first mark): a bus takes the corners (bus streets only), a car every way that leads on; the straight ones are three times as likely, and main central avenues beat side lanes. */
  private choosePick(v: Veh, list: Exit[]): void {
    if (v.pick >= 0 || (list[0].at - v.s) * v.d >= 40) return;
    const ok = list.map((e, i) => i).filter((i) => v.spec.bus ? list[i].bus : list[i].car !== false && !list[i].noCar);
    if (!ok.length) return;
    const w = ok.map((i) => {
      const e = list[i], to = this.routes[this.routes[e.conn].link?.to ?? -1];
      const base = e.turn ? 1 : 3;
      if (v.spec.bus || !to || this.target > 35) return base;
      const rk = (to.rank ?? 1) >= 2 ? 1.8 : (to.rank ?? 1) === 0 ? 0.45 : 1, near = (to.d ?? 0) <= 155 ? 1.7 : 0.7;
      return base * rk * near;
    }), tot = w.reduce((p, q) => p + q, 0); let x = this.rnd() * tot, j = 0; while (j < ok.length - 1 && x >= w[j]) { x -= w[j]; j++; }
    v.pick = ok[j];
  }

  /** A bus and its stops: the speed that stops it at the next stop on its side (0 while it stands there with its doors open), and the dwell clock. */
  private stopSpeed(v: Veh, r: Route, dt: number): number {
    if (v.at >= 0) {
      v.dwell -= dt;
      if (v.dwell > 0) return 0;
      v.served = v.at; v.at = -1;
    }
    let best: StopMark | null = null, ahead = 1e9;
    for (const m of r.stops) { if (m.d !== v.d || m.id === v.served) continue; const a = (m.s - v.s) * v.d; if (a > -0.8 && a < ahead) { ahead = a; best = m; } }
    if (v.served >= 0 && !r.stops.some((m) => m.id === v.served && m.d === v.d && (m.s - v.s) * v.d > -12)) v.served = -1;       // well past the last stop: the next one counts again
    if (!best) return 1e9;
    if (ahead < 0.9 && v.v < 0.6) { v.at = best.id; v.dur = v.dwell = DWELL_MIN + this.rnd() * (DWELL_MAX - DWELL_MIN); return 0; }
    return Math.sqrt(2 * BRAKE * Math.max(0, ahead - 0.35)) + (ahead < 3 ? 0.35 : 0);       // a crawl of 0.35 m/s at the end, so it reaches the mark
  }
  /** Buses standing at a stop with the doors open: vehicle index, stop id, seconds since it stopped and the total dwell. */
  dwelling(): { i: number; stop: number; t: number; dur: number }[] {
    const out: { i: number; stop: number; t: number; dur: number }[] = [];
    for (const v of this.veh) if (v.active && v.at >= 0 && v.v < 0.6 && v.dwell > 0) out.push({ i: v.id, stop: v.at, t: v.dur - v.dwell, dur: v.dur });
    return out;
  }

  /** One step of every agent (S0006 34). Each vehicle takes the slowest of: its cruising speed, the speed that stops it behind the leader of its lane (or a tram, or anything it must yield to: `safeSpeed`),
   *  at the stop line of a signal that shows red (or amber it cannot pass), before a zebra with walkers on it (`setYield`), before the bend of its connector, and, at a junction, before the mark where it leaves
   *  its street while the way is not free (`holdAt`: junction box, room beyond it, right of way). Its state tells which one rules: drive, follow, brake (line, zebra, bus stop), wait, cross (on a connector), dwell. */
  step(dt: number, view: View = NO_VIEW): void {
    dt = Math.min(dt, 0.1); this.clockT += dt;
    const R = this.routes, st = this.stats; if (!R.length || dt <= 0) return;
    let live = 0; for (const v of this.veh) if (v.active) live++;
    // too many: take away a hidden one (the most stuck first); too few: let one appear where nobody looks
    if (live > this.target) { let pick: Veh | null = null; for (const v of this.veh) if (v.active && this.hiddenVeh(v, v.dx, v.dz, view) && (!pick || v.stuck > pick.stuck)) pick = v; if (pick) this.despawn(pick, view); }
    else if (live < this.target) { for (const v of this.veh) if (!v.active && v.id < this.target && (!this.slots || this.slots(v.id)) && this.trySpawn(v, view)) break; }
    let waiting = 0, stuckSeen = 0;
    for (const v of this.veh) {
      if (!v.active) continue;
      if (v.id >= this.target) { if (this.hiddenVeh(v, v.dx, v.dz, view)) this.despawn(v, view); continue; }
      const r = R[v.r]; v.age += dt; v.zw = 0;
      const L = this.freeAhead(v), at = this.at; v.waitFor = this.blockerId; v.touchId = -1; v.blockWhy = 0;
      routeAt(r, v.s + v.d * v.fwd, v.d, v.off, at);       // the front bumper
      const bx = at.x, bz = at.z, bhx = at.tx, bhz = at.tz;
      let vt = v.cruise, why: AgentState = 'drive';
      const lead = safeSpeed(L + 0.15 - FOLLOW.s0, this.leaderV); if (lead < vt) { vt = lead; why = 'follow'; }
      const zv = !r.link ? v.r : v.s >= (r.curve?.[1] ?? 1e9) ? (r.link as Link).to : -1;
      if (zv >= 0 && (R[zv].zones || R[zv].merges)) { const q = this.zoneBlocked(v, zv, zv === v.r ? v.s : (r.link as Link).s + (v.s - r.len) * (r.link as Link).d, zv === v.r ? v.d : (r.link as Link).d); if (q < vt) { vt = q; why = 'brake'; } }       // S0006 36: nobody enters a crossing or merge of another connector while a vehicle is crossing/merging or stands in it (the box rule on the street lane itself)
      let sd = Infinity, yd = Infinity;
      if (this.signals) { sd = this.signals.stopDistance(bx, bz, bhx, bhz, v.v, 45); if (sd < Infinity) { const q = safeSpeed(sd - LINE_GAP); if (q < vt) { vt = q; why = 'brake'; } } }
      if (this.yieldQuery) { yd = this.yieldQuery(bx, bz, bhx, bhz, YIELD_REACH, (L, out) => { this.ahead(v, r, v.fwd + L, this.at2); out[0] = this.at2.x; out[1] = this.at2.z; }); if (yd < Infinity) { const q = safeSpeed(yd - ZEBRA_GAP); if (q < vt) { vt = q; why = 'brake'; } } }
      if (r.vmax) vt = Math.min(vt, r.vmax);
      else if (v.pick >= 0 && r.exits) { const e = r.exits[v.d > 0 ? 1 : 0][v.pick], cv = e && R[e.conn].vmax; if (cv) vt = Math.min(vt, Math.sqrt(cv * cv + 2 * BRAKE * Math.max(0, (e.at - v.s) * v.d))); }       // slow down before the bend of the connector
      let hold = false, eHold: Exit | undefined;       // the junction is not free: wait before the connector
      v.holdWhy = 0;
      if (!r.link && v.pick < 0 && r.exits) { const list = r.exits[v.d > 0 ? 1 : 0]; if (list.length) this.choosePick(v, list); }       // S0006 36: the way out is picked before the junction is judged (a vehicle that lands on a short street already stands at its mark: it must not slip onto the connector unasked)
      if (!r.link && v.pick >= 0 && r.exits) { const e = eHold = r.exits[v.d > 0 ? 1 : 0][v.pick]; const near = e && (e.at - v.s) * v.d < 40; let hw = near ? this.holdAt(v, r, e) : 0; if (!near || hw === 1) v.token = false; else if (hw >= 2 && (v.token || (v.stuck > TOKEN_AT && this.oldestNear(v)))) { v.token = true; hw = 0; }       // gridlock breaker: the one that has stood longest of those around goes (the box rule, 1, is kept)
        v.holdWhy = hw; if (hw === 3) v.yieldT += dt; if (hw) { hold = true; const q = safeSpeed((e.at - v.s) * v.d - v.fwd - 0.6 - (e.back ?? 0)); if (q < vt) { vt = q; why = 'brake'; } } } else v.token = false;
      if (r.railZones) {
        const rzs = r.railZones[v.d > 0 ? 1 : 0];
        if (rzs.length) {
          let stopDist = this.blockerId !== -1 && this.leaderV < 0.8 ? Math.max(0, L + 0.15 - FOLLOW.s0) : Infinity;
          if (sd < Infinity) stopDist = Math.min(stopDist, Math.max(0, sd - LINE_GAP));
          if (yd < Infinity) stopDist = Math.min(stopDist, Math.max(0, yd - ZEBRA_GAP));
          if (hold && eHold) stopDist = Math.min(stopDist, Math.max(0, (eHold.at - v.s) * v.d - v.fwd - 0.6 - (eHold.back ?? 0)));
          if (stopDist < 45) {
            const nose = v.s + v.d * v.fwd, stopNose = nose + v.d * stopDist, tail = stopNose - v.d * (v.fwd + v.back);
            const lo = Math.min(tail, stopNose), hi = Math.max(tail, stopNose);
            for (const [z0, z1] of rzs) {
              const entry = v.d > 0 ? z0 - 0.6 : z1 + 0.6, toEntry = (entry - nose) * v.d;
              if (toEntry >= -0.5 && toEntry < 40 && hi > z0 - 0.4 && lo < z1 + 0.4) {
                const q = safeSpeed(toEntry - LINE_GAP); if (q < vt) { vt = q; why = 'brake'; }
              }
            }
          }
        }
      }
      if (v.spec.bus && r.stops.length) { const q = this.stopSpeed(v, r, dt); if (q < vt) { vt = q; why = v.at >= 0 ? 'dwell' : 'brake'; } }
      v.vt = vt; v.why = why;
      v.v = vt > v.v ? Math.min(vt, v.v + ACCEL * dt) : Math.max(vt, v.v - HARD * dt);
      v.state = r.link ? 'cross' : v.v < 0.1 ? (v.at >= 0 && v.dwell > 0 ? 'dwell' : 'wait') : why === 'drive' && v.v < v.cruise - 0.5 && L < LOOK ? 'follow' : why;
      // the ends of a route: a street end that touches another street has connector routes (js/core/junctions.ts); the vehicle goes over to one of them 10 m before the end and over to the next street
      // at the end of the connector, without a jump. No connector (a one-way exit at the edge of the extract): runs on until nobody sees it. Nobody turns round: a direction that ends in a dead end
      // is not driven at all (js/core/junctions.ts liveness), so a vehicle that has no way on is one the connector search found no room for: it stops and is taken away when nobody sees it.
      let nr = v.r, ns = v.s + v.d * v.v * dt, nd = v.d, nlane = v.lane, noff = v.off + Math.max(-LAT_RATE * dt, Math.min(LAT_RATE * dt, v.lane - v.off)), switched = false;
      if (r.link) {
        if (ns >= r.len) { const k = r.link; nr = k.to; nd = k.d; ns = k.s + (ns - r.len) * k.d; nlane = k.lane; noff += k.lane; switched = true; v.pick = -1; v.rl = k.rl; }       // the connector ends on the lane the next street is driven on
      } else if (r.exits) {
        const list = r.exits[v.d > 0 ? 1 : 0];
        if (list.length) {
          let mark = list[0].at;
          this.choosePick(v, list);
          if (v.pick >= 0) mark = list[v.pick].at;       // each way out leaves the street at its own mark
          if (v.pick >= 0 && hold && (mark - ns) * v.d <= 0) { ns = mark - v.d * 0.05; v.v = 0; v.zw = 1; }
          else if (v.pick >= 0 && (mark - ns) * v.d <= 0) {
            const e = list[v.pick], c = R[e.conn], ref = r.ow ? (r.ln - 0.5) * r.w / r.ln - r.w / 2 : Math.min(4, Math.max(1.7, r.w / 4));
            nr = e.conn; nd = 1; ns = (c.enter ?? 0) + Math.abs(ns - mark); nlane = 0; noff = noff - ref; switched = true; v.pick = -1;
          }
        }
      }
      if (!switched && !r.link) {
        // the end of a street at the edge of the extract (one-way exit, or either end of a two-way street) runs on straight until nobody sees it
        const atEnd = v.d > 0 ? ns > r.len - ROUTE_END : ns < ROUTE_END, edge = r.ow > 0 ? !r.dead && (v.spec.bus ? !!r.edge?.[1] : true) : !!r.edge?.[v.d > 0 ? 1 : 0];
        const runOn = atEnd && edge && (v.d > 0 ? ns < r.len + RUN_ON : ns > -RUN_ON);
        if (atEnd && edge && this.hiddenVeh(v, v.dx, v.dz, view)) { this.despawn(v, view); continue; }
        if (atEnd && !runOn) {
          ns = Math.min(r.len - ROUTE_END, Math.max(ROUTE_END, ns));
          if (this.hiddenVeh(v, v.dx, v.dz, view)) { this.despawn(v, view); continue; }
          v.v = 0; v.zw = 2;
        }
      }
      this.discs(v, R[nr], ns, nd, noff, this.tx, this.tz);
      const mx = (this.tx[0] + this.tx[v.n - 1]) / 2, mz = (this.tz[0] + this.tz[v.n - 1]) / 2, rad = Math.hypot(this.tx[0] - mx, this.tz[0] - mz) + v.half;
      const ghostNext = !R[nr].link && (ns > R[nr].len + 1 || ns < -1);       // S0006 36: a vehicle that has run on past its street end (out of the loaded city) takes part in nothing: it is not blocked by the vehicles it passes (they do not see it either)
      if (!ghostNext && this.overlaps(v, this.tx, this.tz, 0, mx, mz, rad)) { st.blocked++; v.v = 0; v.blockWhy = 1; v.zw = 3; } else if (!ghostNext && this.touches(v, this.tx, this.tz, mx, mz, rad)) { st.blocked++; v.v = 0; v.blockWhy = 2; v.zw = 4; }
      else { v.r = nr; v.s = ns; v.d = nd; v.off = noff; v.lane = nlane; if (switched) { v.at = -1; v.dwell = 0; v.yieldT = 0; v.token = false; } this.commit(v); }
      if (v.v < 0.1) { v.stuck += dt; waiting++; } else if (v.v > 0.5) v.stuck = 0;
      if (v.v < 0.25) { if (v.state !== 'dwell') v.wait += dt; } else if (v.v > 0.5) v.wait = 0;       // a 1-frame 0.1 m/s creep does not wipe junction wait priority (FAIR) or stuck time
      // S0006 47: two vehicles that each would touch the other's box when they moved on (their paths merge and each stands in the other's way) never get free: after MUTUAL_MAX s the one with the higher id is taken away
      if (v.touchId >= 0 && this.veh[v.touchId].active && ((v.stuck > MUTUAL_MAX && this.veh[v.touchId].stuck > MUTUAL_MAX / 2) || v.stuck > 2 * MUTUAL_MAX)) { const o = this.veh[v.touchId], gone = v.stuck > 2 * MUTUAL_MAX ? o : o.id > v.id ? o : v; this.logDead('touch', v, o);this.stats.deadlocks++; const seen = !this.hiddenVeh(gone, gone.dx, gone.dz, view, 0); this.despawn(gone, view); if (seen) this.stats.despawnedVisible--; if (gone === v) continue; }       // a deadlock is counted as such (stats.deadlocks), not as a vehicle that popped out of view by chance
      // S0006 47: a ring of vehicles that each wait for the next (a queue that spilled over the landing of a connector, a crossing nobody can clear): after RING_MAX s the one with the highest id is taken away
      if (v.stuck > RING_MAX) {
        const seen: Veh[] = [v]; let q = v, cyc: Veh[] | null = null;
        for (let k = 0; k < 12; k++) {
          const nx = q.holdWhy > 0 ? q.holdBy : q.blockWhy > 0 && q.touchId >= 0 ? q.touchId : q.waitFor;
          if (nx < 0 || nx >= this.veh.length || !this.veh[nx].active || this.veh[nx].ghost || this.veh[nx].stuck < 2) break;
          q = this.veh[nx]; const at = seen.indexOf(q);
          if (at >= 0) { cyc = seen.slice(at); break; }
          seen.push(q);
        }
        if (cyc) {
          let gone = cyc[0]; for (const c of cyc) if (c.id > gone.id) gone = c;
          const nx = gone.holdWhy > 0 ? gone.holdBy : gone.blockWhy > 0 && gone.touchId >= 0 ? gone.touchId : gone.waitFor;
          this.logDead('ring', gone, nx >= 0 ? this.veh[nx] : undefined); this.stats.deadlocks++;
          const vis = !this.hiddenVeh(gone, gone.dx, gone.dz, view, 0); this.despawn(gone, view);
          if (vis) this.stats.despawnedVisible--; if (gone === v) continue;
        }
      }
      // jam guard (S0006 01): a vehicle stuck for STUCK_MAX seconds is taken away when nobody sees it; one that is seen stays (never pop in view) and is counted
      if (v.stuck > STUCK_MAX) { if (this.hiddenVeh(v, v.dx, v.dz, view) || (v.stuck > STUCK_FAR && view.dist && view.dist(v.mx, v.mz) > FAR_RECYCLE)) this.despawn(v, view); else { stuckSeen++; st.longestStuckVisible = Math.max(st.longestStuckVisible, v.stuck); } }
    }
    // book-keeping: overlap pairs and the smallest gap between two discs of different vehicles
    let ov = 0, gap = 1e9, active = 0;
    for (let i = 0; i < this.veh.length; i++) {
      const a = this.veh[i]; if (!a.active) continue; active++;
      for (let j = i + 1; j < this.veh.length; j++) {
        const b = this.veh[j]; if (!b.active || a.ghost || b.ghost) continue;       // a vehicle running on past its street end is out of the loaded city
        const lim = a.rad + b.rad + 8; if (Math.abs(a.mx - b.mx) > lim || Math.abs(a.mz - b.mz) > lim) continue;
        let best = 1e9; for (let p = 0; p < a.n; p++) for (let q = 0; q < b.n; q++) best = Math.min(best, Math.hypot(a.dx[p] - b.dx[q], a.dz[p] - b.dz[q]) - a.half - b.half);
        if (best < -(SOFT + 0.01)) ov++; gap = Math.min(gap, best);
      }
    }
    st.overlaps += ov; st.minGap = gap; st.waiting = waiting; st.active = active; st.stuckVisible = stuckSeen;
  }
}
