// S0040: the draw distances of small things: one table, High never below what the plot, the free camera and the approach need, Low as before, Custom drives them.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fadeOut, LOD_STRETCH, pixelRange, rangeLevel, rangeOf, RANGES } from '../../js/core/draw-range.js';
import type { RangeKind } from '../../js/core/draw-range.js';

const kinds = Object.keys(RANGES) as RangeKind[];
describe('draw distances', () => {
  it('High sees farther than Medium, Medium farther than Low, and Low is what it was', () => {
    for (const k of kinds) { expect(RANGES[k].high, k).toBeGreaterThan(RANGES[k].medium); expect(RANGES[k].medium, k).toBeGreaterThan(RANGES[k].low); }
    expect(Object.fromEntries(kinds.map((k) => [k, RANGES[k].low]))).toEqual({ view: 650, detail: 0, flightView: 650, flightDetail: 0, finaleDetail: 0, tall: 0, small: 0, props: 340, shoppers: 300, kids: 170, lamps: 100 });
    expect(LOD_STRETCH.low).toBe(1);
  });
  it('from the building site of Terasa the plaza of Galeria is complete: furniture, shoppers and the fine model', () => {
    const d = Math.hypot(239.3, 190.5) + 60;       // the site to the origin of the model, and the camera behind the tower
    for (const k of ['props', 'shoppers'] as const) for (const l of ['high', 'medium'] as const) expect(rangeOf(k, l), `${k} ${l}`).toBeGreaterThan(1.5 * d);
    expect(250 * LOD_STRETCH.high).toBeGreaterThan(2 * d); expect(250 * LOD_STRETCH.medium).toBeGreaterThan(d);
  });
  it('on High a thing goes when it is about two pixels high, not before', () => {
    expect(pixelRange(1)).toBeCloseTo(579, 0);
    expect(RANGES.small.high).toBeGreaterThan(pixelRange(0.9)); expect(RANGES.lamps.high).toBeGreaterThan(pixelRange(0.26)); expect(RANGES.shoppers.high).toBeGreaterThan(pixelRange(1.7));
    expect(RANGES.tall.high).toBeGreaterThanOrEqual(RANGES.view.high);       // a lamp stands wherever its street is drawn
  });
  it('things shrink away over the last seventh of their range', () => {
    expect(fadeOut(0, 700)).toBe(1); expect(fadeOut(600, 700)).toBeCloseTo(1, 6); expect(fadeOut(650, 700)).toBeCloseTo(0.5, 6); expect(fadeOut(701, 700)).toBe(0);
  });
  it('Custom: the row of the draw distance decides', () => {
    expect([4000, 12000, 30000].map((d) => rangeLevel('high', true, d))).toEqual(['short', 'medium', 'high']);
    expect(rangeLevel('medium', true, 30000)).toBe('high'); expect(rangeLevel('medium', false, 30000)).toBe('medium');
    expect([4000, 12000, 30000].map((d) => rangeLevel('low', true, d))).toEqual(['low', 'low', 'medium']);
    for (const k of kinds) expect(RANGES[k].short, k).toBeLessThanOrEqual(RANGES[k].medium);
  });
  it('no module hides a thing at a distance of its own', () => {
    const own = readdirSync('js/landmarks').filter((f) => f.endsWith('.ts')).filter((f) => /addLevel\(new THREE\.Object3D\(\), (low|\d{3})/.test(readFileSync(`js/landmarks/${f}`, 'utf8')));
    expect(own).toEqual([]);
  });
});
