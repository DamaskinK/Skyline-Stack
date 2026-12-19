// S0011 01: the wind never leans the hook out of reach of the perfect window, on any plot, difficulty, weather or block mass.
import { describe, it, expect } from 'vitest';
import { hookAt, windAt, windLean } from '../../js/physics.js';
import { CFG, DIFFICULTY, WEATHER } from '../../js/config.js';
import { DISTRICT_CITIES } from '../../js/levels.js';
import { applyTrait } from '../../js/building-types.js';
import { leanReach, softCap, swingAmps, capLean, WIND_REACH } from '../../js/core/wind-cap.js';
import { playPlot } from '../../js/core/bot.js';
import type { Wind, WeatherCycle, Plot } from '../../js/types.js';

const calm: Wind = { x: 0, z: 0, speed: 0, angle: 0, trend: 0 };
const plots: { city: (typeof DISTRICT_CITIES)[number]; plot: Plot }[] = [];
for (const city of DISTRICT_CITIES) for (const plot of city.district!.plots) plots.push({ city, plot });

describe('wind cap on the hook lean', () => {
  it('has plots to test', () => { expect(plots.length).toBeGreaterThanOrEqual(5); });

  it('keeps the perfect window reachable: every plot, difficulty, weather, block mass and moment', () => {
    let checked = 0;
    for (const { plot } of plots) for (const dk of ['easy', 'normal', 'hard'] as const) {
      const diff = applyTrait(DIFFICULTY[dk], plot.buildingType);
      const kinds = new Set([...plot.weather.map((s) => s.kind), 'storm', 'typhoon', 'sandstorm', 'rain', 'clear'] as string[]);
      for (const kind of kinds) for (const mult of [1, 1.6]) {
        const ph: WeatherCycle = { ...WEATHER[kind as keyof typeof WEATHER], idx: 0, mult, seg: 0 } as WeatherCycle;
        for (let n = 0; n <= plot.target; n += 5) {
          const reach = leanReach(n, diff), amp = swingAmps(n, diff);
          for (let t = 0; t < 300; t += 3.7) {
            const w = windAt(t, n, diff, ph, plot.windScale);
            for (const m of [0.5, 1, 2]) {
              const a = hookAt(t, n, w, m, 0, 0, diff), c = hookAt(t, n, calm, m, 0, 0, diff);
              const sx = a.x - c.x, sz = a.z - c.z;
              expect(Math.abs(sx)).toBeLessThanOrEqual(reach.x + 1e-9);
              expect(Math.abs(sz)).toBeLessThanOrEqual(reach.z + 1e-9);
              // reachable: the swing still crosses the window on both axes
              expect(Math.abs(sx)).toBeLessThan(amp.x + diff.perfect * CFG.W);
              expect(Math.abs(sz) - amp.z).toBeLessThanOrEqual(diff.perfect * CFG.W);
              checked++;
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('leaves calm air and weak wind alone and bends only a strong lean', () => {
    const diff = DIFFICULTY.normal;
    expect(capLean({ x: 0, z: 0 }, 5, diff)).toEqual({ x: 0, z: 0 });
    const r = leanReach(5, diff);
    expect(softCap(r.z * WIND_REACH.knee * 0.9, r.z)).toBeCloseTo(r.z * WIND_REACH.knee * 0.9, 12);
    expect(softCap(100, r.z)).toBeLessThanOrEqual(r.z);
    expect(softCap(100, r.z)).toBeGreaterThan(r.z * 0.95);
    expect(softCap(-100, r.z)).toBeCloseTo(-softCap(100, r.z), 12);
    // monotone
    let prev = -1; for (let v = 0; v < 5; v += 0.05) { const s = softCap(v, r.z); expect(s).toBeGreaterThanOrEqual(prev); prev = s; }
    // the unclamped model is unchanged: windLean is still the raw push
    expect(Math.hypot(windLean({ x: 4, z: 0, speed: 4, angle: 0, trend: 0 }, 1).x)).toBeCloseTo(CFG.windLean * Math.tanh(1), 9);
  });

  it('does not change the wind itself: gusts stay, in every weather', () => {
    const diff = DIFFICULTY.normal;
    for (const kind of ['clear', 'rain', 'storm'] as const) {
      const ph = { ...WEATHER[kind], idx: 0, mult: 1, seg: 0 } as WeatherCycle;
      const sp: number[] = []; for (let t = 0; t < 120; t += 0.5) sp.push(windAt(t, 5, diff, ph).speed);
      expect(Math.max(...sp) - Math.min(...sp)).toBeGreaterThan(0.3 * ph.gust * diff.wind * 0.5);
      expect(Math.min(...sp)).toBeGreaterThanOrEqual(0);
      expect(windAt(33.3, 5, diff, ph, 0.8)).toEqual(windAt(33.3, 5, diff, ph, 0.8));
    }
  });

  it('is deterministic: the same seed gives the same run', () => {
    const { city, plot } = plots[2];
    expect(playPlot(city, plot, 'good', 11)).toEqual(playPlot(city, plot, 'good', 11));
  });
});

describe('a perfect landing is reachable at the capped wind (bot)', () => {
  for (const dk of ['easy', 'normal'] as const) {
    it(`good bot lands a perfect on every plot, ${dk}`, () => {
      for (const { city, plot } of plots) {
        let perfects = 0, landings = 0;
        for (let s = 1; s <= 4; s++) { const r = playPlot(city, plot, 'good', s * 977, DIFFICULTY[dk]); perfects += r.perfects; landings += r.landings; }
        expect(landings, plot.id).toBeGreaterThan(0);
        expect(perfects, `${plot.id} ${dk}`).toBeGreaterThan(0);
      }
    });
  }
});

