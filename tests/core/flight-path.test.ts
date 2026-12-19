// Cinematic flights (S0006 05): a shot list from plot to plot along the real route past the points of interest. Checked: exact start and end, smooth (yaw/pitch speed and
// acceleration under the limits of FLIGHT, also for the menu shots), never near the ground, never inside a building of any plot, the same every time.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildFlight, departFrom, toFrame, firstEntryStart, chooseStart, settlePose, flightClearance, lowestOver, shotAt, poseDir } from '../../js/core/flight-path.js';
import type { Flight, Ground } from '../../js/core/flight-path.js';
import { flightRoute, POIS, STORY_ORDER } from '../../js/core/flight-data.js';
import { plotBoxes, clearance } from '../../js/core/menu-clear.js';
import type { Box } from '../../js/core/menu-clear.js';
import { KOSICE_LANDMARKS } from '../../js/core/landmark-sites.js';
import { menuShots, menuPose, MENU_ORDER, MENU_PATH_SECONDS, frameRight } from '../../js/core/menu-path.js';
import { FLIGHT as F } from '../../js/config.js';
import { cityById } from '../../js/levels.js';
import type { Pose } from '../../js/core/intro-path.js';

const city = cityById('kosice')!, plots = city.district!.plots;
const off = (id: string) => {
  const a = city.site as { lat: number; lon: number }, b = plots.find((p) => p.id === id)!.site as { lat: number; lon: number };
  return { x: (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), z: -(b.lat - a.lat) * 111320 };
};
const yawOf = (id: string) => plots.find((p) => p.id === id)!.camYaw ?? 0;
const scaleOf = (id: string) => plots.find((p) => p.id === id)!.camScale ?? 1;
const extract = (id: string) => JSON.parse(readFileSync(`assets/levels/kosice/plots/${id}.json`, 'utf8'));
const boxesOf = (id: string): Box[] => { const o = off(id); return plotBoxes(extract(id).buildings, Object.values(KOSICE_LANDMARKS).map((r) => r.map((v, i) => v - (i % 2 ? o.z : o.x)))); };
// every building of all five extracts in the frame of plot `id` (a route crosses the extracts of other plots)
const allBoxes = (id: string): Box[] => {
  const o = off(id), g = groundOf(id), out: Box[] = [], ring = (r: number[]) => r.map((v, i) => v - (i % 2 ? o.z : o.x));
  for (const q of plots) { const e = off(q.id); out.push(...plotBoxes(extract(q.id).buildings.map((x: { p: number[] }) => ({ ...x, p: x.p.map((v, i) => v + (i % 2 ? e.z - o.z : e.x - o.x)) })), [], 1e9).slice(0, -1)); }   // the last box is the crane of that plot
  out.push(...plotBoxes([], Object.values(KOSICE_LANDMARKS).map(ring), 1e9));   // the landmarks, with their heights; the last box is the crane over the plot
  return out.map((b) => ({ ...b, h: b.h + g((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) }));   // far buildings stand on the terrain
};
// the real relief (dem.bin) as the far ring gives it round the plot flown to: flat within 330 m of the site, full relief from 1100 m
const dem = new Uint16Array(readFileSync('assets/levels/kosice/dem.bin').buffer.slice(0)), dm = JSON.parse(readFileSync('assets/levels/kosice/dem.json', 'utf8')) as { n: number; half: number };
const elev = (x: number, z: number): number => {
  const c = 2 * dm.half / dm.n, u = Math.min(dm.n - 1.001, Math.max(0, (x + dm.half) / c - 0.5)), v = Math.min(dm.n - 1.001, Math.max(0, (z + dm.half) / c - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const a = dem[j * dm.n + i], b = dem[j * dm.n + i + 1], e = dem[(j + 1) * dm.n + i], f = dem[(j + 1) * dm.n + i + 1];
  return (a + (b - a) * fx + (e - a) * fz + (a - b - e + f) * fx * fz) / 10;
};
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groundOf = (id: string): Ground => { const o = off(id), e0 = elev(o.x, o.z); return (x, z) => (elev(x + o.x, z + o.z) - e0) * sstep(330, 1100, Math.hypot(x, z)); };
const spotsOf = (id: string) => (POIS[id] ?? []).map((p) => { const o = off(id); return { ...p, x: p.x - o.x, z: p.z - o.z }; });
const routeOf = (a: string | null, b: string) => { const o = off(b); return flightRoute(a, b).map((w) => ({ ...w, x: w.x - o.x, z: w.z - o.z })); };
// the camera of the menu of plot `a` at the moment of leaving (end of its first shot), in the frame of plot `b`
const leaving = (a: string, b: string): Pose => { const q = menuPose(menuShots(a)[0], MENU_PATH_SECONDS * 0.9, MENU_PATH_SECONDS); return departFrom(toFrame({ p: q.p, l: q.l }, off(a), off(b)), [off(a).x - off(b).x, 0, off(a).z - off(b).z], routeOf(a, b).length ? [routeOf(a, b)[0].x, 0, routeOf(a, b)[0].z] : [0, 0, 0]); };
export const flightOf = (a: string | null, b: string): { flight: Flight; start: Pose; end: Pose } => {
  const { start, route } = chooseStart(a ? leaving(a, b) : null, off(b), routeOf(a, b)), end = settlePose(0, yawOf(b), scaleOf(b));
  start.p[1] = Math.max(start.p[1], 45);
  return { start, end, flight: buildFlight({ start, end, route, pois: spotsOf(b), ground: groundOf(b), boxes: boxesOf(b) }) };
};
// yaw/pitch speed, acceleration and jerk of a camera, and the speed, acceleration and jerk of its position, sampled at 60 Hz
interface Rates { yawV: number; pitV: number; yawA: number; pitA: number; yawJ: number; pitJ: number; at: number; atA: number; posV: number; posA: number; posJ: number }
function rates(pose: (t: number) => Pose, dur: number): Rates {
  const dt = 1 / 60, ys: number[] = [], ps: number[] = [], xs: number[][] = [[], [], []]; let py = 0;
  for (let t = 0; t <= dur + 1e-9; t += dt) { const q = pose(t), d = poseDir(q); py = ys.length ? py + ((d.yaw - py + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI : d.yaw; ys.push(py); ps.push(d.pitch); q.p.forEach((v, i) => xs[i].push(v)); }
  const dv = (a: number[]) => a.slice(1).map((v, i) => (v - a[i]) / dt), yv = dv(ys), pv = dv(ps), ya = dv(yv), pa = dv(pv), yj = dv(ya), pj = dv(pa), mx = (a: number[]) => Math.max(...a.map(Math.abs));
  const vel = xs.map(dv), acc = vel.map(dv), jer = acc.map(dv), norm = (c: number[][]) => c[0].map((_, i) => Math.hypot(c[0][i], c[1][i], c[2][i]));
  return { yawV: mx(yv), pitV: mx(pv), yawA: mx(ya), pitA: mx(pa), yawJ: mx(yj), pitJ: mx(pj), at: yv.map(Math.abs).indexOf(mx(yv)) * dt, atA: ya.map(Math.abs).indexOf(mx(ya)) * dt, posV: mx(norm(vel)), posA: mx(norm(acc)), posJ: mx(norm(jer)) };
}

const hops: [string | null, string][] = [
  [null, 'terasa'], [null, 'hlavna-south'], [null, 'kulturpark'], [null, 'juzna'], [null, 'cathedral'],
  ['terasa', 'hlavna-south'], ['hlavna-south', 'kulturpark'], ['kulturpark', 'juzna'], ['juzna', 'cathedral'], ['cathedral', 'terasa'],
];

describe('flight data', () => {
  it('the route follows the story order and back, has its own local approach per plot, and has no route to the same plot', () => {
    expect(STORY_ORDER).toEqual(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']);
    expect(flightRoute('terasa', 'hlavna-south').length).toBeGreaterThan(3);
    const fwd = flightRoute('terasa', 'hlavna-south'), back = flightRoute('hlavna-south', 'terasa');
    expect(back.map((w) => w.x)).toEqual([...fwd].reverse().map((w) => w.x));
    expect(flightRoute('hlavna-south', 'hlavna-south')).toEqual([]); expect(flightRoute('x', 'terasa')).toEqual([]);
    for (const id of STORY_ORDER) {
      const local = flightRoute(null, id);
      expect(local.length).toBeGreaterThanOrEqual(3);
      if (id !== 'cathedral') {
        // non-cathedral local approaches never start at the cathedral
        expect(Math.hypot(local[0].x, local[0].z)).toBeGreaterThan(400);
        expect(local).not.toEqual(flightRoute('cathedral', id));
      }
    }
  });
  it('every plot has 3 named points of interest', () => { for (const id of STORY_ORDER) expect(POIS[id].length).toBe(3); });
});

describe('cinematic flight', () => {
  for (const [a, b] of hops) {
    const { flight, start, end } = flightOf(a, b), name = `${a ?? 'first entry'} -> ${b}`;
    it(`${name}: starts and ends exactly, ${flight.dur.toFixed(1)} s, lift-off, route, one reveal per point of interest, settle`, () => {
      const q0 = flight.pose(0), q1 = flight.pose(flight.dur);
      q0.p.forEach((v, i) => expect(v).toBeCloseTo(start.p[i], 6)); q1.p.forEach((v, i) => expect(v).toBeCloseTo(end.p[i], 6));
      const d0 = poseDir(q0), ds = poseDir(start), d1 = poseDir(q1), de = poseDir(end);
      expect(d0.yaw).toBeCloseTo(ds.yaw, 4); expect(d0.pitch).toBeCloseTo(ds.pitch, 4); expect(Math.sin(d1.yaw - de.yaw)).toBeCloseTo(0, 4); expect(d1.pitch).toBeCloseTo(de.pitch, 4);
      expect(flight.dur).toBeGreaterThanOrEqual(F.minDur); expect(flight.dur).toBeLessThanOrEqual(F.maxDur);
      const kinds = flight.shots.map((s) => s.kind); expect(kinds[0]).toBe('liftoff'); expect(kinds[kinds.length - 1]).toBe('settle');
      const shown = flight.shots.filter((s) => s.kind === 'reveal').map((s) => s.id);   // the points of interest the look can reach in time (some are left out when they lie behind the camera)
      expect(shown.length).toBeGreaterThanOrEqual(1); expect(shown.length).toBeLessThanOrEqual(F.maxPois); shown.forEach((id) => expect(POIS[b].map((p) => p.id)).toContain(id));
      if (a && Math.abs(STORY_ORDER.indexOf(a) - STORY_ORDER.indexOf(b)) === 1) expect(kinds).toContain('route');
      flight.shots.forEach((s, i) => { expect(s.t1).toBeGreaterThan(s.t0); if (i) expect(s.t0).toBeCloseTo(flight.shots[i - 1].t1, 9); });
      expect(shotAt(flight, 0)).toBe(0); expect(shotAt(flight, flight.dur)).toBe(flight.shots.length - 1);
    });
    it(`${name}: yaw/pitch speed, acceleration and jerk, and the camera's own speed, acceleration and jerk stay under the limits`, () => {
      const r = rates(flight.pose, flight.dur), where = `${flight.dur.toFixed(1)} s (${flight.shots.map((x) => `${x.id} ${x.t0.toFixed(1)}`).join(', ')})`;
      console.log(`[flight] ${name}: ${flight.dur.toFixed(1)} s, shown ${flight.shots.filter((x) => x.kind === 'reveal').map((x) => x.id)}, residual ${flight.residual.toFixed(3)}, ${Math.round(flight.path.length)} m, yaw ${r.yawV.toFixed(3)} rad/s ${r.yawA.toFixed(3)} rad/s2 ${r.yawJ.toFixed(3)} rad/s3, pitch ${r.pitV.toFixed(3)} rad/s ${r.pitA.toFixed(3)} rad/s2 ${r.pitJ.toFixed(3)} rad/s3, camera ${r.posV.toFixed(0)} m/s ${r.posA.toFixed(1)} m/s2 ${r.posJ.toFixed(1)} m/s3`);
      expect(r.yawV, `yaw speed at ${r.at.toFixed(1)} s of ${where}`).toBeLessThanOrEqual(F.maxYawRate); expect(r.pitV, `pitch speed of ${where}`).toBeLessThanOrEqual(F.maxPitchRate);
      expect(r.yawA, `yaw accel at ${r.atA.toFixed(1)} s of ${where}`).toBeLessThanOrEqual(F.maxYawAcc); expect(r.pitA, `pitch accel of ${where}`).toBeLessThanOrEqual(F.maxPitchAcc);
      expect(r.yawJ, `yaw jerk of ${where}`).toBeLessThanOrEqual(F.maxYawJerk); expect(r.pitJ, `pitch jerk of ${where}`).toBeLessThanOrEqual(F.maxPitchJerk);
      expect(r.posV, `speed of ${where}`).toBeLessThanOrEqual(F.vmax * 1.45); expect(r.posA, `acceleration of ${where}`).toBeLessThanOrEqual(F.maxAccel); expect(r.posJ, `jerk of ${where}`).toBeLessThanOrEqual(F.maxJerk);
    });
    it(`${name}: never under the ground, never inside a building of any plot`, () => {
      const g = groundOf(b);
      expect(lowestOver(flight, g), 'lowest over the ground').toBeGreaterThanOrEqual(F.groundMin);
      const worst = flightClearance(flight, allBoxes(b)), o = off(b); let at = ''; if (worst < F.clear) { const e = flight.path[flight.path.length - 1]; let bd = 1e9; flight.path.forEach((q, i) => { if (Math.hypot(q[0] - e[0], q[2] - e[2]) > F.endExempt) { const c = clearance(q, allBoxes(b)); if (c < bd) { bd = c; at = `city (${(q[0] + o.x).toFixed(0)}, ${(q[2] + o.z).toFixed(0)}) y ${q[1].toFixed(0)} at ${flight.times[i].toFixed(1)} s`; } } }); }
      expect(worst, `closest approach ${worst.toFixed(1)} m at ${at}`).toBeGreaterThanOrEqual(F.clear);
    });
  }
  it('is the same every time', () => {
    const a = flightOf('terasa', 'juzna').flight, b = flightOf('terasa', 'juzna').flight;
    expect(a.dur).toBe(b.dur); for (const t of [0, 1.3, 7.7, a.dur]) expect(a.pose(t)).toEqual(b.pose(t));
  });
  it('a restart over the same plot is a short pass over its points of interest', () => {
    const o = off('cathedral'), start: Pose = { p: [60, 70, 40], l: [0, 20, 0] }, end = settlePose(0, 0);
    const f = buildFlight({ start, end, route: [], pois: spotsOf('cathedral'), ground: groundOf('cathedral'), boxes: boxesOf('cathedral') }); void o;
    expect(f.shots.some((s) => s.kind === 'route')).toBe(false); expect(f.shots.filter((s) => s.kind === 'reveal').length).toBeGreaterThanOrEqual(1);
    const r = rates(f.pose, f.dur); expect(r.yawV).toBeLessThanOrEqual(F.maxYawRate); expect(r.yawA).toBeLessThanOrEqual(F.maxYawAcc); expect(r.yawJ).toBeLessThanOrEqual(F.maxYawJerk);
  });
  it('a city without data still flies: no route, no points of interest, straight to the end pose', () => {
    const start: Pose = { p: [400, 90, 300], l: [0, 15, 0] }, end = settlePose(0, 0), f = buildFlight({ start, end });
    f.pose(f.dur).p.forEach((v, i) => expect(v).toBeCloseTo(end.p[i], 6)); const r = rates(f.pose, f.dur); expect(r.yawV).toBeLessThanOrEqual(F.maxYawRate);
  });
  it('toFrame puts a pose of plot A where plot B sees it', () => {
    const p = toFrame({ p: [0, 50, 0], l: [0, 10, 0] }, off('terasa'), off('juzna'));
    expect(p.p[0]).toBeCloseTo(off('terasa').x - off('juzna').x, 9); expect(p.p[2]).toBeCloseTo(off('terasa').z - off('juzna').z, 9);
    expect(toFrame(p, off('juzna'), off('terasa')).p[0]).toBeCloseTo(0, 9);
  });
});

describe('menu flights', () => {
  for (const id of MENU_ORDER) menuShots(id).forEach((shot, n) => {
    it(`${id} shot ${n}: yaw/pitch speed and acceleration under the limits (wide and phone framing)`, () => {
      for (const aspect of [1.78, 1]) {
        const r = rates((t) => frameRight(menuPose(shot, t, MENU_PATH_SECONDS), aspect), MENU_PATH_SECONDS);
        expect(r.yawV).toBeLessThanOrEqual(F.maxYawRate); expect(r.pitV).toBeLessThanOrEqual(F.maxPitchRate); expect(r.yawA).toBeLessThanOrEqual(F.maxYawAcc); expect(r.pitA).toBeLessThanOrEqual(F.maxPitchAcc);
        console.log(`[menu] ${id} ${n} aspect ${aspect}: yaw ${r.yawV.toFixed(3)} / ${r.yawA.toFixed(3)}, pitch ${r.pitV.toFixed(3)} / ${r.pitA.toFixed(3)}`);
      }
    });
  });
});
