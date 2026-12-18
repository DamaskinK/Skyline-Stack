// S0011 02: Steady power — 5 perfects in a row earn 1 (max 1 held), miss/non-perfect breaks streak,
// activation calms hook swing (amplitude + wind lean) smoothly for ~8 s, deterministic simulation.
import { describe, it, expect } from 'vitest';
import { Run } from '../../js/core/run.js';
import { hookAt, steadyFactor, windAt } from '../../js/physics.js';
import { CFG, DIFFICULTY, WEATHER } from '../../js/config.js';
import type { Block, RunEvent, WeatherCycle } from '../../js/types.js';

function fakeBlock(overrides: Partial<Block> = {}): Block {
  return { state: 'fall', type: 'normal', m: 1, bouncy: false, golden: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lastVrx: 0, lastVrz: 0, ...overrides };
}

function landOne(run: Run, offsetFraction: number): RunEvent[] {
  const b = fakeBlock();
  run.block = b;
  run.onBlockEvent({ type: 'land', dx: offsetFraction * CFG.W, dz: 0, vrx: 0, vrz: 0 });
  return run.drain();
}

describe('Steady power rules', () => {
  it('starts empty on a new run and earns 1 after 5 perfect landings in a row', () => {
    const run = new Run(DIFFICULTY.normal);
    expect(run.steadyCharges).toBe(0);
    expect(run.steadyStreak).toBe(0);
    expect(run.steadyT).toBe(0);
    expect(run.useSteady()).toBe(false);

    for (let i = 1; i <= 4; i++) {
      const evs = landOne(run, 0);
      expect(run.steadyStreak).toBe(i);
      expect(run.steadyCharges).toBe(0);
      expect(evs.some((e) => e.type === 'steadyGained')).toBe(false);
    }

    const evs5 = landOne(run, 0);
    expect(run.steadyStreak).toBe(0);
    expect(run.steadyCharges).toBe(1);
    expect(evs5.some((e) => e.type === 'steadyGained')).toBe(true);
  });

  it('caps held Steady at 1 even on longer perfect streaks', () => {
    const run = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 12; i++) landOne(run, 0);
    expect(run.steadyCharges).toBe(CFG.steadyMax);
    expect(run.steadyCharges).toBe(1);
  });

  it('breaks the streak on a non-perfect landing, slip, miss, or collapse', () => {
    // non-perfect landing ('good')
    const r1 = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 4; i++) landOne(r1, 0);
    expect(r1.steadyStreak).toBe(4);
    landOne(r1, 0.15); // good, not perfect
    expect(r1.steadyStreak).toBe(0);
    expect(r1.steadyCharges).toBe(0);
    // 4 more perfects still not enough; 5th earns it
    for (let i = 0; i < 4; i++) landOne(r1, 0);
    expect(r1.steadyCharges).toBe(0);
    landOne(r1, 0);
    expect(r1.steadyCharges).toBe(1);

    // miss breaks streak
    const r2 = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 4; i++) landOne(r2, 0);
    r2.block = fakeBlock();
    r2.onBlockEvent({ type: 'miss', how: 'wide' });
    r2.drain();
    expect(r2.steadyStreak).toBe(0);
    expect(r2.steadyCharges).toBe(0);

    // slip breaks streak
    const r3 = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 4; i++) landOne(r3, 0);
    landOne(r3, 0.7); // > CFG.risky -> slip
    expect(r3.steadyStreak).toBe(0);
    expect(r3.steadyCharges).toBe(0);

    // collapse breaks streak
    const r4 = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 3; i++) landOne(r4, 0);
    r4.onCollapse({ from: 1, count: 2, items: [] });
    r4.drain();
    expect(r4.steadyStreak).toBe(0);
  });

  it('activates once when ready, lasts ~8 s, blocks double activation, and resets on a new run', () => {
    const run = new Run(DIFFICULTY.normal);
    for (let i = 0; i < 5; i++) landOne(run, 0);
    expect(run.steadyCharges).toBe(1);

    expect(run.useSteady()).toBe(true);
    expect(run.steadyCharges).toBe(0);
    expect(run.steadyT).toBeCloseTo(CFG.steadyTime, 9);
    expect(run.steadyT).toBeGreaterThanOrEqual(7.5);
    expect(run.steadyT).toBeLessThanOrEqual(8.5);
    expect(run.drain().some((e) => e.type === 'steady')).toBe(true);

    // cannot activate while already active even if earned again
    for (let i = 0; i < 5; i++) landOne(run, 0);
    expect(run.steadyCharges).toBe(1);
    expect(run.useSteady()).toBe(false);

    // after CFG.steadyTime seconds it expires cleanly
    const steps = Math.round(CFG.steadyTime / CFG.DT) + 2;
    for (let i = 0; i < steps; i++) { run.step(CFG.DT); run.drain(); }
    expect(run.steadyT).toBe(0);
    // now the newly held charge can be used
    expect(run.useSteady()).toBe(true);

    // new run resets streak, held charges and timer
    const fresh = new Run(DIFFICULTY.normal);
    expect(fresh.steadyStreak).toBe(0);
    expect(fresh.steadyCharges).toBe(0);
    expect(fresh.steadyT).toBe(0);
  });
});

