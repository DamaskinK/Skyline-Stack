// City detail along the flight routes (S0006 31): which part of the city a flight crosses, how it is cut into chunks and which chunks show their detail for a camera position.
// Pure maths (no Three.js), so the same corridor is found every time and it can be tested. Frame: any 2D frame in metres (the caller uses the city frame).
import type { Box4 } from './geometry2d.js';

export interface Pt { x: number; z: number }
/** The path of the flight on the ground, thinned out: `pts` is a flat [x, z, ...] list, `cum` the distance along the path of each point. */
export interface Corridor { pts: number[]; cum: number[]; length: number; half: number; chunk: number }
/** Permanent outer-detail ring around a plot: circular skirt of `radius` m around `(cx, cz)`, strictly outside the near-ring extract `ext`. */
export interface OuterRing { cx: number; cz: number; radius: number; ext: Box4 }

/** True when (x, z) lies inside the outer-detail circle and strictly outside the near-ring extract box. */
export const inOuterRing = (r: OuterRing, x: number, z: number): boolean =>
  !(x > r.ext[0] && x < r.ext[2] && z > r.ext[1] && z < r.ext[3]) &&
  (x - r.cx) * (x - r.cx) + (z - r.cz) * (z - r.cz) <= r.radius * r.radius;

/** True when (x, z) lies inside the outer-detail circle (including the near-ring interior). */
export const inOuterCircle = (r: OuterRing, x: number, z: number): boolean =>
  (x - r.cx) * (x - r.cx) + (z - r.cz) * (z - r.cz) <= r.radius * r.radius;

export const outerRingBox = (r: OuterRing): Box4 => [r.cx - r.radius, r.cz - r.radius, r.cx + r.radius, r.cz + r.radius];

/**
 * Subtracts exclusion box `ext` from axis-aligned quad `[x0, z0, x1, z1]`, returning 0..4 sub-quads strictly outside `ext`
 * so outer-ring / corridor ground meets `near-ring` flush with zero overhang and zero z-fighting.
 */
export function clipBoxOutside(x0: number, z0: number, x1: number, z1: number, ext: Box4): Box4[] {
  if (x1 <= ext[0] || x0 >= ext[2] || z1 <= ext[1] || z0 >= ext[3]) return [[x0, z0, x1, z1]];
  const out: Box4[] = [], EPS = 0.05;
  if (x0 < ext[0] - EPS) out.push([x0, z0, ext[0], z1]);
  if (x1 > ext[2] + EPS) out.push([ext[2], z0, x1, z1]);
  const mx0 = Math.max(x0, ext[0]), mx1 = Math.min(x1, ext[2]);
  if (mx1 - mx0 > EPS) {
    if (z0 < ext[1] - EPS) out.push([mx0, z0, mx1, ext[1]]);
    if (z1 > ext[3] + EPS) out.push([mx0, ext[3], mx1, z1]);
  }
  return out;
}

/**
 * Splits a polyline cleanly at the boundary of circle `(cx, cz, radius)` using exact segment-circle intersections.
 * Returns sub-polylines strictly inside (`inside`) and strictly outside (`outside`) the circle, meeting at the boundary with zero gap or overlap.
 */
export function splitByCircle(raw: readonly number[], cx: number, cz: number, radius: number, minLen = 2): { inside: number[][]; outside: number[][] } {
  const inside: number[][] = [], outside: number[][] = [], r2 = radius * radius;
  if (raw.length < 4) return { inside, outside };
  let curIn: number[] | null = null, curOut: number[] | null = null;
  const lenOf = (p: number[]): number => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
  const flushIn = (): void => { if (curIn && curIn.length >= 4 && lenOf(curIn) >= minLen) inside.push(curIn); curIn = null; };
  const flushOut = (): void => { if (curOut && curOut.length >= 4 && lenOf(curOut) >= minLen) outside.push(curOut); curOut = null; };
  const pushSeg = (ax: number, az: number, bx: number, bz: number): void => {
    const mx = (ax + bx) / 2 - cx, mz = (az + bz) / 2 - cz;
    if (mx * mx + mz * mz <= r2) {
      flushOut();
      if (!curIn) curIn = [ax, az, bx, bz]; else curIn.push(bx, bz);
    } else {
      flushIn();
      if (!curOut) curOut = [ax, az, bx, bz]; else curOut.push(bx, bz);
    }
  };
  for (let i = 0; i + 3 < raw.length; i += 2) {
    const ax = raw[i], az = raw[i + 1], bx = raw[i + 2], bz = raw[i + 3];
    const dx = bx - ax, dz = bz - az, fx = ax - cx, fz = az - cz;
    const a = dx * dx + dz * dz;
    if (a < 1e-10) continue;
    const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r2, disc = b * b - 4 * a * c;
    const ts: number[] = [0];
    if (disc > 0) {
      const sd = Math.sqrt(disc), t1 = (-b - sd) / (2 * a), t2 = (-b + sd) / (2 * a);
      if (t1 > 1e-6 && t1 < 1 - 1e-6) ts.push(t1);
      if (t2 > 1e-6 && t2 < 1 - 1e-6 && t2 - t1 > 1e-6) ts.push(t2);
    }
    ts.push(1);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      pushSeg(ax + dx * t0, az + dz * t0, ax + dx * t1, az + dz * t1);
    }
  }
  flushIn(); flushOut();
  return { inside, outside };
}

