/*
 * File:    js/core/walk-ends.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-22
 * Purpose: Pavements that end somewhere: on the next pavement, a street, a crossing or a door.
 */
// S0033 03: a strip of paving never ends square in the middle of a lawn. The planned sidewalks (js/core/placement.ts planBikes) are pieces of a line beside the street, cut where
// something stands in the way or a footway comes close, and the footways of OpenStreetMap often stop two metres short of the wall or the way they lead to. For every such end, in this order:
//  1. a planned sidewalk is not drawn from its loose end back as far as another pavement runs beside it (no street between), and not at all when less than WALK_LEAST m is left;
//  2. the pavement goes straight on to the wall, street or car park in front of it (AHEAD m; a planned sidewalk JOIN m to a street) or to a pavement (JOIN m);
//  3. it turns to the nearest pavement within JOIN m, if nothing stands between, or to a wall or street within AHEAD m that is not quite in front of it;
//  4. a planned sidewalk is cut back to the last pavement or crossing it touches, and left out when there is none; a spur of a footway (up to SPUR m) and a piece of one that touches
//     nothing at either end (up to PIECE m) are left out. A longer footway of the extract that really ends on open ground stays.
// Along the border of two city tiles, and where a near ring hands over to them, nothing is changed: both sides must come to the same pavements.
// It runs before anything is placed, so trees, lamps and benches know the final pavements. Pure and deterministic. Frame: metres, x east, z south.
import { BoxGrid, lineLength, pointInRing, ringBox } from './geometry2d.js';
import type { Line, Ring } from './geometry2d.js';
import { ribbonQuads } from './street-outline.js';

export const AHEAD = 3.2;         // m: any pavement goes on this far to a wall, a street or another pavement in front of it
export const JOIN = 8;            // m: how far a pavement goes to reach another one
export const BESIDE = 6;          // m: a pavement this close beside a planned sidewalk does its job
export const WALK_LEAST = 6;      // m: a planned sidewalk shorter than this is left out
export const ZEBRA_REACH = 2.6;   // m: a pavement this close to a crossing leads to it
export const SPUR = 10, PIECE = 30;       // m: a footway shorter than this with one loose end, with two
export const EXTRACT_CUT = 12;    // m: so close to the border of the extract nobody knows how a pavement goes on: it stays as it is (the city tiles take over there, CITY_TILES.seam)
export const SITE_CUT = 2.2;      // m: the construction site cuts the ways this far from its pad

type On = (x: number, z: number) => boolean;
export interface Pavement { p: Line; w: number; made: boolean }       // made: a planned sidewalk; else a footway of the extract
/** What lies on the ground: `road` (carriageways, corner fills, car parks), `bed` (tracks), `wall` (houses, landmarks, the site), `water`, `square` (paved), `bike` (cycleways), `zebra` (within ZEBRA_REACH), `edge` (the border of the extract and the cut round the construction site: what ends there ends rightly), `line` (beside the border of two city tiles: both tiles must decide alike, so no change reaches over it from far away). */
export interface Ground { road: On; bed: On; wall: On; water: On; square: On; bike: On; zebra: On; edge: On; line?: On }
interface End { x: number; z: number; tx: number; tz: number }

/** The end of a line and the way it points (a last bit shorter than 0.3 m says nothing). */
export const endOf = (p: Line, last: boolean): End => {
  const e = last ? p.length - 2 : 0, x = p[e], z = p[e + 1];
  for (let f = last ? e - 2 : 2; f >= 0 && f < p.length; f += last ? -2 : 2) { const l = Math.hypot(x - p[f], z - p[f + 1]); if (l > 0.3) return { x, z, tx: (x - p[f]) / l, tz: (z - p[f + 1]) / l }; }
  return { x, z, tx: 1, tz: 0 };
};

