/*
 * File:    js/core/flight-path.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Camera path of the flight between two plots.
 */
// Cinematic flight from one plot to the next (S0006 05, replaces the S0005 02 arc). Pure maths (no Three.js), so it is the same every time and can be tested.
// A flight is a shot list: lift off from the tower, glide along the real route (js/core/flight-data.ts), arrive with a reveal past the named points of interest
// of the new plot, settle into the pose of the first floor. The camera position is ONE smooth curve through all of it, flown at an eased speed (slow at the
// lift-off, fast along the street, slow at every point of interest and into the end). The camera looks ahead along the curve and turns to a point of interest while it
// passes it; yaw and pitch are then smoothed (no roll, no jerks), so the turning speed and its change stay under the limits of FLIGHT in js/config.ts.
// All poses are in the frame of the plot being flown to (origin = its site, x east, z south, y up, metres); `toFrame` brings a pose from the frame of the previous plot into it.
import { camOffset, CFG, FLIGHT as F } from '../config.js';
import { clearance } from './menu-clear.js';
import type { Box } from './menu-clear.js';
import type { Pose, Spot, V3 } from './intro-path.js';

export type Ground = (x: number, z: number) => number;
/** A point of interest of a plot: where it stands, the height of the point the camera looks at, how far and how high the camera passes it. */
export interface Poi { id: string; x: number; z: number; h: number; dist?: number; up?: number }
export interface RoutePoint { x: number; z: number; name?: string }
export type ShotKind = 'liftoff' | 'route' | 'reveal' | 'settle';
/** One shot of the flight (seconds from its start). `id` is a street name for a route shot, the id of the point of interest for a reveal; the story subtitles of ticket 08 hang on these. */
export interface ShotInfo { kind: ShotKind; id: string; t0: number; t1: number }
export interface Flight {
  dur: number; natural: number; shots: ShotInfo[]; pose(t: number): Pose;
  /** How far (rad) the look direction was from that of the end pose when the path ended, before it was faded out; 0 = it arrived on its own. */
  residual: number;
  /** The path of the camera, one point per metre, and the time it reaches each (for tests and the recorded strips). */
  path: V3[]; times: number[];
}
export interface FlightInput { start: Pose; end: Pose; route?: RoutePoint[]; pois?: Poi[]; ground?: Ground; boxes?: Box[] }

/** A pose of the previous plot's frame seen from the next plot's frame (offsets: where each plot's site lies in the city frame). */
export function toFrame(p: Pose, from: Spot, to: Spot): Pose {
  const dx = from.x - to.x, dz = from.z - to.z;
  return { p: [p.p[0] + dx, p.p[1], p.p[2] + dz], l: [p.l[0] + dx, p.l[1], p.l[2] + dz] };
}
/**
 * The pose a flight leaves from: the camera that was watching the finished tower (at `site`, in the frame of the plot flown to) is put on the far side of it from where the flight goes,
 * F.departBack metres further out and F.departUp higher: it starts outside the tower (not in its crown), looking at the plot it leaves, and the first move is to fly away over it,
 * so the camera has almost nothing to turn at the start. `toward` is where the flight goes first (the first route point, or the new plot).
 */
export function departFrom(q: Pose, site: V3, toward: V3): Pose {
  const tx = toward[0] - site[0], tz = toward[2] - site[2], h = Math.hypot(tx, tz) || 1, r = Math.hypot(q.p[0] - site[0], q.p[2] - site[2]) + F.departBack, y = q.p[1] + F.departUp;
  return { p: [site[0] - tx / h * r, y, site[2] - tz / h * r], l: [site[0], y - r * F.departPitch, site[2]] };
}
/** Where the camera starts when no plot was on screen before and there is no route: over the city, on the line through the city centre, looking at the plot. */
export function firstEntryStart(offTo: Spot): Pose {
  const len = Math.hypot(offTo.x, offTo.z), ux = len > 100 ? -offTo.x / len : 0, uz = len > 100 ? -offTo.z / len : -1;   // from the plot towards the city centre
  const d = Math.min(1300, len + 500);
  return { p: [ux * d, 90, uz * d], l: [0, 15, 0] };
}
/**
 * The pose a flight starts from and the route it follows. `prev` is the camera over the previous plot (null on a first entry). A flight longer than F.maxRoute metres of street starts
 * over the street that far from the plot instead (the scene is faded in at that moment, so the cut is not seen): nobody watches thirty seconds of flight. Without a route a first entry starts over the city.
 */
