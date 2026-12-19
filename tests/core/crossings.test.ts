// Pedestrian crossings (S0006 36): people cross a carriageway only on a zebra, on walk-green at a signal, when the cars have stopped (or are far) at an unsignalled one; cars yield to a walker on or at it.
import { describe, expect, it } from 'vitest';
import { carVsZebra, LOOK_S, mayAsk, mayCross, newCrossWalker, onZebra, pathLength, planCrossWalks, rayGap, startWalk, stepCrossWalker, walkerOn, walkerWants, zebraYield } from '../../js/core/crossings.js';
import type { CarNear, CarScan, Crossing, ZebraState } from '../../js/core/crossings.js';
import { lightState, PHASE } from '../../js/core/street-detail.js';
import type { Light } from '../../js/core/street-detail.js';
import { CROSS_SPEED, walkFlash, walkGreen, walkNeed, walkOpen, walkWide, WALK_FLASH } from '../../js/core/signals.js';

// a street along z (north-south), a zebra at the origin 7 m wide across it (x from -3.5 to 3.5): rot 0 means the street runs along +z, the walkers cross along +x
const zebra = { x: 0, z: 0, rot: 0, w: 7 };
const pave = (x: number): boolean => Math.abs(x) > 3.2;
const none = (): boolean => false;
const cross = (): Crossing => planCrossWalks([zebra], (x) => pave(x), none)[0];
const car = (z: number, v: number, dir = 1): CarNear => ({ fx: 0.9, fz: z, mx: 0.9, mz: z - 2 * dir, hx: 0, hz: dir, v });       // a car in the lane x = 0.9 heading along +z (dir 1) or -z
const scanOf = (...cars: CarNear[]): CarScan => (_x, _z, _r, visit) => { for (const c of cars) visit(c); };

describe('crossing places', () => {
  it('a zebra with pavement beyond both ends becomes a crossing, one without does not', () => {
    const c = cross(); expect(c).toBeDefined(); expect(c.half).toBeCloseTo(3.5); expect(c.lead0).toBeGreaterThanOrEqual(1.4); expect(pathLength(c)).toBeGreaterThan(7);
    expect(planCrossWalks([zebra], () => false, none)).toHaveLength(0);                    // no room to stand beyond the ends
    expect(planCrossWalks([zebra], (x) => pave(x), (x) => Math.abs(x) < 1)).toHaveLength(0);       // a tram track across it
  });
  it('S0007 01: a walker steps over a bike strip beyond the waiting place onto the pavement behind it, never waits or rests on it', () => {
    const bike = (x: number): boolean => Math.abs(x) > 4.6 && Math.abs(x) < 6.4;    // a 1.8 m cycleway 1.1 m beyond each end of the zebra, pavement behind it
    const ok = (x: number): boolean => pave(x) && !bike(x), over = (x: number): boolean => bike(x);
    expect(planCrossWalks([zebra], ok, none)).toHaveLength(0);                     // without stepping over: 1.1 m of room before the strip, too little
    const c = planCrossWalks([zebra], ok, none, 160, 24, { over })[0];
    expect(c).toBeDefined();
    expect(c.lead0).toBeGreaterThan(6.4 - 3.5); expect(c.lead1).toBeGreaterThan(6.4 - 3.5);                 // the line ends on the pavement beyond the strip
    expect(ok(c.half + c.lead1) && ok(-(c.half + c.lead0))).toBe(true);
    const tight = (x: number): boolean => Math.abs(x) > 3.6 && Math.abs(x) < 6;     // the strip right at the kerb: the waiting place would be on it
    expect(planCrossWalks([zebra], (x) => pave(x) && !tight(x), none, 160, 24, { over: tight })).toHaveLength(0);
  });
  it('S0007 02: nobody waits on a thin strip of asphalt at the waiting place (the edge of a corner fill) that the 0.3 m sampling steps past', () => {
    const strip = (x: number): boolean => Math.abs(x) > 4.35 && Math.abs(x) < 4.5;      // 0.85 .. 1.0 m beyond the ends, between two samples
    expect(planCrossWalks([zebra], (x) => pave(x) && !strip(x), none)).toHaveLength(0);
  });
  it('S0007 01: a crossing keeps the place of the zebra whose signal rules it (two zebras over a divided road walked as one)', () => {
    const c = planCrossWalks([{ ...zebra, ax: 1, az: 2 }], (x) => pave(x), none)[0];
    expect([c.ax, c.az]).toEqual([1, 2]);
  });
  it('the zebra area is the stripes and the strip of road beyond their ends', () => {
    const c = cross(); expect(onZebra(c, 0, 0)).toBe(true); expect(onZebra(c, 3.6, 0)).toBe(true); expect(onZebra(c, 5, 0)).toBe(false); expect(onZebra(c, 0, 4)).toBe(false);
  });
});

