// The road plan (S0007 01): plot data in, road plan out. What the player sees of the roads (continuous lane dashes and edge lines, zebras only on
// real crossings, smooth bike lanes, the real number of lanes) is checked here on small synthetic extracts and on Terasa's real data.
import { describe, expect, it } from 'vitest';
import { BIKE_MIN, buildRoadPlan, dashPieces, EDGE_IN, LINE_SHIFT, MIN_PIECE, ZEBRA_DEPTH, zebraOverlap } from '../../js/core/road-plan.js';
import { junctionFills } from '../../js/core/junction-fill.js';
import { pointInRing, pointSeg, ringBox, segsCross } from '../../js/core/geometry2d.js';
import { need } from './helpers.js';
import { planNearRing } from '../../js/core/placement.js';
import type { Marking, RoadCrossing, RoadPlan } from '../../js/core/road-plan.js';
import type { OsmExtract, OsmRoad } from '../../js/types.js';

const KINK_DEG = 10;      // a marking or bike strip never turns more than this at one vertex (a smooth bend turns a few degrees per vertex)
const GAP_TOL = 0.6;      // m: paint may be missing over this much without a reason (a junction, a crossing, another carriageway)

const extract = (roads: OsmRoad[], more: Partial<OsmExtract> = {}): OsmExtract => ({ half: 250, roads, buildings: [], parks: [], water: [], ...more });
const turns = (p: number[]): number[] => {
  const out: number[] = [];
  for (let i = 2; i + 3 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1];
    if (Math.hypot(ax, az) < 1e-6 || Math.hypot(bx, bz) < 1e-6) continue;
    out.push(Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 180 / Math.PI);
  }
  return out;
};
const length = (p: number[]): number => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
const of = (plan: RoadPlan, kind: Marking['kind']): Marking[] => plan.markings.filter((m) => m.kind === kind);

describe('road plan: one street drawn in two OSM ways', () => {
  // a two-way street, 2 lanes, drawn as two ways that meet at a node with a 12 degree bend (OSM splits streets at every tag change)
  const bend = 12 * Math.PI / 180, L = 60;
  const a: OsmRoad = { k: 'street', w: 7, p: [-L, 0, 0, 0], ln: 2, tg: { lanes: '2' } };
  const b: OsmRoad = { k: 'street', w: 7, p: [0, 0, L * Math.cos(bend), L * Math.sin(bend)], ln: 2, tg: { lanes: '2' } };
  const plan = buildRoadPlan(extract([a, b]));

  it('is one carriageway with one lane each way', () => {
    expect(plan.carriageways).toHaveLength(1);
    expect(plan.carriageways[0].parts.map((p) => p.lanes.map((l) => l.dir))).toEqual([[-1, 1], [-1, 1]]);
  });
  it('has one unbroken centre line and two unbroken edge lines over the whole length, without a kink at the node', () => {
    const centre = of(plan, 'centre'), edges = of(plan, 'edge');
    expect(centre).toHaveLength(1);
    expect(edges).toHaveLength(2);
    for (const m of [...centre, ...edges]) {
      expect(length(m.p)).toBeGreaterThan(2 * L - 2);
      expect(Math.max(...turns(m.p))).toBeLessThanOrEqual(KINK_DEG);
    }
  });
  it('keeps the dash rhythm across the node (dashes do not restart where the ways meet)', () => {
    const [m] = of(plan, 'centre'), pieces = dashPieces(m);
    expect(pieces.length).toBeGreaterThan(10);
    const starts = pieces.map((q) => [q[0], q[1]]);
    for (let i = 1; i < starts.length; i++) expect(Math.hypot(starts[i][0] - starts[i - 1][0], starts[i][1] - starts[i - 1][1])).toBeCloseTo(9, 0);
  });
});