export function chooseStart(prev: Pose | null, offTo: Spot, route: RoutePoint[]): { start: Pose; route: RoutePoint[] } {
  if (!route.length) return { start: prev ?? firstEntryStart(offTo), route };
  const seg = (a: RoutePoint, b: RoutePoint): number => Math.hypot(a.x - b.x, a.z - b.z), tail = (k: number): number => { let m = 0; for (let i = k; i < route.length - 1; i++) m += seg(route[i], route[i + 1]); return m; };
  const first = prev ? Math.hypot(prev.p[0] - route[0].x, prev.p[2] - route[0].z) : Infinity;
  if (prev && first + tail(0) <= F.maxRoute) return { start: prev, route };
  let k = 0; while (k < route.length - 2 && tail(k) > F.maxRoute * 0.85) k++;   // the first waypoint the street is short enough from
  const a = route[k], b = route[k + 1] ?? route[k], rest = route.slice(k + 1);
  if (a.name && rest.length && !rest[0].name) rest[0] = { ...rest[0], name: a.name };
  return { start: { p: [a.x, F.cruiseAgl, a.z], l: [b.x, 16, b.z] }, route: rest };
}
/** The pose the gameplay camera takes on the empty site of a plot (floor 0), as js/main.ts places it: the camera offset turned by the plot's `camYaw`, the look-at point just over the foundation. */
export function settlePose(camMode: number, camYaw: number, camScale = 1): Pose {
  const o = camOffset(camMode, camYaw, camScale), y = CFG.FOUND_H + 4.5;   // the camera rides 4.5 m over the top of the tower
  return { p: [o[0], y + o[1], o[2]], l: [0, y - 0.5 + 5, 0] };   // + 5: the low-tower lift of js/main.ts at floor 0
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const smoother = (x: number): number => { const t = clamp(x, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };   // quintic: speed and acceleration are zero at both ends
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const hdist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dir = (from: V3, to: V3): { yaw: number; pitch: number } => { const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]; return { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }; };
/** Look-at point at `dist` from `p` along yaw/pitch (yaw 0 = north = -z, growing towards east). */
export const lookAt = (p: V3, yaw: number, pitch: number, dist = F.lookDist): V3 => [p[0] + Math.sin(yaw) * Math.cos(pitch) * dist, p[1] + Math.sin(pitch) * dist, p[2] - Math.cos(yaw) * Math.cos(pitch) * dist];
export const poseDir = (q: Pose): { yaw: number; pitch: number } => dir(q.p, q.l);

// ── the position curve: cubic Hermite through the control points, parametrised by chord length (no loops or overshoot between uneven points) ──
function curve(c: V3[]): V3[] {
  const n = c.length, t: number[] = [0];
  for (let i = 1; i < n; i++) t.push(t[i - 1] + Math.max(1, Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1], c[i][2] - c[i - 1][2])));
  const m: V3[] = c.map((_, i) => {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)], h = t[Math.min(n - 1, i + 1)] - t[Math.max(0, i - 1)];
    return [0, 1, 2].map((k) => (b[k] - a[k]) / h) as V3;
  });
  const out: V3[] = [c[0]];
  for (let i = 0; i < n - 1; i++) {
    const h = t[i + 1] - t[i], steps = Math.ceil(h / 0.5);
    for (let j = 1; j <= steps; j++) {
      const u = j / steps, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      out.push([0, 1, 2].map((k) => h00 * c[i][k] + h10 * h * m[i][k] + h01 * c[i + 1][k] + h11 * h * m[i + 1][k]) as V3);
    }
  }
  return out;
}
// The curve is smoothed along its length (Gaussian, width F.pathSigma metres, edges held) so the street corners turn into wide bends: no sharp turn is left, whatever the route does.
// The first and last metres are pulled back onto the exact start and end points.
function smoothPath(a: V3[]): V3[] {
  const n = a.length, sg = F.pathSigma, K = Math.ceil(sg * 3), ker: number[] = []; let sum = 0;
  for (let j = -K; j <= K; j++) { const w = Math.exp(-0.5 * (j / sg) ** 2); ker.push(w); sum += w; }
  const out = a.map((_, i) => { const v = [0, 0, 0]; for (let j = -K; j <= K; j++) { const q = a[clamp(i + j, 0, n - 1)], w = ker[j + K] / sum; v[0] += q[0] * w; v[1] += q[1] * w; v[2] += q[2] * w; } return v as V3; });
  const e0 = [0, 1, 2].map((k) => a[0][k] - out[0][k]), e1 = [0, 1, 2].map((k) => a[n - 1][k] - out[n - 1][k]);
  for (let i = 0; i < n; i++) { const w0 = 1 - smoother(i / F.pathPin), w1 = 1 - smoother((n - 1 - i) / F.pathPin); for (let k = 0; k < 3; k++) out[i][k] += e0[k] * w0 + e1[k] * w1; }
  return out;
}
// the fine curve (about every half metre) re-sampled at one point per metre
function evenly(fine: V3[]): V3[] {
  const cum = [0]; for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1], fine[i][2] - fine[i - 1][2]));
  const L = cum[cum.length - 1], n = Math.max(2, Math.round(L)), out: V3[] = []; let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = L * i / n; while (j < fine.length - 1 && cum[j] < s) j++;
    const f = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1), a = fine[j - 1], b = fine[j];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
  }
  out[0] = fine[0]; out[n] = fine[fine.length - 1]; return out;
}

