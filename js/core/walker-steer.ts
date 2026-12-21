/*
 * File:    js/core/walker-steer.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Pedestrian steering: right-hand rule, overtaking, personal space.
 */
// Pure pedestrian steering AI: right-hand lane discipline, smooth lateral sidestepping/overtaking,
// gentle personal-space separation, and a zero-deadlock forward speed floor.

export interface SteerNeighbor {
  x: number;
  z: number;
  /** World velocity (m/s). Zero or omitted for static people (standing/seated folk). */
  vx?: number;
  vz?: number;
  /** True for static people (standing or seated folk). */
  isStatic?: boolean;
}

export interface SteerParams {
  /** Current world position before this step (m). */
  x: number;
  z: number;
  /** Unit forward direction of travel (hx, hz). */
  hx: number;
  hz: number;
  /** Preferred lane offset to the walker's right of the route centerline (m). Positive = right side. */
  baseLane: number;
  /** Current lateral offset relative to baseLane (m, positive = further right). */
  lat: number;
  /** Max |lat| relative to baseLane (m). */
  maxLat?: number;
  /** Max |baseLane + lat| from the route centerline (m). */
  maxTotal?: number;
  /** Nominal forward speed (m/s). */
  speed: number;
  /** Time step (s). */
  dt: number;
  /** Nearby visible non-crossing walkers and static folk. */
  neighbors: readonly SteerNeighbor[];
  /** Optional obstacle check (basins, site outline). Returns true if (x, z) is forbidden. */
  blocked?: (x: number, z: number) => boolean;
  /** Route centerline point at the walker's current progress (used to probe candidate lateral offsets). */
  baseX?: number;
  baseZ?: number;
}

export interface SteerResult {
  /** Updated lateral offset relative to baseLane (m). */
  lat: number;
  /** Forward speed multiplier in [0.35, 1.0] (never 0). */
  speedK: number;
  /** Desired target lateral offset relative to baseLane this step (m). */
  targetLat: number;
  /** Actual lateral velocity this step (m/s, positive = right). */
  latVel: number;
  /** Actual forward velocity this step (m/s). */
  fwdVel: number;
}

/** Right-hand lane preference from route centerline (m). */
export const LANE_OFFSET = 0.36;
/** Per-walker deterministic jitter around LANE_OFFSET (m). */
export const LANE_JITTER = 0.12;
/** Preferred radial offset on circular plaza paths (m). */
export const PLAZA_LANE_OFFSET = 0.45;
/** Maximum human sidestep speed when avoiding someone (m/s). */
export const SIDESTEP_RATE = 1.4;
/** Gentle return speed back to the preferred lane when clear (m/s). */
export const RETURN_RATE = 0.85;
/** Hard floor on speed multiplier for moving-walker encounters (never 0). */
export const MIN_WALKER_SPEED_K = 0.48;
/** Hard floor on speed multiplier when briefly stepping around a static person (never 0). */
export const MIN_STATIC_SPEED_K = 0.35;

const LOOK_FWD_MAX = 2.6;
const LOOK_FWD_MIN = -0.15;
const LOOK_LAT = 0.95;
const CLEAR_ONCOMING = 0.84;
const CLEAR_OVERTAKE = 0.80;
const PERSONAL_SPACE = 0.55;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Deterministic per-walker lateral jitter in [-LANE_JITTER, +LANE_JITTER] m. */
export function laneJitter(id: number): number {
  const frac = ((id * 0.61803398875) % 1 + 1) % 1;
  return (frac - 0.5) * 2 * LANE_JITTER;
}

/**
 * Convert a walker's lateral offset when reversing direction along a route or plaza circle
 * so the walker stays at the same physical world point and smoothly crosses to its new right-hand lane.
 */
export function flipLaneLat(baseLane: number, lat: number, maxLat = 0.85, maxTotal = 1.05): number {
  const lo = Math.max(-maxLat, -maxTotal - baseLane);
  const hi = Math.min(maxLat, maxTotal - baseLane);
  // Keep physical route offset identical: -(baseLane + newLat) === baseLane + oldLat
  return clamp(-(2 * baseLane + lat), Math.min(lo, -maxTotal - baseLane), hi);
}

