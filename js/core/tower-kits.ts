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

// ── S0019 02: heavy, light and bouncy floors in the plot's own kit ──
// They are set apart the way the golden floor is: they use the kit's gold floor, whose trim (cordons, frames, rails, copings) is a
// primitive of its own (`kit_gold`), and draw that trim in the kind's material instead of gold; the warm lit panes of the gold floor go back
// to room glass. Heavy: dark steel trim on a darker body. Light: a pale frame, pale glass and a lighter body. Bouncy: pink trim.
export type SpecialKind = 'heavy' | 'light' | 'bouncy';
export const SPECIAL_KINDS: readonly SpecialKind[] = ['heavy', 'light', 'bouncy'];
export const isSpecialKind = (s: string): s is SpecialKind => (SPECIAL_KINDS as readonly string[]).includes(s);

/** The kit node a special floor is built from (the gold floor, standard or LOD1). */
export function specialFloorNode(_kind: SpecialKind, lod: number | boolean): string { return floorNodeName(0, true, lod); }

/** What a part of the gold floor turns into on a special floor: a trim, glass or body look (js/entities.ts makes one material per look). */
export type SpecialLook = `trim-${SpecialKind}` | 'glass' | 'pale-glass' | 'body' | 'body-heavy' | 'body-light' | 'brick';
export function specialPartLook(kind: SpecialKind, part: KitMaterialKind): SpecialLook {
  if (part === 'gold') return `trim-${kind}`;
  if (part === 'glass' || part === 'warmglass') return kind === 'light' ? 'pale-glass' : 'glass';
  if (part === 'brick') return 'brick';
  return kind === 'heavy' ? 'body-heavy' : kind === 'light' ? 'body-light' : 'body';
}

/** The trim of each kind (the gold trim's vertex shading is kept as luminance). `glow`: emissive share so the trim reads at dusk like gold does. */
export const SPECIAL_TRIM: Readonly<Record<SpecialKind, { color: number; metalness: number; roughness: number; glow: number }>> = {
  heavy: { color: 0x3b414b, metalness: 0.6, roughness: 0.36, glow: 0 },
  light: { color: 0xf6f8fb, metalness: 0.15, roughness: 0.32, glow: 0.06 },
  bouncy: { color: 0xff3f93, metalness: 0.1, roughness: 0.3, glow: 0.16 },
};
/** Body of a special floor: `k` scales the vertex colour (heavy: darker stone), `pale` lifts it toward white (light). */
export const SPECIAL_BODY: Readonly<Record<SpecialKind, { k: number; pale: number }>> = {
  heavy: { k: 0.55, pale: 0 },
  light: { k: 1, pale: 0.42 },
  bouncy: { k: 1, pale: 0 },
};

/** Per plot: wall colours (sRGB) the gold floor changed that a special floor turns back ([gold, normal]), from scripts/blender/towersets.py
 *  (Juzna's gold floor has `jz_wall_g` for `jz_wall`). */
export const SPECIAL_BODY_RECOLOUR: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  juzna: [[0xf7ead2, 0xd9bf9c]],
};
const toLin = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const linRgb = (c: number): [number, number, number] => [toLin((c >> 16) & 255), toLin((c >> 8) & 255), toLin(c & 255)];
/** A linear vertex colour that is one of the `pairs`' gold colours times a shade (0.3..1.05) comes back as the normal colour times that shade; else null. */
export function recolourVertex(r: number, g: number, b: number, pairs: readonly (readonly [number, number])[], tol = 0.006): [number, number, number] | null {
  for (const [from, to] of pairs) {
    const f = linRgb(from), s = (r * f[0] + g * f[1] + b * f[2]) / (f[0] * f[0] + f[1] * f[1] + f[2] * f[2]);
    if (s < 0.3 || s > 1.05) continue;
    if (Math.abs(r - f[0] * s) > tol || Math.abs(g - f[1] * s) > tol || Math.abs(b - f[2] * s) > tol) continue;
    const t = linRgb(to); return [t[0] * s, t[1] * s, t[2] * s];
  }
  return null;
}
