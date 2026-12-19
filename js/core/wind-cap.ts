// S0011 01: the wind never leans the hook out of reach of the perfect window.
// The hook swings as a pendulum (amplitude Ax in x, zA in z, none in z below floor 15) around a centre that the wind leans downwind.
// The player can only time the swing, so on each axis the lean must stay inside what the swing (and the window) can still reach:
//   x: a fraction of the swing amplitude (the hook still crosses the tower at most `reach.x` of the way out, so it passes at good speed),
//   z: a fraction of the perfect window plus half the z swing (below floor 15 there is no z swing, so only the window itself is left).
// The cap is computed from the swing model and the difficulty, not tuned per plot; the steady wind and its gusts are untouched (HUD, sway),
// only the lean is softly saturated: identical below `knee` of the reach, a smooth bend up to the reach.
import { CFG } from '../config.js';
import type { Difficulty, Vec2 } from '../types.js';

export const WIND_REACH = { x: 0.6, window: 0.6, zSwing: 0.5, knee: 0.6 };

/** Hook swing amplitudes in metres (x, z) at floor n; the same numbers as the pendulum in js/physics.ts. */
export function swingAmps(n: number, diff: Pick<Difficulty, 'swingAmp'>): { x: number; z: number } {
  const k = Math.min(1, n / 60);
  return {
    x: CFG.W * (0.55 + 0.95 * k) * diff.swingAmp,
    z: n >= 15 ? CFG.W * (0.15 + 0.35 * Math.min(1, (n - 15) / 40)) * diff.swingAmp : 0,
  };
}

/** The farthest the wind may lean the hook centre on each axis (metres) at floor n, so a perfect landing stays reachable. */
export function leanReach(n: number, diff: Pick<Difficulty, 'swingAmp' | 'perfect'>): Vec2 {
  const a = swingAmps(n, diff);
  return { x: WIND_REACH.x * a.x, z: WIND_REACH.window * diff.perfect * CFG.W + WIND_REACH.zSwing * a.z };
}

/** Smooth saturation: v below knee*cap, then a tanh bend that never exceeds cap. */
export function softCap(v: number, cap: number): number {
  const a = Math.abs(v), k = WIND_REACH.knee * cap;
  if (a <= k) return v;
  return Math.sign(v) * (k + (cap - k) * Math.tanh((a - k) / (cap - k)));
}

/** A raw lean (metres) brought inside the reach of floor n. */
export function capLean(lean: Vec2, n: number, diff: Pick<Difficulty, 'swingAmp' | 'perfect'>): Vec2 {
  const r = leanReach(n, diff);
  return { x: softCap(lean.x, r.x), z: softCap(lean.z, r.z) };
}
