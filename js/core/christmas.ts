// Christmas Kosice as pure rules (S0006 14): when the season is on, and where the market, the big tree, the rink, the garlands and the lamp-post
// lights go. No Three.js, no DOM, no clock (the caller passes the date), no random numbers: the same plan gives the same plot of stalls.
// Frame: metres, x east, z south, origin = the plot's tower site (like js/core/placement.ts). Numbers are in CHRISTMAS (js/config.ts).
import { CHRISTMAS } from '../config.js';
import { boxHit, boxRing, circleRing, pointInRing, pointLine, ringBox, ringLine, ringRing, segsCross } from './geometry2d.js';
import type { Box4, Line, Ring } from './geometry2d.js';
import type { Plan } from './placement.js';

// ---- the season and the setting ----
export type XmasMode = 'auto' | 'on' | 'off';
/** The setting in the menu: On or Off only (the URL flag may still say `auto`, for the test scripts). An old stored "auto" counts as Off. */
export type XmasSetting = 'on' | 'off';
export const sanitizeMode = (v: unknown): XmasSetting => (v === 'on' ? 'on' : 'off');

/** Is `d` (local date) inside the Christmas season: 1 December to 6 January, both days included? */
export function inSeason(d: Date): boolean {
  const m = d.getMonth() + 1, day = d.getDate(), { from, to } = CHRISTMAS;
  return (m === from.month && day >= from.day) || (m === to.month && day <= to.day);
}
/** The URL flag: `?xmas=1|on|true` forces it on, `0|off|false` off, `auto` says "by the date"; anything else (or no flag) is null. */
export function parseFlag(search: string): XmasMode | null {
  const m = /[?&]xmas=([^&#]*)/.exec(search); if (!m) return null;
  const v = decodeURIComponent(m[1]).toLowerCase();
  if (v === '1' || v === 'on' || v === 'true') return 'on';
  if (v === '0' || v === 'off' || v === 'false') return 'off';
  return v === 'auto' ? 'auto' : null;
}
/** Is the theme on? The flag beats the setting; Auto follows the date, except under browser automation (`automated`) where it stays off so the other checks do not depend on the calendar. */
export function xmasActive(mode: XmasMode, now: Date, flag: XmasMode | null = null, automated = false): boolean {
  const m = flag ?? mode;
  if (m === 'on') return true;
  if (m === 'off') return false;
  return !automated && inSeason(now);
}

// ---- free space ----
export interface Solid { r: Ring; box: Box4 }
export interface Way { p: Line; w: number }
/** What a Christmas object must stay clear of: footprints (buildings, landmarks, trees, furniture ...), ways of a width (walk and car routes, bike lanes, tracks, carriageways) and the build site. */
export interface Space { solids: Solid[]; ways: Way[]; pad: Box4 | null }
export const toSolid = (r: Ring): Solid => ({ r, box: ringBox(r) });

/** Does `ring` keep `gap` metres from every solid, `wayGap` plus half the width from every way, and `gap + padGap` from the build site? */
export function clearOf(sp: Space, ring: Ring, gap: number, padGap = 4, wayGap = gap): boolean {
  const b = ringBox(ring);
  if (sp.pad && boxHit(b, sp.pad, gap + padGap)) return false;
  for (const s of sp.solids) { if (!boxHit(b, s.box, gap)) continue; if (ringRing(ring, s.r) < gap) return false; }
  for (const w of sp.ways) { const reach = w.w / 2 + wayGap; if (ringLine(ring, w.p, b, reach) < reach) return false; }
  return true;
}

// ---- what the plan holds, as space the theme keeps clear ----
export function spaceOf(plan: Plan): { space: Space; walls: Solid[] } {
  const solids: Solid[] = [], walls: Solid[] = [], ways: Way[] = [];
  for (const b of plan.site.buildings) { solids.push(b); if (Math.abs(areaOf(b.r)) >= 60) walls.push(b); }
  for (const l of plan.site.landmarks) solids.push(l);
  for (const l of [...plan.site.basins, ...plan.site.river]) solids.push(l);
  for (const t of plan.site.towers) solids.push(toSolid(circleRing(t.x, t.z, t.r, 12)));
  for (const q of plan.placed) solids.push(toSolid(q.ring));
  const line = (p: Line, w: number): void => { ways.push({ p, w }); };
  plan.routes.walk.forEach((p) => line(p, 1.4));
  plan.routes.car.forEach((p, i) => line(p, plan.routes.carInfo[i]?.w ?? 6));
  plan.bikeLanes.forEach((l) => line(l.p, l.w + 0.6));
  plan.oldTracks.forEach((p) => line(p, 3.6)); plan.tramBeds.forEach((b) => line(b.p, 3.8));
  for (const s of plan.site.carriage) line(s.p, s.w);
  return { space: { solids, ways, pad: plan.site.pad ?? null }, walls };
}
export const areaOf = (r: number[]): number => { let a = 0; for (let i = 0, n = r.length / 2; i < n; i++) { const j = (i + 1) % n; a += r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1]; } return a / 2; };


const nearestOnRing = (r: Ring, x: number, z: number): { x: number; z: number; d: number } => {
  let best = { x: r[0], z: r[1], d: Infinity };
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n, x0 = r[2 * i], z0 = r[2 * i + 1], dx = r[2 * j] - x0, dz = r[2 * j + 1] - z0, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)) : 0, px = x0 + dx * t, pz = z0 + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
};
const centroid = (r: Ring): { x: number; z: number } => { let x = 0, z = 0; const n = r.length / 2; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } return { x: x / n, z: z / n }; };

