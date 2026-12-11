// Pure pose math for Foreman Fero (S0006 55): two-bone arm pointing IK, hand ray alignment, torso/head/eye look-at,
// smooth face moods, blinking and lip sync. No Three.js or DOM imports so everything is unit-tested in Vitest.
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];   // [x, y, z, w]

export const ARM_UPPER = 0.27;
export const ARM_FORE = 0.245;
export const INDEX_OFFSET: V3 = [0, 0.09, 0.03];     // index.R origin in hand.R local space
export const INDEX_LEN = 0.072;                      // index.R mesh length along hand.R +Y
export const HAND_TO_TIP: V3 = [0, 0.162, 0.03];     // hand.R origin -> index.R tip in hand.R local space

/** Local quaternions for the curled fingers during pointing (copied from the Blender `point` clip). */
export const POINT_CURL = {
  fingers: [0, 0, 0.766, 0.6428] as Q4,
  index: [0, 0, 0, 1] as Q4,
  thumb: [0.1622, -0.3995, 0.3403, 0.8356] as Q4,
};

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const damp = (a: number, b: number, rate: number, dt: number): number => lerp(a, b, 1 - Math.exp(-rate * Math.max(0, dt)));

const len = (v: V3): number => Math.hypot(v[0], v[1], v[2]);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v: V3, fallback: V3 = [0, 1, 0]): V3 => {
  const l = len(v);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : fallback;
};

/** Depth in front of Fero where the 3D aim point sits along the camera ray: keeps across-chest reaches clear of his vest while keeping the pointing silhouette in clean profile. */
export function aimDepth(dx: number, dy: number): number {
  const d2 = Math.hypot(dx, dy);
  const base = Math.min(0.68, 0.34 + 0.12 * d2);
  return dx > 0 ? Math.max(base, Math.min(0.95, 0.42 + 0.14 * dx)) : base;
}

/** Smooth look-at split across body turn, chest, neck, head and eyes (radians / metres). */
export function lookSplit(dx: number, dy: number, dz: number) {
  const yaw = Math.atan2(dx, Math.max(0.4, dz));
  const pitch = Math.atan2(-dy, Math.max(0.4, Math.hypot(dx, dz)));
  return {
    bodyTurnOffset: clamp(yaw * 0.48, -0.42, 0.54),
    chestYaw: clamp(yaw * 0.24, -0.24, 0.28),
    chestPitch: clamp(pitch * 0.14, -0.10, 0.12),
    neckYaw: clamp(yaw * 0.14, -0.14, 0.14),
    neckPitch: clamp(pitch * 0.18, -0.14, 0.14),
    headYaw: clamp(yaw * 0.44, -0.45, 0.45),
    headPitch: clamp(pitch * 0.46, -0.30, 0.28),
    eyeShiftX: clamp(yaw * 0.012, -0.0055, 0.0055),
    eyeShiftY: clamp(-pitch * 0.012, -0.0045, 0.0045),
  };
}

export interface PointArmSolution {
  elbow: V3;
  wrist: V3;
  dirUpper: V3;
  dirFore: V3;
  dirHand: V3;
}

/**
 * Solves two-bone pointing IK for Fero's right arm in world space.
 * `adjustWrist`: optional callback (e.g. torso clearance) keeping wrist outside the body; `dirHand` is recomputed afterward so the ray still hits `aimPoint`.
 */
export function solvePointArm(
  shoulder: V3,
  aimPoint: V3,
  poleWorld: V3,
  reachFraction = 0.91,
  adjustWrist?: (w: V3) => V3,
): PointArmSolution {
  const l1 = ARM_UPPER, l2 = ARM_FORE;
  const maxReach = l1 + l2 - 0.002;
  const u = norm(sub(aimPoint, shoulder), [0, 0, 1]);
  const r = clamp(reachFraction * maxReach, 0.20, maxReach - 0.01);
  let wrist = add(shoulder, scale(u, r));
  if (adjustWrist) {
    wrist = adjustWrist(wrist);
    const dv0 = sub(wrist, shoulder);
    if (len(dv0) > maxReach) {
      const dz = clamp(dv0[2], -maxReach * 0.95, maxReach * 0.95);
      const rXY = Math.sqrt(Math.max(0, maxReach * maxReach - dz * dz));
      const lXY = Math.hypot(dv0[0], dv0[1]) || 1;
      wrist = [shoulder[0] + dv0[0] * rXY / lXY, shoulder[1] + dv0[1] * rXY / lXY, shoulder[2] + dz];
    }
  }

  const dv = sub(wrist, shoulder);
  const d = clamp(len(dv), 0.08, maxReach);
  const du = norm(dv, u);
  wrist = add(shoulder, scale(du, d));

  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  let pv = sub(poleWorld, scale(du, dot(poleWorld, du)));
  if (len(pv) < 1e-5) {
    pv = cross(du, [0, 1, 0]);
    if (len(pv) < 1e-5) pv = [0, 0, -1];
  }
  pv = norm(pv, [0, 0, -1]);

  const elbow = add(add(shoulder, scale(du, l1 * cosA)), scale(pv, l1 * sinA));
  const dirUpper = norm(sub(elbow, shoulder), du);
  const dirFore = norm(sub(wrist, elbow), du);
  const dirHand = norm(sub(aimPoint, wrist), u);
  return { elbow, wrist, dirUpper, dirFore, dirHand };
}

