// Junction outlines of the car roads (S0006 38), as plain data. Every road is a constant-width ribbon that ends square at its node, so where roads of different widths meet, or
// where a side street joins, the carriageway outline has square notches. For each node of two or more car roads this builds the missing asphalt:
//   fillet   between two neighbouring arms whose edges cross (a corner of the junction): the corner of the sidewalk block is rounded off with a curve (radius by street class);
//   taper    between two neighbouring arms that run on in line with different widths: a wedge from the wide arm's corner to the narrow arm's edge, `TAPER` m along the narrow arm.
// Each fill is a ring to be laid at the carriageway height, plus the curve its kerb follows. Pure and deterministic. Frame: metres, x east, z south.
import { lineLength, pointLine, roadLine } from './geometry2d.js';
import type { Line, Ring } from './geometry2d.js';
import type { OsmRoad } from '../types.js';

export const TAPER = 12;                // m: a width change is spread over at least this much of the narrower street
export const TAPER_RATE = 8;            // and over at least this many times the step of its edge (S0007 06: a lane drop into a wider road kept a bus's side over the kerb)
export const FILLET_MAX_DEG = 150;      // a gap between two arms wider than this is a straight road (taper, no corner)
const MIN_GAP_DEG = 20;                 // arms closer than this are the branches of a fork: pointed island, no fillet
export interface Fill { ring: Ring; kerb: number[][]; purge: number[][]; x: number; z: number; kind: 'fillet' | 'taper'; arms: [number, number] }

interface Arm { ri: number; dx: number; dz: number; w: number; len: number; end: boolean }
const radius = (w: number): number => (w >= 10 ? 6 : w >= 7 ? 4.5 : 3.2);

/** The point at distance d along a line from its first vertex, and the direction there. */
function along(p: Line, d: number): [number, number] {
  let x = p[0], z = p[1], left = d;
  for (let i = 2; i + 1 < p.length && left > 1e-6; i += 2) {
    const l = Math.hypot(p[i] - x, p[i + 1] - z);
    if (l >= left) { x += (p[i] - x) * left / l; z += (p[i + 1] - z) * left / l; left = 0; } else { x = p[i]; z = p[i + 1]; left -= l; }
  }
  return [x, z];
}
const rev = (p: Line): Line => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

