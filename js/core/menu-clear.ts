// How close a menu camera may come to the buildings of a plot (S0005 01). Boxes of the extract's footprints, the landmark hulls and the crane.
// Pure data maths, so the same check runs in a unit test over every shot and at run time as a safety lift.
import type { V3 } from './intro-path.js';

export interface Box { x0: number; x1: number; z0: number; z1: number; h: number }
export const MIN_CLEAR = 25;   // metres, 3D distance from the camera to any box (the box top is the roof or the spire)
interface Bd { p: number[]; h?: number; lv?: number }
const LM_HEIGHTS = [62, 30, 30, 30, 6, 14, 28, 6, 33, 21, 27, 4, 4, 26, 23, 8, 8, 5, 2, 9, 15, 24, 48, 21, 12, 47, 4, 21, 5, 21, 11, 37, 37, 17, 1, 51, 51, 32, 32, 6, 4, 41];   // st-elisabeth, st-urban, st-michael-chapel, state-theatre, fountain, immaculata, magistrat (+ its square), trade-center, police, galeria (+ plaza, lot, pylon), Kulturpark Charlie, Delta, November, Uniform, court, hall, litpark, Aupark (+ tower, canopy), casino hotel (+ tower, canopy), Dargov (+ arcade), Urban mall, Osloboditelov, DUETT I, II, leasing building (+ its open view), then the rings js/landmarks/sturova.ts adds: BCK twice, court, arena (+ annex, entrance roof), BCK III (order of KOSICE_LANDMARKS)

const ringBox = (p: number[], h: number): Box => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  return { x0, x1, z0, z1, h };
};
// Roof height as the near ring builds it, rounded up: tagged height, or 3.2 m per level, never under 10 m; plus 3 m for a pitched roof.
export const roofHeight = (b: Bd): number => Math.max(b.h ?? 0, (b.lv ?? 0) * 3.2, 10) + 3;
export function plotBoxes(buildings: Bd[], landmarkRings: number[][], reach = 360): Box[] {
  const out: Box[] = [];
  for (const b of buildings) { const bx = ringBox(b.p, roofHeight(b)); if (bx.x1 > -reach && bx.x0 < reach && bx.z1 > -reach && bx.z0 < reach) out.push(bx); }
  landmarkRings.forEach((r, i) => out.push(ringBox(r, LM_HEIGHTS[i] ?? 30)));
  out.push({ x0: -5, x1: 5, z0: -5, z1: 5, h: 50 });   // the crane over the plot
  return out;
}
/** Smallest 3D distance from p to any box (0 inside). */
export function clearance(p: V3, boxes: Box[]): number {
  let best = Infinity;
  for (const b of boxes) {
    const dx = Math.max(b.x0 - p[0], 0, p[0] - b.x1), dz = Math.max(b.z0 - p[2], 0, p[2] - b.z1), dy = Math.max(p[1] - b.h, 0) - (p[1] < 0 ? p[1] : 0);
    const d = Math.hypot(dx, dy, dz); if (d < best) best = d;
  }
  return best;
}
/** Raises p until it keeps MIN_CLEAR from every box (a safety net: the hand-made paths are checked by a test and should never need it). */
export function lifted(p: V3, boxes: Box[]): V3 {
  let y = p[1];
  for (let i = 0; i < 60 && clearance([p[0], y, p[2]], boxes) < MIN_CLEAR; i++) y += 2;
  return [p[0], y, p[2]];
}
