// What the weather sounds like (S0036): which layers each kind has, how loud they are in the wind of this moment, by night, under falling snow, and how one weather fades
// into the next. Pure: no Web Audio here (js/weather-sound.ts plays it). The table is SOUND in js/config.ts.
import { CFG, SNOWFALL, SOUND, WEATHER } from '../config.js';
import { fadeStep } from './fade.js';
import type { SoundLayer, WeatherKind } from '../types.js';

export const LAYERS = ['city', 'birds', 'air', 'wind', 'low', 'whistle', 'fine', 'rain', 'drops', 'hiss', 'grains', 'hush', 'drip', 'horn', 'cicada'] as const satisfies readonly SoundLayer[];
export const SOUND_KINDS = Object.keys(SOUND.mix) as WeatherKind[];
/** `play`: a run moves or the free camera looks round; `menu`: menu, flights and the finale, only the quiet town; `soft`: the result screen; `off`: paused. */
export type SoundPlace = 'play' | 'menu' | 'soft' | 'off';
export interface SoundIn { kind: WeatherKind; speed: number; night: number; snowfall: number; place: SoundPlace }      // speed: m/s as the wind panel shows it; night 0..1; snowfall: festive snow in the air 0..1
export interface SoundState { weight: Float32Array; level: Float32Array; freq: Float32Array; gate: number; clock: number }
export const newSound = (): SoundState => ({ weight: new Float32Array(SOUND_KINDS.length), level: new Float32Array(LAYERS.length), freq: new Float32Array(LAYERS.length), gate: 0, clock: 0 });

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** How hard it blows for this weather: 0 calm, 1 a full gust on Normal at a sheltered plot; the windiest plots blow twice as hard and still swell, up to 1.35. */
export function force(kind: WeatherKind, speed: number): number { const w = WEATHER[kind], x = Math.max(0, speed) / (CFG.windShow * (w.base + w.gust)); return x <= 1 ? x : 1 + 0.35 * (1 - Math.exp(-(x - 1) / 0.8)); }
/** Loudness (RMS at the sound-effects bus) of one layer of one weather at that force. Whistles and grains come with the gusts, not before. */
export function layerLevel(kind: WeatherKind, layer: SoundLayer, f: number): number {
  const m = SOUND.mix[kind][layer]; if (!m) return 0;
  const g = layer === 'whistle' || layer === 'grains' ? f * f : f; return Math.max(0, m[0] + (m[1] - m[0]) * g) * SOUND.loud[kind] / 1000;
}
const GATE: Record<SoundPlace, number> = { play: 1, soft: 0.35, menu: 1, off: 0 };

/** One step: writes the level and the filter of every layer into `s`. Allocates nothing. `instant`: the scene was cut. */
export function stepSound(s: SoundState, dt: number, i: SoundIn, instant = false): SoundState {
  s.clock += dt; const F = SOUND.fade, menu = i.place === 'menu';
  let sum = 0; for (let k = 0; k < SOUND_KINDS.length; k++) { s.weight[k] = instant ? +(SOUND_KINDS[k] === i.kind) : fadeStep(s.weight[k], SOUND_KINDS[k] === i.kind ? 1 : 0, F.kind, dt); sum += s.weight[k]; }
  s.gate = instant ? GATE[i.place] : fadeStep(s.gate, GATE[i.place], F.gate, dt);
  const day = 1 - smooth(0.12, 0.42, i.night), snow = clamp01(i.snowfall / SNOWFALL.festive.overcast), t = s.clock;
  let cut = 0;
  for (let l = 0; l < LAYERS.length; l++) {
    const layer = LAYERS[l]; let v = 0;
    if (menu) v = layer === 'city' ? SOUND.menuCity / 1000 : 0;
    else for (let k = 0; k < SOUND_KINDS.length; k++) if (s.weight[k] > 0) v += s.weight[k] / Math.max(1, sum) * layerLevel(SOUND_KINDS[k], layer, force(SOUND_KINDS[k], i.speed));
    if (layer === 'birds') v *= day * (1 - 0.6 * snow); else if (layer === 'city') v *= 1 - 0.4 * i.night; else if (layer === 'cicada') v *= 1 - 0.75 * i.night;
    else if (layer === 'hush' && !menu) v += SOUND.festiveHush / 1000 * snow * (1 - s.weight[SNOW]);
    else if (layer === 'air' || layer === 'low') v *= 1 + 0.22 * Math.sin(t * 0.61 + l) + 0.13 * Math.sin(t * 1.43 + 2 * l); else if (layer === 'whistle') v *= 1 + 0.3 * Math.sin(t * 1.1) + 0.2 * Math.sin(t * 2.7 + 1);
    s.level[l] = v * s.gate;
    const f = SOUND.filter[layer]; s.freq[l] = f[0] + f[1] * Math.min(45, i.speed) + (layer === 'whistle' ? 60 * Math.sin(t * 1.7) + 35 * Math.sin(t * 3.9) : 0);
  }
  for (let k = 0; k < SOUND_KINDS.length; k++) cut += s.weight[k] / Math.max(1e-6, sum) * Math.log(SOUND.cityCut[SOUND_KINDS[k]] ?? SOUND.filter.city[0]);
  s.freq[CITY] = (sum > 0 && !menu ? Math.exp(cut) : SOUND.filter.city[0]) * (1 - 0.6 * snow);
  return s;
}
const SNOW = SOUND_KINDS.indexOf('snow'), CITY = LAYERS.indexOf('city');

/** How a thunder clap sounds from `far` 0 (overhead) .. 1 (the edge of town): its loudness, the filter the air puts on it (Hz), its pitch, how slowly it rises (s) and where in the recording it begins (s: the crack is 4.35 s in, only rolling comes after 5.2). */
export function thunderFrom(far: number): { gain: number; cut: number; rate: number; rise: number; from: number } { const f = clamp01(far); return { gain: SOUND.thunder[0] + (SOUND.thunder[1] - SOUND.thunder[0]) * Math.sqrt(f), cut: 6500 * Math.pow(260 / 6500, Math.pow(f, 0.6)), rate: 1 - 0.18 * f, rise: 0.01 + 0.5 * f, from: f < 0.4 ? 4.3 : 5.2 }; }
