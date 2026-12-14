// The detail of the streets of an OpenStreetMap near ring, as plain data (S0004 03): kerbs along every carriageway edge (cut at the mouths of
// side streets), zebra crossings and stop lines at junctions, dashed centre lines, manholes, gully drains, traffic lights at the bigger
// junctions (with the phases the cars obey). Every piece is a footprint that goes through the placement rules (js/core/placement.ts), so none
// lies on a house, a bike lane, a tram bed, in water or on the player's pad, and the audit checks them with everything else.
// Deterministic: position hashes only.
import { boxRing, circleRing, lineLength, offsetLine, roadLine } from './geometry2d.js';
import type { Line, Ring } from './geometry2d.js';
import type { OsmExtract, OsmRoad } from '../types.js';

const BED_HALF = 1.6;      // half the width of a tram bed (BED_W of placement.ts, which imports this file)

const hash = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
export type DetailKind = 'kerb' | 'zebra' | 'dash' | 'manhole' | 'drain' | 'tlight';
export interface Arm { x: number; z: number; tx: number; tz: number; w: number; ri: number; i: number; dir: 1 | -1 }     // one street leaving a junction: first vertex, unit direction away from it, width
export interface Junction { x: number; z: number; arms: Arm[]; clear: number }                 // clear: metres from the centre to where the arms start to be plain street
// pole position, facing, direction away from the junction, stop line distance; zx, zz, zw: the zebra of this arm (walkers cross on the arm's red);
// bare: no pole (the plan found no room: the arm still obeys the cycle); tram: a tram line crossing the road (no pole, trams obey it)
export interface PedPost { x: number; z: number; rot: number }       // a pedestrian signal pole at one end of a zebra; rot: facing across the zebra
/** One approach of a signalled junction. x, z: the pole (or the stop line when `bare`); rot: facing the approaching traffic; tx, tz: unit direction away from the junction;
 *  stop: metres from the junction to the stop line; zx, zz, zw: the zebra of the arm; mx: the lane centre seen from the pole (metres toward the traffic's right, for the mast head);
 *  peds: the pedestrian signal poles of the zebra; post: the pole of a tram priority signal beside the track (`tram` arms). */
export interface LightArm { x: number; z: number; rot: number; tx: number; tz: number; group: 0 | 1; stop: number; zx?: number; zz?: number; zw?: number; bare?: boolean; tram?: boolean; mx?: number; peds?: PedPost[]; post?: PedPost }
export interface Light { x: number; z: number; arms: LightArm[]; offset: number }
export interface Detail {
  kerbs: number[][];                                   // x0, z0, x1, z1 (straight pieces of about 3 m)
  zebras: { x: number; z: number; rot: number; w: number }[];     // rot: direction of the street (THREE rotation.y: local +z along it), w: width of the street
  stopLines: { x: number; z: number; rot: number; w: number }[];
  dashes: number[][];                                  // x0, z0, x1, z1
  manholes: number[][]; drains: number[][];            // x, z, rot
  lights: Light[]; junctions: number;
}
export const PHASE = { period: 30, green: 12, amber: 2 };    // seconds: group 0 green 0-12, amber 12-14, red 14-30 (16 s); group 1 runs half a period later, so 1 s of all-red lies between (S0006 34: a longer cycle, a queue of ten cars clears in one green)
// 0 green, 1 amber, 2 red for a group of a light at time t
export function lightState(light: Light, group: 0 | 1, t: number): 0 | 1 | 2 {
  const u = (((t + light.offset + group * PHASE.period / 2) % PHASE.period) + PHASE.period) % PHASE.period;
  return u < PHASE.green ? 0 : u < PHASE.green + PHASE.amber ? 1 : 2;
}

export interface Ctx {
  isCarriage(r: OsmRoad): boolean;
  // can the footprint stand here (kind rules of placement.ts)? registers it as placed when yes
  place(kind: DetailKind, x: number, z: number, rot: number, own: number | undefined, ring: Ring, solid: boolean): boolean;
  bbIn(x: number, z: number, m?: number): boolean;
  clearPlaza(x: number, z: number): boolean;
}

