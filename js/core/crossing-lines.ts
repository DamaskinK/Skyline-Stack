// S0040: one arm, one crossing. OpenStreetMap has a crossing node on every carriageway of a street (the two halves of a divided road, the slip roads beside them) and draws the way
// of the people over all of them as one footway. The zebras of the nodes strung on one straight stretch of a footway are therefore one crossing: they share one line and one
// direction, whatever way their carriageways bend, and the painted pieces stand on one grid from kerb to kerb, with a refuge where the line passes an island.
// Before this every zebra was turned square to its own carriageway at its own node, so the pieces of one crossing over a curved slip road and a straight road lay at different angles.
// Pure and deterministic, used by js/core/road-plan.ts. Frame: metres, x east, z south.
import { pointSeg } from './geometry2d.js';
import type { Line } from './geometry2d.js';

export const LINE_REACH = 28;         // m: two crossing nodes further apart along the footway are two crossings
export const LINE_BEND = 0.9;         // m: the footway between them may stray this far from the straight line (OSM draws the refuge a little off)
export const LINE_SQUARE = 9;         // deg: a line this close to square over one of its carriageways is drawn exactly square to it (the mapper's hand, not a skewed crossing)
export const LINE_SKEW = 55;          // deg: a carriageway crossed more askew than this does not belong to the line
export const MAIN_SKEW = 12;          // deg: the widest carriageway of a line is crossed no more askew than this, else the zebras stay on their own
export const STRIPE = 1;              // m: one stripe and one gap of a zebra

/** The sideways places of the stripes of a zebra `w` m long, from its middle: whole stripes only. */
export function stripesOf(w: number): number[] { const n = Math.floor(w / STRIPE + 1e-3); return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * STRIPE); }

export interface LineNode { x: number; z: number; rail?: boolean }       // rail: on a track, it carries the line on but gets no stripes
const keyOf = (x: number, z: number): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

/** The crossing nodes in groups that lie on one straight stretch of the footways, two road nodes or more in each, in order along the line. */
export function crossingLines(nodes: LineNode[], foot: Line[]): number[][] {
  type V = { x: number; z: number };
  const next = new Map<string, V[]>(), add = (a: V, b: V): void => { const k = keyOf(a.x, a.z); (next.get(k) ?? next.set(k, []).get(k) as V[]).push(b); };
  for (const p of foot) for (let i = 0; i + 3 < p.length; i += 2) { const a = { x: p[i], z: p[i + 1] }, b = { x: p[i + 2], z: p[i + 3] }; add(a, b); add(b, a); }
  const at = new Map<string, number[]>(); nodes.forEach((n, i) => { const k = keyOf(n.x, n.z); (at.get(k) ?? at.set(k, []).get(k) as number[]).push(i); });
  // from every node along the footways, over other nodes too, to every node that the way reaches without leaving the straight line between the two
  const links: { a: number; b: number; d: number }[] = [];
  nodes.forEach((n, a) => {
    const walk = (v: V, seen: V[], len: number): void => {
      if (len > LINE_REACH || seen.some((q) => keyOf(q.x, q.z) === keyOf(v.x, v.z))) return;
      const trail = [...seen, v], d = Math.hypot(v.x - n.x, v.z - n.z);
      if (d < len - 2 * LINE_BEND) return;       // (it has turned away)
      const hit = at.get(keyOf(v.x, v.z));
      if (hit && trail.every((q) => pointSeg(q.x, q.z, n.x, n.z, v.x, v.z) <= LINE_BEND)) for (const b of hit) if (b > a) links.push({ a, b, d });
      for (const w of next.get(keyOf(v.x, v.z)) ?? []) walk(w, trail, len + Math.hypot(w.x - v.x, w.z - v.z));
    };
    for (const w of next.get(keyOf(n.x, n.z)) ?? []) walk(w, [{ x: n.x, z: n.z }], Math.hypot(w.x - n.x, w.z - n.z));
  });
  // the closest pairs first; a node joins a group only while the whole group stays on one line
  const group = nodes.map((_, i) => [i]);
  for (const { a, b } of links.sort((p, q) => p.d - q.d || p.a - q.a || p.b - q.b)) {
    if (group[a] === group[b]) continue;
    const all = [...group[a], ...group[b]], [i, j] = ends(nodes, all);
    if (all.every((k) => pointSeg(nodes[k].x, nodes[k].z, nodes[i].x, nodes[i].z, nodes[j].x, nodes[j].z) <= LINE_BEND)) for (const k of all) group[k] = all;
  }
  return [...new Set(group)].map((g) => { const [i, j] = ends(nodes, g), dx = nodes[j].x - nodes[i].x, dz = nodes[j].z - nodes[i].z; return g.slice().sort((p, q) => (nodes[p].x - nodes[q].x) * dx + (nodes[p].z - nodes[q].z) * dz || p - q); })
    .filter((g) => g.filter((k) => !nodes[k].rail).length > 1).sort((p, q) => Math.min(...p) - Math.min(...q));
}
/** The two nodes farthest apart. */
function ends(nodes: LineNode[], g: number[]): [number, number] {
  let best = -1, out: [number, number] = [g[0], g[0]];
  for (const i of g) for (const j of g) { const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z); if (i < j && d > best) { best = d; out = [i, j]; } }
  return out;
}

export interface Over { node: number; tx: number; tz: number; w: number }       // a carriageway the line crosses at a node: its unit direction there, its width
/** The line of a group: its middle and its unit direction across the street. Square to the widest carriageway it crosses nearly square, else as the footway runs. */
export function lineOf(nodes: LineNode[], g: number[], over: Over[]): { x: number; z: number; ux: number; uz: number } {
  const road = g.filter((k) => !nodes[k].rail), a = nodes[g[0]], b = nodes[g[g.length - 1]], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; let ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
  const x = road.reduce((s, k) => s + nodes[k].x, 0) / road.length, z = road.reduce((s, k) => s + nodes[k].z, 0) / road.length;
  const sq = over.filter((o) => Math.abs(o.tx * ux + o.tz * uz) < Math.sin(LINE_SQUARE * Math.PI / 180)).sort((p, q) => q.w - p.w || Math.abs(p.tx * ux + p.tz * uz) - Math.abs(q.tx * ux + q.tz * uz))[0];
  if (sq) { const sg = -sq.tz * ux + sq.tx * uz >= 0 ? 1 : -1; ux = -sq.tz * sg; uz = sq.tx * sg; }
  return { x, z, ux, uz };
}

/** The pieces of a painted run [lo, hi] over the carriageways whose middles the line crosses at `at` (half widths `half`), in order: whole stripes on one grid, each piece at least two. Null when there is no room. */
export function pieces(lo: number, hi: number, at: number[], half: number[]): [number, number][] | null {
  const n = Math.floor((hi - lo) / STRIPE + 1e-3), k = at.length; if (n < 2 * k) return null;
  const from = (lo + hi) / 2 - n * STRIPE / 2, cuts = [0];
  for (let i = 0; i + 1 < k; i++) { const m = ((at[i] + half[i]) + (at[i + 1] - half[i + 1])) / 2; cuts.push(Math.max(cuts[i] + 2, Math.min(n - 2 * (k - 1 - i), Math.round((m - from) / STRIPE)))); }
  cuts.push(n);
  return cuts.slice(0, -1).map((c, i) => [from + c * STRIPE, from + cuts[i + 1] * STRIPE]);
}
