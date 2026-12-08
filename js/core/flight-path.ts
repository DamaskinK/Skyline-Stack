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
  /** The path of the camera, one point per metre, and the time it reaches each (for tests and the recorded strips). */
  path: V3[]; times: number[];
}
export interface FlightInput { start: Pose; end: Pose; route?: RoutePoint[]; pois?: Poi[]; ground?: Ground; boxes?: Box[] }

/** A pose of the previous plot's frame seen from the next plot's frame (offsets: where each plot's site lies in the city frame). */
export function toFrame(p: Pose, from: Spot, to: Spot): Pose {
  const dx = from.x - to.x, dz = from.z - to.z;
  return { p: [p.p[0] + dx, p.p[1], p.p[2] + dz], l: [p.l[0] + dx, p.l[1], p.l[2] + dz] };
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
  const a = route[k], b = route[k + 1] ?? route[k];
  return { start: { p: [a.x, 105, a.z], l: [b.x, 45, b.z] }, route: route.slice(k + 1) };
}
/** The pose the gameplay camera takes on the empty site of a plot (floor 0), as js/main.ts places it: the camera offset turned by the plot's `camYaw`, the look-at point just over the foundation. */
export function settlePose(camMode: number, camYaw: number): Pose {
  const o = camOffset(camMode, camYaw), y = CFG.FOUND_H + 4.5;   // the camera rides 4.5 m over the top of the tower
  return { p: [o[0], y + o[1], o[2]], l: [0, y - 0.5 + 5, 0] };   // + 5: the low-tower lift of js/main.ts at floor 0
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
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

// ── the vantage point of a point of interest: a spot `dist` from it that keeps F.clear from every building (also on the straight way there) and asks the smallest turn of the camera,
// so the path never doubles back. `heading` is the direction the camera was flying in when it left `prev`.
function vantage(prev: V3, heading: [number, number], poi: Poi, ground: Ground, boxes: Box[], extra = 0): V3 {
  const dist = poi.dist ?? F.revealDist, up = poi.up ?? F.revealUp;
  let best: V3 = [poi.x, ground(poi.x, poi.z) + up + 60, poi.z], bestScore = Infinity, bestC = -1;
  for (const lift of [0, 14, 28]) for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12, x = poi.x + Math.sin(a) * dist, z = poi.z - Math.cos(a) * dist, v: V3 = [x, ground(x, z) + up + lift + extra, z];
    let cl = boxes.length ? clearance(v, boxes) : Infinity;
    for (let q = 1; q < 8 && cl >= F.clear; q++) cl = Math.min(cl, boxes.length ? clearance([prev[0] + (v[0] - prev[0]) * q / 8, prev[1] + (v[1] - prev[1]) * q / 8, prev[2] + (v[2] - prev[2]) * q / 8], boxes) * 1.3 : Infinity);
    const turn = Math.abs(wrap(Math.atan2(x - prev[0], -(z - prev[2])) - Math.atan2(heading[0], -heading[1]))), score = turn + lift * 0.01;
    if (cl >= F.clear * 1.3) { if (score < bestScore) { bestScore = score; best = v; } }
    else if (bestScore === Infinity && cl > bestC) { best = v; bestC = cl; }
  }
  return best;
}

// The route as flown: waypoints behind the start are dropped (a first entry joins the street where it is nearest), those that crowd the start, the end or the first point of
// interest are dropped too (the camera must not already pass a landmark on the way: the reveal does that).
function trimRoute(route: RoutePoint[], start: Pose, end: Pose, first?: Poi): RoutePoint[] {
  const at = (w: RoutePoint): V3 => [w.x, 0, w.z];
  let near = 0, nd = Infinity; route.forEach((w, i) => { const d = hdist(at(w), start.p); if (d < nd) { nd = d; near = i; } });
  const keep = route.slice(near).filter((w) => hdist(at(w), start.p) > 140 && hdist(at(w), end.p) > 140);
  return first ? keep.filter((w) => hdist(at(w), [first.x, 0, first.z]) > (first.dist ?? F.revealDist) + F.routeStop) : keep;
}