interface Threat {
  fwd: number;
  latDiff: number;
  oncoming: boolean;
  isStatic: boolean;
  nvSpeed: number;
  dist: number;
  clear: number;
  wFwd: number;
}

/**
 * Compute smooth lateral steering and a non-zero speed factor for a pedestrian.
 * Uses right-hand lane passing for oncoming walkers, clear-side overtaking for slower/static people,
 * multi-threat scoring to prevent narrow-corridor deadlocks, and gentle personal-space separation.
 */
export function steerWalker(p: SteerParams): SteerResult {
  const maxLat = p.maxLat ?? 0.85;
  const maxTotal = p.maxTotal ?? 1.05;
  const lo = Math.min(0, Math.max(-maxLat, -maxTotal - p.baseLane));
  const hi = Math.max(0, Math.min(maxLat, maxTotal - p.baseLane));
  const dt = Math.max(0, p.dt);
  const rx = -p.hz;
  const rz = p.hx;
  const bx = p.baseX ?? p.x - rx * (p.baseLane + p.lat);
  const bz = p.baseZ ?? p.z - rz * (p.baseLane + p.lat);

  const threats: Threat[] = [];
  let speedK = 1;
  let repulseLat = 0;

  for (let i = 0; i < p.neighbors.length; i++) {
    const o = p.neighbors[i];
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const fwd = dx * p.hx + dz * p.hz;
    const latDiff = dx * rx + dz * rz;
    const dist = Math.hypot(dx, dz);

    // Gentle personal-space repulsion if ever within 0.55 m (prevents clipping without freezing).
    if (dist < PERSONAL_SPACE) {
      const nvx = o.vx ?? 0;
      const nvz = o.vz ?? 0;
      const oncomingClose = !o.isStatic && (nvx * p.hx + nvz * p.hz) < -0.15;
      // Tie-break at exact zero: oncoming walkers both push right (opposite world dirs).
      const awaySign = Math.abs(latDiff) > 0.02 ? (latDiff > 0 ? -1 : 1) : (oncomingClose ? 1 : (fwd < 0 ? 1 : -1));
      const overlap = PERSONAL_SPACE - dist;
      repulseLat += awaySign * overlap;
    }

    if (fwd <= LOOK_FWD_MIN || fwd >= LOOK_FWD_MAX || Math.abs(latDiff) >= LOOK_LAT) continue;

    const nvx = o.vx ?? 0;
    const nvz = o.vz ?? 0;
    const nvSpeed = Math.hypot(nvx, nvz);
    const dot = nvx * p.hx + nvz * p.hz;
    const isStatic = Boolean(o.isStatic) || nvSpeed < 0.08;
    const oncoming = !isStatic && dot < -0.2 * nvSpeed;

    // Ignore a faster same-direction walker already pulling away ahead.
    if (!isStatic && !oncoming && dot > 0.2 * nvSpeed && nvSpeed > p.speed * 1.05 && fwd > 0.75) continue;

    const clear = oncoming ? CLEAR_ONCOMING : CLEAR_OVERTAKE;
    const wFwd = fwd <= 1.2 ? 1 : (LOOK_FWD_MAX - fwd) / (LOOK_FWD_MAX - 1.2);
    threats.push({ fwd, latDiff, oncoming, isStatic, nvSpeed, dist, clear, wFwd });

    // Modulate speed only when still overlapping laterally ahead; never reach 0.
    if (fwd > 0 && fwd < 1.4 && Math.abs(latDiff) < 0.72) {
      const minK = isStatic ? MIN_STATIC_SPEED_K : MIN_WALKER_SPEED_K;
      // Allow slightly more caution dead-ahead of a static obstacle while stepping aside.
      const staticBias = isStatic && Math.abs(latDiff) < 0.5 && fwd < 1.0 ? 0 : 1;
      const effMin = staticBias ? Math.max(minK, MIN_WALKER_SPEED_K) : minK;
      const k = fwd <= 0.65 ? effMin : effMin + (1 - effMin) * ((fwd - 0.65) / 0.75);
      if (k < speedK) speedK = k;
    }
  }

  let targetLat = 0;
  let preferredSide = 0;

  if (threats.length > 0) {
    // Pick the most urgent overlapping threat to propose primary & alternate sidestep candidates.
    let best: Threat | null = null;
    let bestScore = -1;
    for (let i = 0; i < threats.length; i++) {
      const t = threats[i];
      if (Math.abs(t.latDiff) >= t.clear) continue;
      const urgency = t.wFwd * (t.clear - Math.abs(t.latDiff)) * (t.oncoming ? 1.35 : 1.0);
      if (urgency > bestScore) { bestScore = urgency; best = t; }
    }

    if (best) {
      // Oncoming: positive right-hand passing rule, unless already clearly offset on the right.
      // Same-direction or static: overtake on the clearer side (default left when centered).
      preferredSide = best.oncoming ? (best.latDiff > 0.35 ? -1 : 1) : (best.latDiff >= 0 ? -1 : 1);
      const needPref = Math.max(0, best.clear - preferredSide * best.latDiff);
      const candPref = clamp(p.lat + preferredSide * needPref, lo, hi);
      const needAlt = Math.max(0, best.clear + preferredSide * best.latDiff);
      const candAlt = clamp(p.lat - preferredSide * needAlt, lo, hi);
      const candHold = clamp(p.lat, lo, hi);
      const candLane = clamp(0, lo, hi);

      const candidates = [candPref, candAlt, candHold, candLane];
      let chosen = candHold;
      let chosenCost = Infinity;

      const isCandBlocked = (c: number): boolean => {
        if (!p.blocked) return false;
        const off = p.baseLane + c;
        const cx = bx + rx * off;
        const cz = bz + rz * off;
        // Check both current arc position and slightly ahead so walkers don't commit into a wall/basin.
        return p.blocked(cx, cz) || p.blocked(cx + p.hx * 0.55, cz + p.hz * 0.55);
      };

      for (let ci = 0; ci < candidates.length; ci++) {
        const c = candidates[ci];
        let cost = isCandBlocked(c) ? 1000 : 0;
        const shift = c - p.lat;

        for (let ti = 0; ti < threats.length; ti++) {
          const t = threats[ti];
          const newLatDist = Math.abs(t.latDiff - shift);
          if (newLatDist < t.clear) {
            const gap = t.clear - newLatDist;
            cost += t.wFwd * gap * gap * (t.oncoming ? 4.5 : 2.2);
          }
        }

        // Prefer returning gently to the lane, avoid unnecessary zig-zags, and favor the rule-preferred side on ties.
        cost += 0.04 * c * c + 0.02 * Math.abs(shift);
        if (preferredSide !== 0 && shift * preferredSide < -0.01) cost += 0.05;

        if (cost < chosenCost) { chosenCost = cost; chosen = c; }
      }

      targetLat = chosen;
    } else {
      // No threat overlaps our current track, so hold lateral clearance until clear instead of snapping back early.
      targetLat = clamp(p.lat, lo, hi);
    }
  }

  // Smoothly ramp lat toward targetLat (faster when dodging, slower when returning to lane).
  const isReturning = threats.length === 0 && Math.abs(targetLat) < Math.abs(p.lat);
  const rate = isReturning ? RETURN_RATE : SIDESTEP_RATE;
  const maxStep = rate * dt;
  let nextLat = p.lat + clamp(targetLat - p.lat, -maxStep, maxStep);

  // Apply gentle personal-space separation if still dangerously close, respecting lane bounds and obstacles.
  if (Math.abs(repulseLat) > 1e-4) {
    const pushStep = clamp(repulseLat, -SIDESTEP_RATE * dt * 1.25, SIDESTEP_RATE * dt * 1.25);
    const pushed = clamp(nextLat + pushStep, lo, hi);
    const off = p.baseLane + pushed;
    if (!p.blocked || !p.blocked(bx + rx * off, bz + rz * off)) nextLat = pushed;
  }

  // Allow out-of-range lat (e.g. just after flipping direction at a route end) to decay smoothly back into [lo, hi].
  if (p.lat < lo) nextLat = Math.max(p.lat, Math.min(nextLat, lo));
  else if (p.lat > hi) nextLat = Math.min(p.lat, Math.max(nextLat, hi));
  else nextLat = clamp(nextLat, lo, hi);

  const latVel = dt > 1e-6 ? (nextLat - p.lat) / dt : 0;
  const fwdVel = p.speed * speedK;
  return { lat: nextLat, speedK, targetLat, latVel, fwdVel };
}