describe('road plan: lanes as OSM tags them', () => {
  it('a one-way street drawn against its travel direction runs the way the cars go, with its three lanes and two dashed dividers, no centre line', () => {
    const plan = buildRoadPlan(extract([{ k: 'street', w: 10.2, p: [80, 0, 0, 0], ow: 1, ln: 3, tg: { lanes: '3', oneway: 'yes' } }, { k: 'street', w: 10.2, p: [-80, 0, 0, 0], ow: -1, ln: 3, tg: { lanes: '3', oneway: '-1' } }].reverse() as OsmRoad[]));
    expect(plan.carriageways).toHaveLength(1);
    const c = plan.carriageways[0];
    expect(c.p[0]).toBeGreaterThan(c.p[c.p.length - 2]);       // runs west, as the traffic does
    for (const part of c.parts) expect(part.lanes.map((l) => l.dir)).toEqual([1, 1, 1]);
    expect(of(plan, 'centre')).toHaveLength(0);
    expect(of(plan, 'lane')).toHaveLength(2);
  });
  it('a two-way street with lanes:forward=2, lanes:backward=1: the centre line splits one lane from two, one dashed divider among the two', () => {
    const plan = buildRoadPlan(extract([{ k: 'street', w: 10.2, p: [0, 0, 100, 0], ln: 3, tg: { lanes: '3', 'lanes:forward': '2', 'lanes:backward': '1' } }]));
    const lanes = plan.carriageways[0].parts[0].lanes;
    expect(lanes.map((l) => l.dir)).toEqual([-1, 1, 1]);
    const [centre] = of(plan, 'centre');
    expect(centre.p[1]).toBeCloseTo(-10.2 / 2 + 10.2 / 3, 1);       // one lane width right of the left edge (+z is right of east)
    expect(of(plan, 'lane')).toHaveLength(1);
  });
  it('a bus lane: busway:right=lane and bus:lanes mark the right-most lane of the travel direction', () => {
    const one = buildRoadPlan(extract([{ k: 'street', w: 7, p: [0, 0, 100, 0], ow: 1, ln: 2, tg: { lanes: '2', oneway: 'yes', 'busway:right': 'lane' } }]));
    expect(one.carriageways[0].parts[0].lanes.map((l) => l.kind)).toEqual(['general', 'bus']);
    const two = buildRoadPlan(extract([{ k: 'street', w: 13.6, p: [0, 0, 100, 0], ln: 4, tg: { lanes: '4', 'lanes:forward': '2', 'lanes:backward': '2', 'bus:lanes:forward': '|designated', 'bus:lanes:backward': '|designated' } }]));
    expect(two.carriageways[0].parts[0].lanes.map((l) => `${l.dir}${l.kind}`)).toEqual(['-1bus', '-1general', '1general', '1bus']);
    expect(of(two, 'lane').every((m) => m.bus)).toBe(true);
    expect(of(two, 'lane').every((m) => !m.dash)).toBe(true);        // the bus-lane divider is a solid line (developer default, S0007 02)
    expect(of(two, 'centre').every((m) => m.dash)).toBe(true);
  });
  it('turn lanes (S0007 08): turn:lanes gives each lane the turns OSM allows from it, left to right along the travel direction', () => {
    const one = buildRoadPlan(extract([{ k: 'street', w: 10.2, p: [0, 0, 100, 0], ow: 1, ln: 3, tg: { lanes: '3', oneway: 'yes', 'turn:lanes': 'left|through|through;right' } }]));
    expect(one.carriageways[0].parts[0].lanes.map((l) => l.turn)).toEqual(['left', 'through', 'through;right']);
    const two = buildRoadPlan(extract([{ k: 'street', w: 13.6, p: [0, 0, 100, 0], ln: 4, tg: { lanes: '4', 'lanes:forward': '2', 'lanes:backward': '2', 'turn:lanes:forward': 'left|right', 'turn:lanes:backward': 'through|right' } }]));
    // across the road from its left: the backward lanes seen against their travel (right one first), then the forward lanes
    expect(two.carriageways[0].parts[0].lanes.map((l) => `${l.dir}${l.turn}`)).toEqual(['-1right', '-1through', '1left', '1right']);
    const none = buildRoadPlan(extract([{ k: 'street', w: 7, p: [0, 0, 100, 0], ln: 2, tg: { lanes: '2' } }]));
    expect(none.carriageways[0].parts[0].lanes.every((l) => l.turn === undefined)).toBe(true);
  });
});