// ---- the market, the tree and the rink ----
export interface Stall { x: number; z: number; rot: number; kind: 0 | 1 | 2 }
export interface Skater { x: number; z: number; rot: number; kind: 0 | 1 | 2 }
export interface MarketPlan {
  stalls: Stall[];
  tree: { x: number; z: number } | null;
  rink: { x: number; z: number; rot: number } | null;
  hut: { x: number; z: number; rot: number } | null;
  skaters: Skater[];
}
export const stallRing = (s: { x: number; z: number; rot: number }, grow = 0): Ring => boxRing(s.x, s.z, CHRISTMAS.market.hx + grow, CHRISTMAS.market.hz + grow, s.rot);
export const rinkRing = (r: { x: number; z: number; rot: number }, grow = 0): Ring => boxRing(r.x, r.z, CHRISTMAS.market.rink.hx + grow, CHRISTMAS.market.rink.hz + grow, r.rot);
export const hutRing = (h: { x: number; z: number; rot: number }, grow = 0): Ring => boxRing(h.x, h.z, CHRISTMAS.market.hut.hx + grow, CHRISTMAS.market.hut.hz + grow, h.rot);
export const treeRing = (t: { x: number; z: number }): Ring => circleRing(t.x, t.z, CHRISTMAS.market.treeClear, 12);
const SNAP = Math.PI / 12;

