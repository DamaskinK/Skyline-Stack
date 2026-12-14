import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { planNearRing, auditPlan } from '../../js/core/placement.js';
import { lightState, PHASE } from '../../js/core/street-detail.js';
import { pointInRing, pointLine } from '../../js/core/geometry2d.js';

const dir = 'assets/levels/kosice/plots/';
describe('street detail (S0004 03)', () => {
  for (const f of readdirSync(dir)) {
    it(`${f}: kerbs, crossings and markings are planned and the audit stays clean`, () => {
      const plan = planNearRing(JSON.parse(readFileSync(dir + f, 'utf8'))), d = plan.detail;
      expect(d.kerbs.length).toBeGreaterThan(500);
      expect(d.zebras.length).toBeGreaterThanOrEqual(f === 'cathedral.json' ? 3 : 6);       // S0007 02: the real zebras (the cathedral square has four on carriageways)
      expect(d.dashes.length).toBeGreaterThan(20);
      expect(auditPlan(plan)).toEqual([]);
    });
  }
  it('traffic lights alternate: never green for both groups, amber between', () => {
    const l = { x: 0, z: 0, arms: [], offset: 3 };
    for (let t = 0; t < PHASE.period * 2; t += 0.5) expect(lightState(l, 0, t) === 0 && lightState(l, 1, t) === 0).toBe(false);
    const seen = new Set<number>(); for (let t = 0; t < PHASE.period; t += 0.5) seen.add(lightState(l, 0, t));
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });
});

// S0007 06: a car-park aisle is not a street: inside a surface car park it gets no kerb (the bays touch it) and no paint (the bay lines are the car park's only lines)
describe('car-park aisles', () => {
  const ids = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
  for (const id of ids) it(`${id}: no kerb and no road marking on an aisle inside a surface car park`, () => {
    const osm = JSON.parse(readFileSync(`${dir}${id}.json`, 'utf8')), plan = planNearRing(osm);
    const lots = (osm.parking as { p: number[]; pk?: string }[]).filter((p) => p.pk === 'surface').map((p) => p.p);
    const aisles = (osm.roads as { p: number[]; w: number; tg?: Record<string, string> }[]).filter((r) => r.tg?.service === 'parking_aisle');
    const inLot = (x: number, z: number): boolean => lots.some((q) => pointInRing(q, x, z));
    const onAisle = (x: number, z: number): boolean => aisles.some((r) => pointLine(x, z, r.p) < r.w / 2 + 0.4) && inLot(x, z);
    const kerbs = plan.detail.kerbs.filter((k) => onAisle((k[0] + k[2]) / 2, (k[1] + k[3]) / 2)).length;
    let paint = 0; for (const m of plan.roads?.markings ?? []) for (let i = 0; i < m.p.length; i += 2) if (onAisle(m.p[i], m.p[i + 1]) && !(plan.osm.roads as { k: string; p: number[]; w: number }[]).some((r) => (r.k === 'main' || r.k === 'street') && pointLine(m.p[i], m.p[i + 1], r.p) < r.w / 2)) paint++;
    expect(aisles.length).toBeGreaterThan(0);
    expect({ kerbs, paint }).toEqual({ kerbs: 0, paint: 0 });
  });
});
