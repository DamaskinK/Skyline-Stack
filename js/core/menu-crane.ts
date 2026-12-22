// Where the crane stands behind the main menu (S0021). In play it climbs with the tower; in the menu it used to idle at a fixed height, so its jib, cable and hook passed
// through any tower of the player that is taller. Pure rules, no scene: js/main.ts poses the crane from them.
import { CFG } from '../config.js';

/** Bounds of the tower standing on the plot, crown included, in the frame of the plot (metres). */
export interface TowerBox { x0: number; x1: number; z0: number; z1: number; y1: number }
/** The crane's own frame: the point its trolley stands over, and its climb height `y` (the jib is `JIB_OVER` above it). */
export interface CranePose { cx: number; cz: number; y: number }

export const IDLE_Y = CFG.FOUND_H + CFG.H * 10;                         // over an empty plot or a low tower
export const IDLE_SWING = 2, IDLE_HOOK = 6;                             // the idle hook: metres it swings to either side, metres it hangs above `y`
export const MENU_GAP = 2;                                              // metres kept free between the tower and every part of the crane
const KEEP = MENU_GAP + 0.5;                                            // what the rule aims for
const JIB_OVER = CFG.dropGap + CFG.H + CFG.ropeLen;
export const MAST = { x: -14, z: -3, half: 2.8 };                              // the mast from the trolley point (js/entities.ts), half width with its platform and cab
const HOOK = { half: 0.8, below: 2, above: 1 };                         // the hook block round its own origin
const JIB_BELOW = 1.6;                                                  // trolley and sheaves under the jib

/** S0032 03: where the hook waits after a run: as high as ever over the crane's climb height `y`, but its block clear of a crown that reaches `crownTop`. */
export const hookRestY = (y: number, crownTop: number): number => Math.max(y + IDLE_HOOK, crownTop + HOOK.below);

/** The menu crane for the tower on the plot: high enough to hang its hook over the top, its foot moved away only from a tower that leans at the mast. */
export function menuCrane(t: TowerBox | null): CranePose {
  if (!t) return { cx: 0, cz: 0, y: IDLE_Y };
  return {
    cx: Math.min(0, t.x0 - KEEP - MAST.half - MAST.x), cz: 0,
    y: Math.max(IDLE_Y, t.y1 + KEEP + HOOK.below - IDLE_HOOK),
  };
}

/** The smallest gap (m) between the tower and the mast, the jib, the cable and the hook over the whole idle swing; negative when something is inside the tower. */
export function craneGap(p: CranePose, t: TowerBox): number {
  const jib = p.y + JIB_OVER, hook = p.y + IDLE_HOOK, mx = p.cx + MAST.x, mz = p.cz + MAST.z;
  const apart = (x0: number, x1: number, z0: number, z1: number, y0: number): number => Math.max(x0 - t.x1, t.x0 - x1, z0 - t.z1, t.z0 - z1, y0 - t.y1);
  return Math.min(
    apart(mx - MAST.half, mx + MAST.half, mz - MAST.half, mz + MAST.half, 0),                                                                          // mast, from the ground up
    jib - JIB_BELOW - t.y1,                                                                                                                             // jib and counter-jib reach over the whole plot
    apart(p.cx - IDLE_SWING - HOOK.half, p.cx + IDLE_SWING + HOOK.half, p.cz - HOOK.half, p.cz + HOOK.half, hook - HOOK.below),                          // hook, and the cable above it
  );
}
