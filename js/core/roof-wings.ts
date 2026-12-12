// S0006 41: roofs over L-shaped, U-shaped and courtyard footprints. The footprint is cut into rectangular wings (one hip roof each), found on a
// grid of the footprint's own corner coordinates in the frame of its walls. Pure geometry, deterministic, no THREE.
import { pointInRing, pointSeg, ringArea } from './geometry2d.js';

export interface Wing {
  r: number[];          // four corners (x, z), same winding as the footprint
  inner: boolean[];     // per edge (i -> i+1): the edge runs inside the footprint, against the next wing (no eave, no gutter there)
}

const edgeDist = (p: number[], x: number, z: number): number => {
  let d = 1e9; for (let i = 0, n = p.length / 2; i < n; i++) { const j = (i + 1) % n; d = Math.min(d, pointSeg(x, z, p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1])); } return d;
};
const REACH = 0.9, SNAP = 0.8, MAX_GRID = 14, MAX_WINGS = 8, MIN_SIDE = 1.4;

/** Direction (unit) the walls of the footprint mostly run along: the length-weighted mean of the edge angles modulo 90 degrees. */
export function wallAxis(p: number[]): [number, number] {
  let sx = 0, sz = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dz), a = Math.atan2(dz, dx) * 4;
    sx += l * Math.cos(a); sz += l * Math.sin(a);
  }
  const t = Math.atan2(sz, sx) / 4;
  return [Math.cos(t), Math.sin(t)];
}

const cluster = (v: number[]): number[] => {
  const s = [...v].sort((a, b) => a - b), out: number[][] = [];
  for (const x of s) { const c = out[out.length - 1]; if (c && x - c[c.length - 1] < SNAP) c.push(x); else out.push([x]); }
  return out.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
};

/**
 * Rectangular wings that together cover the footprint, biggest first, or null when the footprint is no union of rectangles
 * (a curve, many corners, a diagonal wing: the caller keeps its other roof for those).
 */