/** The pavements with their ends joined (null: not drawn), and the bits of paving that take a footway, or any pavement that ends at a wall, the last metres. */
export function joinPavements(ways0: Pavement[], g: Ground): { ways: (Pavement | null)[]; joins: { p: Line; w: number }[] } {
  const ways: (Pavement | null)[] = ways0.map((q) => ({ ...q })), joins: ({ p: Line; w: number } | null)[] = [];
  // every pavement as drawn, filed by box; a pavement that changes is filed again (what the old place still lists is tested against the new shape)
  const quads: { r: Ring; b: number[] }[][] = [], grid = new BoxGrid<number>(8), near = new BoxGrid<number>(12);
  const file = (i: number, q: { p: Line; w: number } | null): void => {
    quads[i] = q && q.p.length >= 4 ? ribbonQuads(q.p, q.w).map((r) => ({ r, b: ringBox(r) })) : [];
    for (const { b } of quads[i]) grid.add(i, b as [number, number, number, number]);
    if (q && i < ways.length) near.add(i, ringBox(q.p), JOIN + 1);
  };
  ways.forEach((q, i) => file(i, q));
  const set = (i: number, q: Pavement | null): void => { ways[i] = q; file(i, q); };
  const pave = (x: number, z: number, own: number): boolean => {
    if (g.square(x, z)) return true; const l = grid.at(x, z); if (!l) return false;
    for (let k = 0; k < l.length; k++) { const i = grid.item(l[k]); if (i !== own) for (const { r, b } of quads[i]) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInRing(r, x, z)) return true; }
    return false;
  };
  const kept = (x: number, z: number): boolean => g.edge(x, z) || !!g.line?.(x, z);
  const crosses = (p: Line): boolean => { let on = false; steps(p, 1, (x, z) => (on = kept(x, z))); return on; };
  const hard = (x: number, z: number, own: number): boolean => pave(x, z, own) || g.road(x, z) || g.bed(x, z) || g.wall(x, z) || g.water(x, z) || g.bike(x, z);
  const held = (i: number, q: { p: Line; w: number }, last: boolean): boolean => {
    const e = endOf(q.p, last), at = (u: number, d: number): boolean => hard(e.x - e.tz * u + e.tx * d, e.z + e.tx * u + e.tz * d, i);
    if (kept(e.x, e.z) || g.zebra(e.x, e.z) || pave(e.x, e.z, i)) return true;
    for (const d of [0.15, 0.3]) for (const u of [-0.4, 0, 0.4]) if (at(u * q.w, d)) return true;
    return at(q.w / 2 + 0.4, -0.4) || at(-q.w / 2 - 0.4, -0.4);
  };
  const loose = (i: number, last: boolean): End | null => { const q = ways[i] as Pavement; return held(i, q, last) ? null : endOf(q.p, last); };
  /** Straight on: where the bit of paving ends, or null. */
  const straight = (i: number, e: End, max: number, street = max): { to: number[]; wall: boolean } | null => {       // street: how far to a street
    const w = (ways[i] as Pavement).w * 0.36;
    for (let d = 0.1; d <= max; d += 0.1) {
      const x = e.x + e.tx * d, z = e.z + e.tz * d, to = (m: number, wall = false): { to: number[]; wall: boolean } => ({ to: [e.x + e.tx * (d + m), e.z + e.tz * (d + m)], wall });
      if (g.water(x, z) || g.bed(x, z) || kept(x, z)) return null;
      if (g.wall(x, z)) return d <= AHEAD ? to(-0.1, true) : null;       // (up to the last point outside it)
      if (g.road(x, z)) {       // until the whole width is on the asphalt (which covers it), so that a slanting end leaves no corner open
        if (d > street) return null; const wide = (m: number): boolean => [1, -1].every((s) => g.road(x + e.tx * m - e.tz * w * 1.4 * s, z + e.tz * m + e.tx * w * 1.4 * s));
        let m = 0.2; while (m < 2 && !wide(m) && g.road(x + e.tx * (m + 0.2), z + e.tz * (m + 0.2))) m += 0.2; return to(m);
      }
      if (pave(x, z, i)) return to(0.5);
      if (g.wall(x - e.tz * w, z + e.tx * w) || g.wall(x + e.tz * w, z - e.tx * w)) return d <= AHEAD ? to(0, true) : null;
    }
    return null;
  };
  const clear = (x0: number, z0: number, x1: number, z1: number, w: number, own: number): number => {       // metres of open ground up to the next pavement, or Infinity
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, tx = (x1 - x0) / l, tz = (z1 - z0) / l;
    for (let d = 0.2; d <= l; d += 0.2) {
      const x = x0 + tx * d, z = z0 + tz * d; if (pave(x, z, own)) return d;
      for (const u of [-0.5, 0, 0.5]) { const px = x - tz * w * u, pz = z + tx * w * u; if (g.wall(px, pz) || g.road(px, pz) || g.bed(px, pz) || g.water(px, pz) || kept(px, pz)) return Infinity; }
    }
    return Infinity;
  };
  const turn = (i: number, e: End): { to: number[]; wall: boolean } | null => {
    let best = JOIN, to: number[] | null = null; const w = (ways[i] as Pavement).w, l = near.at(e.x, e.z); if (!l) return null;
    for (let k = 0; k < l.length; k++) {
      const j = near.item(l[k]), q = ways[j]; if (j === i || !q) continue;
      for (let s = 0; s + 3 < q.p.length; s += 2) {
        const ax = q.p[s], az = q.p[s + 1], dx = q.p[s + 2] - ax, dz = q.p[s + 3] - az, t = Math.max(0, Math.min(1, ((e.x - ax) * dx + (e.z - az) * dz) / (dx * dx + dz * dz || 1))), x = ax + dx * t, z = az + dz * t, d = Math.hypot(x - e.x, z - e.z);
        if (d < 0.3 || d - q.w / 2 > best || ((x - e.x) * e.tx + (z - e.z) * e.tz) / d < -0.3) continue;
        const free = clear(e.x, e.z, x, z, w, i); if (free < best) { best = free; const f = Math.min(1, (free + 0.5) / d); to = [e.x + (x - e.x) * f, e.z + (z - e.z) * f]; }
      }
    }
    return to && { to, wall: false };
  };
  /** To a wall, street or pavement in front of it that is not straight ahead: the smallest turn that reaches one. */
  const aside = (i: number, e: End): { to: number[]; wall: boolean } | null => {
    for (const a of [20, -20, 40, -40, 60, -60]) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), to = straight(i, { x: e.x, z: e.z, tx: e.tx * c - e.tz * s, tz: e.tx * s + e.tz * c }, AHEAD); if (to) return to; }
    return null;
  };
  const steps = (p: Line, step: number, f: (x: number, z: number, tx: number, tz: number, s: number) => boolean | void): void => {
    let s = 0; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz) || 1, n = Math.max(1, Math.ceil(l / step)); for (let k = 0; k < n; k++) if (f(p[i] + dx * k / n, p[i + 1] + dz * k / n, dx / l, dz / l, s + l * k / n)) return; s += l; }
  };
  /** From the loose end back: the part another pavement runs beside, with no street between, is not needed. What is left (its own points up to `s` metres), or the sidewalk itself. */
  const undouble = (i: number, last: boolean): Line | null => {
    const q = ways[i] as Pavement, p = last ? back(q.p) : q.p, l = lineLength(p); let free = 0, to = -1;
    steps(p, 1, (x, z, tx, tz, s) => {
      let by = false; if (kept(x, z)) return true;
      for (const sd of [1, -1]) for (let d = q.w / 2 + 0.2; d < q.w / 2 + BESIDE && !by; d += 0.5) { const px = x - tz * d * sd, pz = z + tx * d * sd; if (g.road(px, pz) || g.wall(px, pz) || g.bed(px, pz)) break; by = pave(px, pz, i); }
      if (by) { free = 0; to = s + 1; } else if (++free > 4) return true;
    });
    if (to < 3) return q.p;
    if (l - to < WALK_LEAST) return crosses(p) ? q.p : null;
    const cut = part(p, to); return last ? back(cut) : cut;
  };
  /** The sidewalk from its good end (or its first touch) to the last pavement or crossing it touches before the loose end. */
  const cutBack = (i: number, last: boolean): Line | null => {
    const q = ways[i] as Pavement, p = last ? q.p : back(q.p); let at = -1;
    steps(p, 0.5, (x, z, tx, tz, s) => { if (kept(x, z) || g.zebra(x, z) || [0, 1, -1].some((k) => pave(x - tz * k * (q.w / 2 + 0.3), z + tx * k * (q.w / 2 + 0.3), i))) at = s; });
    if (at < WALK_LEAST) return crosses(p) ? q.p : null;
    const out: Line = [p[0], p[1]]; let s = 0;
    for (let k = 2; k < p.length; k += 2) { const l = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); if (s + l >= at) { const f = (at - s) / (l || 1); out.push(p[k - 2] + (p[k] - p[k - 2]) * f, p[k - 1] + (p[k + 1] - p[k - 1]) * f); break; } out.push(p[k], p[k + 1]); s += l; }
    return last ? out : back(out);
  };
  for (let round = 0; round < 3; round++) {
    for (let pass = 0; pass < 5; pass++) {
      let any = false;
      ways.forEach((_, i) => { for (const last of [true, false]) { const q = ways[i]; if (!q?.made || !loose(i, last)) continue; const p = undouble(i, last); if (p !== q.p) { set(i, p && { ...q, p }); any = true; } } });
      ways.forEach((_, i) => {
        for (const last of [true, false]) {
          const q = ways[i]; if (!q) return; const e = loose(i, last); if (!e) continue;
          const to = (q.made ? straight(i, e, JOIN) : straight(i, e, AHEAD)) ?? turn(i, e) ?? straight(i, e, JOIN, AHEAD) ?? aside(i, e);
          if (to && q.made && !to.wall) set(i, { ...q, p: last ? [...q.p, ...to.to] : [...to.to, ...q.p] });
          else if (to) { const j = { p: [e.x - e.tx * 0.6, e.z - e.tz * 0.6, e.x, e.z, ...to.to], w: q.w }; file(ways.length + joins.length, j); joins.push(j); }
          else if (q.made && pass > 0) { const p = cutBack(i, last); if (p === q.p) continue; set(i, p && { ...q, p }); }
          else continue;
          any = true;
        }
      });
      if (!any && pass > 0) break;
    }
    for (let pass = 0; pass < 3; pass++) {
      ways.forEach((q, i) => { if (!q || crosses(q.p)) return; const l = lineLength(q.p), n = [true, false].filter((last) => loose(i, last)).length; if (q.made ? l < WALK_LEAST : n === 2 ? l < PIECE : n === 1 && l < SPUR) set(i, null); });
    }
    // a bit whose goal has gone since goes too, and its pavement looks again
    let gone = false;
    joins.forEach((j, k) => { if (j && !held(ways.length + k, j, true)) { joins[k] = null; file(ways.length + k, null); gone = true; } });
    if (!gone) break;
  }
  return { ways, joins: joins.filter((j) => j !== null) };
}
/** The line from `s` metres on. */
const part = (p: Line, s: number): Line => {
  for (let k = 2; k < p.length; k += 2) { const l = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); if (s < l) { const f = s / l; return [p[k - 2] + (p[k] - p[k - 2]) * f, p[k - 1] + (p[k + 1] - p[k - 1]) * f, ...p.slice(k)]; } s -= l; }
  return p.slice(-4);
};
const back = (p: Line): Line => { const o: Line = []; for (let k = p.length - 2; k >= 0; k -= 2) o.push(p[k], p[k + 1]); return o; };
