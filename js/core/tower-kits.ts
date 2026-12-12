// Pure mapping from Kosice plot IDs to themed tower kit asset IDs, GLB node names, and material classes (S0006 29).
// No Three.js or DOM here so unit tests run directly in Node.

export const PLOT_KIT_IDS: Readonly<Record<string, string>> = Object.freeze({
  terasa: 'tower-terasa',
  juzna: 'tower-juzna',
  kulturpark: 'tower-kulturpark',
  'hlavna-south': 'tower-business',
  cathedral: 'tower-oldtown',
});

export type KitMaterialKind = 'warmglass' | 'glass' | 'brick' | 'gold' | 'detail';

/** Returns the manifest asset ID of the themed tower kit for a plot, or null for Endless / non-themed plots. */
export function kitIdForPlot(plotId: string | null | undefined): string | null {
  if (!plotId) return null;
  return Object.hasOwn(PLOT_KIT_IDS, plotId) ? PLOT_KIT_IDS[plotId] : null;
}

/** Returns the GLB child node name for a floor block (normal or gold, standard or LOD1). */
export function floorNodeName(variant: number, golden: boolean, lod: number | boolean): string {
  const suffix = lod ? '_lod1' : '';
  if (golden) return `tw_floor_gold${suffix}`;
  const v = ((Math.trunc(variant) % 3) + 3) % 3;
  return `tw_floor_${v}${suffix}`;
}

/** Maps a GLB material name to its in-game material kind. Checks `warmglass` before `glass`. */
export function kitMaterialKind(name: string): KitMaterialKind {
  const lower = name.toLowerCase();
  if (lower.includes('warmglass')) return 'warmglass';
  if (lower.includes('glass')) return 'glass';
  if (lower.includes('brick')) return 'brick';
  if (lower.includes('gold')) return 'gold';
  return 'detail';
}
