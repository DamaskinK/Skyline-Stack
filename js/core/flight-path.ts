// Flight from the previous plot to the next one (S0005 02): a smooth high arc across the city, then the landmark pass of the new plot.
// Pure maths (no Three.js), so it is the same every time and can be tested. All poses are in the frame of the plot being flown to
// (origin = its site, x east, z south, metres); `toFrame` brings a pose from the frame of the previous plot into it.
import { introPose, splinePose, viewOf } from './intro-path.js';
import { clearance } from './menu-clear.js';
import type { Box } from './menu-clear.js';
import type { Pose, Spot, V3 } from './intro-path.js';
export { introPose as flightPose };

export const FLIGHT_MIN = 6, FLIGHT_MAX = 12;   // seconds
const SHORT = 220;                              // closer than this (same plot, restart): no cruise, only the landmark pass
const CRUISE_MIN = 60, CRUISE_MAX = 160;        // cruise height, metres; grows with the distance
const APPROACH = 260;                           // metres from the site where the descent turns to look at the tower
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A pose of the previous plot's frame seen from the next plot's frame (offsets: where each plot's site lies in the city frame). */
export function toFrame(p: Pose, from: Spot, to: Spot): Pose {
  const dx = from.x - to.x, dz = from.z - to.z;
  return { p: [p.p[0] + dx, p.p[1], p.p[2] + dz], l: [p.l[0] + dx, p.l[1], p.l[2] + dz] };
}

/** Where the camera starts when no plot was on screen before: over the city, on the line through the city centre, looking at the plot. */
export function firstEntryStart(offTo: Spot): Pose {
  const len = Math.hypot(offTo.x, offTo.z), ux = len > 100 ? -offTo.x / len : 0, uz = len > 100 ? -offTo.z / len : -1;   // from the plot towards the city centre
  const d = Math.min(1300, len + 500);
  return { p: [ux * d, 90, uz * d], l: [0, 15, 0] };
}

const horizontal = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const flightDistance = (start: Pose, end: Pose): number => horizontal(start.p, end.p);
export const flightDuration = (dist: number, spots: number): number => clamp(5 + dist / 450 + 1.4 * spots, FLIGHT_MIN, FLIGHT_MAX);
export const cruiseHeight = (dist: number): number => clamp(CRUISE_MIN + dist * 0.05, CRUISE_MIN, CRUISE_MAX);

export const FLIGHT_CLEAR = 10;   // metres the camera keeps from every building of the plot flown to (the last 50 m before the run pose excepted)
type Ground = (x: number, z: number) => number;

// The hand-placed keys: start, a climb, the cruise looking ahead, the descent that turns to the tower site, the landmark views, the end.
// `swing` turns the descent point round the site (radians), `lift` raises the cruise and the descent (metres): the search below picks the first pair that clears the buildings.
function sparseKeys(start: Pose, spots: Spot[], end: Pose, ground: Ground, swing: number, lift: number): Pose[] {
  const dist = horizontal(start.p, end.p), site: V3 = [0, 18, 0];
  const views = [...spots].sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x)).map(viewOf).map((v) => ({ p: [v.p[0], v.p[1] + lift, v.p[2]] as V3, l: v.l }));
  if (dist < SHORT) {
    const a0 = Math.atan2(start.p[2], start.p[0]) + 0.9;
    return [start, ...(views.length ? views : [{ p: [Math.cos(a0) * 46, 34 + lift * 0.5, Math.sin(a0) * 46] as V3, l: [0, 12, 0] as V3 }]), end];
  }
  const cruise = cruiseHeight(dist) + lift, dir: V3 = [(end.p[0] - start.p[0]) / dist, 0, (end.p[2] - start.p[2]) / dist];
  const at = (t: number, y: number): V3 => { const x = start.p[0] + (end.p[0] - start.p[0]) * t, z = start.p[2] + (end.p[2] - start.p[2]) * t; return [x, Math.max(y, ground(x, z) + 40), z]; };
  const ahead = (p: V3, drop: number): V3 => [p[0] + dir[0] * 140, Math.max(10, p[1] - drop), p[2] + dir[2] * 140];
  const climb = at(0.16, Math.max(start.p[1], cruise * 0.85)), mid = at(0.5, cruise), turn = at(clamp(1 - (APPROACH + 260) / dist, 0.6, 0.8), cruise * 0.75);
  // the descent point: APPROACH metres from the site on the side the flight comes from, turned by `swing`
  const a = Math.atan2(start.p[2] - end.p[2], start.p[0] - end.p[0]) + swing, dx = Math.cos(a) * APPROACH, dz = Math.sin(a) * APPROACH;
  const down: V3 = [dx, Math.max(70 + lift, ground(dx, dz) + 60), dz];
  const keys: Pose[] = [start, { p: climb, l: ahead(climb, 28) }, { p: mid, l: ahead(mid, 50) }, { p: turn, l: lerp3(ahead(turn, 45), site, 0.4) }, { p: down, l: site }, ...views];
  if (views.length) {   // after the landmarks the camera comes back over the plot from the side of the last view, high, then lands on the run pose
    const last = views[views.length - 1].p, b = Math.atan2(last[2], last[0]) + swing * 0.5;
    keys.push({ p: [Math.cos(b) * APPROACH, 70 + lift, Math.sin(b) * APPROACH], l: site });
  }
  return [...keys, end];
}

