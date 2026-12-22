// S0036: the air of the weather as drawn: what each kind has, that it blends without a step, that what the wind carries never jumps, and when lightning and its thunder come.
import { describe, expect, it } from 'vitest';
import { AIR_BOXES, AIR_FIELDS, AIR_WRAP, airDrops, airShows, airWind, haloShow, leafShow, newAir, stepAir, streakShow } from '../../js/core/weather-air.js';
import { boltLight, farness, flashOf, nextStrike, thunderDelay } from '../../js/core/lightning.js';
import { AIR, WEATHER } from '../../js/config.js';
import { gustAt } from '../../js/physics.js';
import type { WeatherKind } from '../../js/types.js';
const KINDS = Object.keys(WEATHER) as WeatherKind[], L = AIR.look, dt = 1 / 60;

describe('what is in the air', () => {
  it('leaves the blizzard alone: snow adds no rain, mist, sand or cloud shadow', () => { for (const f of ['rain', 'veil', 'bank', 'sand', 'shade', 'leaf', 'streak'] as const) expect(L.snow[f]).toBe(0); });
  it('drops fall in the wet kinds only, and more and heavier from drizzle to the typhoon', () => {
    for (const k of KINDS) expect(L[k].rain > 0).toBe(['drizzle', 'rain', 'storm', 'typhoon'].includes(k));
    const s = (k: WeatherKind) => L[k].rain * L[k].heavy; expect(s('drizzle')).toBeLessThan(s('rain')); expect(s('rain')).toBeLessThan(s('storm')); expect(s('storm')).toBeLessThanOrEqual(s('typhoon'));
  });
  it('every other kind has something of its own that moves', () => { expect(L.partly.shade).toBeGreaterThan(L.clear.shade); expect(L.fog.bank).toBeGreaterThan(0.5); expect(L.sandstorm.sand).toBeGreaterThan(0.5); expect(L.heatHaze.heat).toBeGreaterThan(0.5); expect(L.overcast.bank + L.overcast.shade + L.overcast.leaf).toBeGreaterThan(0); });
  it('leaves and wind lines need wind, light round the lamps needs the night', () => {
    const G = L.storm; expect(leafShow({ ...G, leaf: 1 }, 4)).toBe(0); expect(leafShow({ ...G, leaf: 1 }, 14)).toBeGreaterThan(0.5); expect(streakShow({ ...G, streak: 1 }, 7)).toBe(0); expect(streakShow({ ...G, streak: 1 }, 20)).toBeGreaterThan(0.1);
    expect(haloShow(G, 0)).toBe(0); expect(haloShow(G, 1)).toBeCloseTo(G.halo); expect(airShows(L.clear, 2, 0)).toBe(false); expect(airShows(L.rain, 0, 0)).toBe(true);
  });
});

describe('how it changes', () => {
  it('blends: no field moves more than its fade allows in a frame, through every pair of kinds', () => {
    const dt = 1 / 20, top = dt / Math.min(AIR.fade.all, AIR.fade.bend) * 1.001;
    for (const a of KINDS) for (const b of KINDS) {
      const s = newAir(); stepAir(s, dt, a, 1, 0, 0, true); const last = { ...s.look };
      for (let i = 0; i < 230; i++) { stepAir(s, dt, b, 1, 0, 0); for (const f of AIR_FIELDS) { if (f !== 'heavy') expect(Math.abs(s.look[f] - last[f])).toBeLessThanOrEqual(top); last[f] = s.look[f]; } }
      for (const f of AIR_FIELDS) if (f !== 'heavy') expect(s.look[f]).toBeCloseTo(L[b][f], 5);
    }
  });
  it('shows the goal at once after a cut', () => { const s = newAir(); stepAir(s, dt, 'storm', 5, 1, 1, true); expect(s.look).toEqual(L.storm); });
  it('drops never jump where their offset wraps: the wrap is a whole number of every box, also for the slow drops', () => { for (const b of AIR_BOXES) expect(AIR_WRAP / 8 % b).toBe(0); });
  it('carries the drops with the wind and faster in a gust', () => {
    const s = newAir(); for (let i = 0; i < 300; i++) stepAir(s, dt, 'storm', 3, -1, 0); const calm = s.vel[0]; for (let i = 0; i < 300; i++) stepAir(s, dt, 'storm', 7, 1, 0);
    expect(calm).toBeGreaterThan(0); expect(s.vel[0]).toBeGreaterThan(calm * 1.5); expect(s.vel[1]).toBeLessThan(-5); expect(airDrops(s.look)).toBe(1);
  });
  it('less motion: the air calms down, the sound still hears the real wind', () => { const a = newAir(), b = newAir(); for (let i = 0; i < 300; i++) { stepAir(a, dt, 'rain', 4, 1, 0); stepAir(b, dt, 'rain', 4, 1, 0, false, true); } expect(b.speed).toBeLessThan(a.speed); expect(b.blow).toBeCloseTo(a.blow, 6); });
  it('takes the wind of the run while it moves and blows on by itself when it stands', () => { expect(airWind(3, 2, 1, 1.2)).toBe(1.2); expect(airWind(3, 2, 1, null, 0.5)).toBe(2.5); expect(airWind(1, 4, -1, null)).toBe(0); });
  it('is the same every time: same frames, same air', () => { const run = () => { const s = newAir(); for (let i = 0; i < 500; i++) stepAir(s, dt, 'rain', 2 + gustAt(i * dt), gustAt(i * dt), 0.7); return s; }; expect(run()).toEqual(run()); });
});

describe('lightning', () => {
  const seq = () => { let i = 0; const v = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.99, 0.01]; return () => v[i++ % v.length]; };
  it('strikes within its limits', () => { const r = seq(); for (let i = 0; i < 60; i++) { const s = nextStrike(r); expect(s.wait).toBeGreaterThanOrEqual(AIR.bolt.every[0]); expect(s.wait).toBeLessThanOrEqual(AIR.bolt.every[1]); expect(s.dist).toBeGreaterThanOrEqual(AIR.bolt.dist[0]); expect(s.dist).toBeLessThanOrEqual(AIR.bolt.dist[1]); expect(Math.abs(s.az)).toBeLessThanOrEqual(Math.PI); } });
  it('lights the scene more when it is near, and thunders later when it is far', () => {
    expect(farness(0)).toBe(0); expect(farness(9999)).toBe(1); expect(flashOf(400)).toBeGreaterThan(flashOf(3000));
    let last = 0; for (let d = 100; d < 6000; d += 50) { const t = thunderDelay(d); expect(t).toBeGreaterThan(last); expect(t).toBeLessThanOrEqual(AIR.bolt.delayMax); last = t; } expect(thunderDelay(343)).toBeCloseTo(1);
  });
  it('flickers down to nothing, and without a flicker for players who asked for less motion', () => {
    expect(boltLight(0)).toBeGreaterThan(0.9); expect(boltLight(AIR.bolt.life)).toBe(0); expect(boltLight(-1)).toBe(0);
    let turns = 0, up = true, last = 0; for (let t = 0.001; t < AIR.bolt.life; t += 0.005) { const v = boltLight(t, true); expect(v).toBeLessThan(0.5); if (v < last && up) { up = false; turns++; } if (v > last && !up) { up = true; turns++; } last = v; } expect(turns).toBe(1);
  });
});
