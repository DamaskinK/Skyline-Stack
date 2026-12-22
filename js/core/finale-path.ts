/*
 * File:    js/core/finale-path.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Camera path of the finale.
 */
// The finale camera (S0006 08) as a pure path: from the roof of the last tower, up to an overview of all the towers, then low past each of the others in story
// order, and back to the roof. Waypoints come from the UI (tower positions, heights, ground); this file only makes the smooth, timed curve.
export type V3 = [number, number, number];
export interface Waypoint { p: V3; l: V3; w: number; lift?: number }   // camera position, look-at point, weight of the leg that arrives here (longer legs take longer)
// `lift`: metres the look-at rises in the middle of the arriving leg (S0032 02: the camera looks up at the fireworks on a long low leg)
export interface FinalePath { dur: number; pose(t: number): { p: V3; l: V3 } }

const smooth = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * c * (c * (c * 6 - 15) + 10); };
// Catmull-Rom through four points (centripetal tension 0.5, uniform), per axis.
const cr = (a: number, b: number, c: number, d: number, t: number): number => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
const at = (pts: V3[], i: number, t: number): V3 => {
  const g = (k: number): V3 => pts[Math.min(pts.length - 1, Math.max(0, k))];
  const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
  return [cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)];
};

/** `dur` seconds in all, split over the legs by weight; each leg eases in and out so the camera rests at every waypoint. After `dur` the camera stays and drifts slowly round the last look-at point. */
export function buildFinale(wps: readonly Waypoint[], dur: number, ground: (x: number, z: number) => number, minAbove: number): FinalePath {
  const P = wps.map((w) => w.p), L = wps.map((w) => w.l);
  const total = wps.slice(1).reduce((s, w) => s + w.w, 0) || 1;
  const ends: number[] = []; let acc = 0;
  for (let i = 1; i < wps.length; i++) { acc += wps[i].w / total * dur; ends.push(acc); }
  const lift = (p: V3): V3 => [p[0], Math.max(p[1], ground(p[0], p[2]) + minAbove), p[2]];
  return {
    dur,
    pose(t) {
      if (wps.length === 1) return { p: lift(P[0]), l: L[0] };
      if (t >= dur) {   // rests over the roof and turns very slowly round it
        const l = L[L.length - 1], p = P[P.length - 1], a = (t - dur) * 0.03, dx = p[0] - l[0], dz = p[2] - l[2], c = Math.cos(a), s = Math.sin(a);
        return { p: lift([l[0] + dx * c - dz * s, p[1], l[2] + dx * s + dz * c]), l };
      }
      let i = 0; while (i < ends.length - 1 && t > ends[i]) i++;
      const t0 = i === 0 ? 0 : ends[i - 1], f = smooth((t - t0) / (ends[i] - t0));
      const l = at(L, i, f), up = (wps[i + 1].lift ?? 0) * Math.sin(Math.PI * f) ** 2;
      return { p: lift(at(P, i, f)), l: up ? [l[0], l[1] + up, l[2]] : l };
    },
  };
}