/** The Christmas market round a landmark (`anchor`, the cathedral): the ice rink on the nearest free patch, the big tree in the widest open space, the stalls in a ring round the tree with their fronts to it. Null parts when nothing fits. */
export function planMarket(sp: Space, anchor: Ring, quality: string): MarketPlan {
  const M = CHRISTMAS.market, R = M.rink, c = centroid(anchor), ab = ringBox(anchor), out: MarketPlan = { stalls: [], tree: null, rink: null, hut: null, skaters: [] };
  const taken: Ring[] = [];
  const free = (ring: Ring, gap: number, wayGap = M.wayGap): boolean => clearOf(sp, ring, gap, 4, wayGap) && taken.every((t) => ringRing(ring, t) >= gap);
  // the rink: the nearest free 20 x 12 m patch (either way round) to the cathedral; a walker may pass right beside its boards
  let best = Infinity;
  for (let x = c.x - R.reach; x <= c.x + R.reach; x += 2) for (let z = c.z - R.reach; z <= c.z + R.reach; z += 2) {
    const dc = Math.hypot(x - c.x, z - c.z); if (dc >= best) continue;
    for (const rot of [0, Math.PI / 2]) { const ring = rinkRing({ x, z, rot }); if (free(ring, R.gap, R.wayGap) && ringRing(ring, anchor) >= 6) { best = dc; out.rink = { x, z, rot }; break; } }
  }
  if (out.rink) {
    const k = out.rink, ring = rinkRing(k); taken.push(ring);
    const cs = Math.cos(k.rot), sn = Math.sin(k.rot);
    // the ticket hut outside the gate (local +z side), either side of it
    for (const u of [4.2, -4.2, 7, -7]) {
      const lz = R.hz + M.hut.hz + 0.9, h = { x: k.x + u * cs + lz * sn, z: k.z - u * sn + lz * cs, rot: k.rot };
      if (free(hutRing(h), M.hut.gap)) { out.hut = h; taken.push(hutRing(h)); break; }
    }
    // skaters on the ice: three loops of different size, facing the way they glide (static models)
    for (let i = 0; i < R.skaters; i++) {
      const a = i / R.skaters * Math.PI * 2 + 0.35, f = 0.42 + 0.22 * (i % 3), lx = Math.cos(a) * (R.hx - 3.2) * f / 0.64, lz = Math.sin(a) * (R.hz - 2.4) * f / 0.64;
      const tx = -Math.sin(a) * (R.hx - 3.2), tz = Math.cos(a) * (R.hz - 2.4), la = Math.atan2(tx, tz);
      out.skaters.push({ x: k.x + lx * cs + lz * sn, z: k.z - lx * sn + lz * cs, rot: k.rot + la, kind: (i % 3) as 0 | 1 | 2 });
    }
  }
  // the big tree: the widest open space within reach of the cathedral (largest free circle, at least M.treeClear), nearest to the cathedral among equals
  let bestR = 0; best = Infinity;
  for (let x = ab[0] - M.treeReach; x <= ab[2] + M.treeReach; x += 2) for (let z = ab[1] - M.treeReach; z <= ab[3] + M.treeReach; z += 2) {
    const d = nearestOnRing(anchor, x, z).d; if (pointInRing(anchor, x, z) || d < 5 || d > M.treeReach) continue;
    for (let r = M.treeOpen; r >= M.treeClear; r -= 0.8) {
      if (r < bestR || (r === bestR && d >= best)) break;
      if (free(circleRing(x, z, r, 10), 0.6)) { bestR = r; best = d; out.tree = { x, z }; break; }
    }
  }
  if (out.tree) taken.push(treeRing(out.tree));
  // the stalls: round the tree (or the cathedral without one), fronts to the middle, backs out; nearest spots first
  const focus = out.tree ?? c, cand: { x: number; z: number; rot: number; d: number }[] = [];
  for (let x = focus.x - M.stallReach; x <= focus.x + M.stallReach; x += M.step) for (let z = focus.z - M.stallReach; z <= focus.z + M.stallReach; z += M.step) {
    const d = Math.hypot(x - focus.x, z - focus.z); if (d < M.stallMin || d > M.stallReach || pointInRing(anchor, x, z)) continue;
    cand.push({ x, z, rot: Math.round(Math.atan2(focus.x - x, focus.z - z) / SNAP) * SNAP, d });
  }
  cand.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
  const max = M.max[quality] ?? M.max.medium;
  for (const q of cand) {
    if (out.stalls.length >= max) break;
    const ring = stallRing(q); if (!free(ring, M.gap) || !out.stalls.every((s) => ringRing(ring, stallRing(s)) >= M.spacing)) continue;
    out.stalls.push({ x: q.x, z: q.z, rot: q.rot, kind: (out.stalls.length % 3) as 0 | 1 | 2 });
  }
  return out;
}

