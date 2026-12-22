// The random weather of a run (S0006 13): floors 0-9 clear, weighted draw, harder plots worse, same seed same weather.
import { describe, it, expect } from 'vitest';
import { drawWeather, drawNext, weatherAt, worstWeather } from '../../js/core/weather.js';
import { Run } from '../../js/core/run.js';
import { WEATHER_PROFILES, WEATHER_DRAW, SEVERITY, WEATHER, DIFFICULTY } from '../../js/config.js';
import { LEVELS } from '../../js/levels.js';
import type { DrawKind } from '../../js/types.js';

const KINDS = Object.keys(SEVERITY) as DrawKind[];
const kindAt = (segs: ReturnType<typeof drawWeather>, f: number): string => { let k = segs[0].kind; for (const s of segs) if (s.fromFloor <= f) k = s.kind; return k; };

describe('weather profiles', () => {
  it('every profile has weights that add up to 100 and a gameplay row per kind', () => {
    for (const [id, p] of Object.entries(WEATHER_PROFILES)) {
      expect(KINDS.reduce((a, k) => a + p.weights[k], 0), id).toBe(100);
    }
    for (const k of KINDS) expect(WEATHER[k], k).toBeTruthy();
  });
  it('Terasa has the least thunderstorm, the Cathedral the most (2 % and 15 %)', () => {
    expect(WEATHER_PROFILES.terasa.weights.storm).toBe(2);
    expect(WEATHER_PROFILES.cathedral.weights.storm).toBe(15);
    const order = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
    const bad = (id: string): number => KINDS.reduce((a, k) => a + (SEVERITY[k] >= 3 ? WEATHER_PROFILES[id].weights[k] : 0), 0);
    for (let i = 1; i < order.length; i++) expect(bad(order[i])).toBeGreaterThan(bad(order[i - 1]));
  });
});

describe('weather draw', () => {
  it('floors 0-9 are always clear, for every profile and many seeds', () => {
    for (const p of Object.values(WEATHER_PROFILES)) for (let seed = 0; seed < 300; seed++) {
      const segs = drawWeather(p, seed);
      for (let f = 0; f < WEATHER_DRAW.clearFloors; f++) expect(kindAt(segs, f)).toBe('clear');
    }
  });
  it('the first draw at floor 10 matches the weights over 10 000 seeds within 1 %', () => {
    for (const id of ['terasa', 'cathedral']) {
      const p = WEATHER_PROFILES[id], count: Record<string, number> = {};
      for (let seed = 0; seed < 10000; seed++) { const k = kindAt(drawWeather(p, seed, 12), WEATHER_DRAW.clearFloors); count[k] = (count[k] || 0) + 1; }
      for (const k of KINDS) expect(Math.abs((count[k] || 0) / 100 - p.weights[k]), `${id} ${k}`).toBeLessThan(1);
    }
  });
  it('harder plots give more bad weather', () => {
    const share = (id: string): number => {
      let bad = 0, all = 0;
      for (let seed = 0; seed < 400; seed++) { const segs = drawWeather(WEATHER_PROFILES[id], seed, 60); for (let f = 10; f < 60; f++) { all++; if (SEVERITY[kindAt(segs, f) as DrawKind] >= 3) bad++; } }
      return bad / all;
    };
    expect(share('cathedral')).toBeGreaterThan(share('kulturpark'));
    expect(share('kulturpark')).toBeGreaterThan(share('terasa'));
  });
  it('only stays or gets worse, except a clear-up to clear or partly cloudy', () => {
    for (let seed = 0; seed < 500; seed++) {
      const segs = drawWeather(WEATHER_PROFILES.cathedral, seed);
      for (let i = 1; i < segs.length; i++) {
        const a = SEVERITY[segs[i - 1].kind as DrawKind], b = SEVERITY[segs[i].kind as DrawKind];
        if (b < a) expect(b).toBeLessThanOrEqual(1);
      }
    }
  });
  it('a bad weather clears up with the small configured chance (12 %), a clear sky never does', () => {
    let ups = 0; const N = 5000;
    for (let i = 0; i < N; i++) if (SEVERITY[drawNext(WEATHER_PROFILES.cathedral, 'rain', 30, i / N, 0.7)] <= 1) ups++;
    expect(Math.abs(ups / N - WEATHER_DRAW.clearUp)).toBeLessThan(0.01);
    let seen = 0; for (let seed = 0; seed < 400; seed++) { const segs = drawWeather(WEATHER_PROFILES.cathedral, seed); for (let i = 2; i < segs.length; i++) if (SEVERITY[segs[i].kind as DrawKind] < SEVERITY[segs[i - 1].kind as DrawKind]) seen++; }
    expect(seen).toBeGreaterThan(0);
  });
  it('the same seed gives the same sequence, another seed another one', () => {
    const p = WEATHER_PROFILES.kulturpark;
    expect(drawWeather(p, 77)).toEqual(drawWeather(p, 77));
    expect(drawWeather(p, 77)).not.toEqual(drawWeather(p, 78));
  });
  it('drawNext never picks a milder kind than the current one unless it clears up', () => {
    for (const cur of KINDS) for (let i = 0; i < 50; i++) {
      const next = drawNext(WEATHER_PROFILES.cathedral, cur, 20, 0.9, i / 50);   // r1 high: no clear-up
      expect(SEVERITY[next]).toBeGreaterThanOrEqual(SEVERITY[cur]);
    }
  });
  it('Endless grows worse with floors (growth raises the weight of bad kinds)', () => {
    const e = WEATHER_PROFILES.endless;
    const badShare = (floor: number): number => { let bad = 0, tot = 0; for (const k of KINDS) { const w = k === 'clear' ? e.weights[k] : e.weights[k]; void w; } for (let i = 0; i < 2000; i++) { const k = drawNext(e, 'clear', floor, 1, i / 2000); tot++; if (SEVERITY[k] >= 3) bad++; } return bad / tot; };
    expect(badShare(60)).toBeGreaterThan(badShare(10) + 0.1);
  });
});

describe('Run with a weather profile', () => {
  const lvl = LEVELS[0];
  it('the weather of the run follows the seeded draw and the result names the worst weather', () => {
    const level = { ...lvl, target: 99, events: [] };
    const a = new Run(DIFFICULTY.easy, { level, weatherProfile: WEATHER_PROFILES.cathedral, weatherSeed: 5 });
    const b = new Run(DIFFICULTY.easy, { level, weatherProfile: WEATHER_PROFILES.cathedral, weatherSeed: 5 });
    expect(a.level?.weather).toEqual(b.level?.weather);
    expect(weatherAt(a.level, 4).kind).toBe('clear');
    expect(a.wx.kind).toBe('clear');
    expect(worstWeather(a.level, 99)).toBe(worstWeather(b.level, 99));
  });
});

describe('the difficulty texts (S0032 05)', () => {
  it('name the floor from which the weather of a run can turn', () => { expect(DIFFICULTY.normal.desc).toContain(`after floor ${WEATHER_DRAW.clearFloors}.`); });
});