// The route as flown: waypoints behind the start are dropped (a first entry joins the street where it is nearest) and those that crowd the start or the end; of what is left F.routePts
// are kept, evenly along the street. The glide is one wide bend through them (smoothPath), not every corner of the street.
function trimRoute(route: RoutePoint[], start: Pose, end: Pose): RoutePoint[] {
  const at = (w: RoutePoint): V3 => [w.x, 0, w.z];
  let near = 0, nd = Infinity; route.forEach((w, i) => { const d = hdist(at(w), start.p); if (d < nd) { nd = d; near = i; } });
  const keep = route.slice(near).filter((w) => hdist(at(w), start.p) > 85 && hdist(at(w), end.p) > 85);
  if (keep.length <= F.routePts) return keep;
  const out: RoutePoint[] = [];
  for (let k = 0; k < F.routePts; k++) out.push(keep[Math.round((k + 1) * (keep.length - 1) / (F.routePts + 1))]);
  return out;
}

function curveClearance(path: V3[], boxes: Box[]): number {
  let worst = Infinity; const e = path[path.length - 1];
  for (let i = 0; i < path.length; i++) if (hdist(path[i], e) > F.endExempt) worst = Math.min(worst, clearance(path[i], boxes));
  return worst;
}

/**
 * Builds a flight of F.targetDur seconds, in three parts. Departure: the camera starts at rest outside the finished tower, looking at the plot it leaves, and lifts off.
 * Glide: one smooth bend along (a few waypoints of) the real route, the camera looking ahead. Arrival: the camera flies in along its own final look direction while the look-at
 * point sweeps from one point of interest of the new plot to the next and then to the tower site, so the plot is shown from the air and the flight ends exactly on the start pose.
 * `route` = the street waypoints from the previous plot (in this plot's frame), `pois` = the points of interest in the order they are shown (the first F.maxPois are used),
 * `ground` the terrain height, `boxes` the buildings of this plot (js/core/menu-clear.ts; if the curve comes closer than F.clear the whole flight is raised).
 */