/**
 * The corridor of a camera path (one point per metre or so): the path is followed from its start for at most `maxLen` metres, points are kept `step` metres apart. Where the path
 * runs over the near ring the caller finds nothing to build (the ring has its own detail), so the corridor does not stop there: a flight that leaves the ring again (the orbit
 * round the plot) gets detail on the far side too. Returns null for a path that is a single point.
 */
export function corridorOf(path: readonly Pt[], o: { half: number; chunk: number; step: number; maxLen: number }): Corridor | null {
  const pts: number[] = [];
  let walked = 0, prev: Pt | null = null, kept: Pt | null = null;
  for (const p of path) {
    if (prev) walked += Math.hypot(p.x - prev.x, p.z - prev.z);
    if (walked > o.maxLen) break;
    if (!kept || Math.hypot(p.x - kept.x, p.z - kept.z) >= o.step) { pts.push(p.x, p.z); kept = p; }
    prev = p;
  }
  if (pts.length < 4) return null;
  const cum: number[] = [0]; for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return { pts, cum, length: cum[cum.length - 1], half: o.half, chunk: o.chunk };
}

export const chunkCount = (c: Corridor): number => Math.max(1, Math.ceil(c.length / c.chunk));

/** The nearest point of the path to (x, z): its distance and its distance along the path. */
export function locate(c: Corridor, x: number, z: number): { d: number; s: number } {
  let best = Infinity, bs = 0;
  for (let i = 0; i + 3 < c.pts.length; i += 2) {
    const ax = c.pts[i], az = c.pts[i + 1], dx = c.pts[i + 2] - ax, dz = c.pts[i + 3] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < best) { best = d; bs = c.cum[i / 2] + t * Math.sqrt(l2); }
  }
  return { d: best, s: bs };
}

/** The chunk (0-based, along the path) a point belongs to, or -1 when it is more than `half` from the path. */
export function chunkAt(c: Corridor, x: number, z: number): number {
  const r = locate(c, x, z);
  return r.d > c.half ? -1 : Math.min(chunkCount(c) - 1, Math.floor(r.s / c.chunk));
}

/** The box (x0, z0, x1, z1) round the stretch of path of chunk k, `half` metres out: culling and the distance to the camera. */
export function chunkBox(c: Corridor, k: number): Box4 {
  const s0 = k * c.chunk, s1 = Math.min(c.length, (k + 1) * c.chunk);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const add = (x: number, z: number): void => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  for (let i = 0; i < c.pts.length; i += 2) if (c.cum[i / 2] >= s0 - 1e-6 && c.cum[i / 2] <= s1 + 1e-6) add(c.pts[i], c.pts[i + 1]);
  const at = (s: number): void => { for (let i = 0; i + 3 < c.pts.length; i += 2) { const a = c.cum[i / 2], b = c.cum[i / 2 + 1]; if (s >= a && s <= b) { const t = b > a ? (s - a) / (b - a) : 0; add(c.pts[i] + (c.pts[i + 2] - c.pts[i]) * t, c.pts[i + 1] + (c.pts[i + 3] - c.pts[i + 1]) * t); return; } } };
  at(s0); at(s1);
  return [x0 - c.half, z0 - c.half, x1 + c.half, z1 + c.half];
}
/** Distance (m) from a point to a box (0 inside). */
export const boxDist = (b: Box4, x: number, z: number): number => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));

/** A polyline cut into runs, each in one chunk (a segment belongs to the chunk of its middle); a run is extended by one point at each end so the pieces meet. */
export function splitByChunk(c: Corridor, raw: readonly number[], maxSeg = 25): { chunk: number; p: number[] }[] {
  const line: number[] = [raw[0], raw[1]];                    // long segments are cut first, so a street that crosses several chunks in one segment still splits
  for (let i = 2; i < raw.length; i += 2) { const dx = raw[i] - raw[i - 2], dz = raw[i + 1] - raw[i - 1], k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / maxSeg)); for (let j = 1; j <= k; j++) line.push(raw[i - 2] + dx * j / k, raw[i - 1] + dz * j / k); }
  const out: { chunk: number; p: number[] }[] = [], n = line.length / 2;
  let cur: { chunk: number; p: number[] } | null = null;
  for (let i = 0; i + 1 < n; i++) {
    const mx = (line[2 * i] + line[2 * i + 2]) / 2, mz = (line[2 * i + 1] + line[2 * i + 3]) / 2, k = chunkAt(c, mx, mz);
    if (k < 0) { cur = null; continue; }
    if (!cur || cur.chunk !== k) { cur = { chunk: k, p: [line[2 * i], line[2 * i + 1]] }; out.push(cur); }
    cur.p.push(line[2 * i + 2], line[2 * i + 3]);
  }
  return out;
}

/**
 * Which chunks show their detail with the camera at (x, z): the ones whose box is within `R` metres, and the ones that already show while it is within `R + hyst` (so a chunk on
 * the edge does not flicker). `prev` is the answer of the last call (null at the start).
 */
export function visibleChunks(c: Corridor, x: number, z: number, R: number, hyst: number, prev: readonly boolean[] | null): boolean[] {
  const n = chunkCount(c), out: boolean[] = [];
  for (let k = 0; k < n; k++) { const d = boxDist(chunkBox(c, k), x, z); out.push(d <= R || (!!prev && prev[k] && d <= R + hyst)); }
  return out;
}