export function roofWings(p: number[]): Wing[] | null {
  const n = p.length / 2; if (n < 4) return null;
  const area = ringArea(p), sign = area >= 0 ? 1 : -1, [ax, az] = wallAxis(p), bx = -az, bz = ax;
  const U = (x: number, z: number): number => x * ax + z * az, V = (x: number, z: number): number => x * bx + z * bz;
  const us: number[] = [], vs: number[] = [];
  for (let i = 0; i < n; i++) { us.push(U(p[2 * i], p[2 * i + 1])); vs.push(V(p[2 * i], p[2 * i + 1])); }
  const cu = cluster(us), cv = cluster(vs), nu = cu.length - 1, nv = cv.length - 1;
  if (nu < 1 || nv < 1 || nu > MAX_GRID || nv > MAX_GRID) return null;
  const W = (u: number, v: number): [number, number] => [ax * u + bx * v, az * u + bz * v];
  const fill: boolean[][] = [];                                                       // fill[j][i]: the cell between cu[i], cu[i+1] and cv[j], cv[j+1] lies inside
  let covered = 0;
  for (let j = 0; j < nv; j++) {
    fill.push([]);
    for (let i = 0; i < nu; i++) {
      const [x, z] = W((cu[i] + cu[i + 1]) / 2, (cv[j] + cv[j + 1]) / 2), ok = pointInRing(p, x, z);
      fill[j].push(ok); if (ok) covered += (cu[i + 1] - cu[i]) * (cv[j + 1] - cv[j]);
    }
  }
  const total = Math.abs(area);
  if (covered < 0.88 * total || covered > 1.12 * total) return null;                  // the snapped cells must reproduce the footprint
  const taken = fill.map((r) => r.map(() => false)), rects: [number, number, number, number][] = [];
  for (let k = 0; k < MAX_WINGS; k++) {
    let best = 0, bi: [number, number, number, number] | null = null;
    for (let j0 = 0; j0 < nv; j0++) for (let i0 = 0; i0 < nu; i0++) {
      if (!fill[j0][i0] || taken[j0][i0]) continue;
      for (let j1 = j0; j1 < nv; j1++) {
        let iMax = nu - 1;
        for (let j = j0; j <= j1; j++) { let i = i0; while (i <= iMax && fill[j][i] && !taken[j][i]) i++; iMax = Math.min(iMax, i - 1); }
        for (let i1 = i0; i1 <= iMax; i1++) {
          const a = (cu[i1 + 1] - cu[i0]) * (cv[j1 + 1] - cv[j0]);
          if (a > best + 1e-6) { best = a; bi = [i0, j0, i1, j1]; }
        }
      }
    }
    if (!bi) break;
    for (let j = bi[1]; j <= bi[3]; j++) for (let i = bi[0]; i <= bi[2]; i++) taken[j][i] = true;
    rects.push(bi);
  }
  if (taken.some((r, j) => r.some((t, i) => fill[j][i] && !t))) {                     // cells left over (more than MAX_WINGS wings)
    let left = 0; taken.forEach((r, j) => r.forEach((t, i) => { if (fill[j][i] && !t) left += (cu[i + 1] - cu[i]) * (cv[j + 1] - cv[j]); }));
    if (left > 0.04 * total) return null;
  }
  const wings: Wing[] = [];
  for (const [i0, j0, i1, j1] of rects) {
    const u0 = cu[i0], u1 = cu[i1 + 1], v0 = cv[j0], v1 = cv[j1 + 1];
    if (Math.min(u1 - u0, v1 - v0) < MIN_SIDE) continue;                              // a sliver: the floor under the roofs covers it
    const c: [number, number][] = [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];      // counter-clockwise in (u, v), and the frame is a rotation
    if (sign < 0) c.reverse();
    const r = c.flat(), inner: boolean[] = [];
    if (!c.every(([x, z]) => pointInRing(p, x, z) || edgeDist(p, x, z) < REACH)) return null;      // a wing corner out in the air: the footprint is round or slanted
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) % 4, ex = r[2 * f] - r[2 * e], ez = r[2 * f + 1] - r[2 * e + 1], l = Math.hypot(ex, ez) || 1;
      inner.push(pointInRing(p, (r[2 * e] + r[2 * f]) / 2 + ez / l * sign * 0.45, (r[2 * e + 1] + r[2 * f + 1]) / 2 - ex / l * sign * 0.45));
    }
    wings.push({ r, inner });
  }
  return wings.length ? wings : null;
}

/**
 * Explicit rectangular roof wings from `[u0, u1, v0, v1]` boxes in `(anchor, axis)` coordinates, with `inner` flags set
 * wherever a wing edge runs inside the footprint or another wing (no eave or fascia there). Pure geometry, deterministic.
 */
export function wingsFromBoxes(p: number[], boxes: readonly [number, number, number, number][], anchor: readonly [number, number], axis: readonly [number, number]): Wing[] {
  const sign = ringArea(p) >= 0 ? 1 : -1, [ax, az] = axis, bx = -az, bz = ax, [ox, oz] = anchor;
  const W = (u: number, v: number): [number, number] => [ox + ax * u + bx * v, oz + az * u + bz * v];
  const inAny = (x: number, z: number, skip: number): boolean => {
    const u = (x - ox) * ax + (z - oz) * az, v = (x - ox) * bx + (z - oz) * bz;
    return boxes.some(([u0, u1, v0, v1], idx) => idx !== skip && u > u0 && u < u1 && v > v0 && v < v1);
  };
  return boxes.map(([u0, u1, v0, v1], idx) => {
    const c: [number, number][] = [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];
    if (sign < 0) c.reverse();
    const r = c.flat(), inner: boolean[] = [];
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) % 4, ex = r[2 * f] - r[2 * e], ez = r[2 * f + 1] - r[2 * e + 1], l = Math.hypot(ex, ez) || 1;
      const qx = (r[2 * e] + r[2 * f]) / 2 + ez / l * sign * 0.45, qz = (r[2 * e + 1] + r[2 * f + 1]) / 2 - ex / l * sign * 0.45;
      inner.push(pointInRing(p, qx, qz) || inAny(qx, qz, idx));
    }
    return { r, inner };
  });
}