describe('when a walker may step onto an unsignalled zebra', () => {
  const c = cross(), need = 6;
  it('with no car near: yes', () => { expect(mayCross(c, null, 0, scanOf(), need)).toBe(true); });
  it('a car that drives at the zebra and is not far: no; one that stands before it: yes; one that is far: yes', () => {
    expect(mayCross(c, null, 0, scanOf(car(-12, 8)), need)).toBe(false);
    expect(mayCross(c, null, 0, scanOf(car(-6, 0)), need)).toBe(true);
    expect(mayCross(c, null, 0, scanOf(car(-120, 8)), need)).toBe(true);
  });
  it('a car on the stripes, standing or not: no', () => {
    expect(mayCross(c, null, 0, scanOf(car(0.5, 0)), need)).toBe(false);
    expect(mayCross(c, null, 0, scanOf(car(1, 5)), need)).toBe(false);
  });
  it('a car that has passed the zebra and drives away: yes', () => { expect(mayCross(c, null, 0, scanOf(car(30, 8)), need)).toBe(true); });
  it('a car stopped just past the zebra with its rear within BODY_MARGIN blocks walkers until it pulls clear', () => {
    // zebra half-depth 1.7 m; car length 4 m (fx = z, rear = z - 4): rear at +2.2 m (0.5 m past edge) blocks; rear at +3.5 m (1.8 m past edge) clears
    expect(carVsZebra(c, car(6.2, 0)).inside).toBe(true);
    expect(mayCross(c, null, 0, scanOf(car(6.2, 0)), need)).toBe(false);
    expect(carVsZebra(c, car(7.5, 0)).inside).toBe(false);
    expect(mayCross(c, null, 0, scanOf(car(7.5, 0)), need)).toBe(true);
    // a car stopped cleanly before the zebra (front 1.3 m before stripes, > STOP_BODY_MARGIN) still lets walkers cross
    expect(carVsZebra(c, car(-3.0, 0)).inside).toBe(false);
    expect(mayCross(c, null, 0, scanOf(car(-3.0, 0)), need)).toBe(true);
  });
  it('S0013 02: a walker asks only a car that can stop on its planned braking, and steps out in front of it once it has watched it LOOK_S', () => {
    const stoppable = scanOf(car(-30, 8)), tooNear = scanOf(car(-12, 8));
    expect(mayAsk(c, stoppable, need)).toBe(true); expect(mayAsk(c, tooNear, need)).toBe(false);
    expect(mayCross(c, null, 0, stoppable, need)).toBe(false);                  // not far: it asks first
    expect(mayCross(c, null, 0, stoppable, need, LOOK_S)).toBe(true);           // the car is stopping for it
    expect(mayCross(c, null, 0, tooNear, need, LOOK_S)).toBe(false);            // a car that could not stop: it waits, however long it has asked
  });
});

describe('a signalled zebra', () => {
  const l: Light = { x: 0, z: 10, offset: 0, arms: [{ x: 0, z: -5, rot: 0, tx: 0, tz: 1, group: 0, stop: 6, zx: 0, zz: 0, zw: 3.5 }] };
  const arm = { l, a: l.arms[0] }, c = cross();
  it('the walkers go on walk-green only: red for the cars of the arm and enough red left', () => {
    let open = 0, shut = 0;
    for (let t = 0; t < PHASE.period; t += 0.5) { const o = walkOpen(l, l.arms[0], t); expect(mayCross(c, arm, t, scanOf(), 6)).toBe(o); if (o) open++; else shut++; }
    expect(open).toBeGreaterThan(0); expect(shut).toBeGreaterThan(open);
  });
  it('no walker steps off on green when a car still stands on the stripes', () => {
    for (let t = 0; t < PHASE.period; t += 0.5) if (walkOpen(l, l.arms[0], t)) expect(mayCross(c, arm, t, scanOf(car(0.5, 0)), 6)).toBe(false);
  });
});