describe('road plan: a T junction with a signal and a crossing near it', () => {
  // a street east-west split at the junction node, a side street south from it with a signal 12 m down, a marked crossing on the east arm 14 m from the node
  const main = (p: number[]): OsmRoad => ({ k: 'street', w: 7, p, ln: 2, tg: { lanes: '2' } });
  const plan = buildRoadPlan(extract([main([-100, 0, 0, 0]), main([0, 0, 100, 0]), { k: 'street', w: 7, p: [0, 0, 0, 80], ln: 2, tg: { lanes: '2' } }], {
    crossings: [{ p: [14, 0], c: 'uncontrolled', m: 'zebra' }, { p: [60, 0], c: 'unmarked' }], signals: [{ p: [0, 12] }],
  }));
  it('is one signalled junction with three arms: the street through it in one phase, the side street in the other', () => {
    expect(plan.junctions).toHaveLength(1);
    const j = plan.junctions[0];
    expect(j.signal).toBe(true);
    expect(j.arms).toHaveLength(3);
    const east = j.arms.find((a) => a.tx > 0.9), west = j.arms.find((a) => a.tx < -0.9), south = j.arms.find((a) => a.tz > 0.9);
    expect(east?.group).toBe(west?.group);
    expect(south?.group).not.toBe(east?.group);
  });
  it('draws a zebra on the marked crossing node, none on the unmarked one, and the zebra joins the junction with the stop line before it', () => {
    const zebras = plan.crossings.filter((c) => c.kind === 'zebra');
    expect(zebras.map((c) => [Math.round(c.x), Math.round(c.z)])).toEqual([[14, 0]]);
    expect(plan.crossings.find((c) => c.kind === 'unmarked')?.node).toEqual([60, 0]);
    expect(zebras[0].junction).toBe(0);
    const east = plan.junctions[0].arms[zebras[0].arm];
    expect(east.tx).toBeGreaterThan(0.9);
    const stop = plan.stopLines.find((s) => s.junction === 0 && s.arm === zebras[0].arm);
    expect(stop).toBeDefined();
    expect(Math.hypot(need(stop).x, need(stop).z)).toBeGreaterThan(14 + ZEBRA_DEPTH / 2);
  });
  it('keeps the far edge line of the street running through the junction, cuts the near one and the centre line at the mouth', () => {
    const edges = of(plan, 'edge').filter((m) => m.cw === plan.carriageways.findIndex((c) => Math.abs(c.p[1]) < 0.01 && Math.abs(c.p[c.p.length - 1]) < 0.01));
    const north = edges.filter((m) => m.p[1] < 0), south = edges.filter((m) => m.p[1] > 0);
    expect(north.some((m) => Math.min(m.p[0], m.p[m.p.length - 2]) < -10 && Math.max(m.p[0], m.p[m.p.length - 2]) > 10)).toBe(true);
    expect(south.every((m) => Math.min(Math.abs(m.p[0]), Math.abs(m.p[m.p.length - 2])) > 3.5)).toBe(true);
    for (const m of of(plan, 'centre')) for (let i = 0; i < m.p.length; i += 2) expect(Math.hypot(m.p[i], m.p[i + 1])).toBeGreaterThan(3.5);
  });
});