// point at distance d along the polyline from vertex i toward dir (+1 / -1)
function walk(p: Line, i: number, dir: 1 | -1, d: number): [number, number] {
  let x = p[2 * i], z = p[2 * i + 1], left = d, k = i;
  while (left > 1e-6) {
    const j = k + dir; if (j < 0 || j >= p.length / 2) break;
    const nx = p[2 * j], nz = p[2 * j + 1], l = Math.hypot(nx - x, nz - z);
    if (l >= left) { x += (nx - x) * left / l; z += (nz - z) * left / l; left = 0; } else { x = nx; z = nz; left -= l; k = j; }
  }
  return [x, z];
}

export function findJunctions(osm: OsmExtract): Junction[] {
  const nodes = new Map<string, { x: number; z: number; arms: Arm[] }>(), key = (x: number, z: number): string => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  osm.roads.forEach((r, ri) => {
    if (r.k !== 'main' && r.k !== 'street' && r.k !== 'lane') return;
    const n = r.p.length / 2;
    for (let i = 0; i < n; i++) {
      const x = r.p[2 * i], z = r.p[2 * i + 1], k = key(x, z);
      const node = nodes.get(k) || nodes.set(k, { x, z, arms: [] }).get(k) as { x: number; z: number; arms: Arm[] };
      for (const dir of [-1, 1] as const) {
        if (i + dir < 0 || i + dir >= n) continue;
        const [qx, qz] = walk(r.p, i, dir, 8), l = Math.hypot(qx - x, qz - z); if (l < 1) continue;
        node.arms.push({ x, z, tx: (qx - x) / l, tz: (qz - z) / l, w: r.w, ri, i, dir });
      }
    }
  });
  const out: Junction[] = [];
  for (const nd of nodes.values()) {
    if (nd.arms.length < 3) continue;
    out.push({ x: nd.x, z: nd.z, arms: nd.arms, clear: Math.max(...nd.arms.map((a) => a.w)) / 2 + 0.8 });
  }
  return out;
}

/** S0007 01: the signals of a road plan (js/core/road-plan.ts) for `planCrossings`: the plan decides which junctions run a cycle (every one OSM marks as signalled, no cap)
 *  and the phases (`group` per arm, one cycle per `cluster`, the nodes of a junction of divided roads). Each arm has its stop distance, the stop point on the centre line
 *  and its zebra, if any. The zebras and stop lines themselves are drawn from the plan. */
