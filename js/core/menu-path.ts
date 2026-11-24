// Camera paths behind the main menu (S0005 01). Origin = the plot's site, x east, z south, metres.
// Pure maths (no Three.js), so a path is the same every time and can be tested.
import type { Pose, V3 } from './intro-path.js';

export type MenuPathKind = 'orbit' | 'glide' | 'high';
export const MENU_PATH_KINDS: MenuPathKind[] = ['orbit', 'glide', 'high'];
// The order the plots take turns behind the menu, and how long each one plays before the fade to the next.
export const MENU_ORDER = ['cathedral', 'kulturpark', 'hlavna-south', 'juzna', 'terasa'];
export const MENU_PATH_SECONDS = 24;

const smooth = (u: number): number => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

// Which path a location plays on its n-th showing: the three kinds rotate, shifted per plot, so a repeat looks different.
export const menuPathKind = (plotIndex: number, showing: number): MenuPathKind => MENU_PATH_KINDS[(plotIndex + showing) % MENU_PATH_KINDS.length];
// Start bearing (radians) of a path, different for every plot and showing.
export const menuPathBearing = (plotIndex: number, showing: number): number => 0.6 + plotIndex * 1.9 + showing * 1.1;

// `t` seconds into a path of `dur` seconds; `bearing` turns the whole path round the origin.
export function menuPose(kind: MenuPathKind, t: number, dur: number, bearing: number): Pose {
  const u = Math.min(1, Math.max(0, t / dur)), s = smooth(u);
  let p: V3, l: V3;
  if (kind === 'orbit') {          // slow orbit at roof height, rising a little
    const a = bearing + lerp(0, 1.5, u), r = lerp(58, 48, s), h = lerp(22, 30, s);
    p = [Math.cos(a) * r, h, Math.sin(a) * r]; l = [0, 14, 0];
  } else if (kind === 'glide') {   // a straight glide past the plot above the roofs, looking ahead and slightly in
    const dx = Math.cos(bearing), dz = Math.sin(bearing), nx = -dz, nz = dx, along = lerp(-95, 70, u), side = 34, h = lerp(17, 21, s);
    p = [dx * along + nx * side, h, dz * along + nz * side];
    l = [dx * (along + 55) + nx * 4, 13, dz * (along + 55) + nz * 4];
  } else {                         // a high pass: the whole district below, the landmarks along the horizon
    const a = bearing + lerp(0, 0.9, u), r = lerp(135, 95, s), h = lerp(78, 58, s);
    p = [Math.cos(a) * r, h, Math.sin(a) * r]; l = [0, 8, 0];
  }
  return { p, l };
}

// On a wide screen the menu panel covers the left third: the subject is moved right of centre by shifting the look-at point (and the camera with it, so perspective stays) to the left.
export function frameRight(pose: Pose, aspect: number): Pose {
  if (aspect < 1.1) return pose;
  const [px, py, pz] = pose.p, [lx, ly, lz] = pose.l, dx = lx - px, dz = lz - pz, d = Math.hypot(dx, dz) || 1;
  const k = d * 0.2 * Math.min(1, aspect - 1);      // grows with the aspect ratio up to 20 % of the distance
  const rx = -dz / d, rz = dx / d;                   // screen-right on the ground plane (y up, looking along +d)
  return { p: [px - rx * k, py, pz - rz * k], l: [lx - rx * k, ly, lz - rz * k] };
}
