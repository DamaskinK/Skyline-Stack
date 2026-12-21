// S0017 01: the tower a plot keeps is the one the player built (block kinds, offsets, crown), not a stand-in.
import { describe, it, expect } from 'vitest';
import { levelOf, need } from './helpers.js';
import { recordCityPlot, cityProgress, sanitizeDistrict, emptyDistrictProgress } from '../../js/core/district-progress.js';
import { shapeOf, floorLook } from '../../js/core/tower-shape.js';

const D = need(levelOf('kosice').district);
const run = (h: number, tower?: ReturnType<typeof shapeOf>) => ({ height: h, reached: true, livesLost: 0, perfects: 9, landings: 12, tower });
const floors = (n: number, kinds: Record<number, 'heavy' | 'light' | 'bouncy' | 'golden'> = {}) =>
  Array.from({ length: n }, (_, i) => ({ x: i * 0.1234, z: -i * 0.05, m: 1, type: kinds[i] ?? 'normal' as const }));

describe('the built tower of a plot', () => {
  it('keeps block kinds and offsets (to the centimetre) and the crown of a reached target', () => {
    const s = shapeOf(floors(3, { 1: 'golden' }), true);
    expect(s).toEqual({ k: ['normal', 'golden', 'normal'], x: [0, 0.12, 0.25], z: [0, -0.05, -0.1], crown: true });
    expect(shapeOf(floors(2), false).crown).toBe(false);
  });
  it('is saved with the best run and survives the store', () => {
    const p1 = recordCityPlot(emptyDistrictProgress(), 'kosice', D, 'terasa', run(12, shapeOf(floors(12, { 4: 'heavy' }), true)));
    const t1 = need(cityProgress(p1, 'kosice').plots.terasa.tower);
    expect(t1.k[4]).toBe('heavy');
    expect(sanitizeDistrict(JSON.parse(JSON.stringify(p1)))).toEqual(p1);
    // a lower run does not replace the best tower; a new best does
    const p2 = recordCityPlot(p1, 'kosice', D, 'terasa', run(10, shapeOf(floors(10), true)));
    expect(need(cityProgress(p2, 'kosice').plots.terasa.tower).k).toHaveLength(12);
    const p3 = recordCityPlot(p2, 'kosice', D, 'terasa', run(13, shapeOf(floors(13, { 0: 'light' }), true)));
    expect(need(cityProgress(p3, 'kosice').plots.terasa.tower).k[0]).toBe('light');
  });
  it('drops a broken tower record but keeps the plot', () => {
    for (const bad of [5, { k: 'x' }, { k: ['normal', 'rocket'], x: [0, 0], z: [0, 0] }, { k: ['normal'], x: [0, 1], z: [0] }, { k: ['normal'], x: [NaN], z: [0] }]) {
      const p = sanitizeDistrict({ v: 2, cities: { kosice: { plots: { terasa: { stars: 3, bestHeight: 12, residents: 1, counted: true, tower: bad } } } } });
      expect(p.cities.kosice.plots.terasa.bestHeight).toBe(12);
      expect(p.cities.kosice.plots.terasa.tower).toBeUndefined();
    }
  });
  it('dresses each floor as the run did: every floor in the plot theme, special blocks set apart by their style (S0019 02)', () => {
    expect(floorLook('normal', 0, 'panel')).toEqual({ color: 0x4f7cff, golden: false, style: 'panel', themed: true });
    expect(floorLook('normal', 12, 'panel').color).toBe(0xf0eadb);
    expect(floorLook('heavy', 3, 'panel')).toEqual({ color: 0x3a404c, golden: false, style: 'heavy', themed: true });
    expect(floorLook('bouncy', 3, 'glass')).toEqual({ color: 0xff5fa2, golden: false, style: 'bouncy', themed: true });
    expect(floorLook('golden', 3, 'glass')).toEqual({ color: 0xffc531, golden: true, style: '', themed: true });
  });
});