function curveClearance(path: V3[], boxes: Box[]): number {
  let worst = Infinity; const e = path[path.length - 1];
  for (let i = 0; i < path.length; i++) if (hdist(path[i], e) > F.endExempt) worst = Math.min(worst, clearance(path[i], boxes));
  return worst;
}

/**
 * Builds a flight. `route` = the street waypoints from the previous plot (in this plot's frame), `pois` = the points of interest in the order they are shown, `ground` the terrain height,
 * `boxes` the buildings of this plot (js/core/menu-clear.ts; the vantage points keep F.clear from them). No route: a short pass (a restart on the same plot, a city without data).
 */
export function buildFlight(inp: FlightInput): Flight {
  const { start, end } = inp, ground = inp.ground ?? ((): number => 0), boxes = inp.boxes ?? [], pois = inp.pois ?? [];
  const route = trimRoute(inp.route ?? [], start, end, pois[0]);
  // control points: start, the lift-off, the route, the vantage points, a pull-in to the end; if the curve still comes too close to a building, the vantage points go higher
  const make = (extra: number): { ctrl: V3[]; kinds: { kind: ShotKind; id: string }[]; revealAt: number[] } => {
    const ctrl: V3[] = [start.p], kinds: { kind: ShotKind; id: string }[] = [{ kind: 'liftoff', id: 'liftoff' }];
    const first: V3 = route.length ? [route[0].x, 0, route[0].z] : pois.length ? [pois[0].x, 0, pois[0].z] : [end.p[0], 0, end.p[2]];
    const gap = hdist(start.p, first) || 1, lift: V3 = [start.p[0] + (first[0] - start.p[0]) / gap * Math.min(45, gap * 0.4), 0, start.p[2] + (first[2] - start.p[2]) / gap * Math.min(45, gap * 0.4)];
    lift[1] = Math.max(start.p[1] + 30, ground(lift[0], lift[2]) + F.climbAgl * (route.length ? 1 : 0.6)) + extra;
    ctrl.push(lift); kinds.push({ kind: 'liftoff', id: 'liftoff' });
    let cur = 'route';
    for (const w of route) { if (w.name) cur = w.name; ctrl.push([w.x, ground(w.x, w.z) + F.cruiseAgl + extra, w.z]); kinds.push({ kind: 'route', id: cur }); }
    const revealAt: number[] = [];
    pois.forEach((poi, i) => { const pr = ctrl[ctrl.length - 1], p2 = ctrl[ctrl.length - 2] ?? pr, v = vantage(pr, [pr[0] - p2[0], pr[2] - p2[2]], poi, ground, boxes, extra); revealAt.push(ctrl.length); ctrl.push(v); kinds.push({ kind: 'reveal', id: poi.id }); });
    const lastC = ctrl[ctrl.length - 1];
    if (hdist(lastC, end.p) > 120) {   // the pull-in: from the last vantage point down to the tower, over the plot
      const g = hdist(lastC, end.p), k = 70 / g; ctrl.push([end.p[0] + (lastC[0] - end.p[0]) * k, end.p[1] + 24 + extra, end.p[2] + (lastC[2] - end.p[2]) * k]); kinds.push({ kind: 'settle', id: 'settle' });
    }
    ctrl.push(end.p); kinds.push({ kind: 'settle', id: 'settle' });

    

    return { ctrl, kinds, revealAt };
  };
  let plan = make(0), path = evenly(curve(plan.ctrl));
  for (let extra = 12; extra <= 60 && boxes.length && curveClearance(path, boxes) < F.clear * 1.15; extra += 12) { plan = make(extra); path = evenly(curve(plan.ctrl)); }
  const { ctrl, kinds, revealAt } = plan, L = path.length - 1;
  const ctrlS = ctrl.map((c) => { let bi = 0, bd = Infinity; path.forEach((q, i) => { const d = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]); if (d < bd) { bd = d; bi = i; } }); return bi; });   // arclength (m) of each control point
  // speed along the curve: eased at both ends, slower where a point of interest is passed
  const dwellAt = revealAt.map((i) => ctrlS[i]);
  const speed = (s: number): number => {
    let f = smooth(s / F.rampIn) * smooth((L - s) / F.rampOut);
    for (const d of dwellAt) f *= 1 - F.dwell * Math.exp(-(((s - d) / F.dwellLen) ** 2));
    return F.vmin + (F.vmax - F.vmin) * f;
  };
  const times: number[] = [0];
  for (let i = 1; i <= L; i++) times.push(times[i - 1] + 1 / speed(i - 0.5));
  const natural = times[L], dur = clamp(natural, F.minDur, F.maxDur), k = natural / dur;   // stretch the time to fit between the limits
  for (let i = 0; i <= L; i++) times[i] /= k;
  const sAt = (t: number): number => {
    if (t <= 0) return 0; if (t >= dur) return L;
    let lo = 0, hi = L; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
    return lo + (t - times[lo]) / ((times[hi] - times[lo]) || 1);
  };
  const posAt = (s: number): V3 => { const i = Math.min(L - 1, Math.max(0, Math.floor(s))), f = s - i, a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };

  // the raw look direction at every frame: ahead on the curve, turned to the point of interest while it is passed, held at the start, turned to the end direction at the end
  const HZ = 60, N = Math.ceil(dur * HZ), yawS = dir(start.p, start.l), yawE = dir(end.p, end.l);
  const a0 = posAt(Math.min(L, F.lookAhead + 60)), turn0 = Math.abs(wrap(dir(start.p, a0).yaw - yawS.yaw)), blend0 = Math.min(0.5 * dur, Math.max(F.startBlend, turn0 * F.startTurnTime));   // the first look direction fades into the path's over longer the more it must turn
  const focus = pois.map((p, i) => ({ s: dwellAt[i], x: p.x, h: p.h, z: p.z }));
  const rawYaw: number[] = [], rawPitch: number[] = []; let prevYaw = yawS.yaw;
  for (let n = 0; n <= N; n++) {
    const t = Math.min(dur, n / HZ), s = sAt(t), p = posAt(s), a = posAt(Math.min(L, s + F.lookAhead));
    let yaw = hdist(a, p) > 5 ? dir(p, a).yaw : prevYaw, pitch = F.cruisePitch + 0.5 * clamp(Math.atan2(a[1] - p[1], Math.max(1, hdist(a, p))), -0.5, 0.4);
    for (const f of focus) {
      const w = smooth((s - (f.s - F.focusIn)) / (F.focusIn - F.focusHold)) * (1 - smooth((s - (f.s + F.focusHold)) / (F.focusOut - F.focusHold)));
      if (w > 0) { const d = dir(p, [f.x, f.h, f.z]); yaw += wrap(d.yaw - yaw) * w; pitch += (d.pitch - pitch) * w; }
    }
    const we = smooth((s - (L - F.endBlend)) / (F.endBlend - 40));       // the last metres turn to the look direction of the end pose
    yaw += wrap(yawE.yaw - yaw) * we; pitch += (yawE.pitch - pitch) * we;
    const ws = 1 - smooth(t / blend0);                                // the first seconds keep the look direction the camera had
    yaw += wrap(yawS.yaw - yaw) * ws; pitch += (yawS.pitch - pitch) * ws;
    yaw = prevYaw + wrap(yaw - prevYaw); prevYaw = yaw;                       // unwrapped: no jump over +-pi
    rawYaw.push(yaw); rawPitch.push(pitch);
  }
  // Gaussian smoothing (edges repeated); then, where the turning is still faster than the limits allow, more smoothing on just that stretch; at every step the small difference left
  // at both ends is faded out, so the flight starts and ends exactly on the given directions
  const gauss = (a: number[], sg: number): number[] => {
    const K = Math.ceil(sg * 3), ker: number[] = []; let sum = 0;
    for (let j = -K; j <= K; j++) { const w = Math.exp(-0.5 * (j / sg) ** 2); ker.push(w); sum += w; }
    return a.map((_, i) => { let v = 0; for (let j = -K; j <= K; j++) v += a[clamp(i + j, 0, a.length - 1)] * ker[j + K]; return v / sum; });
  };
  const FADE = 2.2 * HZ;
  const pin = (a: number[], first: number, last: number, circ: boolean): void => {
    const e0 = circ ? wrap(first - a[0]) : first - a[0], e1 = circ ? wrap(last - a[N]) : last - a[N];
    for (let n = 0; n <= N; n++) a[n] += e0 * (1 - smooth(n / FADE)) + e1 * (1 - smooth((N - n) / FADE));
  };
  const yawA = gauss(rawYaw, F.sigma * HZ), pitA = gauss(rawPitch, F.sigma * HZ);
  pin(yawA, yawS.yaw, yawE.yaw, true); pin(pitA, yawS.pitch, yawE.pitch, false);
  const diff = (a: number[]): number[] => { const d = a.map((v, i) => (i ? (v - a[i - 1]) * HZ : 0)); d[0] = d[1]; return d; };
  const over = (a: number[], vMax: number, aMax: number, m: number[]): void => {
    const v = diff(a), c = diff(v);
    for (let i = 0; i <= N; i++) if (Math.abs(v[i]) > F.limiterAt * vMax || Math.abs(c[i]) > F.limiterAt * aMax) m[i] = 1;
  };
  for (let it = 0; it < 60; it++) {
    const m = new Array<number>(N + 1).fill(0); over(yawA, F.maxYawRate, F.maxYawAcc, m); over(pitA, F.maxPitchRate, F.maxPitchAcc, m);
    if (!m.some((x) => x)) break;
    const w = gauss(m, 1.3 * HZ).map((x) => smooth(x * 2.5)), ys = gauss(yawA, 0.45 * HZ), ps = gauss(pitA, 0.45 * HZ);
    for (let i = 0; i <= N; i++) { yawA[i] += (ys[i] - yawA[i]) * w[i]; pitA[i] += (ps[i] - pitA[i]) * w[i]; }
    pin(yawA, yawS.yaw, yawE.yaw, true); pin(pitA, yawS.pitch, yawE.pitch, false);
  }
  const at = (arr: number[], t: number): number => {   // cubic (Catmull-Rom) read of a 60 Hz series
    const x = clamp(t * HZ, 0, N), i = Math.min(N - 1, Math.floor(x)), u = x - i, g = (j: number): number => arr[clamp(j, 0, N)];
    return 0.5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * u + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * u * u + (-g(i - 1) + 3 * g(i) - 3 * g(i + 1) + g(i + 2)) * u * u * u);
  };
  const pose = (t: number): Pose => { const tt = clamp(t, 0, dur), p = posAt(sAt(tt)); return { p, l: lookAt(p, at(yawA, tt), at(pitA, tt)) }; };

  // the shot list, in seconds
  const shots: ShotInfo[] = []; let t0 = 0;
  for (let i = 1; i < ctrl.length; i++) {
    const kd = kinds[i], tEnd = i === ctrl.length - 1 ? dur : times[ctrlS[i]], last = shots[shots.length - 1];
    if (last && last.kind === kd.kind && last.id === kd.id) last.t1 = tEnd; else shots.push({ kind: kd.kind, id: kd.id, t0, t1: tEnd });
    t0 = tEnd;
  }
  return { dur, natural, shots, pose, path, times };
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
