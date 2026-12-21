// The tower a plot keeps (S0017 01): what the player really built in the plot's best run, saved with the district progress so the
// district towers, the map and the finale show that tower (block kinds, landing offsets, crown) and not a stand-in. Pure, no DOM.
import { BTYPES, ENDLESS_COLORS } from '../config.js';
import type { BlockKind, TowerFloor, TowerShape } from '../types.js';

const KINDS = Object.keys(BTYPES) as BlockKind[];
const cm = (v: number): number => Math.round(v * 100) / 100 || 0;   // no -0: the store writes JSON

/** The shape of a standing tower: per floor its block kind and offset from the foundation (cm), and whether the target was reached (crown). */
export function shapeOf(floors: readonly TowerFloor[], crown: boolean): TowerShape {
  return { k: floors.map((f) => f.type), x: floors.map((f) => cm(f.x)), z: floors.map((f) => cm(f.z)), crown };
}

/** A stored shape, or undefined when it is not one (bad kinds, lengths that differ, numbers that are not finite). */
export function sanitizeShape(raw: unknown): TowerShape | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>, k = r.k, x = r.x, z = r.z;
  if (!Array.isArray(k) || !Array.isArray(x) || !Array.isArray(z) || k.length !== x.length || k.length !== z.length) return undefined;
  if (!k.every((v) => KINDS.includes(v as BlockKind))) return undefined;
  const fin = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100;
  if (!x.every(fin) || !z.every(fin)) return undefined;
  return { k: k as BlockKind[], x: x as number[], z: z as number[], crown: r.crown === true };
}

/** How floor `i` of kind `kind` is dressed, as the run dresses it (js/game.ts `spawn`): `themed` = in the plot's own tower kit. */
export function floorLook(kind: BlockKind, i: number, facade: string): { color: number; golden: boolean; style: string; themed: boolean } {
  const bt = BTYPES[kind], golden = !!bt.golden;
  return {
    color: kind !== 'normal' ? bt.color : ENDLESS_COLORS[Math.floor(i / 5) % ENDLESS_COLORS.length],
    golden,
    style: kind === 'normal' ? facade : golden ? '' : kind,
    themed: true,                                                    // S0019 02: special floors are the plot's own floor too
  };
}
