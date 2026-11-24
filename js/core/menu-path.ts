// Camera paths behind the main menu (S0005 01). Origin = the plot's site, x east, z south, metres.
// Pure maths (no Three.js), so a path is the same every time and can be tested.
import type { Pose, V3 } from './intro-path.js';

export type MenuPathKind = 'arc' | 'dolly';
// A shot is a hand-made camera path in the frame of its plot (origin = the plot site, x east, z south, y up, metres).
// arc: round `c` at radius r[0]..r[1], bearing a0 turning by `sweep`, height h[0]..h[1], looking at `look`.
// dolly: the camera moves p[0]..p[1] while the look-at point moves l[0]..l[1].
export type Shot =
  | { k: 'arc'; name: string; c: [number, number]; a0: number; sweep: number; r: [number, number]; h: [number, number]; look: V3 }
  | { k: 'dolly'; name: string; p: [V3, V3]; l: [V3, V3] };
// The order the plots take turns behind the menu, and how long each one plays before the fade to the next.
export const MENU_ORDER = ['cathedral', 'kulturpark', 'hlavna-south', 'juzna', 'terasa'];
export const MENU_PATH_SECONDS = 24;

const smooth = (u: number): number => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const lerp3 = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

import { MENU_SHOTS } from './menu-shots.js';
export const menuShots = (plotId: string): Shot[] => MENU_SHOTS[plotId] ?? MENU_SHOTS.cathedral;
/** The shot a plot plays on its n-th showing: the plot's three shots rotate, so a repeat looks different. */
export const menuShot = (plotId: string, showing: number): Shot => { const l = menuShots(plotId); return l[showing % l.length]; };

// `t` seconds into a shot of `dur` seconds.
export function menuPose(shot: Shot, t: number, dur: number): Pose {
  const u = Math.min(1, Math.max(0, t / dur)), s = smooth(u);
  if (shot.k === 'arc') {
    const a = shot.a0 + shot.sweep * u, r = lerp(shot.r[0], shot.r[1], s);
    return { p: [shot.c[0] + Math.cos(a) * r, lerp(shot.h[0], shot.h[1], s), shot.c[1] + Math.sin(a) * r], l: shot.look };
  }
  return { p: lerp3(shot.p[0], shot.p[1], s), l: lerp3(shot.l[0], shot.l[1], s) };
}

// On a wide screen the menu panel covers the left third: the subject is moved right of centre by shifting the look-at point (and the camera with it, so perspective stays) to the left.
export function frameRight(pose: Pose, aspect: number): Pose {
  if (aspect < 1.1) return pose;
  const [px, py, pz] = pose.p, [lx, ly, lz] = pose.l, dx = lx - px, dz = lz - pz, d = Math.hypot(dx, dz) || 1;
  const k = d * 0.2 * Math.min(1, aspect - 1);      // grows with the aspect ratio up to 20 % of the distance
  const rx = -dz / d, rz = dx / d;                   // screen-right on the ground plane (y up, looking along +d)
  return { p: [px - rx * k, py, pz - rz * k], l: [lx - rx * k, ly, lz - rz * k] };
}