export function junctionFills(roads: OsmRoad[], half = 1e9): Fill[] {
  const car = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street', key = (x: number, z: number): string => `${Math.round(x * 5)},${Math.round(z * 5)}`;
  const nodes = new Map<string, { x: number; z: number; arms: Arm[] }>();
  const addArm = (x: number, z: number, line: Line, ri: number, w: number, end: boolean): void => {
    const [qx, qz] = along(line, 6), l = Math.hypot(qx - x, qz - z); if (l < 1) return;
    const k = key(x, z), o = nodes.get(k) || nodes.set(k, { x, z, arms: [] }).get(k) as { x: number; z: number; arms: Arm[] };
    o.arms.push({ ri, dx: (qx - x) / l, dz: (qz - z) / l, w, len: lineLength(line), end });
  };
  roads.forEach((r, ri) => {
    if (!car(r) || r.p.length < 4) return;
    const line = roadLine(r.p, r.w), n = line.length / 2;
    addArm(line[0], line[1], line, ri, r.w, true);
    addArm(line[2 * n - 2], line[2 * n - 1], rev(line), ri, r.w, true);
    // a vertex inside the street where another street ends: the street runs on through it in both directions
    for (let i = 1; i + 1 < n; i++) { addArm(line[2 * i], line[2 * i + 1], line.slice(2 * i), ri, r.w, false); addArm(line[2 * i], line[2 * i + 1], rev(line.slice(0, 2 * i + 2)), ri, r.w, false); }
  });
  const out: Fill[] = [], lines = roads.map((r) => (car(r) && r.p.length >= 4 ? roadLine(r.p, r.w) : null));
  const covered = (x: number, z: number, skip: number[]): boolean => {       // asphalt of another street already lies here (parallel carriageways, a street that crosses the corner)
    for (let i = 0; i < roads.length; i++) { const l = lines[i]; if (!l || skip.includes(i)) continue; if (pointLine(x, z, l) < roads[i].w / 2 - 0.2) return true; }
    return false;
  };
  for (const nd of nodes.values()) {
    if (Math.abs(nd.x) > half - 4 || Math.abs(nd.z) > half - 4) continue;
    if (!nd.arms.some((a) => a.end) || nd.arms.length < 2) continue;
    const arms = nd.arms.map((a) => ({ ...a, ang: Math.atan2(a.dz, a.dx) })).sort((a, b) => a.ang - b.ang), m = arms.length;
    for (let i = 0; i < m; i++) {
      const A = arms[i], B = arms[(i + 1) % m]; if (A === B) continue;
      if (A.ri === B.ri && Math.abs(A.w - B.w) < 0.01 && m > 2) continue;
      let gap = B.ang - A.ang; if (gap <= 0) gap += 2 * Math.PI;
      const deg = gap * 180 / Math.PI, hA = A.w / 2, hB = B.w / 2;
      const uAx = -A.dz * hA, uAz = A.dx * hA, uBx = B.dz * hB, uBz = -B.dx * hB;         // A's edge on its counter-clockwise side, B's on its clockwise side
      if (deg >= 182 && deg < 340) {
        // the outer side of a bend (two ways that meet at a node end square, so the outside of the turn is a wedge of bare ground): closed with a mitre (a bevel when the mitre would reach far)
        const rx = uBx - uAx, rz = uBz - uAz, det = -(A.dx * B.dz - A.dz * B.dx), cAx = nd.x + uAx, cAz = nd.z + uAz, cBx = nd.x + uBx, cBz = nd.z + uBz;
        let ring: number[] = [cAx, cAz, cBx, cBz, nd.x, nd.z], kerb: number[][] = [[cAx, cAz, cBx, cBz]];
        if (Math.abs(det) > 1e-6) {
          const t = (rx * -B.dz + B.dx * rz) / det, s = (A.dx * rz - A.dz * rx) / det;
          if (t < 0 && s < 0 && t > -10 && s > -10) { const px = nd.x + uAx + A.dx * t, pz = nd.z + uAz + A.dz * t; ring = [cAx, cAz, px, pz, cBx, cBz, nd.x, nd.z]; kerb = [[cAx, cAz, px, pz], [px, pz, cBx, cBz]]; }
        }
        if (Math.hypot(cAx - cBx, cAz - cBz) < 0.2) continue;
        if (covered((cAx + cBx) / 2, (cAz + cBz) / 2, [A.ri, B.ri])) continue;
        out.push({ ring, kerb, purge: kerb.map((k) => k.slice()), x: nd.x, z: nd.z, kind: 'taper', arms: [A.ri, B.ri] });
        continue;
      }
      if (deg > FILLET_MAX_DEG && deg < 182) {
        if (Math.abs(A.w - B.w) < 0.3) continue;
        const [, N, uW, uN] = A.w > B.w ? [A, B, [uAx, uAz], [uBx, uBz]] as const : [B, A, [uBx, uBz], [uAx, uAz]] as const;
        const cWx = nd.x + uW[0], cWz = nd.z + uW[1], cNx = nd.x + uN[0], cNz = nd.z + uN[1], T = Math.min(Math.max(TAPER, TAPER_RATE * Math.hypot(cWx - cNx, cWz - cNz)), N.len * 0.5), qx = nd.x + N.dx * T + uN[0], qz = nd.z + N.dz * T + uN[1];
        if (Math.hypot(cWx - cNx, cWz - cNz) < 0.15 || T < 3) continue;
        if (covered((cWx + cNx + qx) / 3, (cWz + cNz + qz) / 3, [A.ri, B.ri])) continue;
        out.push({ ring: [cWx, cWz, cNx, cNz, qx, qz], kerb: [[cWx, cWz, qx, qz]], purge: [[cNx, cNz, qx, qz]], x: nd.x, z: nd.z, kind: 'taper', arms: [A.ri, B.ri] });
        continue;
      }
      if (deg >= 3 && deg < MIN_GAP_DEG) {
        // the branches of a fork: the thin sliver between their edges is filled up to a blunt nose 3 m wide (the island of the fork), its kerb straight across the nose
        const rx = uBx - uAx, rz = uBz - uAz, det = -(A.dx * B.dz - A.dz * B.dx); if (Math.abs(det) < 1e-6) continue;
        const t = (rx * -B.dz + B.dx * rz) / det, s = (A.dx * rz - A.dz * rx) / det;
        if (t < -0.5 || s < -0.5 || t > 25 || s > 25) continue;
        const px = nd.x + uAx + A.dx * t, pz = nd.z + uAz + A.dz * t, d = Math.min(1.5 / Math.sin(gap / 2), 0.5 * Math.min(A.len - t, B.len - s), 15); if (d < 1.5) continue;
        if (covered(px, pz, [A.ri, B.ri])) continue;
        const ax = px + A.dx * d, az = pz + A.dz * d, bx = px + B.dx * d, bz = pz + B.dz * d;
        out.push({ ring: [px, pz, ax, az, bx, bz], kerb: [[ax, az, bx, bz]], purge: [[px, pz, ax, az], [px, pz, bx, bz]], x: nd.x, z: nd.z, kind: 'fillet', arms: [A.ri, B.ri] });
        continue;
      }
      if (deg < MIN_GAP_DEG || deg > FILLET_MAX_DEG) continue;
      // the corner P where the two edge lines cross: nd + uA + dA t = nd + uB + dB s
      const rx = uBx - uAx, rz = uBz - uAz, det = -(A.dx * B.dz - A.dz * B.dx); if (Math.abs(det) < 1e-6) continue;
      const t = (rx * -B.dz + B.dx * rz) / det, s = (A.dx * rz - A.dz * rx) / det;
      if (t < -0.5 || s < -0.5 || t > 25 || s > 25) continue;
      const px = nd.x + uAx + A.dx * t, pz = nd.z + uAz + A.dz * t, R = radius(Math.max(A.w, B.w)), tau0 = R / Math.tan(gap / 2);
      if (covered(px, pz, [A.ri, B.ri])) continue;
      const tau = Math.min(tau0, 0.45 * Math.min(A.len - t, B.len - s)); if (tau < 0.6) continue;
      const ax = px + A.dx * tau, az = pz + A.dz * tau, bx = px + B.dx * tau, bz = pz + B.dz * tau, ring: number[] = [px, pz, ax, az], kerb: number[][] = [];
      let lx = ax, lz = az; const N = 8;
      for (let k = 1; k <= N; k++) {
        const u = k / N, v = 1 - u, cx = v * v * ax + 2 * u * v * px + u * u * bx, cz = v * v * az + 2 * u * v * pz + u * u * bz;
        ring.push(cx, cz); kerb.push([lx, lz, cx, cz]); lx = cx; lz = cz;
      }
      out.push({ ring, kerb, purge: [[px, pz, ax, az], [px, pz, bx, bz]], x: nd.x, z: nd.z, kind: 'fillet', arms: [A.ri, B.ri] });
    }
  }
  return out;
}