// ---- S0013 10: the skaters glide and people browse the stalls (looks only: a pose from the time `t` in seconds, no state, no random numbers) ----
export interface Pose { x: number; z: number; rot: number; moving: boolean }
const h01 = (i: number, k: number): number => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Skater `i` of `n` on the rink at `t`: an oval of its own size and centre inside the boards, its own speed and way round; the slow ones stop now and then. `rot` faces the way it glides. */
export function skaterAt(rink: { x: number; z: number; rot: number }, i: number, n: number, t: number): Pose {
  const R = CHRISTMAS.market.rink, S = CHRISTMAS.market.skate, ex = R.hx - S.edge, ez = R.hz - S.edge;
  const f = S.loopMin + (1 - S.loopMin) * (((i * 3) % n) + 0.5) / n, ax = ex * f, az = ez * f;
  const ox = (h01(i, 1) - 0.5) * ex * (1 - f), oz = (h01(i, 2) - 0.5) * ez * (1 - f);
  const dir = h01(i, 3) < S.reverse ? -1 : 1, slow = h01(i, 4) < S.slow;
  const v = (S.speed[0] + (S.speed[1] - S.speed[0]) * h01(i, 5)) * (slow ? S.slowK : 1), w = v / ((ax + az) / 2), ph = h01(i, 6) * Math.PI * 2;
  // the slow ones: the angle grows as t - sin(nu t)/nu, its rate 1 - cos(nu t) comes to rest once every pauseEvery seconds
  const nu = (Math.PI * 2) / S.pauseEvery, q = h01(i, 7) * Math.PI * 2;
  const th = ph + dir * w * (slow ? t - (Math.sin(nu * t + q) - Math.sin(q)) / nu : t), rate = slow ? 1 - Math.cos(nu * t + q) : 1;
  const lx = ox + ax * Math.cos(th), lz = oz + az * Math.sin(th), tx = -ax * Math.sin(th) * dir, tz = az * Math.cos(th) * dir;
  const cs = Math.cos(rink.rot), sn = Math.sin(rink.rot);
  return { x: rink.x + lx * cs + lz * sn, z: rink.z - lx * sn + lz * cs, rot: rink.rot + Math.atan2(tx, tz), moving: rate > 0.15 };
}

/** Visitor `i` of the market at `t`: walks from stall to stall (the path goes round the tree, out to a stall front and back), stands at each a few seconds facing it. Null without a tree or two stalls it can reach.
 * Only the stalls whose front can be walked to straight out from the path round the tree are visited (an outer stall behind an inner one is not). */