export interface GivenArm { tx: number; tz: number; w: number; stop: number; sx: number; sz: number; group: 0 | 1; zebra?: { x: number; z: number; rot: number; w: number } }
export interface GivenCrossings { junctions: { x: number; z: number; cluster: number; arms: GivenArm[] }[] }
// Phase 1 (before the bike lanes, which stop short of the crossings): zebra crossings, stop lines and traffic lights at the junctions.
// With `given` (a plot drawn from its road plan) no zebra or stop line is planned here: the lights stand at the plan's signalled junctions, on its stop lines.
export function planCrossings(osm: OsmExtract, ctx: Ctx, given?: GivenCrossings): Detail {
  if (given) { const d: Detail = { kerbs: [], zebras: [], stopLines: [], dashes: [], manholes: [], drains: [], lights: [], junctions: findJunctions(osm).length }; planGivenLights(given, ctx, d); planTramSignals(osm, ctx, d); return d; }
  const d: Detail = { kerbs: [], zebras: [], stopLines: [], dashes: [], manholes: [], drains: [], lights: [], junctions: 0 };
  const roads = osm.roads;
  const junctions = findJunctions(osm); d.junctions = junctions.length;
  const dist0 = (x: number, z: number): number => Math.hypot(x, z);

  // ── traffic lights and zebra crossings at junctions, nearest to the tower first ──
  const nearJ = junctions.filter((j) => ctx.bbIn(j.x, j.z, 14) && !ctx.clearPlaza(j.x, j.z)).sort((a, b) => dist0(a.x, a.z) - dist0(b.x, b.z));
  let lit = 0;
  for (const j of nearJ) {
    // S0006 01: every junction of two main roads (and where a third street joins) runs a signal cycle; skip straight roads with only a narrow side lane (no opposing signal arm)
    const wide = j.arms.filter((a) => a.w >= 6.5).length, first = j.arms.find((a) => a.w >= 6.5) || j.arms[0];
    const hasCross = j.arms.some((a) => a.w >= 5.5 && Math.abs(a.tx * first.tx + a.tz * first.tz) <= 0.6);
    const big = wide >= 2 && hasCross && j.arms.length >= 3 && j.arms.every((a) => a.w >= 4.5 || a.w <= 3);
    const wantLight = big && lit < MAX_SIGNALS && dist0(j.x, j.z) < 300;
    const lightArms: LightArm[] = [];
    for (const a of j.arms) {
      if (a.w < 5.5) continue;
      let cx = 0, cz = 0, tx = 0, tz = 0, rot = 0, ok = false, used = 0;
      for (const extra of [2.2, 3.4, 4.8]) {         // the crossing steps back from the junction until it clears the crossing street
        [cx, cz] = walk(roads[a.ri].p, a.i, a.dir, j.clear + extra);
        const dx = cx - a.x, dz = cz - a.z, l = Math.hypot(dx, dz) || 1; tx = dx / l; tz = dz / l; rot = Math.atan2(tx, tz);
        if (ctx.place('zebra', cx, cz, rot, a.ri, boxRing(cx, cz, a.w / 2 - 0.35, 1.7, rot), true)) { ok = true; used = extra; break; }
      }
      if (ok) {
        d.zebras.push({ x: cx, z: cz, rot, w: a.w - 0.7 });
        if (wantLight) {
          let poled = false;
          // stop line a little before the zebra; the pole stands beside the carriageway on the incoming traffic's right
          const sd = j.clear + used + 2.8, sx = a.x + tx * sd, sz = a.z + tz * sd;
          d.stopLines.push({ x: sx, z: sz, rot, w: Math.max(1.2, a.w / 2 - 1.9) });      // stops short of the bike lane at the kerb
          const side = tx * first.tz - tz * first.tx >= 0 ? 1 : -1;      // tie-break only: both sides are tried
          let pole: LightArm | null = null;
          // (S0006 35 tried more spots for the 1-4 bare arms per plot: each one landed on a bike lane in some plot, so they stay without a pole)
          for (const [dAlong, dLat] of [[-0.4, 0.9]]) {
            for (const sgn of [side, -side]) {
              const lat = a.w / 2 + dLat, px = a.x + tx * (sd + dAlong) - tz * sgn * lat, pz = a.z + tz * (sd + dAlong) + tx * sgn * lat;
              if (ctx.place('tlight', px, pz, rot, undefined, circleRing(px, pz, 0.25, 6), true)) { pole = { x: px, z: pz, rot, tx, tz, group: 0, stop: sd, zx: cx, zz: cz, zw: a.w / 2 - 0.35, mx: a.w / 4 + sgn * lat }; poled = true; break; }
            }
            if (poled) break;
          }
          if (pole) lightArms.push(pole);
          // pedestrian signals at both ends of the zebra, facing the walkers who wait at the other end
          const peds: PedPost[] = [];
          for (const s of [1, -1]) for (const dAlong of [0, 1.2, -1.2]) {
            const lat = a.w / 2 + 0.8, px = cx - tz * s * lat + tx * dAlong, pz = cz + tx * s * lat + tz * dAlong;
            if (ctx.place('tlight', px, pz, rot, undefined, circleRing(px, pz, 0.2, 6), true)) { peds.push({ x: px, z: pz, rot: Math.atan2(tz * s, -tx * s) }); break; }
          }
          if (pole) pole.peds = peds;
          if (!poled) lightArms.push({ x: a.x + tx * sd, z: a.z + tz * sd, rot, tx, tz, group: 0, stop: sd, zx: cx, zz: cz, zw: a.w / 2 - 0.35, bare: true, peds });
        }
      }
    }
    if (wantLight && lightArms.length >= 2) {
      // arms roughly in line with the first one share a phase, the others the opposite phase
      // S0006 39: two signals closer than LINKED_M (the staggered T pair of Kulturpark) are one junction in the street: same offset and the same reference direction,
      // so that their boxes never show opposite phases (cars would stand in the strip between them and lock each other)
      const mate = d.lights.find((q) => Math.hypot(q.x - j.x, q.z - j.z) < LINKED_M);
      const f = mate ? mate.arms[0] : lightArms[0];
      for (const la of lightArms) la.group = Math.abs(la.tx * f.tx + la.tz * f.tz) > 0.6 ? 0 : 1;
      d.lights.push({ x: j.x, z: j.z, arms: lightArms, offset: mate ? mate.offset : Math.floor(hash(j.x, j.z) * PHASE.period) }); lit++;
    }
  }
  planTramSignals(osm, ctx, d);

  return d;
}