describe('two zebras of a divided road walked as one (S0007 08)', () => {
  const l: Light = { x: 0, z: 10, offset: 7, arms: [{ x: 0, z: -5, rot: 0, tx: 0, tz: 1, group: 1, stop: 6, zx: 0, zz: 0, zw: 4.6, walk: 10.5 }] }, a = l.arms[0];
  const open = (t: number): boolean => walkOpen(l, a, t);
  it('S0013 07: a 21 m walk fits the red: the walkers start at its start, the lamp stays green until WALK_FLASH s before its end while they cross, flashes, then shows red', () => {
    const starts: number[] = []; let lit = 0, flash = 0;
    expect(walkWide(a)).toBe(false);
    for (let i = 0; i < 8 * PHASE.period * 10; i++) {
      const t = (i + 0.5) / 10;
      if (walkFlash(l, a, t)) { flash += 0.1; expect(open(t)).toBe(false); expect(lightState(l, a.group, t)).toBe(2); }
      if (walkGreen(l, a, t)) { lit += 0.1; expect(lightState(l, a.group, t)).toBe(2); }
      if (open(t)) { expect(walkGreen(l, a, t)).toBe(true); expect(walkGreen(l, a, t + walkNeed(a.walk) - 2)).toBe(true); if (!open(t - 0.1)) { starts.push(t); expect(lightState(l, a.group, t - 0.15)).toBe(1); } }
    }
    expect(starts).toHaveLength(8); for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeCloseTo(PHASE.period, 5);
    const red = PHASE.period - PHASE.green - PHASE.amber;
    expect(lit).toBeCloseTo(8 * (red - WALK_FLASH), 0); expect(flash).toBeCloseTo(8 * WALK_FLASH, 0);
    expect(red - WALK_FLASH).toBeGreaterThanOrEqual(21 / CROSS_SPEED - 1);       // the steady green outlasts the walk across, less 1 s
  });
  it('a single zebra keeps its lamp in every cycle', () => {
    const b = { ...a, walk: undefined }; let cycles = 0;
    for (let k = 0; k < 8; k++) if (Array.from({ length: PHASE.period * 10 }, (_, i) => walkOpen(l, b, (k * PHASE.period) + i / 10)).some(Boolean)) cycles++;
    expect(cycles).toBe(8);
  });
});