export function visitorAt(m: MarketPlan, i: number, t: number): (Pose & { stall: number }) | null {
  const loop = visitLoop(m, i); if (!loop) return null;
  let r = ((t + loop.offset) % loop.period + loop.period) % loop.period;
  for (const l of loop.legs) {
    const s = m.stalls[l.k];
    if (r < l.stand) { const [x, z] = l.path; return { x, z, rot: Math.atan2(s.x - x, s.z - z), moving: false, stall: l.k }; }
    r -= l.stand;
    const len = l.cum[l.cum.length - 1], walk = len / loop.v;
    if (r < walk || l === loop.legs[loop.legs.length - 1]) {
      const d = Math.min(len, r * loop.v); let q = 1; while (q < l.cum.length - 1 && l.cum[q] < d) q++;
      const seg = l.cum[q] - l.cum[q - 1] || 1, f = Math.max(0, Math.min(1, (d - l.cum[q - 1]) / seg)), x0 = l.path[2 * q - 2], z0 = l.path[2 * q - 1], x1 = l.path[2 * q], z1 = l.path[2 * q + 1];
      return { x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, rot: Math.atan2(x1 - x0, z1 - z0), moving: true, stall: -1 };
    }
    r -= walk;
  }
  return null;
}
interface Loop { legs: { k: number; stand: number; path: number[]; cum: number[] }[]; period: number; offset: number; v: number }
const loops = new WeakMap<MarketPlan, Map<number, Loop | null>>();
function visitLoop(m: MarketPlan, i: number): Loop | null {
  const memo = loops.get(m) ?? loops.set(m, new Map()).get(m)!;
  if (memo.has(i)) return memo.get(i)!;
  const tree = m.tree, M = CHRISTMAS.market, V = M.visitors, hubR = M.treeClear + V.hub;
  const front = (k: number): [number, number] => { const s = m.stalls[k], d = Math.hypot(s.x - tree!.x, s.z - tree!.z) || 1, r = Math.max(hubR + 0.3, d - M.hz - V.front); return [tree!.x + (s.x - tree!.x) / d * r, tree!.z + (s.z - tree!.z) / d * r]; };
  const rings = m.stalls.map((s) => stallRing(s, 0.3));
  const reach = (k: number): boolean => { const s = m.stalls[k], d = Math.hypot(s.x - tree!.x, s.z - tree!.z) || 1, [fx, fz] = front(k), hx = tree!.x + (s.x - tree!.x) / d * hubR, hz = tree!.z + (s.z - tree!.z) / d * hubR;
    for (let u = 0; u <= 1; u += 0.1) { const x = hx + (fx - hx) * u, z = hz + (fz - hz) * u; if (rings.some((r) => pointInRing(r, x, z))) return false; } return true; };
  const order = tree ? m.stalls.map((s, k) => ({ k, a: Math.atan2(s.x - tree.x, s.z - tree.z) })).filter((o) => reach(o.k)).sort((a, b) => a.a - b.a) : [];
  if (!tree || order.length < 2) { memo.set(i, null); return null; }
  const n = order.length, step = 1 + Math.floor(h01(i, 11) * Math.min(3, n - 1)), start = Math.floor(h01(i, 12) * n), v = V.speed[0] + (V.speed[1] - V.speed[0]) * h01(i, 13);
  // one loop: n visits; visit j stands at stall order[(start + j * step) % n], then walks round the tree to the next one
  const legs: Loop['legs'] = [];
  for (let j = 0; j < n; j++) {
    const a = order[(start + j * step) % n], b = order[(start + (j + 1) * step) % n], p: number[] = [...front(a.k)];
    let da = b.a - a.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(Math.abs(da) / 0.3));
    for (let s = 0; s <= steps; s++) { const ang = a.a + da * s / steps; p.push(tree.x + Math.sin(ang) * hubR, tree.z + Math.cos(ang) * hubR); }
    p.push(...front(b.k));
    const cum = [0]; for (let q = 2; q < p.length; q += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[q] - p[q - 2], p[q + 1] - p[q - 1]));
    legs.push({ k: a.k, stand: V.stand[0] + (V.stand[1] - V.stand[0]) * h01(i, 20 + j), path: p, cum });
  }
  const period = legs.reduce((s, l) => s + l.stand + l.cum[l.cum.length - 1] / v, 0), loop = { legs, period, offset: h01(i, 14) * period, v };
  memo.set(i, loop); return loop;
}

// ---- garlands ----
export interface Span { x0: number; z0: number; x1: number; z1: number; poles: boolean }
export interface Pole { x: number; z: number; rot: number }   // rot: local +x (the hook arm) points along (cos rot, -sin rot), across the street
export interface GarlandPlan { spans: Span[]; poles: Pole[] }
export interface GarlandRoad { p: Line; w: number }