/** 2D angular error (degrees, 0..180) between the ray `origin -> tip` and `origin -> target` in page pixels. */
export function rayAngleDeg(origin: { x: number; y: number }, tip: { x: number; y: number }, target: { x: number; y: number }): number {
  const rx = tip.x - origin.x, ry = tip.y - origin.y;
  const tx = target.x - origin.x, ty = target.y - origin.y;
  const rl = Math.hypot(rx, ry), tl = Math.hypot(tx, ty);
  if (rl < 1e-6 || tl < 1e-6) return 180;
  const c = clamp((rx * tx + ry * ty) / (rl * tl), -1, 1);
  return Math.acos(c) * 180 / Math.PI;
}

// ── Face moods, natural blinking, and blip-driven lip sync ──
export type Mood = 'neutral' | 'happy' | 'proud' | 'thinking' | 'worried' | 'surprised' | 'stern' | 'focused' | 'calm';

export interface FacePose {
  browLZ: number; browRZ: number;
  browLTilt: number; browRTilt: number;
  eyeLScaleZ: number; eyeRScaleZ: number;
  eyeLScaleX: number; eyeRScaleX: number;
  mouthScaleZ: number; mouthScaleX: number;
  mouthOffsetX: number; mouthOffsetZ: number;
  mouthTilt: number;
}

export const MOODS: Record<Mood, FacePose> = {
  neutral:   { browLZ: 0.000, browRZ: 0.000, browLTilt:  0.00, browRTilt:  0.00, eyeLScaleZ: 1.00, eyeRScaleZ: 1.00, eyeLScaleX: 1.00, eyeRScaleX: 1.00, mouthScaleZ: 1.00, mouthScaleX: 1.00, mouthOffsetX: 0.000, mouthOffsetZ:  0.000, mouthTilt:  0.00 },
  happy:     { browLZ: 0.004, browRZ: 0.004, browLTilt:  0.07, browRTilt: -0.07, eyeLScaleZ: 1.05, eyeRScaleZ: 1.05, eyeLScaleX: 1.04, eyeRScaleX: 1.04, mouthScaleZ: 1.35, mouthScaleX: 1.10, mouthOffsetX: 0.000, mouthOffsetZ:  0.001, mouthTilt:  0.00 },
  proud:     { browLZ: 0.006, browRZ: 0.006, browLTilt:  0.10, browRTilt: -0.10, eyeLScaleZ: 0.78, eyeRScaleZ: 0.78, eyeLScaleX: 1.08, eyeRScaleX: 1.08, mouthScaleZ: 1.55, mouthScaleX: 1.15, mouthOffsetX: 0.000, mouthOffsetZ:  0.002, mouthTilt:  0.00 },
  thinking:  { browLZ: 0.006, browRZ: -0.003, browLTilt: 0.12, browRTilt:  0.10, eyeLScaleZ: 0.98, eyeRScaleZ: 0.78, eyeLScaleX: 1.00, eyeRScaleX: 1.04, mouthScaleZ: 0.55, mouthScaleX: 0.76, mouthOffsetX: 0.006, mouthOffsetZ: -0.003, mouthTilt:  0.12 },
  worried:   { browLZ: 0.004, browRZ: 0.004, browLTilt: -0.28, browRTilt:  0.28, eyeLScaleZ: 0.96, eyeRScaleZ: 0.96, eyeLScaleX: 0.94, eyeRScaleX: 0.94, mouthScaleZ: 0.45, mouthScaleX: 0.82, mouthOffsetX: 0.000, mouthOffsetZ: -0.005, mouthTilt: -0.10 },
  surprised: { browLZ: 0.009, browRZ: 0.009, browLTilt:  0.08, browRTilt: -0.08, eyeLScaleZ: 1.24, eyeRScaleZ: 1.24, eyeLScaleX: 1.14, eyeRScaleX: 1.14, mouthScaleZ: 2.35, mouthScaleX: 0.78, mouthOffsetX: 0.000, mouthOffsetZ: -0.002, mouthTilt:  0.00 },
  stern:     { browLZ: -0.005, browRZ: -0.005, browLTilt: 0.24, browRTilt: -0.24, eyeLScaleZ: 0.72, eyeRScaleZ: 0.72, eyeLScaleX: 1.06, eyeRScaleX: 1.06, mouthScaleZ: 0.45, mouthScaleX: 0.92, mouthOffsetX: 0.000, mouthOffsetZ: -0.004, mouthTilt:  0.00 },
  focused:   { browLZ: -0.002, browRZ: -0.002, browLTilt: 0.10, browRTilt: -0.10, eyeLScaleZ: 0.86, eyeRScaleZ: 0.86, eyeLScaleX: 1.03, eyeRScaleX: 1.03, mouthScaleZ: 0.72, mouthScaleX: 0.94, mouthOffsetX: 0.000, mouthOffsetZ: -0.002, mouthTilt:  0.00 },
  calm:      { browLZ: 0.001, browRZ: 0.001, browLTilt:  0.03, browRTilt: -0.03, eyeLScaleZ: 0.95, eyeRScaleZ: 0.95, eyeLScaleX: 1.02, eyeRScaleX: 1.02, mouthScaleZ: 1.08, mouthScaleX: 1.02, mouthOffsetX: 0.000, mouthOffsetZ:  0.000, mouthTilt:  0.00 },
};