describe('the cars yield', () => {
  const c = cross(), zs = (on: number, want: number, sig = false): ZebraState[] => [{ c, on, want, sig }];
  it('a walker on the zebra stops the car that comes at it, a clear zebra does not', () => {
    expect(zebraYield(zs(0, 0), 0.9, -20, 0, 1, 45)).toBe(Infinity);
    const d = zebraYield(zs(1, 0), 0.9, -20, 0, 1, 45); expect(d).toBeGreaterThan(10); expect(d).toBeLessThan(20);
  });
  it('a walker who waits at the kerb stops the cars of an unsignalled zebra only', () => {
    expect(zebraYield(zs(0, 2), 0.9, -20, 0, 1, 45)).toBeLessThan(20);
    expect(zebraYield(zs(0, 2, true), 0.9, -20, 0, 1, 45)).toBe(Infinity);
  });
  it('a car that is past the zebra, or too far, or drives away is left alone', () => {
    expect(zebraYield(zs(1, 0), 0.9, 8, 0, 1, 45)).toBe(Infinity);
    expect(zebraYield(zs(1, 0), 0.9, -80, 0, 1, 45)).toBe(Infinity);
    expect(zebraYield(zs(1, 0), 0.9, -20, 0, -1, 45)).toBe(Infinity);
  });
  it('a car that turns into the street is judged by the way it will drive (the probe), not by its heading', () => {
    const probe = (L: number, out: number[]): void => { out[0] = -20 + L * 0.894; out[1] = -10 + L * 0.447; };       // comes diagonally across the stripes
    expect(zebraYield(zs(1, 0), -20, -10, 0, 1, 45)).toBe(Infinity);
    expect(zebraYield(zs(1, 0), -20, -10, 0, 1, 45, probe)).toBeLessThan(45);
  });
  it('the ray test: a car on the stripes has no gap, a car beside them has none', () => {
    expect(rayGap(c, 0.9, -10, 0, 1)).toBeCloseTo(10 - 2, 0); expect(rayGap(c, 0.9, 0, 0, 1)).toBe(-1); expect(rayGap(c, 15, -10, 0, 1)).toBe(Infinity);
    expect(carVsZebra(c, car(0.5, 0)).inside).toBe(true);
  });
  it('a car stopped within BODY_MARGIN of an unsignalled zebra never causes a mutual wait with a waiting walker', () => {
    const zClose = car(-2.41, 0), zYield = car(-3.0, 0);
    const body = (q: CarNear): CarNear => ({ ...q, dx: [q.fx, q.fx], dz: [q.fz - 0.95, q.fz - 2.95], n: 2, half: 0.95 });
    // inside STOP_BODY_MARGIN (0.71 m before stripes): walker waits on the kerb, so zebraYield lets the car clear instead of holding both forever
    expect(mayCross(c, null, 0, scanOf(body(zClose)), 6)).toBe(false);
    expect(zebraYield(zs(0, 1), zClose.fx, zClose.fz, 0, 1, 45)).toBe(Infinity);
    // stopped just outside STOP_BODY_MARGIN yet inside BODY_MARGIN (1.3 m before stripes): walker can safely cross while zebraYield holds the car
    expect(mayCross(c, null, 0, scanOf(body(zYield)), 6)).toBe(true);
    expect(zebraYield(zs(0, 1), zYield.fx, zYield.fz, 0, 1, 45)).toBeLessThan(2);
  });
});

describe('the walker', () => {
  const c = cross(), walker = (seed = 7) => { const w = newCrossWalker(seed); startWalk(w, c, 1, (c.lanes as [number[], number[]])[0][0]); return w; };
  it('waits at the kerb while a car comes, crosses when it has stopped, and is never on the carriageway while a car that cannot stop comes', () => {
    const w = walker();
    let t = 0, waited = 0, on = 0;
    const moving = scanOf(car(-12, 8));
    for (let i = 0; i < 600; i++, t += 0.1) { stepCrossWalker(w, 0.1, t, moving); if (w.state === 'wait') waited++; if (walkerOn(w)) on++; }
    expect(waited).toBeGreaterThan(0); expect(on).toBe(0);       // never stepped on
    const stopped = scanOf(car(-6, 0));
    for (let i = 0; i < 600 && w.state !== 'gone'; i++, t += 0.1) { stepCrossWalker(w, 0.1, t, stopped); if (walkerOn(w)) on++; }
    expect(on).toBeGreaterThan(0); expect(w.crossed).toBe(1);
  });
  it('is deterministic: the same seed gives the same walker', () => {
    const a = walker(99), b = walker(99);
    expect(a.path).toEqual(b.path); expect(a.d).toBe(b.d); expect(a.speed).toBe(b.speed);
  });
  it('walkerWants covers stepping off the wait line into walkerOn with no blind gap', () => {
    const w = walker();
    const moving = scanOf(car(-12, 8)), stopped = scanOf(car(-6, 0));
    let t = 0;
    for (let i = 0; i < 400 && w.state !== 'wait'; i++, t += 0.1) stepCrossWalker(w, 0.1, t, moving);
    expect(w.state).toBe('wait'); expect(walkerWants(w)).toBe(false);       // S0013 02: it does not ask a car that could not stop on its planned braking
    for (let i = 0; i < 60 && !walkerOn(w); i++, t += 0.03) {
      stepCrossWalker(w, 0.03, t, stopped);
      expect(walkerWants(w) || walkerOn(w)).toBe(true);
    }
    expect(walkerOn(w)).toBe(true);
  });
});