export const EDGE_IN = 0.3;      // m: an edge line lies this far inside the carriageway edge
export const WAVE_M = 35;       // m: signalled junctions of the road plan this close run on one offset (S0007 06)
export const LINKED_M = 10;      // m: signalled junctions this close share one cycle (S0006 39)
export const MAX_SIGNALS = 20;      // junctions with a signal cycle per plot (without the tram crossings)
const segCross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null => {
  const r = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(r) < 1e-9) return null;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / r, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / r;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98 ? [t, u] : null;
};
/** The lights of a road plan's signalled junctions (S0007 01): one light per junction node, an arm per approach with a stop line, the pole beside the carriageway on the
 *  incoming traffic's right (left when there is no room), pedestrian signals at both ends of the arm's zebra. The nodes of one cluster share the cycle offset. */
function planGivenLights(given: GivenCrossings, ctx: Ctx, d: Detail): void {
  // S0007 06: clusters with nodes closer than WAVE_M run on one offset (a junction a few car lengths before another: the moves through both see green together)
  const up = new Map<number, number>(), root = (c: number): number => { while (up.has(c) && up.get(c) !== c) c = up.get(c) as number; return c; };
  for (const a of given.junctions) for (const b of given.junctions) if (root(a.cluster) !== root(b.cluster) && Math.hypot(a.x - b.x, a.z - b.z) < WAVE_M) up.set(root(b.cluster), root(a.cluster));
  const offsets = new Map<number, number>();
  for (const j of given.junctions.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))) {       // the cycle offset of a cluster from its node nearest the tower (as the old planner numbered them)
    const lightArms: LightArm[] = [], taken: { x: number; z: number; tx: number; tz: number; hw: number }[] = [];
    for (const a of j.arms) {
      const dx = a.sx - j.x, dz = a.sz - j.z, sd = Math.hypot(dx, dz), far = sd > 1;        // the arm direction toward its stop point (a curved arm), at the node when that is very close
      const tx = far ? dx / sd : a.tx, tz = far ? dz / sd : a.tz, rot = Math.atan2(tx, tz), zb = a.zebra;
      // a zebra that runs into the walkers' zone of a zebra another arm already shows its signal on (two crossings of a fork, OSM nodes a few metres apart) gets no signal of its own
      const shared = !!zb && taken.some((o) => { const ex = zb.x - o.x, ez = zb.z - o.z; return Math.abs(ex * o.tx + ez * o.tz) < 4.1 && Math.abs(-ex * o.tz + ez * o.tx) < o.hw + 0.8; });
      const zebra = !!zb && !shared, zw = zb ? zb.w / 2 : 0, z0 = zebra && zb ? { zx: zb.x, zz: zb.z, zw } : {};
      if (zebra && zb) taken.push({ x: zb.x, z: zb.z, tx, tz, hw: zw });
      let pole: LightArm | null = null;
      for (const sgn of [-1, 1]) {        // -1: the incoming traffic's right (the arm points away from the junction)
        const lat = a.w / 2 + 0.9, px = a.sx - tx * 0.4 - tz * sgn * lat, pz = a.sz - tz * 0.4 + tx * sgn * lat;
        if (ctx.place('tlight', px, pz, rot, undefined, circleRing(px, pz, 0.25, 6), true)) { pole = { x: px, z: pz, rot, tx, tz, group: a.group, stop: sd, ...z0, mx: a.w / 4 + sgn * lat }; break; }
      }
      const peds: PedPost[] = [];
      if (zebra && zb) for (const s of [1, -1]) for (const dAlong of [0, 1.2, -1.2]) {
        const lat = zw + 0.35 + 0.8, px = zb.x - tz * s * lat + tx * dAlong, pz = zb.z + tx * s * lat + tz * dAlong;
        if (ctx.place('tlight', px, pz, rot, undefined, circleRing(px, pz, 0.2, 6), true)) { peds.push({ x: px, z: pz, rot: Math.atan2(tz * s, -tx * s) }); break; }
      }
      if (pole) { pole.peds = peds; lightArms.push(pole); } else lightArms.push({ x: a.sx, z: a.sz, rot, tx, tz, group: a.group, stop: sd, ...z0, bare: true, peds });
    }
    if (!lightArms.length) continue;
    const wave = root(j.cluster); if (!offsets.has(wave)) offsets.set(wave, Math.floor(hash(j.x, j.z) * PHASE.period));
    d.lights.push({ x: j.x, z: j.z, arms: lightArms, offset: offsets.get(wave) as number });
  }
}