// The keys are spread evenly along the arc length (so the speed is even and the easing of `flightPose` only slows the start and the end).
function evenKeys(keys: Pose[]): Pose[] {
  const n = keys.length - 1, N = 20 * n, pts: Pose[] = [], cum = [0];
  for (let i = 0; i <= N; i++) { pts.push(splinePose(keys, i / 20)); if (i) cum.push(cum[i - 1] + Math.hypot(...pts[i].p.map((v, c) => v - pts[i - 1].p[c]))); }
  const m = clamp(Math.round(cum[N] / 22), 10, 80), out: Pose[] = [keys[0]];
  for (let j = 1; j < m; j++) {
    const target = cum[N] * j / m; let i = 1; while (i < N && cum[i] < target) i++;
    const f = (target - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), a = pts[i - 1], b = pts[i];
    out.push({ p: lerp3(a.p, b.p, f), l: lerp3(a.l, b.l, f) });
  }
  out.push(keys[n]); return out;
}

/** Closest approach to the boxes along the flight (the last 50 m before the end pose excepted), or Infinity with no boxes. */
export function flightClearance(keys: Pose[], boxes: Box[], n = 500): number {
  let worst = Infinity; const e = keys[keys.length - 1].p;
  if (boxes.length) for (let i = 0; i <= n; i++) { const p = introPose(keys, i / n).p; if (Math.hypot(p[0] - e[0], p[2] - e[2]) > 50) worst = Math.min(worst, clearance(p, boxes)); }
  return worst;
}

/**
 * The flight: start, a climb, the cruise looking ahead, the descent that turns to the tower site, the landmark views of the plot, the end pose.
 * `ground(x, z)` is the terrain height (no key lower than 40 m above it); `boxes` are the buildings of the plot flown to (js/core/menu-clear.ts):
 * the descent is turned and lifted until the camera keeps FLIGHT_CLEAR from all of them.
 */
export function flightKeys(start: Pose, spots: Spot[], end: Pose, ground: Ground = () => 0, boxes: Box[] = []): Pose[] {
  let best: Pose[] | null = null, bestC = -1;
  for (const lift of [0, 25, 50]) for (const swing of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) {
    const keys = evenKeys(sparseKeys(start, spots, end, ground, swing, lift)), c = flightClearance(keys, boxes);
    if (c >= FLIGHT_CLEAR) return keys;
    if (c > bestC) { best = keys; bestC = c; }
  }
  return best as Pose[];
}

/** Smallest height of the camera over the terrain along the whole flight (for the tests), sampled n times. */
export function lowestOver(keys: Pose[], ground: (x: number, z: number) => number, n = 600): number {
  let low = Infinity;
  for (let i = 0; i <= n; i++) { const q = introPose(keys, i / n); low = Math.min(low, q.p[1] - ground(q.p[0], q.p[2])); }
  return low;
}
