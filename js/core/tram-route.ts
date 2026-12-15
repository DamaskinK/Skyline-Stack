// Tram lines from OpenStreetMap, as plain data (no Three.js): chain the loose ways into lines, snap the stops onto a line,
// cut polylines at boxes, and turn a clock into a position along a line (drive, stop for a few seconds, drive on).
// Deterministic: the same time gives the same place. Frame: metres, flat [x, z, x, z, ...] lists.

export type Polyline = number[];                    // flat [x, z, x, z, ...]
export interface Route { p: Polyline; cum: number[]; len: number }
export interface Schedule { period: number; at(time: number): { s: number; moving: boolean } }
type Pt = [number, number];

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ends = (p: Polyline): [Pt, Pt] => [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]];
const reverse = (p: Polyline): Polyline => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };

// Joins ways that share an end point (within tol metres) into longer lines, preferring the straightest continuation at switches
// and refusing acute hairpin reversals (> 65 deg). Longest ways go first so through routes stay whole across turnouts.
export function joinWays(ways: Polyline[], tol = 0.6): Polyline[] {
  const rest = ways.filter((p) => p.length >= 4).map((p) => p.slice()), lines: Polyline[] = [];
  const dirAt = (p: Polyline, start: boolean): Pt => {
    if (start) {
      for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[0], dz = p[i + 1] - p[1], l = Math.hypot(dx, dz); if (l > 0.05) return [dx / l, dz / l]; }
    } else {
      const n = p.length;
      for (let i = n - 4; i >= 0; i -= 2) { const dx = p[n - 2] - p[i], dz = p[n - 1] - p[i + 1], l = Math.hypot(dx, dz); if (l > 0.05) return [dx / l, dz / l]; }
    }
    return [1, 0];
  };
  const COS_MIN = Math.cos(65 * Math.PI / 180);
  rest.sort((a, b) => b.length - a.length);
  while (rest.length) {
    let line = rest.shift() as Polyline, grew = true;
    while (grew) {
      grew = false;
      const [a, b] = ends(line), da = dirAt(line, true), db = dirAt(line, false);
      let best: { i: number; add: Polyline; front: boolean; score: number } | undefined;
      for (let i = 0; i < rest.length; i++) {
        const w = rest[i], [c, d] = ends(w), dc = dirAt(w, true), dd = dirAt(w, false);
        const cands: [boolean, boolean, number, number][] = [
          [false, false, dist(b, c), db[0] * dc[0] + db[1] * dc[1]],
          [true, false, dist(a, d), da[0] * dd[0] + da[1] * dd[1]],
          [false, true, dist(b, d), -(db[0] * dd[0] + db[1] * dd[1])],
          [true, true, dist(a, c), -(da[0] * dc[0] + da[1] * dc[1])],
        ];
        for (const [front, doRev, ptDist, dot] of cands) {
          if (ptDist > tol || dot < COS_MIN) continue;
          const score = dot - (doRev ? 0.05 : 0);
          if (!best || score > best.score) best = { i, add: doRev ? reverse(w) : w, front, score };
        }
      }
      if (!best) break;
      line = best.front ? best.add.concat(line.slice(2)) : line.concat(best.add.slice(2));
      rest.splice(best.i, 1); grew = true;
    }
    lines.push(line);
  }
  return lines;
}

// Cumulative lengths of a polyline: { p, cum, len }.
export function makeRoute(p: Polyline): Route {
  const cum = [0]; for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
  return { p, cum, len: cum[cum.length - 1] };
}
/** S0007 08: room for two trams to pass in a bend. OSM draws the two tracks of a line as close in a bend as on the straight (3.2 to 3.6 m), where a 26.6 m tram, a rigid
 *  section on a 12.8 m chord with 3 m overhangs, swings 20/R m in at its middle and 24/R m out at its front: two of them touched. Where two lines run side by side closer
 *  than TRAM_W + SWING / R + TRAM_AIR, both move apart by half of what is missing, as real tracks are laid wider in a bend. */