/** Where a tram line crosses a carriageway away from any junction: a signal with two road arms (group 0, poles at the kerb) and two tram arms (group 1, no pole). */
export function planTramSignals(osm: OsmExtract, ctx: Ctx, d: Detail): void {
  const taken = (x: number, z: number): boolean => d.lights.some((l) => Math.hypot(l.x - x, l.z - z) < 28), jx = findJunctions(osm);
  let n = 0;
  for (const rail of osm.rails || []) for (let i = 0; i + 3 < rail.p.length && n < 4; i += 2) {
    const rx0 = rail.p[i], rz0 = rail.p[i + 1], rx1 = rail.p[i + 2], rz1 = rail.p[i + 3], rl = Math.hypot(rx1 - rx0, rz1 - rz0); if (rl < 1) continue;
    for (const r of osm.roads) {
      if (!ctx.isCarriage(r) || r.w < 5.5 || r.k === 'lane' || n >= 4) continue;
      for (let k = 0; k + 3 < r.p.length && n < 4; k += 2) {
        const hit = segCross(rx0, rz0, rx1, rz1, r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3]); if (!hit) continue;
        const cx = rx0 + (rx1 - rx0) * hit[0], cz = rz0 + (rz1 - rz0) * hit[0];
        if (!ctx.bbIn(cx, cz, 14) || ctx.clearPlaza(cx, cz) || taken(cx, cz) || Math.hypot(cx, cz) > 300) continue;
        if (jx.some((j) => Math.hypot(j.x - cx, j.z - cz) < 22)) continue;        // beside a junction: the junction's cycle rules there
        const rtx = (rx1 - rx0) / rl, rtz = (rz1 - rz0) / rl, qdx = r.p[k + 2] - r.p[k], qdz = r.p[k + 3] - r.p[k + 1], ql = Math.hypot(qdx, qdz) || 1, qtx = qdx / ql, qtz = qdz / ql;
        const sin = Math.max(0.5, Math.abs(rtx * qtz - rtz * qtx)), roadStop = (BED_HALF + 2.6) / sin, tramStop = (r.w / 2 + 3) / sin;
        const arms: LightArm[] = [];
        for (const sg of [1, -1]) {
          const tx = qtx * sg, tz = qtz * sg, rot = Math.atan2(tx, tz);
          let poled = false;
          for (const side of [1, -1]) {
            const px = cx + tx * (roadStop - 0.4) - tz * side * (r.w / 2 + 0.9), pz = cz + tz * (roadStop - 0.4) + tx * side * (r.w / 2 + 0.9);
            if (ctx.place('tlight', px, pz, rot, undefined, circleRing(px, pz, 0.25, 6), true)) { arms.push({ x: px, z: pz, rot, tx, tz, group: 0, stop: roadStop }); poled = true; break; }
          }
          if (!poled) arms.push({ x: cx + tx * roadStop, z: cz + tz * roadStop, rot, tx, tz, group: 0, stop: roadStop, bare: true });
        }
        for (const sg of [1, -1]) {
          // S0006 35: a priority signal (white bars) on a post beside the track, facing the approaching tram
          const ax = cx + rtx * sg * tramStop, az = cz + rtz * sg * tramStop, arm: LightArm = { x: ax, z: az, rot: Math.atan2(rtx * sg, rtz * sg), tx: rtx * sg, tz: rtz * sg, group: 1, stop: tramStop, bare: true, tram: true };
          for (const side of [1, -1]) { const px = ax - rtz * side * (BED_HALF + 0.9), pz = az + rtx * side * (BED_HALF + 0.9); if (ctx.place('tlight', px, pz, arm.rot, undefined, circleRing(px, pz, 0.25, 6), true)) { arm.post = { x: px, z: pz, rot: arm.rot }; break; } }
          arms.push(arm);
        }
        d.lights.push({ x: cx, z: cz, arms, offset: Math.floor(hash(cx, cz) * PHASE.period) }); n++;
      }
    }
  }
}