export function buildFlight(inp: FlightInput): Flight {
  const { start, end } = inp, ground = inp.ground ?? ((): number => 0), boxes = inp.boxes ?? [], pois = inp.pois ?? [];
  const route = trimRoute(inp.route ?? [], start, end);
  const make = (extra: number): { ctrl: V3[]; kinds: { kind: ShotKind; id: string }[] } => {
    const ctrl: V3[] = [start.p], kinds: { kind: ShotKind; id: string }[] = [{ kind: 'liftoff', id: 'liftoff' }];
    const eh = Math.hypot(end.l[0] - end.p[0], end.l[2] - end.p[2]) || 1, ex = (end.l[0] - end.p[0]) / eh, ez = (end.l[2] - end.p[2]) / eh;
    const pull = (back: number, up: number): V3 => { const x = end.p[0] - ex * back, z = end.p[2] - ez * back; return [x, Math.max(end.p[1] + up + extra, ground(x, z) + F.groundMin + 10), z]; };
    const A = pull(F.pullBack, F.pullUp), target: V3 = route.length ? [route[0].x, 0, route[0].z] : A;
    const gap = hdist(start.p, target) || 1, k = Math.min(F.liftDist, gap * 0.35);
    const lx = start.p[0] + (target[0] - start.p[0]) / gap * k, lz = start.p[2] + (target[2] - start.p[2]) / gap * k;
    ctrl.push([lx, Math.max(start.p[1] + 4, ground(lx, lz) + F.climbAgl * (route.length ? 1 : 0.85)) + extra, lz]); kinds.push({ kind: 'liftoff', id: 'liftoff' });
    let cur = 'route';
    for (const w of route) {
      if (w.name) cur = w.name;
      // gently dip near POIs so buildings, streets, traffic and stops fill the frame cinematically
      let agl = F.cruiseAgl;
      for (const q of pois) if (Math.hypot(w.x - q.x, w.z - q.z) < 220) agl = Math.min(agl, q.up ?? F.revealUp);
      ctrl.push([w.x, ground(w.x, w.z) + agl + extra, w.z]); kinds.push({ kind: 'route', id: cur });
    }
    // arriving from the side the final approach does not come from, the camera goes round the site on the shorter side (a bend of at most half a turn), not across it
    const last = ctrl[ctrl.length - 1], sx = end.l[0], sz = end.l[2], th1 = Math.atan2(last[0] - sx, last[2] - sz), th2 = Math.atan2(A[0] - sx, A[2] - sz), dth = wrap(th2 - th1);
    if (Math.abs(dth) > 0.7) for (const f of Math.abs(dth) > 2 ? [1 / 3, 2 / 3] : [0.5]) {
      const th = th1 + dth * f, r = Math.max(F.orbitR, Math.hypot(last[0] - sx, last[2] - sz) * (1 - f) + Math.hypot(A[0] - sx, A[2] - sz) * f), x = sx + Math.sin(th) * r, z = sz + Math.cos(th) * r;
      ctrl.push([x, Math.max(last[1] * (1 - f) + A[1] * f, ground(x, z) + F.groundMin + 24 + extra), z]); kinds.push(route.length ? { kind: 'route', id: cur } : { kind: 'liftoff', id: 'liftoff' });
    }
    ctrl.push(A); kinds.push(route.length ? { kind: 'route', id: cur } : { kind: 'liftoff', id: 'liftoff' });
    ctrl.push(pull(F.pullBack * 0.4, F.pullUp * 0.35)); kinds.push({ kind: 'settle', id: 'settle' });
    ctrl.push(end.p); kinds.push({ kind: 'settle', id: 'settle' });
    return { ctrl, kinds };
  };
  let plan = make(0), path = smoothPath(evenly(curve(plan.ctrl)));
  for (let extra = 6; extra <= 72 && boxes.length && curveClearance(path, boxes) < F.clear * 1.15; extra += 6) { plan = make(extra); path = smoothPath(evenly(curve(plan.ctrl))); }
  const { ctrl, kinds } = plan, L = path.length - 1;
  const ctrlS = ctrl.map((c) => { let bi = 0, bd = Infinity; path.forEach((q, i) => { const d = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]); if (d < bd) { bd = d; bi = i; } }); return bi; });   // arclength (m) of each control point
  // The speed over time is a quintic ease in and out (F.easeIn, F.easeOut seconds), so the camera starts and ends at rest with a continuous acceleration; the distance flown is the integral of it,
  // scaled so the whole curve is flown in F.targetDur seconds (a longer way is flown faster, up to F.vmax, then the flight takes longer, up to F.maxDur).
  const DT = 1 / 240, shape = (t: number, d: number): number => smoother(t / F.easeIn) * smoother((d - t) / F.easeOut);
  let dur = F.targetDur, cum: number[] = [0], vc = 0;
  for (let pass = 0; pass < 4; pass++) {
    dur = Math.round(dur * 60) / 60;   // a whole number of frames, so the last frame is exactly the end pose
    cum = [0]; for (let k = 1; k <= Math.ceil(dur / DT); k++) cum.push(cum[k - 1] + shape((k - 0.5) * DT, dur) * DT);
    vc = L / cum[cum.length - 1];
    if (vc > F.vmax && dur < F.maxDur) dur = Math.min(F.maxDur, dur * vc / F.vmax); else break;
  }
  const total = cum[cum.length - 1], natural = dur;
  const sAt = (t: number): number => { if (t <= 0) return 0; if (t >= dur) return L; const x = t / DT, i = Math.min(cum.length - 2, Math.floor(x)); return L * (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / total; };
  const times: number[] = [0];   // the time each metre of the curve is reached
  for (let i = 0, k = 0; i < L; i++) { while (k < cum.length - 2 && L * cum[k + 1] / total < i + 1) k++; times.push((k + (i + 1 - L * cum[k] / total) / ((L * (cum[k + 1] - cum[k]) / total) || 1)) * DT); }
  times[L] = dur;
  const posAt = (s: number): V3 => {   // cubic (Catmull-Rom) read of the one-metre samples
    const i = Math.min(L - 1, Math.max(0, Math.floor(s))), u = s - i, g = (j: number): V3 => path[clamp(j, 0, L)];
    const o = [0, 0, 0]; for (let k = 0; k < 3; k++) { const p0 = g(i - 1)[k], p1 = g(i)[k], p2 = g(i + 1)[k], p3 = g(i + 2)[k]; o[k] = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u); }
    return o as V3;
  };

  const yawS = dir(start.p, start.l), yawE = dir(end.p, end.l), tA = F.revealStart * dur, HZ = 60, N = Math.ceil(dur * HZ), dt = 1 / HZ;
  const turn0 = Math.abs(wrap(dir(start.p, end.l).yaw - yawS.yaw)), blend0 = Math.min(0.4 * dur, Math.max(F.startBlend, turn0 * F.startTurnTime));
  // The look direction follows a raw one through a jerk-limited tracker: the angular speed, acceleration and jerk are clamped at every step, so the limits of FLIGHT hold by construction
  // (no sharp turn is possible, whatever the path does) and the camera starts at rest in its first look direction. The tracker is fed the raw direction a little ahead in time (F.trackLead)
  // to make up for its lag.
  const track = (raw: number[], vMax: number, aMax: number, jMax: number, circ: boolean): number[] => {
    const out: number[] = [raw[0]], lead = Math.round(F.trackLead * HZ); let th = raw[0], w = 0, al = 0;
    for (let n = 1; n <= N; n++) {
      const tg = raw[Math.min(N, n + lead)], e = circ ? wrap(tg - th) : tg - th;
      const wDes = clamp(F.trackGain * e, -vMax * 0.85, vMax * 0.85), aDes = clamp(2 * F.trackGain * (wDes - w), -aMax * 0.85, aMax * 0.85), jr = clamp(4 * F.trackGain * (aDes - al), -jMax, jMax);   // the loops aim a little under the hard clamps, which only catch an overshoot
      al = clamp(al + jr * dt, -aMax, aMax); w = clamp(w + al * dt, -vMax, vMax); th += w * dt; out.push(th);
    }
    return out;
  };
  // The look for a given list of points of interest: the look-at point of the arrival dwells at each of them and moves to the next, then the look turns to that of the end pose (a slot of time each).
  const look = (used: Poi[]): { yawA: number[]; pitA: number[]; bounds: number[]; resid: number } => {
    const slots = used.length + 1, wts = [...used.map(() => 1), F.siteSlot], wsum = wts.reduce((x, y) => x + y, 0), bounds: number[] = [tA];
    wts.forEach((w) => bounds.push(bounds[bounds.length - 1] + (dur - tA) * w / wsum));
    const anchors: V3[] = used.map((q): V3 => [q.x, q.h, q.z]);
    const dirTo = (p: V3, i: number): { yaw: number; pitch: number } => (i >= anchors.length ? yawE : dir(p, anchors[i]));   // the last anchor is the look direction of the end pose
    const lookDir = (t: number, p: V3): { yaw: number; pitch: number } => {
      let i = 0; while (i < slots - 1 && t >= bounds[i + 1]) i++;   // slot i: the look holds on anchor i, then turns to anchor i+1 in the last part of the slot
      const a = dirTo(p, i); if (i >= slots - 1) return a;
      const f = clamp((t - bounds[i]) / (bounds[i + 1] - bounds[i]), 0, 1), m = smoother((f - F.lookHold) / (1 - F.lookHold)), b = dirTo(p, i + 1);
      return { yaw: a.yaw + wrap(b.yaw - a.yaw) * m, pitch: a.pitch + (b.pitch - a.pitch) * m };
    };
    const rawYaw: number[] = [], rawPitch: number[] = []; let prevYaw = yawS.yaw;
    for (let n = 0; n <= N; n++) {
      const t = Math.min(dur, n / HZ), s = sAt(t), p = posAt(s), a = posAt(Math.min(L, s + F.lookAhead));
      void a; const aim = dir(p, end.l); let yaw = hdist(p, end.l) > 5 ? aim.yaw : prevYaw, pitch = aim.pitch;   // the glide looks at where it is going (the tower site), not along its bends: the bearing changes slowly, so the look has little to turn
      const wa = smoother((t - (tA - F.revealIn)) / F.revealIn);                       // the arrival takes over from the glide
      if (wa > 0) { const d = lookDir(t, p); yaw += wrap(d.yaw - yaw) * wa; pitch += (d.pitch - pitch) * wa; }
      const ws = 1 - smoother(t / blend0);                                // the first seconds keep the look direction the camera had
      yaw += wrap(yawS.yaw - yaw) * ws; pitch += (yawS.pitch - pitch) * ws;
      yaw = prevYaw + wrap(yaw - prevYaw); prevYaw = yaw;                       // unwrapped: no jump over +-pi
      rawYaw.push(yaw); rawPitch.push(pitch);
    }
    const yawA = track(rawYaw, F.maxYawRate * F.limiterAt, F.maxYawAcc * F.limiterAt, F.maxYawJerk * F.limiterAt, true), pitA = track(rawPitch, F.maxPitchRate * F.limiterAt, F.maxPitchAcc * F.limiterAt, F.maxPitchJerk * F.limiterAt, false);
    return { yawA, pitA, bounds, resid: Math.max(Math.abs(wrap(yawE.yaw - yawA[N])), 2 * Math.abs(yawE.pitch - pitA[N])) };
  };
  // The points of interest shown: as many as the look can turn to and still be back on the look direction of the end pose in time (the tracker is limited, a plot whose points lie behind the camera
  // is shown with fewer); the first F.maxPois, then each of them alone, then none. What difference is left at the end is faded out over the last seconds, so the flight settles exactly on the end pose.
  const subsets = (list: Poi[], n: number): Poi[][] => (n === 0 ? [[]] : list.flatMap((q, i) => subsets([...list.slice(0, i), ...list.slice(i + 1)], n - 1).map((r) => [q, ...r])));   // ordered picks of n points
  let best = look([]), used: Poi[] = [];
  outer: for (let n = Math.min(F.maxPois, pois.length); n >= 1; n--) {
    const naturalOrder = pois.slice(0, n), nat = look(naturalOrder);
    if (nat.resid < F.residOk * 0.5) { best = nat; used = naturalOrder; break outer; }
    let pick: { r: ReturnType<typeof look>; c: Poi[] } | null = null;
    for (const c of subsets(pois, n)) { const r = look(c); if (r.resid < F.residOk && (!pick || r.resid < pick.r.resid)) pick = { r, c }; }
    if (pick) { best = pick.r; used = pick.c; break outer; }
  }
  if (!used.length) for (const c of subsets(pois, 1)) { const r = look(c); if (r.resid < best.resid) { best = r; used = c; } }
  const { yawA, pitA, bounds } = best, FADE = F.endFade * HZ;
  const pin = (a: number[], last: number, circ: boolean): void => {
    const e1 = circ ? wrap(last - a[N]) : last - a[N];
    for (let n = 0; n <= N; n++) a[n] += e1 * (1 - smoother((N - n) / FADE));
  };
  pin(yawA, yawE.yaw, true); pin(pitA, yawE.pitch, false);
  const at = (arr: number[], t: number): number => {   // cubic (Catmull-Rom) read of a 60 Hz series
    const x = clamp(t * HZ, 0, N), i = Math.min(N - 1, Math.floor(x)), u = x - i, g = (j: number): number => arr[clamp(j, 0, N)];
    return 0.5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * u + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * u * u + (-g(i - 1) + 3 * g(i) - 3 * g(i + 1) + g(i + 2)) * u * u * u);
  };
  const pose = (t: number): Pose => { const tt = clamp(t, 0, dur), p = posAt(sAt(tt)); return { p, l: lookAt(p, at(yawA, tt), at(pitA, tt)) }; };

  // the shot list, in seconds: lift-off and glide from the control points, then one reveal per point of interest, then the settle on the tower site
  const shots: ShotInfo[] = []; let t0 = 0;
  for (let i = 1; i < ctrl.length && t0 < tA; i++) {
    const kd = kinds[i], tEnd = Math.min(tA, times[ctrlS[i]]), last = shots[shots.length - 1];
    if (tEnd <= t0) continue;
    if (last && last.kind === kd.kind && last.id === kd.id) last.t1 = tEnd; else shots.push({ kind: kd.kind, id: kd.id, t0, t1: tEnd });
    t0 = tEnd;
  }
  if (!shots.length) shots.push({ kind: 'liftoff', id: 'liftoff', t0: 0, t1: tA }); else shots[shots.length - 1].t1 = tA;
  used.forEach((p, i) => shots.push({ kind: 'reveal', id: p.id, t0: bounds[i], t1: bounds[i + 1] }));
  shots.push({ kind: 'settle', id: 'settle', t0: bounds[used.length], t1: dur });
  return { dur, natural, shots, pose, path, times, residual: best.resid };
}

/** Index of the shot playing at `t` (seconds), for the hook of ticket 08 and the title card. */
export const shotAt = (f: Flight, t: number): number => { let i = 0; while (i < f.shots.length - 1 && t >= f.shots[i].t1) i++; return i; };

/** Closest approach to the boxes along the flight (the last F.endExempt metres before the end pose excepted), or Infinity with no boxes. */
export function flightClearance(f: Flight, boxes: Box[]): number {
  let worst = Infinity; const e = f.path[f.path.length - 1];
  if (boxes.length) for (let i = 0; i < f.path.length; i += 2) { const p = f.path[i]; if (hdist(p, e) > F.endExempt) worst = Math.min(worst, clearance(p, boxes)); }
  return worst;
}
/** Smallest height of the camera over the terrain along the flight. */
export function lowestOver(f: Flight, ground: Ground): number {
  let low = Infinity; for (let i = 0; i < f.path.length; i += 2) low = Math.min(low, f.path[i][1] - ground(f.path[i][0], f.path[i][2])); return low;
}
