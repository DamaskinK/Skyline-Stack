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
import type { Solid } from './junctions.js';

/** A bus stop on a route (S0005 09): the front axle of a bus going in direction d stops at arc length s; `id` is the stop's index in the list the stops came from. */
export interface StopMark { s: number; d: number; id: number }
/** A way off a street at one of its ends (js/core/junctions.ts): `conn` is the index of the connector route, `at` the arc length where a vehicle goes over to it, `bus` when a bus may take it. */
export interface Exit { conn: number; at: number; bus: boolean; uturn: boolean; turn: boolean; noCar?: boolean }
/** A connector route (S0006 24): `link` is where its vehicles go on (route index, arc length of the front, direction, lane offset and lane there), `enter` the arc length where they start, `vmax` the speed in its bend. */
export interface Link { to: number; s: number; d: number; lane: number; rl: number }
export interface Route { p: number[]; raw: number[]; cum: number[]; len: number; ow: number; w: number; ln: number; turn: number; stops: StopMark[]; line?: boolean; dead?: boolean; edgeExit?: boolean; endsHere?: boolean; exits?: [Exit[], Exit[]]; conflicts?: number[]; curve?: [number, number]; trap?: boolean; carTrap?: boolean; busRoute?: boolean; edge?: [boolean, boolean]; link?: Link; enter?: number; vmax?: number }   // dead: a one-way street whose exit leads nowhere (a free end inside the extract): nothing drives there, a vehicle that came to its end would stand in view for good   // line: lies on a real bus line (undefined: no bus line data)
export interface RouteInfo { ow?: number; w?: number; ln?: number; endsHere?: boolean }      // endsHere: set by extendOneWay when no one-way street goes on from the exit
export type At = { x: number; z: number; tx: number; tz: number };

export const DWELL_MIN = 8, DWELL_MAX = 15;      // seconds a bus stands at a stop
export const STUCK_MAX = 20;      // seconds after which a standing vehicle that nobody sees is recycled
export const RUN_ON = 400;      // metres a vehicle may drive on past the exit of a one-way street at the edge of the extract
export const ROUTE_END = 4;     // metres kept free at both ends of a route (the tower's pad, the edge of the extract)

export { smoothLine };

