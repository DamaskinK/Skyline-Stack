// S0036: the sound of the weather: which layers a kind has, how they follow wind, gust, night and snow, how kinds fade into each other, and that the computed loops have no seam.
import { describe, expect, it } from 'vitest';
import { LAYERS, SOUND_KINDS, force, layerLevel, newSound, stepSound, thunderFrom, type SoundIn } from '../../js/core/weather-sound.js';
import { BAKE, bake, crossSeam, type BakeId } from '../../js/core/sound-bake.js';
import { CFG, SOUND, WEATHER } from '../../js/config.js';
import type { SoundLayer, WeatherKind } from '../../js/types.js';
const KINDS = Object.keys(WEATHER) as WeatherKind[], at = (kind: WeatherKind, more: Partial<SoundIn> = {}): SoundIn => ({ kind, speed: WEATHER[kind].base * CFG.windShow, night: 0, snowfall: 0, place: 'play', ...more });
const lvl = (i: SoundIn, layer: SoundLayer): number => stepSound(newSound(), 0, i, true).level[LAYERS.indexOf(layer)];

describe('what a weather sounds like', () => {
  it('has its own row for every kind, and no two rows use the same layers alike', () => {
    expect([...SOUND_KINDS].sort()).toEqual([...KINDS].sort()); const rows = KINDS.map((k) => JSON.stringify(SOUND.mix[k])); expect(new Set(rows).size).toBe(KINDS.length);
  });
  it('gives each its sign: rain and drops, a horn in the fog, cicadas in the heat, grains in the sand', () => {
    const has = (l: SoundLayer): WeatherKind[] => KINDS.filter((k) => SOUND.mix[k][l]).sort();
    expect(has('horn')).toEqual(['fog']); expect(has('cicada')).toEqual(['heatHaze']); expect(has('grains')).toEqual(['sandstorm']); expect(has('fine')).toEqual(['drizzle']); expect(has('hush')).toEqual(['snow']); expect(has('birds')).toEqual(['clear', 'partly']); expect(has('rain')).toEqual(['rain', 'storm', 'typhoon']);
  });
  it('grows with the wind: 0 in calm air, 1 in a full gust on Normal', () => { for (const k of KINDS) { expect(force(k, 0)).toBe(0); expect(force(k, (WEATHER[k].base + WEATHER[k].gust) * CFG.windShow)).toBeCloseTo(1); expect(force(k, 999)).toBeLessThanOrEqual(1.35); const top = (WEATHER[k].base + WEATHER[k].gust) * CFG.windShow; expect(force(k, top * 2.4)).toBeGreaterThan(force(k, top * 1.5) + 0.05); } });
  it('wind layers get louder with every bit of wind, whistles come with the gust', () => {
    for (const k of KINDS) for (const l of ['low', 'wind', 'air', 'whistle', 'hiss', 'grains'] as const) if (SOUND.mix[k][l]) { let last = -1; for (let f = 0; f <= 1; f += 0.1) { const v = layerLevel(k, l, f); expect(v).toBeGreaterThan(last); last = v; } }
    const w = (f: number) => layerLevel('storm', 'whistle', f) / layerLevel('storm', 'whistle', 1), a = (f: number) => layerLevel('storm', 'low', f) / layerLevel('storm', 'low', 1); expect(w(0.4)).toBeLessThan(a(0.4) / 2);
  });
  it('no birds at night, fewer cicadas, a quieter town', () => { expect(lvl(at('clear'), 'birds')).toBeGreaterThan(0); expect(lvl(at('clear', { night: 1 }), 'birds')).toBe(0); expect(lvl(at('partly', { night: 0.6 }), 'birds')).toBe(0); expect(lvl(at('heatHaze', { night: 1 }), 'cicada')).toBeLessThan(lvl(at('heatHaze'), 'cicada') / 2); expect(lvl(at('clear', { night: 1 }), 'city')).toBeLessThan(lvl(at('clear'), 'city')); });
  it('festive snow hushes the town', () => { const s = at('clear', { snowfall: 0.16 }); expect(lvl(s, 'hush')).toBeGreaterThan(0); expect(lvl(at('clear'), 'hush')).toBe(0); const c = LAYERS.indexOf('city'); expect(stepSound(newSound(), 0, s, true).freq[c]).toBeLessThan(stepSound(newSound(), 0, at('clear'), true).freq[c]); });
  it('fog muffles the town, clear air does not', () => { const c = LAYERS.indexOf('city'), f = (k: WeatherKind) => stepSound(newSound(), 0, at(k), true).freq[c]; expect(f('fog')).toBeLessThan(700); expect(f('clear')).toBeGreaterThan(5000); });
  it('in the menu only the town, in a pause nothing', () => { for (const k of KINDS) for (const l of LAYERS) { if (l !== 'city') expect(lvl(at(k, { place: 'menu' }), l)).toBe(0); expect(lvl(at(k, { place: 'off' }), l)).toBe(0); } expect(lvl(at('storm', { place: 'menu' }), 'city')).toBeGreaterThan(0); });
});