export const TRAM_W = 2.65, SWING = 44, TRAM_AIR = 0.15;
export function spreadTracks(lines: Polyline[]): Polyline[] {
  const R = lines.map(makeRoute), SIDE = 6;
  const turn = (r: Route, s: number): number => { const a = pointAtExt(r, s - 9), b = pointAtExt(r, s + 9); return Math.acos(Math.max(-1, Math.min(1, a[2] * b[2] + a[3] * b[3]))) / 18; };
  const bend = (r: Route, s: number): number => Math.max(turn(r, s - 6), turn(r, s), turn(r, s + 6));       // 1/R, the tightest the tram lies in there
  return lines.map((p, i) => {
    const out = p.slice();
    for (let k = 0; k < p.length; k += 2) {
      const s = R[i].cum[k / 2], [x, z, dx, dz] = pointAt(R[i], s); let push = 0;
      for (let j = 0; j < lines.length; j++) {
        if (j === i) continue;
        const q = project(R[j], x, z); if (q.d > SIDE || q.s <= 0 || q.s >= R[j].len) continue;
        if ([-15, 0, 15].some((u) => { const e = pointAtExt(R[i], s + u); return project(R[j], e[0], e[1]).d < TRAM_W; })) continue;       // (a switch or a crossing, not two tracks side by side)
        const o = pointAt(R[j], q.s); if (Math.abs(o[2] * dx + o[3] * dz) < 0.95) continue;
        const miss = TRAM_W + SWING * Math.max(bend(R[i], s), bend(R[j], q.s)) + TRAM_AIR - q.d, side = (o[0] - x) * -dz + (o[1] - z) * dx > 0 ? -1 : 1;
        if (miss > Math.abs(push) * 2) push = side * miss / 2;
      }
      out[k] = x - dz * push; out[k + 1] = z + dx * push;
    }
    return out;
  });
}
// Point and unit direction at distance s along a route (clamped to its ends): [x, z, dx, dz].
export function pointAt(r: Route, s: number): [number, number, number, number] {
  s = Math.max(0, Math.min(r.len, s));
  let k = 1; while (k < r.cum.length - 1 && r.cum[k] < s) k++;
  const l = r.cum[k] - r.cum[k - 1] || 1, f = (s - r.cum[k - 1]) / l, x0 = r.p[2 * k - 2], z0 = r.p[2 * k - 1], x1 = r.p[2 * k], z1 = r.p[2 * k + 1];
  return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, (x1 - x0) / l, (z1 - z0) / l];
}
// The same, but the line goes on straight past its ends (a tram enters and leaves out of sight there): s below 0 and above len are on the extension.
export function pointAtExt(r: Route, s: number): [number, number, number, number] {
  if (s >= 0 && s <= r.len) return pointAt(r, s);
  const e = pointAt(r, s < 0 ? 0 : r.len), d = s < 0 ? s : s - r.len;
  return [e[0] + e[2] * d, e[1] + e[3] * d, e[2], e[3]];
}
// Where a point lies along a route: { s, d } with d the distance from the line to the point.
export function project(r: Route, x: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  for (let i = 0; i + 3 < r.p.length; i += 2) {
    const x0 = r.p[i], z0 = r.p[i + 1], dx = r.p[i + 2] - x0, dz = r.p[i + 3] - z0, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)), d = Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
    if (d < best.d) best = { s: r.cum[i / 2] + Math.sqrt(l2) * t, d };
  }
  return best;
}
// Distances along the route of the stops that lie within maxD metres of the line, in order, thinned so two stops are never closer than minGap.
export function snapStops(r: Route, stops: Pt[], maxD = 14, minGap = 60): number[] {
  const s = stops.map(([x, z]) => project(r, x, z)).filter((q) => q.d <= maxD).map((q) => q.s).sort((a, b) => a - b);
  return s.filter((v, i) => i === 0 || v - s[i - 1] >= minGap).filter((v) => v > 5 && v < r.len - 5);
}

// A one-way schedule over a route of length len for a vehicle `span` metres long: the head starts at `span` (the tail at the
// start of the line), drives at `speed` m/s, stands `dwell` seconds at every stop (head at the stop), and starts again at the
// start after `pause` seconds at the end. Returns { period, at(t) } where at(t) is the head's distance along the route and
// `moving` says whether it is driving.
export function makeSchedule(len: number, stopsS: number[], { span = 0, speed = 9, dwell = 6, pause = 3, from = span, to = len }: { span?: number; speed?: number; dwell?: number; pause?: number; from?: number; to?: number } = {}): Schedule {
  const marks = stopsS.filter((v) => v > span && v < len);
  const legs: { t0: number; t1: number; s0: number; s1: number }[] = []; let t = 0, s = from;
  for (const m of marks) { const d = (m - s) / speed; legs.push({ t0: t, t1: t + d, s0: s, s1: m }); t += d; legs.push({ t0: t, t1: t + dwell, s0: m, s1: m }); t += dwell; s = m; }
  const d = (to - s) / speed; legs.push({ t0: t, t1: t + d, s0: s, s1: to }); t += d; legs.push({ t0: t, t1: t + pause, s0: to, s1: to }); t += pause;
  const period = t;
  return {
    period,
    at(time) {
      const u = ((time % period) + period) % period;
      const leg = legs.find((q) => u < q.t1) || legs[legs.length - 1], k = leg.t1 > leg.t0 ? (u - leg.t0) / (leg.t1 - leg.t0) : 0;
      return { s: leg.s0 + (leg.s1 - leg.s0) * k, moving: leg.s1 !== leg.s0 };
    },
  };
}

