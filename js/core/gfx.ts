/*
 * File:    js/core/gfx.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Graphics settings and the Low, Medium and High presets.
 */
// Detailed graphics settings (S0006 23): the fields behind the Low / Medium / High presets and the Custom choice.
// Pure data and rules, no DOM and no Three.js, so the presets and the shadow numbers are covered by tests.
export type AaId = 'off' | 'fxaa' | 'smaa' | 'msaa4';
export type PresetId = 'low' | 'medium' | 'high';
export interface Gfx {
  shadowDist: number;   // half width of the sun's shadow box around the tower in play, metres
  shadowSize: number;   // shadow map size in texels per side; 0 = no shadows
  aa: AaId;             // anti-aliasing: none, FXAA or SMAA post pass, or 4x MSAA on the render target
  scale: number;        // render scale in percent of the screen's own pixel ratio cap (75 to 150)
  draw: number;         // draw distance: the camera far plane, metres
}
export const AA_MODES: readonly AaId[] = ['off', 'fxaa', 'smaa', 'msaa4'];
export const SHADOW_DISTS = [24, 36, 48, 72, 84, 96] as const;
export const SHADOW_SIZES = [0, 1024, 2048, 4096] as const;
export const SCALES = [75, 100, 125, 150] as const;
export const DRAWS = [4000, 12000, 30000] as const;

// 3.5 cm per shadow texel on Medium (36 m at 2048); High reaches 84 m at 4096 (4.1 cm, S0010 01: shadows end further out).
// Low draws no shadows (a phone has no budget for the extra pass).
export const PRESETS: Record<PresetId, Gfx> = {
  low: { shadowDist: 24, shadowSize: 0, aa: 'fxaa', scale: 100, draw: 12000 },
  medium: { shadowDist: 36, shadowSize: 2048, aa: 'smaa', scale: 125, draw: 30000 },
  high: { shadowDist: 84, shadowSize: 4096, aa: 'msaa4', scale: 150, draw: 30000 },
};

const pick = <T extends number | string>(v: unknown, list: readonly T[], dflt: T): T => (list as readonly unknown[]).includes(v) ? v as T : dflt;
/** A stored or edited Gfx with every field forced onto a known value (a broken storage entry cannot reach the renderer). */
export function sanitizeGfx(raw: unknown, base: Gfx): Gfx {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Gfx, unknown>>;
  return {
    shadowDist: pick(r.shadowDist, SHADOW_DISTS, base.shadowDist), shadowSize: pick(r.shadowSize, SHADOW_SIZES, base.shadowSize),
    aa: pick(r.aa, AA_MODES, base.aa), scale: pick(r.scale, SCALES, base.scale), draw: pick(r.draw, DRAWS, base.draw),
  };
}
/** The fields in force: the preset's own, or the player's Custom values. */
export function effectiveGfx(preset: PresetId, custom: boolean, gfx: unknown): Gfx { const p = PRESETS[preset] ?? PRESETS.medium; return custom ? sanitizeGfx(gfx, p) : { ...p }; }

/** Half width of the shadow box in a flight: the camera is 120-180 m up, so the box grows to the flight view (capped by the map's texel size). */
export function flightShadowDist(g: Gfx): number { return Math.min(220, g.shadowDist * 2.5); }
/** Size of one shadow texel in metres for a box of half width `dist`. */
export function texelSize(dist: number, size: number): number { return size > 0 ? (2 * dist) / size : 0; }
