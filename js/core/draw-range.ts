// S0040: how far the small things are drawn, one table for all of them (metres from the camera). Before, every module had a number of its own (the plaza furniture of Galeria went at 420 m, its
// shoppers at 380 m, the small parts of the models at 70 to 300 m, signal lamps at 150 m) and the tiles beyond the plot had no furniture at all, so benches, lamps and flags came and
// went in plain sight. A thing goes where it is about two pixels high (`pixelRange`) or fades before; what is one draw call whatever its distance stays. Pure numbers, no Three.js.
import type { PresetId } from './gfx.js';

/** The rows of the table: the three presets, and `short`, the shortest draw distance of Custom graphics. */
export type RangeLevel = PresetId | 'short';
export type RangeKind = 'view' | 'detail' | 'flightView' | 'flightDetail' | 'finaleDetail' | 'tall' | 'small' | 'props' | 'shoppers' | 'kids' | 'lamps';
export const RANGES: Record<RangeKind, Record<RangeLevel, number>> = {
  view: { high: 1200, medium: 900, low: 650, short: 650 },               // the city tiles round the plot (streets, lawns, houses); beyond them the plain far city
  detail: { high: 1000, medium: 650, low: 0, short: 400 },               // their kerbs and paint
  flightView: { high: 1250, medium: 1050, low: 650, short: 800 },        // the same two in a flight between plots (S0028)
  flightDetail: { high: 1050, medium: 750, low: 0, short: 500 },
  finaleDetail: { high: 400, medium: 380, low: 0, short: 380 },          // kerbs and paint in the finale: it shows every tile and every tower at once and stands at the limit of draw calls, so no furniture there either
  tall: { high: 1200, medium: 700, low: 0, short: 400 },                 // lamps, signals, shelters, kiosks, poles of the tiles
  small: { high: 700, medium: 400, low: 0, short: 220 },                 // benches, bins, bollards, bikes, planters, bushes of the tiles
  props: { high: 6000, medium: 2500, low: 340, short: 600 },             // benches, flower boxes, flags, bikes, bins on the plaza of Galeria: one draw call
  shoppers: { high: 1000, medium: 650, low: 300, short: 380 },
  kids: { high: 700, medium: 350, low: 170, short: 170 },                // the game on the court of Kulturpark
  lamps: { high: 420, medium: 260, low: 100, short: 150 },               // the lit lamps of the traffic lights (0.26 m)
};
/** The levels of a model change this many times farther out than its own list says (js/landmarks): the finest level has the planters, lamps and small trees. The number of draw calls is the same for every level. */
export const LOD_STRETCH: Record<RangeLevel, number> = { high: 3.5, medium: 2, low: 1, short: 1 };
/** Blades, flowers and shrubs of the lawns (GROUND of js/config.ts, they shrink one by one) reach this many times farther. */
export const GROWTH_STRETCH: Record<RangeLevel, number> = { high: 1.8, medium: 1.4, low: 1, short: 1 };

/** The row in force: a preset has its own; in Custom the row "Draw distance" decides (a phone on Low goes to Medium at most: its tiles are merged meshes without furniture). */
export function rangeLevel(quality: PresetId, custom: boolean, draw: number): RangeLevel {
  if (!custom) return quality;
  if (quality === 'low') return draw >= 30000 ? 'medium' : 'low';
  return draw >= 30000 ? 'high' : draw >= 12000 ? 'medium' : 'short';
}
export const rangeOf = (kind: RangeKind, level: RangeLevel): number => RANGES[kind][level];
/** The distance at which a thing `size` m high is `px` pixels high on a screen of `rows` pixel rows with a field of view of `fov` degrees. */
export const pixelRange = (size: number, px = 2, rows = 1080, fov = 50): number => size * rows / (2 * px * Math.tan(fov * Math.PI / 360));
/** 1 = full size, 0 = gone: the last seventh of a range, over which a thing shrinks away. */
export const fadeOut = (d: number, range: number): number => Math.min(1, Math.max(0, (range - d) / (range / 7)));
