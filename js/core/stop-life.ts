// Pure stop-life logic (S0006 37): boarding/alighting turn-taking (people get off first, waiting people get on second inside the 8-15 s dwell)
// and deterministic sidewalk/crossing waypoint paths from real Plan data (plan.paths, plan.crossings, site obstacles). No Three.js.
import { pointInRing, pointLine } from './geometry2d.js';
import type { Line } from './geometry2d.js';
import { BED_W, padBox, type Plan } from './placement.js';
import { onBikeLane } from './hlavna.js';
import { crossPoint } from './crossings.js';

export const DOOR_OPEN_AT = 0.45;     // s after vehicle stops before the first person steps through the doorway
export const ALIGHT_STEP = 0.65;      // s between alighting passengers
export const BOARD_STEP = 0.55;       // s between boarding passengers
export const ALIGHT_CLEAR_GAP = 0.9;  // s after the last person leaves the door before waiting passengers walk to board

export interface VisitPlan { leaveDelays: number[]; boardDelays: number[] }

/** Computes deterministic staggered delays relative to `DOOR_OPEN_AT`: passengers alighting step out first, then waiting passengers walk up to board. */
export function planStopVisit(offCount: number, boardCount: number): VisitPlan {
  const leaveDelays: number[] = [];
  for (let i = 0; i < offCount; i++) leaveDelays.push(0.05 + i * ALIGHT_STEP);
  const lastLeave = offCount > 0 ? leaveDelays[offCount - 1] : -ALIGHT_CLEAR_GAP;
  const boardStart = Math.max(0.25, lastLeave + ALIGHT_CLEAR_GAP);
  const boardDelays: number[] = [];
  for (let i = 0; i < boardCount; i++) boardDelays.push(boardStart + i * BOARD_STEP);
  return { leaveDelays, boardDelays };
}

export type Pt = [number, number];

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { d: number; qx: number; qz: number; t: number } {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  const qx = ax + dx * t, qz = az + dz * t;
  return { d: Math.hypot(px - qx, pz - qz), qx, qz, t };
}

function lineWalkFrom(p: Line, segIdx: number, t: number, dir: 1 | -1, maxLen: number, ok: (x: number, z: number) => boolean): Pt[] {
  const nSeg = p.length / 2 - 1;
  const ax = p[2 * segIdx], az = p[2 * segIdx + 1], bx = p[2 * segIdx + 2], bz = p[2 * segIdx + 3];
  const sx = ax + (bx - ax) * t, sz = az + (bz - az) * t;
  const out: Pt[] = [[sx, sz]];
  let left = maxLen, px = sx, pz = sz;
  let k = segIdx;
  while (left > 0.2 && k >= 0 && k < nSeg) {
    const tx = dir > 0 ? p[2 * k + 2] : p[2 * k], tz = dir > 0 ? p[2 * k + 3] : p[2 * k + 1];
    const segL = Math.hypot(tx - px, tz - pz);
    if (segL > 0.05) {
      const steps = Math.max(1, Math.ceil(Math.min(segL, left) / 1.5)), take = Math.min(segL, left);
      let blocked = false;
      for (let s = 1; s <= steps; s++) {
        const qx = px + (tx - px) / segL * (take * s / steps), qz = pz + (tz - pz) / segL * (take * s / steps);
        if (!ok(qx, qz)) { blocked = true; break; }
        if (s === steps) out.push([qx, qz]);
      }
      if (blocked) break;
      left -= take;
      if (take < segL) break;
    }
    px = tx; pz = tz;
    k += dir;
  }
  return out;
}