// The timetable of a tram that obeys signals (S0006 01): the same run as makeSchedule, but the head slows to stop short of a red light and
// stops at the marks with the brakes of a tram. `stopFor(s, t)` is the distance (m) from the head at s to the stop line it has to wait
// at at time t, Infinity when the way is free. The clock is played forward in 0.25 s steps into a table; the period is rounded up to a
// whole number of `cycle` seconds (the signal period), so the table repeats exactly where the lights repeat.
export function makeSignalSchedule(len: number, stopsS: number[], { span = 0, speed = 8.5, dwell = 10, pause = 4, accel = 1.1, decel = 1.7, cycle = 32, stopFor, from = span, to = len }: { from?: number; to?: number; span?: number; speed?: number; dwell?: number; pause?: number; accel?: number; decel?: number; cycle?: number; stopFor: (s: number, t: number) => number }): Schedule {
  const DT = 0.25, marks = stopsS.filter((v) => v > span && v < len).concat([to]), ss: number[] = [from], mv: number[] = [1];
  let s = from, v = 0, t = 0, k = 0;
  while (k < marks.length && t < 3600) {
    const dm = marks[k] - s, stand = k === marks.length - 1 ? pause : dwell;
    if (dm < 0.35 && (v < 0.45 || dm <= 0.05)) {                                   // at the mark: stand (the last mark is the end of the line)
      s = marks[k]; v = 0;
      for (let u = 0; u < stand; u += DT) { ss.push(s); mv.push(0); t += DT; }
      k++; continue;
    }
    let target = Math.min(speed, dm < 0.35 ? 0.15 : Math.sqrt(2 * decel * Math.max(0, dm - 0.1)) + 0.4);
    const d = stopFor(s, t); if (d !== Infinity) target = Math.min(target, Math.sqrt(2 * decel * Math.max(0, d - 1.5)));
    v = target > v ? Math.min(target, v + accel * DT) : Math.max(target, v - decel * 1.6 * DT);
    s = Math.min(marks[k], s + v * DT); t += DT; ss.push(s); mv.push(1);
  }
  const n = Math.max(1, Math.ceil((ss.length - 1) * DT / cycle)) * cycle / DT;
  while (ss.length <= n) { ss.push(s); mv.push(0); }
  const period = n * DT;
  return {
    period,
    at(time) {
      const f = (((time % period) + period) % period) / DT, i = Math.min(ss.length - 2, Math.floor(f)), a = f - i;
      return { s: ss[i] + (ss[i + 1] - ss[i]) * a, moving: !!mv[i] };
    },
  };
}

// Pieces of a polyline kept by `keep(x, z)` evaluated at segment midpoints, after cutting every segment at the edges of the given
// boxes ([x0, z0, x1, z1]) so the cut lies exactly on a box edge. Returns a list of polylines (flat lists, at least one segment each).
export function cutPolyline(p: Polyline, boxes: [number, number, number, number][], keep: (x: number, z: number) => boolean): Polyline[] {
  const out: Polyline[] = []; let cur: Polyline | null = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], z0 = p[i + 1], dx = p[i + 2] - x0, dz = p[i + 3] - z0, ts = [0, 1];
    for (const [bx0, bz0, bx1, bz1] of boxes) {
      for (const bx of [bx0, bx1]) if (dx) { const t = (bx - x0) / dx; if (t > 0 && t < 1) ts.push(t); }
      for (const bz of [bz0, bz1]) if (dz) { const t = (bz - z0) / dz; if (t > 0 && t < 1) ts.push(t); }
    }
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = ts[k], b = ts[k + 1]; if (b - a < 1e-9) continue;
      const ax = x0 + dx * a, az = z0 + dz * a, bx = x0 + dx * b, bz = z0 + dz * b;
      if (keep((ax + bx) / 2, (az + bz) / 2)) {
        if (cur && Math.hypot(cur[cur.length - 2] - ax, cur[cur.length - 1] - az) < 1e-6) cur.push(bx, bz);
        else { cur = [ax, az, bx, bz]; out.push(cur); }
      } else cur = null;
    }
  }
  return out;
}
export { reverse as reversePolyline };
