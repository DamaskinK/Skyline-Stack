// S0040: one owner for every patch of ground. The paved ground of a landmark (the plaza of Galeria, the square of the Magistrat) and the planting islands of its car park are drawn by the
// street surface of the game, in the near ring and in the city tiles alike, and no model brings a slab of its own. A slab in a model lay a few centimetres above the ground of the
// game, which is pulled toward the camera layer by layer (`BIAS` of js/near-ring.ts, more the farther and the flatter one looks): near the camera the slab won, farther off the game's
// ground did, so the plaza changed from lawn to stone on the way and the square of the Magistrat shrank to a wedge.
// Here: cutting rings by convex rings, exact, so that footways end at the edge of a court and the asphalt of a car park leaves its islands free. Pure. Metres, x east, z south.
import { pointInRing, ringArea, ringBox } from './geometry2d.js';
import type { Line, Ring } from './geometry2d.js';
import { ribbonQuads } from './street-outline.js';

/** The part of a ring on the left (`keep` 1) or right (-1) of the line through (ax, az) and (bx, bz). */
function half(r: Ring, ax: number, az: number, bx: number, bz: number, keep: 1 | -1): Ring {
  const side = (x: number, z: number): number => ((bx - ax) * (z - az) - (bz - az) * (x - ax)) * keep, out: number[] = [], n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = r[2 * i], z0 = r[2 * i + 1], x1 = r[2 * j], z1 = r[2 * j + 1], s0 = side(x0, z0), s1 = side(x1, z1);
    if (s0 >= 0) out.push(x0, z0);
    if ((s0 > 0 && s1 < 0) || (s0 < 0 && s1 > 0)) { const t = s0 / (s0 - s1); out.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); }
  }
  return out;
}
const real = (r: Ring): boolean => r.length >= 6 && Math.abs(ringArea(r)) > 0.01;
/** Ring `r` without the convex ring `cut`: rings beside each other that together cover the rest (`r` itself, unchanged, when the two do not meet). `r` is convex, or not much bent. */
export function without(r: Ring, cut: Ring): Ring[] {
  const a = ringBox(r), b = ringBox(cut); if (a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1]) return [r];
  const n = cut.length / 2, keep: 1 | -1 = ringArea(cut) > 0 ? 1 : -1, out: Ring[] = []; let rest = r;
  for (let i = 0; i < n && real(rest); i++) {
    const j = (i + 1) % n, e = [cut[2 * i], cut[2 * i + 1], cut[2 * j], cut[2 * j + 1]] as const, o = half(rest, ...e, keep === 1 ? -1 : 1);
    if (real(o)) out.push(o);
    rest = half(rest, ...e, keep);
  }
  return real(rest) ? out : [r];       // (nothing of the ring lies inside: it stays whole)
}
export const withoutAll = (r: Ring, cuts: Ring[]): Ring[] => cuts.reduce<Ring[]>((l, c) => l.flatMap((q) => without(q, c)), [r]);

/** The footways off the courts: a footway that does not touch one stays a line, the stretches that do become the pieces of their ribbon beyond the edge of the court. */
export function clearCourts(paths: { p: Line; w: number }[], courts: Ring[]): { paths: { p: Line; w: number }[]; pieces: Ring[] } {
  if (!courts.length) return { paths, pieces: [] };
  const boxes = courts.map((c) => ringBox(c)), out: { p: Line; w: number }[] = [], pieces: Ring[] = [];
  const touches = (x0: number, z0: number, x1: number, z1: number, m: number): boolean => boxes.some((b) => Math.min(x0, x1) - m < b[2] && Math.max(x0, x1) + m > b[0] && Math.min(z0, z1) - m < b[3] && Math.max(z0, z1) + m > b[1]);
  for (const q of paths) {
    let hit = false; for (let i = 0; i + 3 < q.p.length && !hit; i += 2) hit = touches(q.p[i], q.p[i + 1], q.p[i + 2], q.p[i + 3], q.w);
    if (!hit) { out.push(q); continue; }
    // quad by quad (a quad of the ribbon is a straight stretch or the joint of a bend)
    const quads = ribbonQuads(q.p, q.w), cut = quads.map((r) => withoutAll(r, courts));
    if (cut.every((l, i) => l.length === 1 && l[0] === quads[i])) { out.push(q); continue; }
    pieces.push(...cut.flat());
  }
  return { paths: out, pieces };
}
/** Does every corner of `r` lie in one of `rings` (or on its edge)? */
export const liesIn = (r: Ring, rings: Ring[], grow = 0.6): boolean => rings.some((c) => { const cx = c.reduce((s, v, i) => s + (i % 2 ? 0 : v), 0) / (c.length / 2), cz = c.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) / (c.length / 2); for (let i = 0; i < r.length; i += 2) { const dx = cx - r[i], dz = cz - r[i + 1], l = Math.hypot(dx, dz) || 1; if (!pointInRing(c, r[i] + dx / l * Math.min(l, grow), r[i + 1] + dz / l * Math.min(l, grow))) return false; } return true; });
/** The landmark hulls with walls. Of a hull that is open ground (`open`: the squares and the planting islands) only what is no court (`grounds`) stays: the terrace and the stairs beside the square of the Magistrat. */
export function walled(landmarks: { r: Ring }[], open: Ring[] = [], grounds: { r: Ring }[] = []): { r: Ring }[] {
  const cuts = [...grounds.map((g) => g.r)];
  return open.length ? landmarks.flatMap((b) => { const k = open.findIndex((o) => o.length === b.r.length && o.every((v, i) => v === b.r[i])); return k < 0 ? [b] : withoutAll(b.r, cuts).filter((r) => r !== b.r).map((r) => ({ r })); }) : landmarks;
}
