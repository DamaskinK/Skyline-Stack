// Which winter tree takes the place of a green tree (S0006 53, S0027). Pure and deterministic: positions and the plot's own floor-0 camera decide.
// Plain snowy firs are the most, bare trees second, decorated (festive) firs few: two or three in the play view, placed where the camera sees them,
// and a handful elsewhere for the flights. No two decorated trees stand side by side.
import { CFG, WINTER_TREES, camOffset } from '../config.js';
import { MAST } from './menu-crane.js';

export const WINTER_BARE = ['bare_0', 'bare_1', 'bare_2'] as const;
export const WINTER_SPRUCE = ['spruce_0', 'spruce_1'] as const;
export const WINTER_FESTIVE = 'festive_0';
export type WinterName = (typeof WINTER_BARE)[number] | (typeof WINTER_SPRUCE)[number] | typeof WINTER_FESTIVE;

/** A house that can stand in the way: its footprint ring [x0, z0, x1, z1, ...] and roof height. */
export interface ViewWall { p: number[]; h: number }
/** The play camera of a plot: its `camYaw` and `camScale`, and the houses round the site. */
export interface PlotView { yaw?: number; scale?: number; walls?: ViewWall[] }

const hash = (x: number, z: number): number => { const v = Math.sin(x * 7.31 + z * 3.77 + 1.3) * 43758.5453; return v - Math.floor(v); };

function plain(x: number, z: number): WinterName {
  if (hash(z + 11.7, x - 5.3) < WINTER_TREES.bareShare) return WINTER_BARE[Math.floor(hash(x * 2.9, z * 0.7) * WINTER_BARE.length) % WINTER_BARE.length];
  return WINTER_SPRUCE[Math.floor(hash(x * 1.7, z * 2.3) * WINTER_SPRUCE.length) % WINTER_SPRUCE.length];
}

// the crane mast beside the tower hides what is behind it (3 m square lattice, as tall as the sky)
const M = 1.6, CRANE: ViewWall = { p: [MAST.x - M, MAST.z - M, MAST.x + M, MAST.z - M, MAST.x + M, MAST.z + M, MAST.x - M, MAST.z + M], h: 1000 };

/** Does the segment from `a` to `b` go through the house (a prism on its footprint)? */
function crosses(a: number[], b: number[], { p, h }: ViewWall): boolean {
  const dx = b[0] - a[0], dz = b[2] - a[2], n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = p[2 * j] - p[2 * i], ez = p[2 * j + 1] - p[2 * i + 1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = p[2 * i] - a[0], wz = p[2 * i + 1] - a[2], t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && a[1] + (b[1] - a[1]) * t < h) return true;
  }
  return false;
}

/** The floor-0 game camera of a plot (mode 0, 16:9, as js/main.ts places it): its eye, whether a tree at (x, z) is in the frame, and whether its crown is seen. */
export function winterView({ yaw = 0, scale = 1, walls = [] }: PlotView = {}): { eye: [number, number, number]; inFrame(x: number, z: number): boolean; seen(x: number, z: number): boolean } {
  const [ox, oy, oz] = camOffset(0, yaw, scale), y = CFG.FOUND_H + 4.5 + oy, look = CFG.FOUND_H + 9, eye: [number, number, number] = [ox, y, oz];
  const l = Math.hypot(ox, y - look, oz), h = Math.hypot(ox, oz), tan = Math.tan(27 * Math.PI / 180);
  const f = [-ox / l, (look - y) / l, -oz / l], r = [oz / h, 0, -ox / h];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  // where a point lands on screen: -1..1 both ways inside the frame, or null behind the camera
  const screen = (x: number, py: number, z: number): [number, number] | null => {
    const d = [x - ox, py - y, z - oz], dot = (a: number[]): number => d[0] * a[0] + d[1] * a[1] + d[2] * a[2], w = dot(f);
    return w > 0.1 ? [dot(r) / (w * tan * 16 / 9), dot(u) / (w * tan)] : null;
  };
  const within = (x: number, py: number, z: number, m: number): boolean => { const p = screen(x, py, z); return !!p && Math.abs(p[0]) < m && Math.abs(p[1]) < m; };
  const inFrame = (x: number, z: number): boolean => Math.hypot(x - ox, z - oz) < WINTER_TREES.reach && [1, 4, 7].some((py) => within(x, py, z, 1.05));
  const seen = (x: number, z: number): boolean => Math.hypot(x - ox, z - oz) < WINTER_TREES.near && within(x, 4, z, 0.85) && ![CRANE, ...walls].some((w) => crosses(eye, [x, 5, z], w));
  return { eye, inFrame, seen };
}

/** The winter variant of every tree of one set, `spots` in the plot frame (origin = tower site). */
export function winterPick(spots: readonly (readonly [number, number, ...unknown[]])[], view: PlotView = {}): WinterName[] {
  const out = spots.map(([x, z]) => plain(x, z)), v = winterView(view), chosen: number[] = [];
  const apart = (i: number, gap: number): boolean => chosen.every((j) => Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]) >= gap);
  const take = (list: number[], max: number, gap: number): void => { for (const i of list) if (chosen.length < max && !chosen.includes(i) && apart(i, gap)) chosen.push(i); };
  // in the play view: the trees nearest to the tower that the camera sees; closer together only when there is no other way to show two
  const near = spots.map((_, i) => i).filter((i) => v.seen(spots[i][0], spots[i][1])).sort((a, b) => Math.hypot(spots[a][0], spots[a][1]) - Math.hypot(spots[b][0], spots[b][1]) || a - b);
  take(near, WINTER_TREES.inView, WINTER_TREES.gap);
  if (chosen.length < 2) take(near, 2, WINTER_TREES.gap / 2);
  if (chosen.length < 2 && view.walls?.length) {   // houses in the way of all of them: take what shows between and over the roofs
    const open = winterView({ ...view, walls: [] });
    take(spots.map((_, i) => i).filter((i) => open.seen(spots[i][0], spots[i][1])).sort((a, b) => Math.hypot(spots[a][0], spots[a][1]) - Math.hypot(spots[b][0], spots[b][1]) || a - b), 2, WINTER_TREES.gap / 2);
  }
  // out of the play view: a few, for the flights
  take(spots.map((_, i) => i).filter((i) => !v.inFrame(spots[i][0], spots[i][1]) && hash(spots[i][0] * 0.61 - 3.1, spots[i][1] * 1.37) < WINTER_TREES.farShare), Infinity, WINTER_TREES.gap);
  for (const i of chosen) out[i] = WINTER_FESTIVE;
  return out;
}
/** True when the far, simpler mesh is used: far from the site, or on Low. */
export const winterUsesLod = (x: number, z: number, low: boolean): boolean => low || Math.hypot(x, z) > WINTER_TREES.lodDist;
/** Hysteresis: winter trees only show when Christmas mode is on; there the swap turns on above `on` and off below `off`, in between it stays as it was. */
export const winterShown = (snow: number, was: boolean, xmas = false): boolean => xmas && (was ? snow > WINTER_TREES.off : snow > WINTER_TREES.on);
