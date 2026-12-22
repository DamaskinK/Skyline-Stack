// S0040: one arm of a junction has one crossing: the zebras over the carriageways of a street that one footway runs over lie on one line, in one direction, on one grid of stripes.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crossingLines, lineOf, pieces, stripesOf } from '../../js/core/crossing-lines.js';
import { buildRoadPlan, STOP_GAP, ZEBRA_DEPTH } from '../../js/core/road-plan.js';
import type { RoadCrossing } from '../../js/core/road-plan.js';
import type { OsmExtract } from '../../js/types.js';

const planOf = (id: string) => buildRoadPlan(JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract, { clear: () => true });
const PLOTS = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'].map((id) => ({ id, plan: planOf(id) }));
const linesOf = (cs: RoadCrossing[]): RoadCrossing[][] => { const m = new Map<number, RoadCrossing[]>(); for (const c of cs) if (c.line !== undefined) m.set(c.line, [...(m.get(c.line) ?? []), c]); return [...m.values()]; };

describe('the nodes of one crossing', () => {
  const nodes = [{ x: 0, z: 0 }, { x: 8, z: 0.4 }, { x: 16, z: 0 }, { x: 16, z: 14 }];
  it('are those strung on one straight footway', () => {
    expect(crossingLines(nodes, [[-5, 0, 0, 0, 8, 0.4, 16, 0, 16, 14]])).toEqual([[0, 1, 2]]);
  });
  it('are not joined round a corner or without a footway', () => {
    expect(crossingLines([nodes[0], nodes[3]], [[0, 0, 16, 0, 16, 14]])).toEqual([]);
    expect(crossingLines(nodes, [])).toEqual([]);
  });
  it('take the direction square to the widest street', () => {
    const l = lineOf(nodes, [0, 1, 2], [{ node: 0, tx: 0.1, tz: 0.995, w: 10 }, { node: 1, tx: 0.5, tz: 0.866, w: 6 }]);
    expect(Math.abs(l.ux * 0.1 + l.uz * 0.995)).toBeLessThan(1e-9);
  });
});

describe('the pieces of a crossing', () => {
  it('stand on one grid and touch each other', () => {
    const p = pieces(0.3, 14.6, [3.5, 10], [3.5, 3.5]); expect(p).not.toBeNull();
    const [a, b] = p as [number, number][]; expect(a[1]).toBeCloseTo(b[0], 9);
    for (const q of [a, b]) expect(q[1] - q[0]).toBeCloseTo(Math.round(q[1] - q[0]), 9);
    expect(stripesOf(a[1] - a[0])).toHaveLength(Math.round(a[1] - a[0]));
  });
  it('are none where there is no room', () => { expect(pieces(0, 3, [1, 2], [1, 1])).toBeNull(); });
});

describe('the crossings of the plots', () => {
  for (const { id, plan } of PLOTS) {
    const zebras = plan.crossings.filter((c) => c.kind === 'zebra'), lines = linesOf(zebras);
    it(`${id}: the pieces of one crossing are parallel and in line`, () => {
      for (const g of lines) for (const c of g) {
        expect(Math.abs(c.tx * g[0].tz - c.tz * g[0].tx)).toBeLessThan(1e-6);
        expect(Math.abs((c.x - g[0].x) * g[0].tx + (c.z - g[0].z) * g[0].tz)).toBeLessThan(1e-6);
        expect(c.w).toBeCloseTo(Math.round(c.w), 6);
      }
    });
    it(`${id}: the stop line stands parallel to the crossing, at an even distance`, () => {
      for (const s of plan.stopLines) {
        const z = zebras.filter((c) => c.junction === s.junction && c.arm === s.arm && c.line !== undefined)[0]; if (!z) continue;
        expect(Math.abs(Math.sin(s.rot) * z.tz - Math.cos(s.rot) * z.tx)).toBeLessThan(1e-6);
        expect(Math.abs((s.x - z.x) * z.tx + (s.z - z.z) * z.tz)).toBeCloseTo(ZEBRA_DEPTH / 2 + STOP_GAP, 1);
      }
    });
    it(`${id}: no two zebras side by side on one street lie at different angles`, () => {
      for (let i = 0; i < zebras.length; i++) for (let k = 0; k < i; k++) {
        const A = zebras[i], B = zebras[k], dx = B.x - A.x, dz = B.z - A.z, cos = Math.abs(A.tx * B.tx + A.tz * B.tz); if (cos < 0.9 || cos > Math.cos(4 * Math.PI / 180)) continue;
        expect(Math.abs(-dx * A.tz + dz * A.tx) - (A.w + B.w) / 2 > 2 || Math.abs(dx * A.tx + dz * A.tz) > ZEBRA_DEPTH, `${A.node} ${B.node}`).toBe(true);
      }
    });
  }
  it('Terasa: the junction by Galeria has one crossing on its north arm and one on its east arm', () => {
    const near = PLOTS[0].plan.crossings.filter((c) => c.kind === 'zebra' && Math.hypot(c.x - 203, c.z + 95) < 22);
    expect(new Set(near.map((c) => c.line)).size).toBe(2); expect(near).toHaveLength(6); expect(near.every((c) => c.line !== undefined)).toBe(true);
  });
});