/** The edge line of a carriageway on one side (`side` 1 left, -1 right of the travel direction): the street line moved out by half the width and the kerb's own half width. */
export const kerbEdge = (r: OsmRoad, side: 1 | -1): Line => offsetLine(roadLine(r.p, r.w), side * (r.w / 2 + 0.09));
export interface KerbPiece { side: 1 | -1; seg: number; x0: number; z0: number; x1: number; z1: number; mx: number; mz: number; rot: number; len: number }
/** Every kerb piece the carriageway `r` would have before the site cuts any (pieces of at most 3 m along both edges, in order). The planner places them, the geometry audit replays them. */
export function kerbPieces(r: OsmRoad): KerbPiece[] {
  const out: KerbPiece[] = [];
  if (lineLength(r.p) < 4) return out;
  for (const side of [1, -1] as const) {
    const e = kerbEdge(r, side);
    for (let i = 0; i + 3 < e.length; i += 2) {
      const sx = e[i], sz = e[i + 1], dx = e[i + 2] - sx, dz = e[i + 3] - sz, l = Math.hypot(dx, dz); if (l < 0.3) continue;
      const n = Math.ceil(l / 3), tx = dx / l, tz = dz / l, rot = Math.atan2(tx, tz);
      for (let k = 0; k < n; k++) {
        const a = l * k / n, b = l * (k + 1) / n, x0 = sx + tx * a, z0 = sz + tz * a, x1 = sx + tx * b, z1 = sz + tz * b;
        out.push({ side, seg: i / 2, x0, z0, x1, z1, mx: (x0 + x1) / 2, mz: (z0 + z1) / 2, rot, len: b - a });
      }
    }
  }
  return out;
}