describe('road plan: a street crossing a divided road at a signal', () => {
  // a divided road: two one-way carriageways 12 m apart (east-bound at z = 6, west-bound at z = -6), crossed by a two-way street at x = 0 with a signal on its south arm
  const plan = buildRoadPlan(extract([
    { k: 'street', w: 7, ow: 1, p: [-80, 6, 0, 6] }, { k: 'street', w: 7, ow: 1, p: [0, 6, 80, 6] },
    { k: 'street', w: 7, ow: 1, p: [80, -6, 0, -6] }, { k: 'street', w: 7, ow: 1, p: [0, -6, -80, -6] },
    { k: 'street', w: 7, p: [0, 60, 0, 6] }, { k: 'street', w: 7, p: [0, 6, 0, -6] }, { k: 'street', w: 7, p: [0, -6, 0, -60] },
  ] as OsmRoad[], { signals: [{ p: [0, 20] }] }));
  it('is one signalled junction of two nodes, with stop lines on the outer arms only, none in the strip between the two carriageways', () => {
    const nodes = plan.junctions.filter((j) => j.signal);
    expect(nodes).toHaveLength(2);
    expect(nodes[0].cluster).toBe(nodes[1].cluster);
    expect(plan.stopLines.length).toBeGreaterThan(0);
    for (const s of plan.stopLines) expect(Math.abs(s.z) > 6 || Math.abs(s.x) > 4, `stop line at ${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBe(true);
    for (const s of plan.stopLines) expect(Math.abs(s.z) < 6 + 3.5 + 0.1 && Math.abs(s.x) < 3.5 + 0.1, `stop line at ${s.x.toFixed(1)},${s.z.toFixed(1)} on the crossing street`).toBe(false);
  });
});

describe('road plan: a stop line beside a tram track in the street', () => {
  // a 12 m street along x with a double track in its north half (centre z = -3, bed 3.2 m) and a signalled side street to the south at x = 0
  const plan = buildRoadPlan(extract([
    { k: 'street', w: 12, p: [-100, 0, 0, 0], ln: 2, tg: { lanes: '2' } }, { k: 'street', w: 12, p: [0, 0, 100, 0], ln: 2, tg: { lanes: '2' } },
    { k: 'street', w: 7, p: [0, 0, 0, 80], ln: 2, tg: { lanes: '2' } },
  ], { signals: [{ p: [0, 12] }], rails: [{ p: [-100, -3, 100, -3] }] } as Partial<OsmExtract>));
  it('stops short of the track bed and keeps the stop lines clear of it', () => {
    const lines = plan.stopLines.filter((s) => Math.abs(Math.sin(s.rot)) > 0.9);       // the stop lines across the main street
    expect(lines.length).toBeGreaterThan(0);
    for (const s of lines) {
      const tx = Math.sin(s.rot), tz = Math.cos(s.rot);      // the line runs w m to the left of rot from (x, z)
      for (let u = 0; u <= s.w; u += 0.1) { const pz = s.z - tx * u; expect(Math.abs(pz + 3), `stop line at ${s.x.toFixed(1)},${pz.toFixed(1)} on the bed`).toBeGreaterThan(1.6 - 0.01); void tz; }
      expect(s.w).toBeGreaterThan(1.5);
    }
  });
});

describe('road plan: a cycleway across a street and up to a zebra', () => {
  // a cycleway north-south across an east-west street (no crossing there), on south to a side street with a zebra 5 m on, and a short stub between them
  const plan = buildRoadPlan(extract([
    { k: 'street', w: 7, p: [-80, 0, 80, 0] },
    { k: 'street', w: 7, p: [-80, 40, 80, 40] },
    { k: 'path', w: 2.5, bike: 2, p: [10, -60, 10, 30] },
    { k: 'path', w: 2.5, bike: 2, p: [10, 30, 10, 37], br: 0 } as OsmRoad,
  ] as OsmRoad[], { crossings: [{ p: [10, 40], c: 'uncontrolled', m: 'zebra' }] }), { clear: () => true });
  it('stops at the kerb and at the zebra only, never in open ground, and draws no short orphan piece', () => {
    const ys = plan.bikes.map((b) => [Math.min(b.p[1], b.p[b.p.length - 1]), Math.max(b.p[1], b.p[b.p.length - 1])]).sort((a, b) => a[0] - b[0]);
    expect(ys).toHaveLength(2);                                              // north of the first street, and between the two streets (the 7 m stub is part of it, the zebra ends it)
    expect(ys[0][0]).toBeCloseTo(-60, 0); expect(ys[0][1]).toBeGreaterThan(-6); expect(ys[0][1]).toBeLessThan(-3.5);
    expect(ys[1][0]).toBeGreaterThan(3.5); expect(ys[1][0]).toBeLessThan(6);
    expect(ys[1][1]).toBeLessThan(40 - ZEBRA_DEPTH / 2); expect(ys[1][1]).toBeGreaterThan(30);
    for (const b of plan.bikes) expect(length(b.p)).toBeGreaterThanOrEqual(BIKE_MIN);
  });
});

describe('road plan: a roundabout', () => {
  // a one-way ring of radius 22 m (one closed way, counter-clockwise seen on the map) and four two-way arms meeting it at its vertices
  const R = 22, n = 24, ring: number[] = [];
  for (let i = 0; i <= n; i++) { const a = -2 * Math.PI * (i % n) / n; ring.push(R * Math.cos(a), R * Math.sin(a)); }
  const arms: OsmRoad[] = [0, 6, 12, 18].map((i) => { const a = -2 * Math.PI * i / n; return { k: 'street', w: 7, p: [R * Math.cos(a), R * Math.sin(a), (R + 60) * Math.cos(a), (R + 60) * Math.sin(a)], ln: 2, tg: { lanes: '2' } }; });
  const plan = buildRoadPlan(extract([{ k: 'street', w: 8, p: ring, ow: 1, ln: 1, tg: { junction: 'roundabout', lanes: '1' } }, ...arms]));
  const loop = plan.carriageways.find((c) => c.closed);
  it('is one closed carriageway with four junctions on it', () => {
    expect(loop).toBeDefined();
    expect(plan.junctions).toHaveLength(4);
  });
  it('has an unbroken inner edge line all round without a kink, the outer edge cut at the four mouths', () => {
    const edges = of(plan, 'edge').filter((m) => m.cw === need(loop).id), inner = edges.filter((m) => Math.hypot(m.p[0], m.p[1]) < R), outer = edges.filter((m) => Math.hypot(m.p[0], m.p[1]) > R);
    expect(inner).toHaveLength(1);
    expect(length(inner[0].p)).toBeGreaterThan(2 * Math.PI * (R - 4 + EDGE_IN) * 0.97);
    expect(Math.max(...turns(inner[0].p))).toBeLessThanOrEqual(KINK_DEG);
    expect(outer).toHaveLength(4);
    for (const m of outer) expect(Math.max(...turns(m.p))).toBeLessThanOrEqual(KINK_DEG);
  });
});

describe('road plan: where carriageways end', () => {
  // a street east-west; a one-way side street from the north that ends on its line between two of its nodes (a tail cut at the street it merges into); a one-way south from
  // the street into a car park; a one-way that stops in open ground
  const plan = buildRoadPlan(extract([
    { k: 'street', w: 7, p: [-100, 0, 100, 0] },
    { k: 'street', w: 6, ow: 1, p: [-30, -80, -30, 0] },
    { k: 'street', w: 6, ow: 1, p: [30, 0, 30, 60] },
    { k: 'street', w: 6, ow: 1, p: [-60, 120, 60, 120] },
  ] as OsmRoad[], { parking: [{ p: [10, 62, 50, 62, 50, 100, 10, 100] }] }));
  const at = (x: number, z: number) => need(plan.carriageways.find((c) => Math.hypot(c.p[0] - x, c.p[1] - z) < 0.5));
  it('a way that ends on another carriageway between its nodes meets it in a junction', () => {
    const j = plan.junctions.find((q) => Math.hypot(q.x + 30, q.z) < 0.5);
    expect(j?.arms).toHaveLength(3);
    expect(at(-30, -80).ends).toEqual(['dead', 'junction']);
  });
  it('a one-way into a car park ends there (traffic enters and leaves), one that stops in open ground is dead', () => {
    expect(at(30, 0).ends).toEqual(['junction', 'parking']);
    expect(at(-60, 120).ends).toEqual(['dead', 'dead']);
  });
});

// ── Terasa's real data ──
const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const plotData = (id: string): OsmExtract => JSON.parse(fs.readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8')) as OsmExtract;
const isCarRoad = (r: OsmRoad): boolean => r.k === 'main' || r.k === 'street' || r.k === 'lane';
const distTo = (x: number, z: number, p: number[]): number => {
  let d = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return d;
};
/** Points every `step` m along a line, `off` m to its right. */
const samples = (p: number[], off: number, step = 0.5): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz); if (l < 1e-6) continue;
    const nx = -dz / l, nz = dx / l;
    for (let s = 0; s < l; s += step) out.push([p[i] + dx * s / l + nx * off, p[i + 1] + dz * s / l + nz * off]);
  }
  return out;
};

/** Does the line turn more than 60 degrees within 5 m of its point nearest to (x, z)? (The inner edge of such a corner cannot follow it.) */
const tightBend = (p: number[], x: number, z: number, reach = 5): boolean => {
  const n = p.length / 2, cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]));
  let k = 0, d = Infinity;
  for (let i = 0; i < n; i++) { const e = Math.hypot(p[2 * i] - x, p[2 * i + 1] - z); if (e < d) { d = e; k = i; } }
  let turn = 0;
  for (let i = 1; i + 1 < n; i++) {
    if (Math.abs(cum[i] - cum[k]) > reach) continue;
    const ax = p[2 * i] - p[2 * i - 2], az = p[2 * i + 1] - p[2 * i - 1], bx = p[2 * i + 2] - p[2 * i], bz = p[2 * i + 3] - p[2 * i + 1];
    turn += Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
  }
  return turn > Math.PI / 3;
};

// what each plot's OSM data holds at least (counted from the extracts; the cathedral square has no signals, no bus or tram line and few lane tags)
interface PlotMin { crossings: number; signals: number; bus: boolean; laneTags: number; marked: number; checked: number; lights: number; walks: number; dead: number }
const MIN: Record<string, PlotMin> = {
  terasa: { crossings: 40, signals: 10, bus: true, laneTags: 50, marked: 25, checked: 50, lights: 10, walks: 2, dead: 0 },
  'hlavna-south': { crossings: 80, signals: 10, bus: true, laneTags: 50, marked: 40, checked: 50, lights: 10, walks: 2, dead: 0 },
  kulturpark: { crossings: 45, signals: 4, bus: true, laneTags: 20, marked: 25, checked: 20, lights: 2, walks: 2, dead: 0 },
  juzna: { crossings: 75, signals: 15, bus: true, laneTags: 40, marked: 35, checked: 40, lights: 8, walks: 2, dead: 0 },
  cathedral: { crossings: 12, signals: 0, bus: false, laneTags: 4, marked: 4, checked: 4, lights: 0, walks: 1, dead: 6 },
};
describe.each(Object.keys(MIN))('road plan of %s (real OSM data)', (id) => {
  const osm = plotData(id), plan = buildRoadPlan(osm), zebras = plan.crossings.filter((c) => c.kind === 'zebra'), min = MIN[id];

  it('has the new OSM fields: crossing and signal nodes, route relations, lane tags', () => {
    expect(osm.crossings?.length).toBeGreaterThanOrEqual(min.crossings);
    expect(osm.signals?.length).toBeGreaterThanOrEqual(min.signals);
    expect(osm.routes?.some((r) => r.k === 'bus')).toBe(min.bus);
    expect(osm.roads.filter((r) => r.tg?.lanes).length).toBeGreaterThanOrEqual(min.laneTags);
  });
  // a node on the stripes (grown 0.3 m); a crossing OSM put on the junction node itself lies just outside the junction, on the arm its footway crosses
  const onStripes = (z: RoadCrossing, x: number, zz: number): boolean => { const dx = x - z.x, dz = zz - z.z; return Math.abs(dx * z.tx + dz * z.tz) <= ZEBRA_DEPTH / 2 + 0.3 && Math.abs(-dx * z.tz + dz * z.tx) <= z.w / 2 + 0.3; };
  const byJunction = (z: RoadCrossing, x: number, zz: number): boolean => plan.junctions.some((j) => Math.hypot(j.x - x, j.z - zz) < 0.3 && Math.hypot(j.x - z.x, j.z - z.z) < Math.max(...j.arms.map((a) => a.clear)) + ZEBRA_DEPTH + 4.5);
  // (S0040: a piece of a crossing line stands on the line, up to LINE_SHIFT m along the street from its node)
  const onLine = (z: RoadCrossing, x: number, zz: number): boolean => z.line !== undefined && Math.hypot(z.node[0] - x, z.node[1] - zz) < 0.3 && Math.abs((x - z.x) * z.tx + (zz - z.z) * z.tz) <= LINE_SHIFT + 1;
  const covers = (z: RoadCrossing, x: number, zz: number): boolean => onStripes(z, x, zz) || onLine(z, x, zz) || (!!z.moved && Math.hypot(z.node[0] - x, z.node[1] - zz) < 0.3 && byJunction(z, x, zz));
  it('every zebra sits on an OSM crossing node, and every marked crossing on a carriageway has a zebra', () => {
    for (const z of zebras) expect((osm.crossings ?? []).some((c) => covers(z, c.p[0], c.p[1])), `zebra at ${z.x.toFixed(1)},${z.z.toFixed(1)}`).toBe(true);
    const onRoad = (osm.crossings ?? []).filter((c) => osm.roads.some((r) => isCarRoad(r) && distTo(c.p[0], c.p[1], r.p) < 0.5));
    const marked = onRoad.filter((c) => c.m !== 'no' && !/^(unmarked|no|informal)$/.test(c.c) && (/^(marked|zebra|uncontrolled|traffic_signals)$/.test(c.c) || c.r === 'zebra' || (!!c.m && c.m !== 'no')));
    expect(marked.length).toBeGreaterThanOrEqual(min.marked);
    // a crossing tagged on the junction node: a zebra on one of the junction's arms, or none where no arm has room clear of the other carriageways
    for (const c of marked) expect(zebras.some((z) => onStripes(z, c.p[0], c.p[1]) || onLine(z, c.p[0], c.p[1]) || byJunction(z, c.p[0], c.p[1])) || plan.skipped.some((k) => k[0] === c.p[0] && k[1] === c.p[1]), `marked crossing at ${c.p}`).toBe(true);
    expect(plan.skipped.length).toBeLessThanOrEqual(2);
    for (const c of onRoad.filter((q) => !marked.includes(q))) expect(zebras.some((z) => onStripes(z, c.p[0], c.p[1])), `unmarked crossing at ${c.p}`).toBe(false);
  });
  it('every street ends at a junction, the edge of the extract or a car park (only the old-town streets of the cathedral square stop at the pedestrian zone)', () => {
    const dead = plan.carriageways.filter((c) => c.k !== 'lane').flatMap((c) => c.ends.flatMap((e, k) => e === 'dead' ? [`${c.name ?? c.id} ${(k ? c.p.slice(-2) : c.p.slice(0, 2)).map(Math.round)}`] : []));
    expect(dead.length, dead.join(' | ')).toBeLessThanOrEqual(min.dead);
  });
  it('the lanes of every carriageway match the OSM lane tags', () => {
    let checked = 0;
    for (const c of plan.carriageways) for (const part of c.parts) {
      const t = osm.roads[part.road].tg ?? {}, n = parseInt(t.lanes ?? '', 10); if (!(n > 0)) continue;
      expect(part.lanes.length, `lanes of road ${part.road}`).toBe(n);
      const lf = parseInt(t['lanes:forward'] ?? '', 10), lb = parseInt(t['lanes:backward'] ?? '', 10);
      if (lf > 0 && lb > 0) expect([part.lanes.filter((l) => l.dir === 1).length, part.lanes.filter((l) => l.dir === -1).length].sort()).toEqual([lf, lb].sort());
      if (osm.roads[part.road].ow) expect(part.lanes.every((l) => l.dir === 1)).toBe(true);       // a one-way carriageway runs the way its traffic goes
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(min.checked);
  });
  it('drawn in the game: every junction OSM marks as signalled has its light, with an arm for every approach that has a stop line', () => {
    const drawn = planNearRing(osm), rp = drawn.roads as RoadPlan, lights = drawn.detail.lights;
    const sig = rp.junctions.filter((j) => j.signal && j.arms.some((a) => a.stop !== undefined));      // (an inner node of a signalled cluster has no approach of its own)
    expect(sig.length).toBeGreaterThanOrEqual(min.lights);
    for (const j of sig) {
      const l = lights.find((q) => Math.hypot(q.x - j.x, q.z - j.z) < 0.01);
      expect(l, `no light at ${j.x},${j.z}`).toBeTruthy();
      expect(l?.arms.length, `arms of the light at ${j.x},${j.z}`).toBe(j.arms.filter((a) => a.stop !== undefined).length);
      for (const a of l?.arms ?? []) expect(j.arms.some((b) => b.stop !== undefined && b.group === a.group && Math.abs(b.stop - a.stop) < 2)).toBe(true);
    }
  });
  it('drawn in the game: walkers cross on the real zebras (two zebras over the halves of a divided road walked as one crossing)', () => {
    const drawn = planNearRing(osm), real = (drawn.roads as RoadPlan).crossings.filter((c) => c.kind === 'zebra');
    expect(drawn.crossings.length).toBeGreaterThanOrEqual(min.walks);
    for (const c of drawn.crossings) expect(real.some((z) => { const dx = z.x - c.x, dz = z.z - c.z; return Math.abs(dx * c.ux + dz * c.uz) <= c.half && Math.abs(dx * c.tx + dz * c.tz) <= ZEBRA_DEPTH / 2; }), `crossing at ${c.x.toFixed(1)},${c.z.toFixed(1)}`).toBe(true);
  });
  it('no two zebras lie on each other', () => {
    for (let i = 0; i < zebras.length; i++) for (let k = 0; k < i; k++) expect(zebraOverlap(zebras[i], zebras[k], zebras[i].line !== undefined && zebras[i].line === zebras[k].line ? -0.2 : 0), `zebras at ${zebras[i].x.toFixed(1)},${zebras[i].z.toFixed(1)} and ${zebras[k].x.toFixed(1)},${zebras[k].z.toFixed(1)}`).toBe(false);
  });
  it('cycleway strips end only at their OSM ends, a carriageway or a zebra, never on asphalt, and none is shorter than BIKE_MIN', () => {
    const ways = osm.roads.filter((r) => r.bike === 2 && (r.k === 'path' || r.k === 'walk'));
    const ends = ways.flatMap((r) => [[r.p[0], r.p[1]], [r.p[r.p.length - 2], r.p[r.p.length - 1]]]);
    const free = ends.filter(([x, z]) => ends.filter(([a, b]) => Math.hypot(a - x, b - z) < 0.5).length === 1);      // a chain end: no other cycleway way goes on from there
    const cars = osm.roads.filter(isCarRoad);
    for (const b of plan.bikes.filter((q) => q.cycleway)) {
      expect(length(b.p), `strip at ${b.p.slice(0, 2).map(Math.round)}`).toBeGreaterThanOrEqual(BIKE_MIN);
      for (const [x, z] of [[b.p[0], b.p[1]], [b.p[b.p.length - 2], b.p[b.p.length - 1]]]) {
        const why = free.some(([a, c]) => Math.hypot(a - x, c - z) < 1.5) || cars.some((r) => distTo(x, z, r.p) < r.w / 2 + b.w / 2 + 1)
          || zebras.some((q) => Math.hypot(q.x - x, q.z - z) < q.w / 2 + ZEBRA_DEPTH + b.w);
        expect(why, `strip end at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(true);
      }
      for (let i = 0; i < b.p.length; i += 2) expect(cars.some((r) => distTo(b.p[i], b.p[i + 1], r.p) < r.w / 2 - 0.3), `strip on asphalt at ${b.p[i].toFixed(1)},${b.p[i + 1].toFixed(1)}`).toBe(false);
    }
  });
  it(`no marking and no bike strip turns more than ${KINK_DEG} degrees at a vertex`, () => {
    const bad: string[] = [];
    for (const m of plan.markings) { const t = Math.max(0, ...turns(m.p)); if (t > KINK_DEG) bad.push(`${m.kind} of carriageway ${m.cw} at ${m.p.slice(0, 2).map(Math.round)}: ${t.toFixed(0)} deg`); }
    for (const b of plan.bikes) { const t = Math.max(0, ...turns(b.p)); if (t > KINK_DEG) bad.push(`bike strip at ${b.p.slice(0, 2).map(Math.round)}: ${t.toFixed(0)} deg`); }
    expect(bad).toEqual([]);
  });
  it(`no edge line, centre line or lane divider has a gap over ${GAP_TOL} m that a junction, a crossing, another carriageway, a track or a tight corner does not explain`, () => {
    const bad: string[] = [];
    const painted = (x: number, z: number, cw: number): boolean => plan.markings.some((m) => m.cw === cw && distTo(x, z, m.p) < 0.2);
    const reason = (x: number, z: number, self: number): boolean =>
      plan.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < Math.max(...j.arms.map((a) => a.mouth)) + 3) ||
      zebras.some((q) => Math.hypot(q.x - x, q.z - z) < q.w / 2 + 3) ||
      plan.carriageways.some((c, i) => i !== self && distTo(x, z, c.p) < c.w / 2 + 0.6) ||
      (osm.rails ?? []).some((r) => distTo(x, z, r.p) < 2.4) ||
      tightBend(plan.carriageways[self].p, x, z);
    plan.carriageways.forEach((c, ci) => {
      if (c.k !== 'main' && c.k !== 'street') return;
      // the lines a carriageway has: both edges, and the boundaries between the lanes OSM gives it (where its lane count stays the same)
      const offs = new Set<number>([c.w / 2 - EDGE_IN, -(c.w / 2 - EDGE_IN)]);
      if (c.parts.every((q) => q.lanes.length === c.parts[0].lanes.length)) for (let i = 1; i < c.parts[0].lanes.length; i++) offs.add(-c.w / 2 + i * c.w / c.parts[0].lanes.length);
      for (const off of offs) {
        // (a stretch under MIN_PIECE between two cuts, unpainted on both sides, is a fragment the plan leaves out on purpose)
        let run = 0, start: number[] = [], cutBefore = false, prevCut = false;
        for (const [x, z] of samples(c.p, off)) {
          const paint = painted(x, z, ci);
          if (paint || reason(x, z, ci)) {
            const fragment = cutBefore && !paint && run < MIN_PIECE;
            if (run > GAP_TOL && !fragment) bad.push(`carriageway ${ci} ${c.name ?? ''} offset ${off.toFixed(1)}: ${run.toFixed(1)} m from ${start.map(Math.round)}`);
            run = 0; prevCut = !paint; continue;
          }
          if (!run) { start = [x, z]; cutBefore = prevCut; }
          run += 0.5;
        }
      }
    });
    expect(bad).toEqual([]);
  });
  it('no marking pierces a zebra, runs inside a corner fillet, or crosses another carriageway marking, and no stop line pierces a zebra', () => {
    const fillets = junctionFills(osm.roads, osm.half).filter((f) => f.kind === 'fillet').map((f) => ({ r: f.ring, box: ringBox(f.ring) }));
    const edgeDist = (x: number, z: number, r: number[]): number => {
      let d = Infinity;
      for (let i = 0, n = r.length / 2; i < n; i++) { const j = (i + 1) % n; d = Math.min(d, pointSeg(x, z, r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1])); }
      return d;
    };
    let inZebra = 0, inFillet = 0, crosses = 0, stopOnZebra = 0;
    for (const m of plan.markings) {
      for (let i = 0; i + 3 < m.p.length; i += 2) {
        const mx = (m.p[i] + m.p[i + 2]) / 2, mz = (m.p[i + 1] + m.p[i + 3]) / 2;
        if (zebras.some((z) => Math.abs((mx - z.x) * z.tx + (mz - z.z) * z.tz) < ZEBRA_DEPTH / 2 && Math.abs(-(mx - z.x) * z.tz + (mz - z.z) * z.tx) < z.w / 2)) inZebra++;
        if (fillets.some((fl) => mx >= fl.box[0] && mx <= fl.box[2] && mz >= fl.box[1] && mz <= fl.box[3] && pointInRing(fl.r, mx, mz) && edgeDist(mx, mz, fl.r) > 0.1)) inFillet++;
      }
    }
    for (let a = 0; a < plan.markings.length; a++) for (let b = a + 1; b < plan.markings.length; b++) {
      const A = plan.markings[a], B = plan.markings[b];
      if (A.cw === B.cw) continue;
      for (let i = 0; i + 3 < A.p.length; i += 2) for (let j = 0; j + 3 < B.p.length; j += 2) {
        if (segsCross(A.p[i], A.p[i + 1], A.p[i + 2], A.p[i + 3], B.p[j], B.p[j + 1], B.p[j + 2], B.p[j + 3])) crosses++;
      }
    }
    for (const s of plan.stopLines) {
      const tx = Math.sin(s.rot), tz = Math.cos(s.rot);
      for (let u = 0; u <= s.w; u += 0.2) {
        const px = s.x + tz * u, pz = s.z - tx * u;
        if (zebras.some((z) => Math.abs((px - z.x) * z.tx + (pz - z.z) * z.tz) < ZEBRA_DEPTH / 2 && Math.abs(-(px - z.x) * z.tz + (pz - z.z) * z.tx) < z.w / 2)) { stopOnZebra++; break; }
      }
    }
    expect({ inZebra, inFillet, crosses, stopOnZebra }).toEqual({ inZebra: 0, inFillet: 0, crosses: 0, stopOnZebra: 0 });
  });
});

describe('road plan: stop lines never float inside an adjacent junction or over a zebra', () => {
  it('suppresses a fork arm stop line whose clear distance pushes it into the main junction 26 m ahead', () => {
    // A main street splits at (-26, 0) into a straight arm and a 20-deg slip arm heading to a signalled crossroads at (0, 0).
    const plan = buildRoadPlan(extract([
      { k: 'street', w: 10, p: [-90, 0, -26, 0], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 7, p: [-26, 0, 0, 0], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 7, p: [0, 0, 90, 0], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 6, p: [-26, 0, 0, -9.5], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 7, p: [0, -70, 0, -9.5], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 7, p: [0, -9.5, 0, 0], ln: 2, tg: { lanes: '2' } },
      { k: 'street', w: 7, p: [0, 0, 0, 70], ln: 2, tg: { lanes: '2' } },
    ] as OsmRoad[], { signals: [{ p: [-10, 0] }, { p: [0, 12] }] }));
    // No stop line may be painted inside the (0, 0) main junction box (|x| < 6, |z| < 6)
    const interior = plan.stopLines.filter((s) => Math.hypot(s.x, s.z) < 6);
    expect(interior).toEqual([]);
  });
});