/** Narrow divided-street intersection medians crossed by a tram track (e.g., Terasa junction 1 Toryská slivers): bridges the facing inner edges of parallel crossing carriageways
 *  where crossroad arms meet at both ends and a track bed runs across the median (< 2.8 m gap). Returns rings at carriageway height (no outer kerbs). */
export function medianFills(roads: OsmRoad[], beds: Line[], half = 1e9): Ring[] {
  if (!beds.length) return [];
  const cars = roads.map((r, i) => ({ r, i, l: roadLine(r.p, r.w) })).filter((c) => (c.r.k === 'main' || c.r.k === 'street') && c.r.p.length >= 4);
  const out: Ring[] = [];
  for (let a = 0; a < cars.length; a++) {
    for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a], B = cars[b], la = A.l;
      if (A.r.n && B.r.n && A.r.n !== B.r.n) continue;
      const totA = lineLength(la); if (totA < 3 || totA > 40) continue;
      const sx = la[0], sz = la[1], ex = la[la.length - 2], ez = la[la.length - 1];
      const mx = (sx + ex) / 2, mz = (sz + ez) / 2;
      if (Math.abs(mx) > half - 6 || Math.abs(mz) > half - 6) continue;
      const dB = pointLine(mx, mz, B.l), gap = dB - (A.r.w / 2 + B.r.w / 2);
      if (gap <= -0.1 || gap >= 2.8) continue;
      if (!beds.some((bp) => pointLine(mx, mz, bp) < gap + 4)) continue;
      const cross0 = cars.some((c) => c.i !== A.i && c.i !== B.i && pointLine(sx, sz, c.l) < c.r.w / 2 + 1 && pointLine(sx, sz, B.l) < 16);
      const cross1 = cars.some((c) => c.i !== A.i && c.i !== B.i && pointLine(ex, ez, c.l) < c.r.w / 2 + 1 && pointLine(ex, ez, B.l) < 16);
      if (!cross0 || !cross1) continue;
      for (let i = 0; i + 3 < la.length; i += 2) {
        const x0 = la[i], z0 = la[i + 1], x1 = la[i + 2], z1 = la[i + 3], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.2) continue;
        const smx = (x0 + x1) / 2, smz = (z0 + z1) / 2, sdB = pointLine(smx, smz, B.l);
        if (sdB - (A.r.w / 2 + B.r.w / 2) >= 2.8) continue;
        let bx = smx, bz = smz, best = 1e9;
        for (let k = 0; k + 3 < B.l.length; k += 2) {
          const dx = B.l[k + 2] - B.l[k], dz = B.l[k + 3] - B.l[k + 1], l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((smx - B.l[k]) * dx + (smz - B.l[k + 1]) * dz) / l2));
          const qx = B.l[k] + dx * t, qz = B.l[k + 1] + dz * t, d = Math.hypot(qx - smx, qz - smz);
          if (d < best) { best = d; bx = qx; bz = qz; }
        }
        const nx = -(z1 - z0) / l, nz = (x1 - x0) / l, sg = ((bx - smx) * nx + (bz - smz) * nz >= 0) ? 1 : -1;
        const o0 = sg * (A.r.w / 2 - 0.5), o1 = sg * (sdB - B.r.w / 2 + 0.5);
        out.push([x0 + nx * o0, z0 + nz * o0, x1 + nx * o0, z1 + nz * o0, x1 + nx * o1, z1 + nz * o1, x0 + nx * o1, z0 + nz * o1]);
      }
    }
  }
  return out;
}
