// S0033 03: no pavement ends square in the middle of a lawn (js/core/walk-ends.ts): on small made-up grounds, and on every Kosice plot what the rule adds and leaves out.
import { walled } from '../../js/core/courts.js';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AHEAD, JOIN, joinPavements, PIECE } from '../../js/core/walk-ends.js';
import type { Ground, Pavement } from '../../js/core/walk-ends.js';
import { planNearRing, towerCircles } from '../../js/core/placement.js';
import type { Plan } from '../../js/core/placement.js';
import { nearRingSites, modelParkRings, pavedRings, buildingTrims, woodRings, squareSpec } from '../../js/core/landmark-sites.js';
import { lineLength, pointInRing } from '../../js/core/geometry2d.js';
import { cityById } from '../../js/levels.js';
import type { OsmExtract } from '../../js/types.js';

const no = (): boolean => false;
const ground = (g: Partial<Ground> = {}): Ground => ({ road: no, bed: no, wall: no, water: no, square: no, bike: no, zebra: no, edge: no, ...g });
const walk = (p: number[]): Pavement => ({ p, w: 2.2, made: true }), way = (p: number[]): Pavement => ({ p, w: 2.5, made: false });
const cross = way([0, -40, 0, 40]);       // a footway along x = 0

describe('the ends of pavements', () => {
  it('a planned sidewalk that stops short of a footway goes on to it', () => {
    const { ways, joins } = joinPavements([cross, walk([1, 0, 30, 0, 36, 0]), way([42, -40, 42, 40])], ground()), p = ways[1]?.p as number[];
    expect(joins).toHaveLength(0);
    expect(p[p.length - 2]).toBeGreaterThan(40.7);
    expect(p[p.length - 1]).toBeCloseTo(0, 5);
  });
  it('one that lies loose between two footways is cut back to the last one it touches, or left out', () => {
    expect(joinPavements([cross, walk([0, 0, 30, 0]), way([20, -3, 20, -40])], ground()).ways[1]?.p.slice(-2)[0]).toBeLessThan(22);
    expect(joinPavements([walk([100, 0, 130, 0])], ground()).ways[0]).toBeNull();
  });
  it('nothing is changed across the border of two city tiles, whatever lies far from it', () => {
    const line = (x: number): boolean => Math.abs(x - 15) < 2, w = walk([0, 0, 30, 0]);
    expect(joinPavements([w], ground()).ways[0]).toBeNull();
    const p = joinPavements([w], ground({ line })).ways[0]?.p as number[]; expect(Math.min(p[0], p[p.length - 2])).toBeLessThan(13.1); expect(Math.max(p[0], p[p.length - 2])).toBeGreaterThan(16.4);
    const { ways, joins } = joinPavements([walk([0, 0, 12, 0]), way([18, -40, 18, 40]), way([-1, -40, -1, 40])], ground({ line })); expect(joins).toHaveLength(0); expect(Math.max(...(ways[0]?.p ?? [0]).filter((_, i) => i % 2 === 0))).toBeLessThan(13.1);
  });
  it('one that runs beside another pavement and ends loose is left out', () => {
    expect(joinPavements([way([-40, 4, 80, 4]), walk([0, 0, 30, 0])], ground()).ways[1]).toBeNull();
  });
  it('a footway goes the last metres to a door, a street or a pavement, not through a wall or over water', () => {
    const wall = (x: number): boolean => x > 32;
    const door = joinPavements([cross, way([0, 0, 30, 0])], ground({ wall })).joins;
    expect(door).toHaveLength(1);
    expect(door[0].p.slice(-2)[0]).toBeGreaterThan(31.8);
    expect(door[0].p.slice(-2)[0]).toBeLessThan(32.1);
    expect(joinPavements([cross, way([0, 0, 30, 0])], ground({ road: (x) => x > 32 })).joins[0].p.slice(-2)[0]).toBeGreaterThan(32);
    expect(joinPavements([cross, way([0, 0, 30, 0])], ground({ water: (x) => x > 31, wall: (x) => x > 32 })).joins).toHaveLength(0);
    expect(joinPavements([cross, way([0, 0, 30, 0])], ground({ wall: (x) => x > 30 + AHEAD + JOIN })).ways[1]).not.toBeNull();
  });
  it('an end at a crossing, at the site or at the border of the extract is left alone', () => {
    for (const g of [{ zebra: (x: number): boolean => x > 28 }, { edge: (x: number): boolean => x > 28 }]) {
      const got = joinPavements([cross, walk([0, 0, 30, 0])], ground(g));
      expect(got.ways[1]?.p).toEqual([0, 0, 30, 0]); expect(got.joins).toHaveLength(0);
    }
  });
});

const city = cityById('kosice'), plots = city?.district?.plots ?? [];
const planOf = (id: string): Plan => {
  const c = city?.site as { lat: number; lon: number }, p = plots.find((q) => q.id === id)?.site as { lat: number; lon: number }, off = { x: (p.lon - c.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), z: -(p.lat - c.lat) * 111320 };
  const osm = JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, sites = nearRingSites('kosice', off);
  return planNearRing(osm, { towers: towerCircles(city?.site, plots, id, osm.half), landmarks: sites.landmarks, modelParks: modelParkRings('kosice', off), paved: pavedRings('kosice', off), trims: buildingTrims('kosice', off), woods: woodRings('kosice', off), lots: sites.lots, ground: sites.ground, square: squareSpec('kosice', off) });
};
describe('every Kosice plot', () => {
  it.each(plots.map((p) => p.id))('%s: what is added stays short and out of the houses, what is left out is a short piece nobody walks', (id) => {
    const plan = planOf(id), walls = [...plan.site.buildings, ...walled(plan.site.landmarks, plan.site.open, plan.site.courts)];
    expect(plan.walkEnds?.length).toBeGreaterThan(10);
    for (const w of plan.walkEnds ?? []) {
      expect(lineLength(w.p)).toBeLessThan(JOIN + 1.5);
      const [x0, z0, x1, z1] = w.p.slice(-4), l = Math.hypot(x1 - x0, z1 - z0), t = 1 - 0.12 / l;       // against the wall, at most a hand into it
      expect(walls.some((b) => pointInRing(b.r, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))).toBe(false);
    }
    for (const r of plan.noWalks ?? []) expect(lineLength(r.p)).toBeLessThan(PIECE + 1);
  }, 30000);
});