describe('how it changes', () => {
  it('fades one weather into the next without a step, through every pair', () => {
    for (const a of KINDS) for (const b of KINDS) {
      if (a === b) continue; const s = newSound(), dt = 1 / 15; stepSound(s, 0, at(a, { speed: 9 }), true); const top = Math.max(...LAYERS.map((l) => Math.max(layerLevel(a, l, 1), layerLevel(b, l, 1)))), last = Float32Array.from(s.level);
      for (let i = 0; i < 15 * 8; i++) { stepSound(s, dt, at(b, { speed: 9 })); for (let l = 0; l < LAYERS.length; l++) { expect(Math.abs(s.level[l] - last[l])).toBeLessThan(top * 0.12); last[l] = s.level[l]; } }
      for (const l of LAYERS) if (!SOUND.mix[b][l]) expect(s.level[LAYERS.indexOf(l)]).toBe(0);
    }
  });
  it('stops within a second of a pause and comes back', () => { const s = newSound(); stepSound(s, 0, at('rain'), true); for (let i = 0; i < 15; i++) stepSound(s, 1 / 15, at('rain', { place: 'off' })); expect(Math.max(...s.level)).toBe(0); for (let i = 0; i < 15; i++) stepSound(s, 1 / 15, at('rain')); expect(s.level[LAYERS.indexOf('rain')]).toBeGreaterThan(0); });
  it('far thunder is softer, darker and slower than near thunder', () => { let p = thunderFrom(0); for (let f = 0.1; f <= 1; f += 0.1) { const q = thunderFrom(f); expect(q.gain).toBeLessThan(p.gain); expect(q.cut).toBeLessThan(p.cut); expect(q.rise).toBeGreaterThan(p.rise); expect(q.rate).toBeLessThan(p.rate); p = q; } });
});

describe('computed loops', () => {
  const ids = Object.keys(BAKE) as BakeId[];
  it('are the same every time, never clip and are not silent', () => { for (const id of ids) { const a = bake(id), b = bake(id); let p = 0, s = 0, same = true; for (let i = 0; i < a.length; i++) { p = Math.max(p, Math.abs(a[i])); s += a[i] * a[i]; if (a[i] !== b[i]) same = false; } expect(same).toBe(true); expect(p).toBeLessThan(1); expect(Math.sqrt(s / a.length)).toBeGreaterThan(0.01); } });
  it('go round without a step at the seam', () => { for (const id of ids) { const d = bake(id), n = d.length; let top = 0; for (let i = 1; i < n; i++) top = Math.max(top, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d[n - 1])).toBeLessThanOrEqual(top); } });
  it('a recording is joined: silence at its ends is cut off, its end runs into its start', () => {
    const n = 8000, d = new Float32Array(n); for (let i = 300; i < n - 200; i++) d[i] = Math.sin(i * 0.031) * (0.4 + i / n); const [a, z] = crossSeam([d], 500);
    expect(a).toBeGreaterThanOrEqual(800); expect(z).toBeLessThanOrEqual(n - 199); expect(Math.abs(d[z - 1] - d[a - 1])).toBeLessThan(0.03); expect(Math.abs(d[a] - d[z - 1])).toBeLessThan(0.06);
  });
});