/** Distance along the ray (ox, oz) + t (dx, dz) to the nearest wall of `solids`, or Infinity beyond `max`. */
export function rayWall(solids: Solid[], ox: number, oz: number, dx: number, dz: number, max: number): number {
  let best = Infinity; const ex = ox + dx * max, ez = oz + dz * max, rb: Box4 = [Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez)];
  for (const s of solids) {
    if (!boxHit(rb, s.box)) continue;
    for (let i = 0, n = s.r.length / 2; i < n; i++) {
      const j = (i + 1) % n, ax = s.r[2 * i], az = s.r[2 * i + 1], bx = s.r[2 * j] - ax, bz = s.r[2 * j + 1] - az, den = dx * bz - dz * bx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - ox) * bz - (az - oz) * bx) / den, u = ((ax - ox) * dz - (az - oz) * dx) / den;
      if (t > 0 && t < best && t <= max && u >= 0 && u <= 1) best = t;
    }
  }
  return best;
}
const hash2 = (x: number, z: number): number => { const v = Math.sin(x * 12.9898 + z * 78.233 + 4.1) * 43758.5453; return v - Math.floor(v); };
const crosses = (lines: Line[], x0: number, z0: number, x1: number, z1: number): boolean => {
  for (const p of lines) for (let i = 0; i + 3 < p.length; i += 2) if (segsCross(x0, z0, x1, z1, p[i], p[i + 1], p[i + 2], p[i + 3])) return true;
  return false;
};
const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
};
const nearJunction = (roads: GarlandRoad[], ri: number, x: number, z: number, tx: number, tz: number): boolean => {
  for (let oi = 0; oi < roads.length; oi++) {
    if (oi === ri) continue;
    const o = roads[oi], lim = o.w / 2 + 4.5, p = o.p;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const ox = p[j + 2] - p[j], oz = p[j + 3] - p[j + 1], ol = Math.hypot(ox, oz);
      if (ol < 1e-6) continue;
      // collinear continuation of the same street or parallel carriageway is not a crossing junction
      if (Math.abs((tx * ox + tz * oz) / ol) >= 0.72) continue;
      if (segDist(x, z, p[j], p[j + 1], p[j + 2], p[j + 3]) < lim) return true;
    }
  }
  return false;
};
const hitsSolid = (solids: Solid[], ax: number, az: number, bx: number, bz: number): boolean => {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  // trim 0.4 m off each end so wall anchors do not self-intersect their own building edge
  const s = Math.min(0.4 / len, 0.2), x0 = ax + dx * s, z0 = az + dz * s, x1 = bx - dx * s, z1 = bz - dz * s;
  const sb: Box4 = [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
  for (const sol of solids) {
    if (!boxHit(sb, sol.box)) continue;
    if (pointInRing(sol.r, (x0 + x1) / 2, (z0 + z1) / 2)) return true;
    for (let i = 0, n = sol.r.length / 2; i < n; i++) {
      const j = (i + 1) % n;
      if (segsCross(x0, z0, x1, z1, sol.r[2 * i], sol.r[2 * i + 1], sol.r[2 * j], sol.r[2 * j + 1])) return true;
    }
  }
  return false;
};

/** Spans across the streets every `every` metres, at most `max`, nearest to the site first. A span hangs between two house walls (a 7 m or taller house) when both sides have one within reach, else from a wall to a kerb pole or between two kerb poles.
 *  `walls` = the tall houses, `space` = the rest of the plan (a pole must stand clear of it), `rails` = active tram lines (no span across overhead wires), `avoid` = lamp & tram pole positions [x, z], `landmarks` = landmark solids a span must not pierce. */
export function planGarlands(roads: GarlandRoad[], walls: Solid[], space: Space, rails: Line[], quality: string, avoid: [number, number][] = [], landmarks: Solid[] = []): GarlandPlan {
  const G = CHRISTMAS.garlands, cand: (Span & { d: number; poleList: Pole[] })[] = [];
  const all = space.solids, tall = landmarks.length ? [...walls, ...landmarks] : walls;
  const poleOffs = [0.8, 1.4, 2.2, 3.2, G.pole];
  const poleOk = (q: { x: number; z: number }): boolean => {
    const ring = circleRing(q.x, q.z, 0.35, 6);
    if (!clearOf({ solids: all, ways: space.ways, pad: space.pad }, ring, G.poleGap, 6)) return false;
    return avoid.every(([lx, lz]) => Math.hypot(q.x - lx, q.z - lz) >= 1.5);
  };
  const spanOk = (ax: number, az: number, bx: number, bz: number): boolean => {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < G.minSpan || L > G.maxSpan) return false;
    if (crosses(rails, ax, az, bx, bz)) return false;
    if (space.pad) {
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (mx > space.pad[0] - 4 && mx < space.pad[2] + 4 && mz > space.pad[1] - 4 && mz < space.pad[3] + 4) return false;
    }
    if (avoid.some(([lx, lz]) => segDist(lx, lz, ax, az, bx, bz) < 1.2)) return false;
    if (hitsSolid(tall, ax, az, bx, bz)) return false;
    return true;
  };
  roads.forEach((rd, ri) => {
    const p = rd.p; let carry = G.every * (0.35 + 0.3 * hash2(p[0], p[1]));
    for (let i = 0; i + 3 < p.length; i += 2) {
      const sx = p[i + 2] - p[i], sz = p[i + 3] - p[i + 1], l = Math.hypot(sx, sz); if (l < 1e-6) continue;
      const tx = sx / l, tz = sz / l, nx = tz, nz = -tx;
      for (; carry <= l; carry += G.every) {
        const x = p[i] + tx * carry, z = p[i + 1] + tz * carry, d = Math.hypot(x, z);
        if (d > G.reach) continue;
        if (space.pad && x > space.pad[0] - 9 && x < space.pad[2] + 9 && z > space.pad[1] - 9 && z < space.pad[3] + 9) continue;
        if (nearJunction(roads, ri, x, z, tx, tz)) continue;
        const dl = rayWall(walls, x, z, nx, nz, 14), dr = rayWall(walls, x, z, -nx, -nz, 14);
        if (Number.isFinite(dl) && Number.isFinite(dr)) {
          const a = { x: x + nx * (dl - 0.15), z: z + nz * (dl - 0.15) }, b = { x: x - nx * (dr - 0.15), z: z - nz * (dr - 0.15) };
          if (spanOk(a.x, a.z, b.x, b.z)) { cand.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, poles: false, d, poleList: [] }); continue; }
        }
        if (rd.w > 16) continue;
        // try wall-to-pole when one side has a facade within 11 m, otherwise pole-to-pole across the street
        let placed = false;
        const oneWall = Number.isFinite(dl) && dl <= 11 ? 1 : Number.isFinite(dr) && dr <= 11 ? -1 : 0;
        if (oneWall) {
          const wDist = oneWall > 0 ? dl : dr;
          const wa = { x: x + nx * oneWall * (wDist - 0.15), z: z + nz * oneWall * (wDist - 0.15) };
          for (const po of poleOffs) {
            const off = rd.w / 2 + po, pb = { x: x - nx * oneWall * off, z: z - nz * oneWall * off };
            if (!poleOk(pb)) continue;
            const end = { x: pb.x + nx * oneWall * 0.45, z: pb.z + nz * oneWall * 0.45 };
            if (!spanOk(wa.x, wa.z, end.x, end.z)) continue;
            const rot = Math.atan2(-(nz * oneWall), nx * oneWall);
            cand.push({ x0: wa.x, z0: wa.z, x1: end.x, z1: end.z, poles: true, d, poleList: [{ x: pb.x, z: pb.z, rot }] });
            placed = true; break;
          }
        }
        if (placed) continue;
        for (const po of poleOffs) {
          const off = rd.w / 2 + po, a = { x: x + nx * off, z: z + nz * off }, b = { x: x - nx * off, z: z - nz * off };
          if (!poleOk(a) || !poleOk(b)) continue;
          const ax = a.x - nx * 0.45, az = a.z - nz * 0.45, bx = b.x + nx * 0.45, bz = b.z + nz * 0.45;
          if (!spanOk(ax, az, bx, bz)) continue;
          // the arm of a pole points across the street (+x -> (cos r, -sin r)): from `a` toward `b` and back
          const ra = Math.atan2(-(-nz), -nx), rb = Math.atan2(-nz, nx);
          cand.push({ x0: ax, z0: az, x1: bx, z1: bz, poles: true, d, poleList: [{ x: a.x, z: a.z, rot: ra }, { x: b.x, z: b.z, rot: rb }] });
          break;
        }
      }
      carry -= l;
    }
  });
  cand.sort((a, b) => a.d - b.d);
  const max = G.max[quality] ?? G.max.medium, spans: Span[] = [], poles: Pole[] = [], mids: [number, number][] = [];
  for (const c of cand) {
    if (spans.length >= max) break;
    const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
    if (mids.some(([ax, az]) => Math.hypot(ax - mx, az - mz) < 12)) continue;
    mids.push([mx, mz]); spans.push({ x0: c.x0, z0: c.z0, x1: c.x1, z1: c.z1, poles: c.poles }); poles.push(...c.poleList);
  }
  return { spans, poles };
}
/** The rotation (about y) and x scale that lay the 12 m span model from (x0, z0) to (x1, z1). */
export const spanPose = (s: Span): { rot: number; scale: number; len: number } => { const dx = s.x1 - s.x0, dz = s.z1 - s.z0, len = Math.hypot(dx, dz); return { rot: Math.atan2(-dz, dx), scale: len / 12, len }; };