// Phase 2 (after the bike lanes): kerbs, centre lines, manholes, drains along every carriageway.
// `paint` false (a plot drawn from its road plan, S0007 01): kerbs, manholes and drains only, the lines come from the plan.
export function planMarkings(osm: OsmExtract, ctx: Ctx, d: Detail, paint = true): Detail {
  const roads = osm.roads, car = (r: OsmRoad): boolean => ctx.isCarriage(r);
  roads.forEach((r, ri) => {
    if (!car(r)) return;
    const len = lineLength(r.p); if (len < 4) return;
    // kerbs on both edges, pieces of at most 3 m, only where the site lets a kerb stand
    for (const k of kerbPieces(r)) {
      if (!ctx.bbIn(k.mx, k.mz, 4) || ctx.clearPlaza(k.mx, k.mz)) continue;
      if (ctx.place('kerb', k.mx, k.mz, k.rot, ri, boxRing(k.mx, k.mz, 0.09, k.len / 2, k.rot), false)) d.kerbs.push([k.x0, k.z0, k.x1, k.z1]);
    }
    if (r.k === 'lane' && r.w < 4) return;
    if (!paint) { furniture(r, ri, len); return; }
    // dashed centre line of the wider streets: 3 m dash, 6 m gap, kept off junctions, crossings, bike lanes, tram beds
    // two-way: one dashed centre line; one-way with several lanes: a dashed divider between the lanes (S0004 15); a single one-way lane has none
    const nl = r.ow ? (r.ln || Math.max(1, Math.round(r.w / 3.4))) : 1;
    const offs: number[] = r.ow ? Array.from({ length: nl - 1 }, (_, k) => (k + 1) * r.w / nl - r.w / 2) : [0];
    if (r.w >= 5.5) for (const off of offs) {
      const lp = off ? offsetLine(roadLine(r.p, r.w), off) : roadLine(r.p, r.w);
      let acc = 2 + hash(r.p[0], r.p[1]) * 3;
      for (let i = 0; i + 3 < lp.length; i += 2) {
        const x0 = lp[i], z0 = lp[i + 1], dx = lp[i + 2] - x0, dz = lp[i + 3] - z0, l = Math.hypot(dx, dz); if (l < 0.5) continue;
        const tx = dx / l, tz = dz / l, rot = Math.atan2(tx, tz);
        let s = acc;
        for (; s + 3 < l; s += 9) {
          const mx = x0 + tx * (s + 1.5), mz = z0 + tz * (s + 1.5);
          if (!ctx.bbIn(mx, mz, 4) || ctx.clearPlaza(mx, mz)) continue;
          if (ctx.place('dash', mx, mz, rot, ri, boxRing(mx, mz, 0.1, 1.5, rot), false)) d.dashes.push([x0 + tx * s, z0 + tz * s, x0 + tx * (s + 3), z0 + tz * (s + 3)]);
        }
        acc = Math.max(0, s - l);                       // a negative start would pull the next dash back across the bend
      }
    }
    // edge lines (S0006 38): a continuous line 0.3 m inside each kerb of every carriageway, in pieces of about 3 m; each piece stands only where paint may (not across a crossing, a lane, a bed or another street)
    if (r.k !== 'lane') for (const side of [1, -1] as const) {
      const e = offsetLine(roadLine(r.p, r.w), side * (r.w / 2 - EDGE_IN));
      for (let i = 0; i + 3 < e.length; i += 2) {
        const sx = e[i], sz = e[i + 1], dx = e[i + 2] - sx, dz = e[i + 3] - sz, l = Math.hypot(dx, dz); if (l < 0.3) continue;
        const n = Math.max(1, Math.round(l / 3)), tx = dx / l, tz = dz / l, rot = Math.atan2(tx, tz);
        for (let k = 0; k < n; k++) {
          const a = l * k / n, b = l * (k + 1) / n, mx = sx + tx * (a + b) / 2, mz = sz + tz * (a + b) / 2;
          if (!ctx.bbIn(mx, mz, 4) || ctx.clearPlaza(mx, mz)) continue;
          if (ctx.place('dash', mx, mz, rot, ri, boxRing(mx, mz, 0.07, (b - a) / 2, rot), false)) d.dashes.push([sx + tx * a, sz + tz * a, sx + tx * b, sz + tz * b]);
        }
      }
    }
    furniture(r, ri, len);
  });
  return d;
  // manholes in the lane, gully drains at the kerb
  function furniture(r: OsmRoad, ri: number, len: number): void {
    for (let s = 12 + hash(r.p[1], r.p[0]) * 20, k = 0; s < len - 8; s += 38, k++) {
      const [x, z] = alongAt(r.p, s), [x2, z2] = alongAt(r.p, s + 1), tl = Math.hypot(x2 - x, z2 - z) || 1, tx = (x2 - x) / tl, tz = (z2 - z) / tl, rot = Math.atan2(tx, tz);
      const lat = (k % 2 ? 1 : -1) * r.w * 0.2, mx = x - tz * lat, mz = z + tx * lat;
      if (ctx.bbIn(mx, mz, 6) && !ctx.clearPlaza(mx, mz) && ctx.place('manhole', mx, mz, rot, ri, circleRing(mx, mz, 0.4, 8), false)) d.manholes.push([mx, mz, rot]);
    }
    if (r.w >= 5) for (let s = 20 + hash(r.p[0], r.p[1]) * 14, k = 0; s < len - 8; s += 27, k++) {
      const [x, z] = alongAt(r.p, s), [x2, z2] = alongAt(r.p, s + 1), tl = Math.hypot(x2 - x, z2 - z) || 1, tx = (x2 - x) / tl, tz = (z2 - z) / tl, rot = Math.atan2(tx, tz);
      const lat = (k % 2 ? 1 : -1) * (r.w / 2 - 0.4), mx = x - tz * lat, mz = z + tx * lat;
      if (ctx.bbIn(mx, mz, 6) && !ctx.clearPlaza(mx, mz) && ctx.place('drain', mx, mz, rot, ri, boxRing(mx, mz, 0.2, 0.4, rot), false)) d.drains.push([mx, mz, rot]);
    }
  }
}

function alongAt(p: Line, s: number): [number, number] {
  let left = s;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    if (left <= l) return [p[i] + (p[i + 2] - p[i]) * left / Math.max(l, 1e-6), p[i + 1] + (p[i + 3] - p[i + 1]) * left / Math.max(l, 1e-6)];
    left -= l;
  }
  return [p[p.length - 2], p[p.length - 1]];
}
