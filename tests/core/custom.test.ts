// Pure rules for Custom mode (S0006 57): config sanitization, run-spec building, fixed vs auto weather, and finite vs infinite targets.
import { describe, it, expect } from 'vitest';
import {
  CUSTOM_KEY, CUSTOM_LOCATIONS, CUSTOM_WEATHERS, CUSTOM_TARGETS, DEFAULT_CUSTOM,
  sanitizeCustom, buildCustomRunSpec,
} from '../../js/core/custom.js';
import { CFG, DIFFICULTY, WEATHER_PROFILES } from '../../js/config.js';
import { Run } from '../../js/core/run.js';
import { weatherAt, nextWeather } from '../../js/core/weather.js';
import { shouldRun, replayed } from '../../js/core/tutorial.js';

function dropToFloor(run: Run, maxFloors: number, maxSeconds = 180): void {
  for (let i = 0; i < maxSeconds / CFG.DT && !run.over && run.tower.n < maxFloors; i++) {
    const b = run.block, T = run.tower;
    if (b && b.state === 'hang') {
      const top = T.n ? T.top() : { x: T.bx, z: T.bz };
      const h = run.hook;   // S0011 01: aim ahead by the lead the balance bot uses (the block keeps part of the hook speed); the wind leans the hook in z, so z only has to be near
      if (h && Math.abs(h.x + h.vx * 0.175 - top.x) < 0.15 && Math.abs(b.z - top.z) < 1.0) run.drop();
    }
    run.step(CFG.DT);
    run.drain();
  }
}

describe('custom constants and sanitizeCustom', () => {
  it('defines all 5 Kosice plots plus Newtown, Auto + 8 fixed weathers, and 6 target presets', () => {
    expect(CUSTOM_KEY).toBe('skyline_custom_v1');
    expect(CUSTOM_LOCATIONS.map((l) => l.id)).toEqual(['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral', 'newtown']);
    expect(CUSTOM_WEATHERS.map((w) => w.id)).toEqual(['auto', 'clear', 'partly', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'storm']);
    expect(CUSTOM_TARGETS.map((t) => t.value)).toEqual([12, 16, 20, 30, 50, null]);
  });

  it('sanitizes invalid inputs to defaults while preserving valid fields', () => {
    expect(sanitizeCustom(null)).toEqual(DEFAULT_CUSTOM);
    expect(sanitizeCustom('bad')).toEqual(DEFAULT_CUSTOM);
    expect(sanitizeCustom([])).toEqual(DEFAULT_CUSTOM);
    expect(sanitizeCustom({ location: 'mars', weather: 'typhoon', target: 99 })).toEqual(DEFAULT_CUSTOM);
    expect(sanitizeCustom({ location: 'kulturpark', weather: 'bad', target: 12 })).toEqual({ location: 'kulturpark', weather: 'auto', target: 12 });
    expect(sanitizeCustom({ location: 'kosice:juzna', weather: 'snow', target: 'infinite' })).toEqual({ location: 'juzna', weather: 'snow', target: null });
    expect(sanitizeCustom({ location: 'newtown', weather: 'storm', target: 50 })).toEqual({ location: 'newtown', weather: 'storm', target: 50 });
  });
});

describe('buildCustomRunSpec', () => {
  it('resolves Kosice plots with their themed kit, plot params, and plot weather profile in Auto mode', () => {
    const spec = buildCustomRunSpec({ location: 'kulturpark', weather: 'auto', target: 12 });
    expect(spec.cityId).toBe('kosice');
    expect(spec.plotId).toBe('kulturpark');
    expect(spec.themedPlotId).toBe('kulturpark');
    expect(spec.buildingType).toBe('hotel');
    expect(spec.windScale).toBe(0.9);
    expect(spec.plot.camYaw).toBe(120);
    expect(spec.plot.camScale ?? 1).toBe(1);   // S0009 02: one framing for every plot
    expect(spec.endless).toBe(false);
    expect(spec.target).toBe(12);
    expect(spec.level.target).toBe(12);
    expect(spec.level.events).toEqual([]);
    expect(spec.weatherProfile).toBe(WEATHER_PROFILES.kulturpark);
  });

  it('resolves Newtown to its plaza plot, endless weather profile, and null themedPlotId', () => {
    const spec = buildCustomRunSpec({ location: 'newtown', weather: 'auto', target: null });
    expect(spec.cityId).toBe('newtown');
    expect(spec.plotId).toBe('plaza');
    expect(spec.themedPlotId).toBeNull();
    expect(spec.endless).toBe(true);
    expect(spec.target).toBeNull();
    expect(spec.weatherProfile).toBe(WEATHER_PROFILES.endless);
  });

  it('locks fixed weather to a single constant segment with no profile', () => {
    const spec = buildCustomRunSpec({ location: 'hlavna-south', weather: 'snow', target: 20 });
    expect(spec.weatherProfile).toBeUndefined();
    expect(spec.level.weather).toEqual([{ fromFloor: 0, kind: 'snow' }]);
    expect(spec.endless).toBe(false);
  });
});

describe('Run integration for custom mode', () => {
  it('keeps fixed weather locked with Run.nextWeather() === null for both finite and infinite runs', () => {
    for (const target of [12, null] as const) {
      const spec = buildCustomRunSpec({ location: 'kulturpark', weather: 'snow', target });
      const run = new Run(DIFFICULTY.easy, {
        level: spec.level, endless: spec.endless, windScale: spec.windScale, weatherProfile: spec.weatherProfile, weatherSeed: 42,
      });
      expect(run.wx.kind).toBe('snow');
      expect(run.nextWeather()).toBeNull();
      expect(weatherAt(run.level, 0, run.endless)).toMatchObject({ kind: 'snow', seg: 0, mult: 1 });
      expect(weatherAt(run.level, 30, run.endless)).toMatchObject({ kind: 'snow', seg: 0, mult: 1 });
      expect(nextWeather(run.level, 15, run.endless)).toBeNull();
    }
  });

  it('completes cleanly when a finite target is reached', () => {
    const spec = buildCustomRunSpec({ location: 'kulturpark', weather: 'snow', target: 12 });
    const run = new Run(DIFFICULTY.easy, {
      level: spec.level, endless: spec.endless, windScale: spec.windScale, weatherProfile: spec.weatherProfile, weatherSeed: 7,
    });
    dropToFloor(run, 12);
    expect(run.over).toBe(true);
    expect(run.tower.n).toBe(12);
    expect(run.result?.completed).toBe(true);
    expect(run.result?.stars).toBeGreaterThanOrEqual(1);
    expect(run.result?.worstWeather).toBe('snow');
  });

  it('uses deterministic seeded weather draw when weather is Auto', () => {
    const spec = buildCustomRunSpec({ location: 'cathedral', weather: 'auto', target: null });
    const a = new Run(DIFFICULTY.normal, {
      level: spec.level, endless: spec.endless, windScale: spec.windScale, weatherProfile: spec.weatherProfile, weatherSeed: 123,
    });
    const b = new Run(DIFFICULTY.normal, {
      level: spec.level, endless: spec.endless, windScale: spec.windScale, weatherProfile: spec.weatherProfile, weatherSeed: 123,
    });
    expect(a.wx.kind).toBe('clear');
    expect(a.nextWeather()).not.toBeNull();
    expect(a.level?.weather).toEqual(b.level?.weather);
  });

  it('never triggers tutorial when mode is custom', () => {
    expect(shouldRun(replayed(), { mode: 'custom', cityId: 'kosice', plotId: 'terasa' })).toBe(false);
  });
});