describe('Steady calm envelope and hook physics', () => {
  it('eases in and out smoothly with zero snap at boundaries', () => {
    expect(steadyFactor(0)).toBe(0);
    expect(steadyFactor(CFG.steadyTime)).toBe(0);
    expect(steadyFactor(CFG.steadyTime - CFG.steadyEase / 2)).toBeCloseTo(0.5, 9);
    expect(steadyFactor(CFG.steadyTime / 2)).toBe(1);
    expect(steadyFactor(CFG.steadyEase / 2)).toBeCloseTo(0.5, 9);

    // Check continuity across every CFG.DT step from before activation through full duration and expiry
    const diff = DIFFICULTY.normal;
    const storm = { ...WEATHER.storm, idx: 3, mult: 1 } as WeatherCycle;
    let prev = hookAt(10, 20, windAt(10, 20, diff, storm), 1, 0, 0, diff, 0);
    let maxStepJump = 0;
    const totalSteps = Math.round((CFG.steadyTime + 1) / CFG.DT);
    for (let i = 1; i <= totalSteps; i++) {
      const t = 10 + i * CFG.DT;
      const st = i * CFG.DT <= CFG.steadyTime ? CFG.steadyTime - i * CFG.DT : 0;
      const cur = hookAt(t, 20, windAt(t, 20, diff, storm), 1, 0, 0, diff, st);
      const jump = Math.hypot(cur.x - prev.x, cur.z - prev.z);
      if (jump > maxStepJump) maxStepJump = jump;
      prev = cur;
    }
    // Normal hook max speed at floor 20 is ~10 m/s -> ~0.085 m per 1/120 s step; no discontinuity
    expect(maxStepJump).toBeLessThan(0.15);
  });

  it('reduces both swing amplitude and wind lean while active', () => {
    const diff = DIFFICULTY.normal;
    const wind = { x: 8, z: 4, speed: Math.hypot(8, 4), angle: Math.atan2(4, 8), trend: 0 };
    const calmWind = { x: 0, z: 0, speed: 0, angle: 0, trend: 0 };
    const midSteady = CFG.steadyTime / 2;

    // Measure peak x-swing in calm air with and without Steady
    let maxNormal = 0, maxSteady = 0;
    for (let t = 0; t < 5; t += 0.01) {
      maxNormal = Math.max(maxNormal, Math.abs(hookAt(t, 20, calmWind, 1, 0, 0, diff, 0).x));
      maxSteady = Math.max(maxSteady, Math.abs(hookAt(t, 20, calmWind, 1, 0, 0, diff, midSteady).x));
    }
    expect(maxSteady / maxNormal).toBeCloseTo(CFG.steadyAmpScale, 2);

    // Measure wind lean offset at a fixed moment with and without Steady
    const leanNormal = hookAt(3, 20, wind, 1, 0, 0, diff, 0).x - hookAt(3, 20, calmWind, 1, 0, 0, diff, 0).x;
    const leanSteady = hookAt(3, 20, wind, 1, 0, 0, diff, midSteady).x - hookAt(3, 20, calmWind, 1, 0, 0, diff, midSteady).x;
    expect(leanSteady / leanNormal).toBeCloseTo(CFG.steadyLeanScale, 6);
  });

  it('is fully deterministic: replaying identical inputs including useSteady gives the exact same run', () => {
    const play = () => {
      const run = new Run(DIFFICULTY.easy);
      const events: RunEvent[] = [];
      const hooks: [number, number][] = [];
      let used = false;
      for (let i = 0; i < 40 / CFG.DT && !run.over; i++) {
        const b = run.block, T = run.tower;
        if (run.steadyCharges > 0 && !used) { run.useSteady(); used = true; }
        if (b && b.state === 'hang') {
          const top = T.n ? T.top() : { x: T.bx, z: T.bz };
          if (Math.abs(b.x - top.x) < 0.06 && Math.abs(b.z - top.z) < 0.06) run.drop();
        }
        run.step(CFG.DT);
        events.push(...run.drain());
        if (i % 60 === 0 && run.hook) hooks.push([run.hook.x, run.hook.z]);
      }
      return { events, hooks, used, steadyT: run.steadyT, score: run.score };
    };
    const a = play(), b = play();
    expect(a.used).toBe(true);
    expect(a).toEqual(b);
  });
});