/** Precomputes up to two valid walking routes leaving a stop (sidewalk / connected zebra / platform apron) so arriving and alighting people follow sidewalks and avoid roads, tracks, bike lanes, and buildings. */
export function buildStopPaths(
  plan: Plan | null | undefined,
  stop: { kind: 'bus' | 'tram'; x: number; z: number; rot: number; w?: number; len?: number },
): Pt[][] {
  const fx = Math.sin(stop.rot), fz = Math.cos(stop.rot), rx = Math.cos(stop.rot), rz = -Math.sin(stop.rot);
  if (!plan) {
    return [-1, 1].map((s) => [[stop.x + rx * s * 4, stop.z + rz * s * 4], [stop.x + rx * s * 11, stop.z + rz * s * 11]]);
  }
  const pad = padBox(plan.site.pad);
  const safePoint = (x: number, z: number, allowZebra = false): boolean => {
    if (Math.abs(x) > plan.osm.half - 2 || Math.abs(z) > plan.osm.half - 2) return false;
    if (x > pad[0] - 0.5 && x < pad[2] + 0.5 && z > pad[1] - 0.5 && z < pad[3] + 0.5) return false;
    for (const b of plan.site.buildings) if (x > b.box[0] - 0.3 && x < b.box[2] + 0.3 && z > b.box[1] - 0.3 && z < b.box[3] + 0.3 && pointInRing(b.r, x, z)) return false;
    for (const b of plan.site.landmarks ?? []) if (x > b.box[0] - 0.3 && x < b.box[2] + 0.3 && z > b.box[1] - 0.3 && z < b.box[3] + 0.3 && pointInRing(b.r, x, z)) return false;
    if (!allowZebra) {
      for (const c of plan.site.carriage) if (pointLine(x, z, c.p) < c.w / 2 + 0.05) return false;
      for (const t of plan.site.tram) if (pointLine(x, z, t.p) < BED_W / 2 + 0.05) return false;
      if (onBikeLane(plan.bikeLanes, x, z, 0.15) >= 0) return false;
    }
    return true;
  };
  const segClear = (ax: number, az: number, bx: number, bz: number, allowZebra = false): boolean => {
    const l = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(l / 0.8));
    for (let s = 0; s <= k; s++) if (!safePoint(ax + (bx - ax) * s / k, az + (bz - az) * s / k, allowZebra)) return false;
    return true;
  };

  const out: Pt[][] = [];
  if (stop.kind === 'bus') {
    // Anchor onto nearest drawn sidewalk (plan.paths) within 6 m of shelter
    let bestPath: { p: Line; seg: number; t: number; qx: number; qz: number; d: number } | null = null;
    const anchorX = stop.x + fx * 0.25, anchorZ = stop.z + fz * 0.25;
    for (const q of plan.paths) {
      for (let i = 0; i + 3 < q.p.length; i += 2) {
        const hit = segDist(anchorX, anchorZ, q.p[i], q.p[i + 1], q.p[i + 2], q.p[i + 3]);
        if (hit.d < 6 && (!bestPath || hit.d < bestPath.d) && segClear(anchorX, anchorZ, hit.qx, hit.qz)) {
          bestPath = { p: q.p, seg: i / 2, t: hit.t, qx: hit.qx, qz: hit.qz, d: hit.d };
        }
      }
    }
    if (bestPath) {
      for (const dir of [-1, 1] as (1 | -1)[]) {
        const walk = lineWalkFrom(bestPath.p, bestPath.seg, bestPath.t, dir, 18, (x, z) => safePoint(x, z, false));
        if (walk.length >= 2 && Math.hypot(walk[walk.length - 1][0] - walk[0][0], walk[walk.length - 1][1] - walk[0][1]) >= 2.5) {
          out.push([[anchorX, anchorZ], ...walk]);
        }
      }
    }
    if (!out.length) {
      for (const side of [-1, 1] as (1 | -1)[]) {
        const pts: Pt[] = [[anchorX, anchorZ]];
        for (let d = 2; d <= 14; d += 2) {
          const px = anchorX + rx * side * d, pz = anchorZ + rz * side * d;
          if (!safePoint(px, pz, false)) break;
          pts.push([px, pz]);
        }
        if (pts.length >= 2) out.push(pts);
      }
    }
    return out.length ? out : [[[anchorX, anchorZ], [anchorX + rx * 2, anchorZ + rz * 2]]];
  }

  // Tram platform: stay on the raised platform out to an accessible end (±halfL - 0.8 m), then join a connected sidewalk or nearby zebra crossing if clear
  const halfL = (stop.len ?? 14) / 2 - 0.8;
  for (const side of [-1, 1] as (1 | -1)[]) {
    const endX = stop.x + rx * side * halfL, endZ = stop.z + rz * side * halfL;
    const pts: Pt[] = [[stop.x + rx * side * 2.5, stop.z + rz * side * 2.5], [endX, endZ]];
    const stepOffX = stop.x + rx * side * (halfL + 1.6), stepOffZ = stop.z + rz * side * (halfL + 1.6);
    if (safePoint(stepOffX, stepOffZ, false)) {
      let bestPath: { p: Line; seg: number; t: number; qx: number; qz: number; d: number } | null = null;
      for (const q of plan.paths) {
        for (let i = 0; i + 3 < q.p.length; i += 2) {
          const hit = segDist(stepOffX, stepOffZ, q.p[i], q.p[i + 1], q.p[i + 2], q.p[i + 3]);
          if (hit.d < 7 && (!bestPath || hit.d < bestPath.d) && segClear(stepOffX, stepOffZ, hit.qx, hit.qz)) {
            bestPath = { p: q.p, seg: i / 2, t: hit.t, qx: hit.qx, qz: hit.qz, d: hit.d };
          }
        }
      }
      if (bestPath) {
        const wPos = lineWalkFrom(bestPath.p, bestPath.seg, bestPath.t, 1, 14, (x, z) => safePoint(x, z, false));
        const wNeg = lineWalkFrom(bestPath.p, bestPath.seg, bestPath.t, -1, 14, (x, z) => safePoint(x, z, false));
        const best = wPos.length >= wNeg.length ? wPos : wNeg;
        if (best.length >= 2) { pts.push([stepOffX, stepOffZ], ...best); out.push(pts); continue; }
      }
      // Or look for a zebra crossing reachable from the platform end
      for (const c of plan.crossings) {
        const p0 = crossPoint(c, 0, 0, [0, 0]), p1 = crossPoint(c, c.lead0 + 2 * c.half + c.lead1, 0, [0, 0]);
        const d0 = Math.hypot(p0[0] - stepOffX, p0[1] - stepOffZ), d1 = Math.hypot(p1[0] - stepOffX, p1[1] - stepOffZ);
        const [a, b, d] = d0 <= d1 ? [p0, p1, d0] : [p1, p0, d1];
        if (d < 12 && segClear(stepOffX, stepOffZ, a[0], a[1], false) && safePoint(b[0], b[1], false)) {
          pts.push([stepOffX, stepOffZ], [a[0], a[1]], [b[0], b[1]]);
          break;
        }
      }
    }
    out.push(pts);
  }
  return out;
}
