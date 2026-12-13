// City detail along the flight routes (S0006 31): which part of the city a flight crosses, how it is cut into chunks and which chunks show their detail for a camera position.
// Pure maths (no Three.js), so the same corridor is found every time and it can be tested. Frame: any 2D frame in metres (the caller uses the city frame).
import type { Box4 } from './geometry2d.js';

export interface Pt { x: number; z: number }
/** The path of the flight on the ground, thinned out: `pts` is a flat [x, z, ...] list, `cum` the distance along the path of each point. */
export interface Corridor { pts: number[]; cum: number[]; length: number; half: number; chunk: number }

/**
 * The corridor of a camera path (one point per metre or so). The path is followed from its start until it first enters `stop` (the near ring: from there on the ring has its own
 * detail) or `maxLen` metres have been walked; points are kept `step` metres apart. Returns null when nothing is left (a flight that starts inside the ring).
 */
export function corridorOf(path: readonly Pt[], o: { half: number; chunk: number; step: number; maxLen: number; stop?: Box4 | null }): Corridor | null {
  const pts: number[] = [];
  let walked = 0, prev: Pt | null = null, kept: Pt | null = null;
  for (const p of path) {
    if (o.stop && p.x > o.stop[0] && p.x < o.stop[2] && p.z > o.stop[1] && p.z < o.stop[3]) { if (prev && kept !== prev) pts.push(prev.x, prev.z); break; }   // the last point outside closes the corridor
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
