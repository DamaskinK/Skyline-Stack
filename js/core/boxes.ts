// Oriented bounding boxes of vehicles for the audits (S0006 34): a car is one box, a bus a chain of boxes (one per pair of discs), so an overlap test sees the real body, not the discs the simulation keeps its distance with.
/** A box on the ground: centre, unit axis (ux, uz) along its length, half length `a` along the axis and half width `b` across it. */
export interface Rect { x: number; z: number; ux: number; uz: number; a: number; b: number }

/** Do two boxes overlap by more than `shrink` metres on every axis (separating axis test)? */
export function rectsOverlap(p: Rect, q: Rect, shrink = 0): boolean {
  if (Math.hypot(p.x - q.x, p.z - q.z) > Math.hypot(p.a, p.b) + Math.hypot(q.a, q.b)) return false;
  const dx = q.x - p.x, dz = q.z - p.z;
  for (const [ax, az] of [[p.ux, p.uz], [-p.uz, p.ux], [q.ux, q.uz], [-q.uz, q.ux]]) {
    const rp = p.a * Math.abs(p.ux * ax + p.uz * az) + p.b * Math.abs(-p.uz * ax + p.ux * az), rq = q.a * Math.abs(q.ux * ax + q.uz * az) + q.b * Math.abs(-q.uz * ax + q.ux * az);
    if (Math.abs(dx * ax + dz * az) >= rp + rq - shrink) return false;
  }
  return true;
}

/** The boxes of a body of `n` discs (positions xs, zs from the front to the back, radius `half`) into `out` (boxes already in `out` are reused): one box for a short body (a car), a box per disc pair for a long one (a bus). */
export function bodyRects(xs: ArrayLike<number>, zs: ArrayLike<number>, n: number, half: number, hx: number, hz: number, out: Rect[]): void {
  const put = (i: number, x: number, z: number, ux: number, uz: number, a: number): void => { const r = out[i] ?? (out[i] = { x: 0, z: 0, ux: 0, uz: 0, a: 0, b: 0 }); r.x = x; r.z = z; r.ux = ux; r.uz = uz; r.a = a; r.b = half; };
  if (n <= 1) { out.length = 1; put(0, xs[0], zs[0], hx, hz, half); return; }
  if (Math.hypot(xs[0] - xs[n - 1], zs[0] - zs[n - 1]) < 4) {
    const dx = xs[0] - xs[n - 1], dz = zs[0] - zs[n - 1], l = Math.hypot(dx, dz) || 1;
    out.length = 1; put(0, (xs[0] + xs[n - 1]) / 2, (zs[0] + zs[n - 1]) / 2, dx / l, dz / l, l / 2 + half); return;
  }
  out.length = n - 1;
  for (let k = 0; k + 1 < n; k++) {
    const dx = xs[k] - xs[k + 1], dz = zs[k] - zs[k + 1], l = Math.hypot(dx, dz) || 1, cap0 = k === 0 ? half : 0, cap1 = k + 2 === n ? half : 0;
    put(k, (xs[k] + xs[k + 1]) / 2 + dx / l * (cap0 - cap1) / 2, (zs[k] + zs[k + 1]) / 2 + dz / l * (cap0 - cap1) / 2, dx / l, dz / l, l / 2 + (cap0 + cap1) / 2);
  }
}
