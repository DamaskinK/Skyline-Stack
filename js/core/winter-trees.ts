// Which winter tree takes the place of a green tree (S0006 53). Pure and deterministic: only the position decides.
import { WINTER_TREES } from '../config.js';

export const WINTER_BARE = ['bare_0', 'bare_1', 'bare_2'] as const;
export const WINTER_SPRUCE = ['spruce_0', 'spruce_1'] as const;
export const WINTER_FESTIVE = 'festive_0';
export type WinterName = (typeof WINTER_BARE)[number] | (typeof WINTER_SPRUCE)[number] | typeof WINTER_FESTIVE;

const hash = (x: number, z: number): number => { const v = Math.sin(x * 7.31 + z * 3.77 + 1.3) * 43758.5453; return v - Math.floor(v); };

/** The winter variant for a tree at (x, z) in the plot frame (origin = tower site). Festive spruces stand near the site, most others are bare. */
export function winterVariant(x: number, z: number): WinterName {
  const h = hash(x, z), h2 = hash(z + 11.7, x - 5.3);
  if (Math.hypot(x, z) < WINTER_TREES.festiveR && h < WINTER_TREES.festiveShare) return WINTER_FESTIVE;
  if (h2 < WINTER_TREES.spruceShare) return WINTER_SPRUCE[Math.floor(hash(x * 1.7, z * 2.3) * WINTER_SPRUCE.length) % WINTER_SPRUCE.length];
  return WINTER_BARE[Math.floor(hash(x * 2.9, z * 0.7) * WINTER_BARE.length) % WINTER_BARE.length];
}
/** True when the far, simpler mesh is used: far from the site, or on Low. */
export const winterUsesLod = (x: number, z: number, low: boolean): boolean => low || Math.hypot(x, z) > WINTER_TREES.lodDist;
/** Hysteresis: winter trees only show when Christmas mode is on; there the swap turns on above `on` and off below `off`, in between it stays as it was. */
export const winterShown = (snow: number, was: boolean, xmas = false): boolean => xmas && (was ? snow > WINTER_TREES.off : snow > WINTER_TREES.on);