export function makeRoute(raw: number[], info: RouteInfo = {}): Route {
  const w = info.w || 7, ln = info.ln || 2, ow = info.ow || 0;
  const p = smoothLine(raw, carriageDev(w));
  const cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return { p, raw, cum, len: cum[cum.length - 1], ow, w, ln, turn: sharpestTurn(p, cum, 18), stops: [], endsHere: info.endsHere };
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
    outList.push(p); outInfo.push({ ow: 1, w, ln, endsHere });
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
export interface View { hidden(x: number, z: number, r: number, margin?: number): boolean }
export const FOG_FAR = 320;      // metres: the fog of every weather has swallowed everything beyond this distance from the camera (js/config.ts, the widest is 320), so nobody sees a vehicle there
export const VIEW_MARGIN = 10;      // metres of safety around the frustum (the camera moves between the check and the frame)
/** A view from frustum planes in the frame of the traffic shifted by (ox, oz) into the world. A thing is hidden when its sphere (centre 1 m up, radius r + margin) lies wholly outside one plane. */
export function viewFromPlanes(planes: number[][], ox = 0, oz = 0, occluded?: (x: number, z: number) => boolean, eye?: { x: number; z: number }): View {
  return {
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
const HOLD_MAX = 15, SPILL = 40;      // seconds a vehicle waits for a busy junction; metres of street behind a connector that a standing queue must leave free
const PATIENCE = 8;      // seconds after which a vehicle no longer yields to a standing vehicle with a higher id on a crossing path
const LAT_RATE = 1.3;      // m/s: how fast a vehicle moves over to the lane of the street it joined
const MAX_DISCS = 12, LOOK = 14, STOP = 2.2, BRAKE = 5, ACCEL = 2.6, HARD = 9;
class Veh {
  waitFor = -1; active = false; r = 0; s = 0; d = 1; rl = 0; off = 2; lane = 2; pick = -1; v = 0; cruise = 8; stuck = 0; age = 0;
  dwell = 0; dur = 0; at = -1; served = -1;                  // bus at a stop: seconds left and total, the stop it stands at (id), the stop it served last (-1: none)
  readonly fwd: number; readonly back: number; readonly half: number; readonly n: number;
  hx = 0; hz = 1; mx = 0; mz = 0; rad = 0;                 // heading of the front, centre and bounding radius of the discs
  dx = new Float64Array(MAX_DISCS); dz = new Float64Array(MAX_DISCS);
  constructor(readonly id: number, readonly spec: Spec) {
    const k = dims(spec); this.fwd = k.fwd; this.back = k.back; this.half = k.half;
    this.n = Math.min(MAX_DISCS, Math.ceil((k.fwd + k.back - 2 * k.half) / (k.half * 1.5)) + 1);
  }
}
export interface Stats { flips: number; spawned: number; spawnedVisible: number; despawned: number; despawnedVisible: number; blocked: number; overlaps: number; minGap: number; waiting: number; active: number; stuckVisible: number; longestStuckVisible: number }

export class TrafficSim {
  readonly veh: Veh[] = [];
  obstacles: Obstacle[] = [];
  flipLog: { r: number; s: number; d: number; bus: boolean; exits: number; pick: number }[] = [];
  private local: Obstacle[] = []; private inZone = false;
  routes: Route[] = [];
  target = 0;
  readonly stats: Stats = { flips: 0, spawned: 0, spawnedVisible: 0, despawned: 0, despawnedVisible: 0, blocked: 0, overlaps: 0, minGap: 1e9, waiting: 0, active: 0, stuckVisible: 0, longestStuckVisible: 0 };
  private seed: number; blockerId = -1;
  /** Which vehicle vehicle i is waiting for right now (-1: none); for the checks. */
  blocker(i: number): number { this.freeAhead(this.veh[i]); return this.blockerId; }
  private at: At = { x: 0, z: 0, tx: 0, tz: 1 };
  private tx = new Float64Array(MAX_DISCS); private tz = new Float64Array(MAX_DISCS);

  constructor(specs: Spec[], seed = 20260524) { this.seed = seed; specs.forEach((s, i) => this.veh.push(new Veh(i, s))); }
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  junctions = true; private solids: Solid[] = [];
  /** Junction connectors on (the game) or off (the behaviour of before S0006 24, for the browser checks to compare with). */
  setJunctions(on: boolean): void {
    this.junctions = on; const R = this.routes; for (let i = R.length - 1; i >= 0; i--) if (R[i].link) R.splice(i, 1);
    for (const r of R) { r.exits = undefined; r.edge = undefined; r.busRoute = undefined; r.trap = undefined; }
    if (on) linkRoutes(R, this.solids);
    markDeadEnds(R); for (const v of this.veh) v.active = false;
  }
  setRoutes(routes: Route[], solids: Solid[] = []): void { this.routes = routes; this.solids = solids; if (this.junctions) linkRoutes(routes, solids); markDeadEnds(routes); for (const v of this.veh) v.active = false; }
  setTarget(n: number): void { this.target = n; }
  setObstacles(list: Obstacle[]): void { this.obstacles = list; }

  /** Discs of vehicle v standing at (r, s, d, off) into (xs, zs); returns the heading of the front and fills the vehicle's centre. */
  private discs(v: Veh, r: Route, s: number, d: number, off: number, xs: Float64Array, zs: Float64Array): void {
    const at = this.at, a = -(v.fwd - v.half), b = v.back - v.half;      // ds behind the reference point: negative = ahead of it
    for (let k = 0; k < v.n; k++) { routeAt(r, s - d * (v.n > 1 ? a + (b - a) * k / (v.n - 1) : 0), d, off, at); xs[k] = at.x; zs[k] = at.z; }
  }
  private commit(v: Veh): void {
    const r = this.routes[v.r]; this.discs(v, r, v.s, v.d, v.off, v.dx, v.dz);
    const at = this.at; routeAt(r, v.s - v.d * -(v.fwd - v.half), v.d, v.off, at); v.hx = at.tx; v.hz = at.tz;
    v.mx = (v.dx[0] + v.dx[v.n - 1]) / 2; v.mz = (v.dz[0] + v.dz[v.n - 1]) / 2; v.rad = Math.hypot(v.dx[0] - v.mx, v.dz[0] - v.mz) + v.half;
  }
  /** Where vehicle i is now: its reference point, heading and lane offset (the render side places the models from this). */
  sample(i: number, ds: number, out: At): void { const v = this.veh[i]; routeAt(this.routes[v.r], v.s - v.d * ds, v.d, v.off, out); }

  /** Do the discs (xs, zs) of v overlap those of any other active vehicle? `gap` is extra clearance. */
  private overlaps(v: Veh, xs: Float64Array, zs: Float64Array, gap: number, mx: number, mz: number, rad: number): boolean {
    for (const o of this.obstacles) { if (o.zone && gap === 0) continue; if (Math.abs(o.x - mx) > rad + o.r + gap + 1 || Math.abs(o.z - mz) > rad + o.r + gap + 1) continue; for (let a = 0; a < v.n; a++) if (Math.hypot(xs[a] - o.x, zs[a] - o.z) < v.half + o.r + gap) return !o.zone || gap > 0; }
    for (const o of this.veh) {
      if (o === v || !o.active) continue;
      const lim = rad + o.rad + gap; if (Math.abs(o.mx - mx) > lim || Math.abs(o.mz - mz) > lim) continue;
      const rr = v.half + o.half + gap;
      for (let a = 0; a < v.n; a++) for (let b = 0; b < o.n; b++) { const dx = xs[a] - o.dx[b], dz = zs[a] - o.dz[b]; if (dx * dx + dz * dz < rr * rr) return true; }
    }
    return false;
  }
  /** Is the way over a connector taken: a vehicle on a connector whose curve crosses this one, or a queue standing in the street it leads into. */
  private busy(v: Veh, ci: number): boolean {
    const c = this.routes[ci], lk = c.link as Link, cf = c.conflicts;
    for (const o of this.veh) {
      if (o === v || !o.active) continue;
      if (cf && o.r !== ci && this.routes[o.r].link && cf.includes(o.r) && o.s <= (this.routes[o.r].curve?.[1] ?? 0) + o.back + 1) return true;       // until its tail has left the curve
      if (o.r === lk.to && o.d === lk.d) { const a = (o.s - lk.s) * lk.d; if (a > -6 && a < SPILL && o.v < 0.6) return true; }
    }
    return false;
  }
  /** The point `ahead` metres in front of the reference point of v along the way it will drive: on to the connector it has picked, and from a connector on into the next street. */
  private ahead(v: Veh, r: Route, ahead: number, out: At): void {
    let s = v.s + v.d * ahead, rr = r, d = v.d, off = v.off;
    if (r.link) { if (s > r.len) { const k = r.link; rr = this.routes[k.to]; s = k.s + (s - r.len) * k.d; d = k.d; off = v.off + k.lane; } }
    else if (r.exits && v.pick >= 0) { const e = r.exits[v.d > 0 ? 1 : 0][v.pick]; if (e && (e.at - s) * v.d <= 0) { rr = this.routes[e.conn]; s = (rr.enter ?? 0) + Math.abs(s - e.at); d = 1; off = v.off - refLane(r); } }
    routeAt(rr, s, d, off, out);
  }
  /** Distance along its lane to the nearest thing v has to yield to (LOOK when the way is free). */
  private freeAhead(v: Veh): number {
    const r = this.routes[v.r], at = this.at, f = v.fwd - v.half, pr = v.half + 0.15; this.blockerId = -1;
    const loc = this.local; loc.length = 0; this.inZone = false;
    if (this.obstacles.length) {
      for (const o of this.obstacles) if (Math.abs(o.x - v.mx) < LOOK + 30 && Math.abs(o.z - v.mz) < LOOK + 30) { loc.push(o); if (Math.hypot(o.x - v.mx, o.z - v.mz) < o.r + v.rad) for (let b = 0; b < v.n; b++) if (Math.hypot(o.x - v.dx[b], o.z - v.dz[b]) < o.r + v.half) { this.inZone = true; break; } }
    }
    for (let L = 0.5; L <= LOOK; L += 0.75) {
      this.ahead(v, r, f + L, at); const px = at.x, pz = at.z;
      for (const o of loc) if ((!o.zone || !this.inZone) && Math.hypot(px - o.x, pz - o.z) < pr + o.r) { this.blockerId = -2; return L; }       // a tram: always yielded to
      for (const o of this.veh) {
        if (o === v || !o.active) continue;
        const lim = o.rad + pr + 0.3; if (Math.abs(o.mx - px) > lim || Math.abs(o.mz - pz) > lim) continue;
        let hit = false; const rr = pr + o.half;
        for (let b = 0; b < o.n; b++) { const dx = px - o.dx[b], dz = pz - o.dz[b]; if (dx * dx + dz * dz < rr * rr) { hit = true; break; } }
        if (!hit) continue;
        const dot = at.tx * o.hx + at.tz * o.hz;
        if (o.waitFor === v.id && v.id < o.id && o.v < 0.4) continue;       // we wait for each other (two connectors that meet): the lower id goes
        if (dot > 0.55 || dot < -0.55) { this.blockerId = o.id; return L; }       // in my lane (or head on)
        // crossing: I yield to a lower id, and to one that stands in the way - unless it waits for me (then I go first), or I have waited so long that it is a jam (the move itself
        // is still refused when the bodies would touch)
        if (o.id < v.id || (o.v < 0.4 && o.waitFor !== v.id && !(v.stuck > PATIENCE && o.id > v.id))) { this.blockerId = o.id; return L; }
      }
    }
    return LOOK;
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
    const bus = v.spec.bus, weight = (r: Route): number => r.link || r.dead || (!bus && r.carTrap) || (bus && r.ow > 0 && r.edgeExit) ? 0 : bus ? (r.busRoute ?? busOk(r) ? r.len * (r.stops.length ? 4 : 1) : 0) : r.len;      // a bus fits neither a narrow lane nor a tight corner; streets with stops are where buses are seen
    let tot = 0; for (const r of R) tot += weight(r);
    if (tot <= 0) return false;
    for (let attempt = 0; attempt < 8; attempt++) {
      let x = this.rnd() * tot, k = 0; while (k < R.length - 1 && x > weight(R[k])) { x -= weight(R[k]); k++; }
      const r = R[k]; if (!weight(r)) continue;
      const nl = r.ow ? r.ln : 1, d = r.ow || (this.rnd() < 0.5 ? 1 : -1), rl = r.ow ? (bus ? nl - 1 : Math.min(nl - 1, Math.floor(this.rnd() * nl))) : 0, off = laneOffset(r, rl);      // a bus keeps to the right-hand lane (the stops are there)
      // the whole body inside the route: the tail of a bus (16 m) must not hang out over the end of the street
      const lo = ROUTE_END + 2 + (d > 0 ? v.back : 0), hi = r.len - ROUTE_END - 2 - (d < 0 ? v.back : 0); if (hi <= lo) continue;
      const s = lo + this.rnd() * (hi - lo);
      this.discs(v, r, s, d, off, this.tx, this.tz);
      if (!this.hiddenVeh(v, this.tx, this.tz, view)) continue;
      const mx = (this.tx[0] + this.tx[v.n - 1]) / 2, mz = (this.tz[0] + this.tz[v.n - 1]) / 2, rad = Math.hypot(this.tx[0] - mx, this.tz[0] - mz) + v.half;
      if (this.overlaps(v, this.tx, this.tz, 6, mx, mz, rad)) continue;
      Object.assign(v, { r: k, s, d, rl, off, lane: off, pick: -1, stuck: 0, age: 0, active: true, dwell: 0, dur: 0, at: -1, served: -1 });
      v.cruise = (9 + this.rnd() * 7) * (v.spec.bus ? 0.7 : 1) * 0.7; v.v = 0;
      this.commit(v);
      if (this.freeAhead(v) < LOOK) { v.active = false; continue; }
      v.v = v.cruise * 0.6;
      this.stats.spawned++; if (!this.hiddenVeh(v, v.dx, v.dz, view, 0)) this.stats.spawnedVisible++;
      return true;
    }
    return false;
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

  /** One step. `limit(x, z, hx, hz)` is a speed factor 0..1 for signals (the traffic lights), 1 when free. */
  step(dt: number, view: View = NO_VIEW, limit?: (x: number, z: number, hx: number, hz: number) => number): void {
    dt = Math.min(dt, 0.1);
    const R = this.routes, st = this.stats; if (!R.length || dt <= 0) return;
    let live = 0; for (const v of this.veh) if (v.active) live++;
    // too many: take away a hidden one (the most stuck first); too few: let one appear where nobody looks
    if (live > this.target) { let pick: Veh | null = null; for (const v of this.veh) if (v.active && this.hiddenVeh(v, v.dx, v.dz, view) && (!pick || v.stuck > pick.stuck)) pick = v; if (pick) this.despawn(pick, view); }
    else if (live < this.target) { for (const v of this.veh) if (!v.active && v.id < this.target && this.trySpawn(v, view)) break; }
    let waiting = 0, stuckSeen = 0;
    for (const v of this.veh) {
      if (!v.active) continue;
      if (v.id >= this.target) { if (this.hiddenVeh(v, v.dx, v.dz, view)) this.despawn(v, view); continue; }
      const r = R[v.r]; v.age += dt;
      const L = this.freeAhead(v), at = this.at; v.waitFor = this.blockerId;
      routeAt(r, v.s + v.d * (v.fwd - v.half), v.d, v.off, at);
      let vt = v.cruise * (limit ? limit(at.x, at.z, at.tx, at.tz) : 1);
      vt = Math.min(vt, Math.sqrt(2 * BRAKE * Math.max(0, L - STOP)));
      if (r.vmax) vt = Math.min(vt, r.vmax);
      else if (v.pick >= 0 && r.exits) { const e = r.exits[v.d > 0 ? 1 : 0][v.pick], cv = e && R[e.conn].vmax; if (cv) vt = Math.min(vt, Math.sqrt(cv * cv + 2 * BRAKE * Math.max(0, (e.at - v.s) * v.d))); }       // slow down before the bend of the connector
      let hold = false;       // the junction is busy: wait before the connector (a vehicle that has waited 15 s goes on; the touching test still refuses a move into a body)
      if (!r.link && v.pick >= 0 && r.exits && v.stuck < HOLD_MAX) { const e = r.exits[v.d > 0 ? 1 : 0][v.pick]; if (e && this.busy(v, e.conn)) { hold = true; vt = Math.min(vt, Math.sqrt(2 * BRAKE * Math.max(0, (e.at - v.s) * v.d - 0.6))); } }
      if (v.spec.bus && r.stops.length) vt = Math.min(vt, this.stopSpeed(v, r, dt));
      v.v = vt > v.v ? Math.min(vt, v.v + ACCEL * dt) : Math.max(vt, v.v - HARD * dt);
      // the ends of a route (S0006 24): a street end that touches another street, or a free end of a two-way street, has connector routes (js/core/junctions.ts); the vehicle goes over
      // to one of them 10 m before the end and over to the next street at the end of the connector, without a jump. No connector (a one-way exit at the edge of the extract): runs on
      // or ends the trip there; a vehicle that cannot take one (a bus with no way for a bus) turns round on the spot as before, but only when nobody sees it.
      let nr = v.r, ns = v.s + v.d * v.v * dt, nd = v.d, nlane = v.lane, noff = v.off + Math.max(-LAT_RATE * dt, Math.min(LAT_RATE * dt, v.lane - v.off)), switched = false;
      if (r.link) {
        if (ns >= r.len) { const k = r.link; nr = k.to; nd = k.d; ns = k.s + (ns - r.len) * k.d; nlane = k.lane; noff += k.lane; switched = true; v.pick = -1; v.rl = k.rl; }       // the connector ends on the lane the next street is driven on
      } else if (r.exits) {
        const list = r.exits[v.d > 0 ? 1 : 0];
        if (list.length) {
          const mark = list[0].at;
          if (v.pick < 0 && (mark - v.s) * v.d < 40) {
            const ok = list.map((e, i) => i).filter((i) => v.spec.bus ? list[i].bus : !list[i].turn && !list[i].noCar);       // a bus takes the corners (bus streets only), a car goes straight on or turns round
            if (ok.length) v.pick = ok[Math.min(ok.length - 1, Math.floor(this.rnd() * ok.length))];
          }
          if (v.pick >= 0 && hold && (mark - ns) * v.d <= 0) { ns = mark - v.d * 0.05; v.v = 0; }
          else if (v.pick >= 0 && (mark - ns) * v.d <= 0) {
            const e = list[v.pick], c = R[e.conn], ref = r.ow ? (r.ln - 0.5) * r.w / r.ln - r.w / 2 : Math.min(4, Math.max(1.7, r.w / 4));
            if (e.uturn && this.hiddenVeh(v, v.dx, v.dz, view)) { this.despawn(v, view); continue; }       // nobody sees the turn: the next one comes in its place
            nr = e.conn; nd = 1; ns = (c.enter ?? 0) + Math.abs(ns - mark); nlane = 0; noff = noff - ref; switched = true; v.pick = -1;
          }
        }
      }
      if (!switched && !r.link) {
        // the end of a street at the edge of the extract (one-way exit, or either end of a two-way street) runs on straight until nobody sees it, instead of standing or turning round in view
        const atEnd = v.d > 0 ? ns > r.len - ROUTE_END : ns < ROUTE_END, edge = r.ow > 0 ? !v.spec.bus && !r.dead : !!r.edge?.[v.d > 0 ? 1 : 0];
        const runOn = atEnd && edge && (v.d > 0 ? ns < r.len + RUN_ON : ns > -RUN_ON);
        if (atEnd && edge && this.hiddenVeh(v, v.dx, v.dz, view)) { this.despawn(v, view); continue; }
        if (atEnd && !runOn) {
          ns = Math.min(r.len - ROUTE_END, Math.max(ROUTE_END, ns));
          if (this.hiddenVeh(v, v.dx, v.dz, view)) { this.despawn(v, view); continue; }
          if (!r.ow) { nd = -v.d; v.v = 0; v.pick = -1; st.flips++; if (this.flipLog.length < 20) this.flipLog.push({ r: v.r, s: v.s, d: v.d, bus: v.spec.bus, exits: r.exits ? r.exits[v.d > 0 ? 1 : 0].length : -1, pick: v.pick }); } else v.v = 0;
        }
      }
      this.discs(v, R[nr], ns, nd, noff, this.tx, this.tz);
      const mx = (this.tx[0] + this.tx[v.n - 1]) / 2, mz = (this.tz[0] + this.tz[v.n - 1]) / 2, rad = Math.hypot(this.tx[0] - mx, this.tz[0] - mz) + v.half;
      if (this.overlaps(v, this.tx, this.tz, 0, mx, mz, rad)) { st.blocked++; v.v = 0; }
      else { v.r = nr; v.s = ns; v.d = nd; v.off = noff; v.lane = nlane; if (switched) { v.at = -1; v.dwell = 0; } this.commit(v); }
      if (v.v < 0.1) { v.stuck += dt; waiting++; } else v.stuck = 0;
      // jam guard (S0006 01): a vehicle stuck for STUCK_MAX seconds is taken away when nobody sees it; one that is seen stays (never pop in view) and is counted
      if (v.stuck > STUCK_MAX) { if (this.hiddenVeh(v, v.dx, v.dz, view)) this.despawn(v, view); else { stuckSeen++; st.longestStuckVisible = Math.max(st.longestStuckVisible, v.stuck); } }
    }
    // book-keeping: overlap pairs and the smallest gap between two discs of different vehicles
    let ov = 0, gap = 1e9, active = 0;
    for (let i = 0; i < this.veh.length; i++) {
      const a = this.veh[i]; if (!a.active) continue; active++;
      for (let j = i + 1; j < this.veh.length; j++) {
        const b = this.veh[j]; if (!b.active) continue;
        const lim = a.rad + b.rad + 8; if (Math.abs(a.mx - b.mx) > lim || Math.abs(a.mz - b.mz) > lim) continue;
        let best = 1e9; for (let p = 0; p < a.n; p++) for (let q = 0; q < b.n; q++) best = Math.min(best, Math.hypot(a.dx[p] - b.dx[q], a.dz[p] - b.dz[q]) - a.half - b.half);
        if (best < -0.01) ov++; gap = Math.min(gap, best);
      }
    }
    st.overlaps += ov; st.minGap = gap; st.waiting = waiting; st.active = active; st.stuckVisible = stuckSeen;
  }
}
