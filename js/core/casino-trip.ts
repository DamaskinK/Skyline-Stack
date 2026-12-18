// The way into the casino (S0014 02): the pure maths of the hidden slot's entrance, no Three.js. Frame as everywhere: metres, x east, z south, y up.
// The word `zeus` only works in the free camera on the Juzna trieda plot within CASINO_REACH of the casino door. The camera then glides along a cubic
// Bezier to a point in front of the door (high over the roofs when the straight way would cut a building), walks through the door and back the same way.
export type V3 = [number, number, number];

export const CASINO_PLOT = 'juzna';
export const CASINO_REACH = 100;          // metres from the door (at eye height) within which the word works
export const EYE = 1.6;                   // eye height of the walk through the door
export const APPROACH = 8;                // the glide ends this far in front of the shop wall
export const INSIDE = 4;                  // the walk ends this far behind it
export const WALK_S = 2.6;                // seconds of the walk from the approach point to inside

/** Whether the typed word opens the way in: only flying freely on the plot of the casino, near its door. */
export function canEnterCasino(o: { plotId: string | null; flying: boolean; cam: V3; door: V3 | null }): boolean {
  if (!o.flying || o.plotId !== CASINO_PLOT || !o.door) return false;
  const [x, y, z] = o.cam, [dx, dy, dz] = o.door;
  return Math.hypot(x - dx, y - (dy + EYE), z - dz) <= CASINO_REACH;
}

/** Point of a cubic Bezier at u in 0..1. */
export function bezier(c: readonly V3[], u: number): V3 {
  const v = 1 - u, a = v * v * v, b = 3 * v * v * u, d = 3 * v * u * u, e = u * u * u;
  return [0, 1, 2].map((k) => a * c[0][k] + b * c[1][k] + d * c[2][k] + e * c[3][k]) as V3;
}
export const smooth = (u: number): number => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
export const smoother = (u: number): number => { const t = Math.max(0, Math.min(1, u)); return t * t * t * (t * (t * 6 - 15) + 10); };

/** Length of a Bezier, summed over n chords. */
export function bezierLength(c: readonly V3[], n = 48): number {
  let l = 0, p = c[0];
  for (let i = 1; i <= n; i++) { const q = bezier(c, i / n); l += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); p = q; }
  return l;
}

/**
 * The glide from p0 to the approach point a, arriving along -n (n: the door's outward normal, horizontal). `blocked(p)` says whether a point of the
 * way is inside a building. Tries the straight way first, then ways over the roofs at rising heights; the first clear one wins (the highest if none is).
 */
export function planGlide(p0: V3, a: V3, n: [number, number], blocked: (p: V3) => boolean, samples = 64): V3[] {
  const clear = (c: V3[]): boolean => { for (let i = 1; i < samples; i++) if (blocked(bezier(c, i / samples))) return false; return true; };
  const d = Math.hypot(a[0] - p0[0], a[2] - p0[2]), k = Math.min(18, Math.max(4, d * 0.35));
  const front = (h: number, kk: number): V3 => [a[0] + n[0] * kk, h, a[2] + n[1] * kk];
  const direct: V3[] = [p0, [p0[0] + (a[0] - p0[0]) * 0.33, p0[1] + (a[1] - p0[1]) * 0.33, p0[2] + (a[2] - p0[2]) * 0.33], front(a[1] + (p0[1] - a[1]) * 0.15, k), a];
  if (clear(direct)) return direct;
  let last = direct;
  for (const h of [40, 60, 85, 120, 160]) {
    const top = Math.max(p0[1], h);
    last = [p0, [p0[0], top * 1.35, p0[2]], front(top * 1.35, Math.max(k, 14)), a];
    if (clear(last)) return last;
  }
  return last;
}

/** How long the glide takes for a way of this length (s). */
export const glideSeconds = (len: number): number => Math.min(4.2, Math.max(1.8, 1.2 + len / 45));

/** Distance in front of the shop wall (negative: behind it) along the walk at time t (0..WALK_S). */
export const walkDepth = (t: number): number => APPROACH + (-INSIDE - APPROACH) * smoother(t / WALK_S);

/** How far open the doors are (0..1) at time t of the walk: they open while the camera is still outside. */
export const doorOpen = (t: number): number => smooth((t - 0.15) / 0.85);