export function cloneFacePose(p: FacePose): FacePose { return { ...p }; }

export function dampFace(cur: FacePose, target: FacePose, rate: number, dt: number): void {
  const k = 1 - Math.exp(-rate * Math.max(0, dt));
  cur.browLZ += (target.browLZ - cur.browLZ) * k;
  cur.browRZ += (target.browRZ - cur.browRZ) * k;
  cur.browLTilt += (target.browLTilt - cur.browLTilt) * k;
  cur.browRTilt += (target.browRTilt - cur.browRTilt) * k;
  cur.eyeLScaleZ += (target.eyeLScaleZ - cur.eyeLScaleZ) * k;
  cur.eyeRScaleZ += (target.eyeRScaleZ - cur.eyeRScaleZ) * k;
  cur.eyeLScaleX += (target.eyeLScaleX - cur.eyeLScaleX) * k;
  cur.eyeRScaleX += (target.eyeRScaleX - cur.eyeRScaleX) * k;
  cur.mouthScaleZ += (target.mouthScaleZ - cur.mouthScaleZ) * k;
  cur.mouthScaleX += (target.mouthScaleX - cur.mouthScaleX) * k;
  cur.mouthOffsetX += (target.mouthOffsetX - cur.mouthOffsetX) * k;
  cur.mouthOffsetZ += (target.mouthOffsetZ - cur.mouthOffsetZ) * k;
  cur.mouthTilt += (target.mouthTilt - cur.mouthTilt) * k;
}

export interface BlinkState { wait: number; t: number; dur: number; count: number }
export const createBlink = (): BlinkState => ({ wait: 2.8, t: -1, dur: 0.15, count: 0 });

/** Advances natural blinking by `dt` seconds and returns the current eye Z multiplier (1 = open, ~0.08 = shut). */
export function stepBlink(st: BlinkState, dt: number): number {
  const d = Math.max(0, dt);
  if (st.t >= 0) {
    st.t += d;
    if (st.t >= st.dur) {
      st.t = -1;
      st.count++;
      st.wait = 2.6 + ((st.count * 1.37) % 2.1);   // varied natural interval 2.6..4.7 s
      return 1;
    }
    const u = st.t / st.dur;
    const shut = u < 0.45 ? u / 0.45 : (1 - u) / 0.55;
    return lerp(1, 0.08, clamp(shut, 0, 1));
  }
  st.wait -= d;
  if (st.wait <= 0) { st.t = 0; }
  return 1;
}

export interface LipState { value: number; hold: number; peak: number }
export const createLip = (): LipState => ({ value: 0, hold: 0, peak: 0 });

/** Triggers a mouth opening pulse when a typewriter voice blip fires. */
export function triggerLipBlip(st: LipState, pitchFactor: number): void {
  st.peak = clamp(0.75 + (pitchFactor - 1) * 1.2, 0.55, 1.0);
  st.hold = 0.045;
}

/** Advances lip sync by `dt` seconds; opens towards `peak` while held, then closes smoothly back to 0. */
export function stepLip(st: LipState, dt: number): number {
  const d = Math.max(0, dt);
  if (st.hold > 0) {
    st.hold = Math.max(0, st.hold - d);
    st.value = damp(st.value, st.peak, 36, d);
  } else {
    st.value = damp(st.value, 0, 22, d);
  }
  return st.value;
}