/** The balconies that get a garland: a fixed share by position, nearest to the site first, at most `max` for the preset. `list` = [x, z] of the balcony modules. */
export function pickBalconies<T extends { x: number; z: number; y?: number }>(list: T[], quality: string): T[] {
  const G = CHRISTMAS.garlands, max = G.balconies[quality] ?? G.balconies.medium;
  return list.filter((b) => hash2(b.x * 1.3 + (b.y ?? 0), b.z * 0.7) < G.balconyShare).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, max);
}
/** The lamp posts that get a bulb spiral: the nearest `posts` within reach. `lamps` = [x, y, z, rot]. */
export function pickPosts(lamps: number[][]): number[][] {
  const G = CHRISTMAS.garlands;
  return lamps.filter((l) => Math.hypot(l[0], l[2]) <= G.reach).sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2])).slice(0, G.posts);
}

/** The balcony and loggia bays of a panel block, as js/house-kit.ts lays them (a bay is 3 m wide, a storey 3.4 m, every fourth bay of a storey above the ground floor, not on a blank end wall):
 *  the pose of each bay, the same whether the house is drawn as modules or as a baked facade. `p` = footprint ring, `sign` = +1 for counter-clockwise rings, `seed` = the house hash. */
export function panelBalconies(p: number[], sign: number, storeys: number, seed: number, bay = 3.0, storey = 3.4): { x: number; y: number; z: number; rot: number; sx: number }[] {
  const n = p.length / 2, out: { x: number; y: number; z: number; rot: number; sx: number }[] = [];
  let best = -1, bl = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1]); if (l > bl) { bl = l; best = i; } }
  if (best < 0) return out;
  const bj = (best + 1) % n, ax = [(p[2 * bj] - p[2 * best]) / bl, (p[2 * bj + 1] - p[2 * best + 1]) / bl], q0 = Math.floor(seed * 4);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = p[2 * i], z0 = p[2 * i + 1], dx = p[2 * j] - x0, dz = p[2 * j + 1] - z0, l = Math.hypot(dx, dz);
    if (l < 2.3) continue;
    const nx = dz / l * sign, nz = -dx / l * sign, tx = nz, tz = -nx, fwd = tx * dx + tz * dz > 0, ox = fwd ? x0 : p[2 * j], oz = fwd ? z0 : p[2 * j + 1], rot = Math.atan2(nx, nz);
    const bays = Math.max(1, Math.round(l / bay)), sx = l / (bays * bay);
    if (Math.abs((dx * ax[0] + dz * ax[1]) / l) < 0.5 && l < 0.7 * bl) continue;      // an end wall is blank
    for (let b = 0; b < bays; b++) if ((b + q0) % 4 === 2) for (let st = 1; st < storeys; st++) out.push({ x: ox + tx * b * bay * sx, y: st * storey, z: oz + tz * b * bay * sx, rot, sx });
  }
  return out;
}

/** S0017 03: how hard the festive snowfall of Christmas Kosice falls (0..1). It is only a look (no friction, no wind): it gives way to rain and
 *  fades as the weather's own snow takes over, so the two never stack. */
export function festiveSnow(xmas: boolean, look: { rainAmt: number; snowAmt: number }): number {
  if (!xmas) return 0;
  return Math.max(0, Math.min(1, 1 - look.rainAmt * 2.5) - Math.min(1, look.snowAmt));
}
