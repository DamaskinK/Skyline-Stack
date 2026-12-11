// S0006 56: tutorial ease (calm swing/wind/sway, zero phase jump on release) and three-tier Kosice balance (Easy / Normal / Hard).
import { describe, it, expect, beforeAll } from 'vitest';
import { Run } from '../../js/core/run.js';
import { CFG, DIFFICULTY, TUTORIAL } from '../../js/config.js';
import { playPlot, plotLevel, SKILLS, mulberry32, type SkillId } from '../../js/core/bot.js';
import { plotStars } from '../../js/core/district.js';
import type { Difficulty, Level, Plot, RunEvent } from '../../js/types.js';
import { levelOf, need } from './helpers.js';

const city = levelOf('kosice');
const district = need(city.district, 'kosice district');
const N = 30;

function runCalm(diff: Difficulty, ease: boolean, opts: { windScale?: number; level?: Level | null } = {}, seconds = 6) {
  const run = new Run(diff, opts);
  if (ease) run.setTutorialEase(true);
  let maxX = 0, maxVx = 0, maxWind = 0;
  for (let i = 0; i < seconds / CFG.DT; i++) {
    run.step(CFG.DT); run.drain();
    if (run.hook) { maxX = Math.max(maxX, Math.abs(run.hook.x)); maxVx = Math.max(maxVx, Math.abs(run.hook.vx)); }
    maxWind = Math.max(maxWind, run.wind.speed);
  }
  return { run, maxX, maxVx, maxWind };
}

function dropSequence(ease: boolean, delay: number, seconds = 20): { run: Run; events: RunEvent[] } {
  const level: Level = { ...city, target: 99, weather: [{ fromFloor: 0, kind: 'storm' }], events: [] };
  const run = new Run(DIFFICULTY.normal, { level });
  if (ease) run.setTutorialEase(true);
  const events: RunEvent[] = [];
  let hangT = 0;
  for (let i = 0; i < seconds / CFG.DT && !run.over; i++) {
    if (run.block?.state === 'hang') { hangT += CFG.DT; if (hangT >= delay) { run.drop(); hangT = 0; } }
    run.step(CFG.DT);
    events.push(...run.drain());
  }
  return { run, events };
}

describe('tutorial ease', () => {
  it('reduces swing amplitude, peak hook speed, wind speed and tower sway deterministically', () => {
    const baseCalm = runCalm(DIFFICULTY.normal, false, { windScale: 0 });
    const easeCalm = runCalm(DIFFICULTY.normal, true, { windScale: 0 });
    expect(easeCalm.maxX).toBeCloseTo(baseCalm.maxX * TUTORIAL.ease.swingAmp, 3);
    expect(easeCalm.maxVx).toBeCloseTo(baseCalm.maxVx * TUTORIAL.ease.swingAmp * TUTORIAL.ease.swingSpeed, 3);

    const stormLevel: Level = { ...city, target: 99, weather: [{ fromFloor: 0, kind: 'storm' }], events: [] };
    const baseStorm = runCalm(DIFFICULTY.normal, false, { level: stormLevel });
    const easeStorm = runCalm(DIFFICULTY.normal, true, { level: stormLevel });
    expect(easeStorm.maxWind).toBeCloseTo(baseStorm.maxWind * TUTORIAL.ease.wind, 4);

    // Tower sway under identical drop timing + storm wind: eased tower sways far less than base.
    const stepSway = (ease: boolean) => {
      const run = new Run(DIFFICULTY.normal, { level: stormLevel });
      if (ease) run.setTutorialEase(true);
      let maxSway = 0, maxSwayV = 0;
      for (let f = 0; f < 4; f++) {
        // Place off-center floors directly and also let storm wind drive sway, keeping tower input identical.
        run.tower.place({ state: 'fall', type: 'normal', m: 1, bouncy: false, golden: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lastVrx: 1.5, lastVrz: 0 }, 0.6, 0, false);
      }
      for (let i = 0; i < 4 / CFG.DT; i++) {
        run.step(CFG.DT); run.drain();
        maxSway = Math.max(maxSway, Math.hypot(run.tower.s.x, run.tower.s.z));
        maxSwayV = Math.max(maxSwayV, Math.hypot(run.tower.v.x, run.tower.v.z));
      }
      return { maxSway, maxSwayV };
    };
    const easeSway = stepSway(true), baseSway = stepSway(false);
    expect(easeSway.maxSway).toBeLessThan(baseSway.maxSway * 0.5);
    expect(easeSway.maxSwayV).toBeLessThan(baseSway.maxSwayV * 0.45);

    // Determinism: identical drops give identical event logs.
    const a = dropSequence(true, 0.55, 12), b = dropSequence(true, 0.55, 12);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    expect(a.events.length).toBeGreaterThan(4);
  });

  it('preserves post-applyTrait fields and clamps with Math.min', () => {
    const decoRun = new Run(DIFFICULTY.normal, { buildingType: 'deco' });
    decoRun.setTutorialEase(true);
    expect(decoRun.diff.wind).toBe(TUTORIAL.ease.wind);
    expect(decoRun.diff.perfect).toBe(DIFFICULTY.normal.perfect);

    const hotelRun = new Run(DIFFICULTY.normal, { buildingType: 'hotel' });
    hotelRun.setTutorialEase(true);
    expect(hotelRun.diff.perfect).toBeCloseTo(DIFFICULTY.normal.perfect * 0.65, 9);

    const ultraCalm: Difficulty = { ...DIFFICULTY.easy, swingAmp: 0.25, swingSpeed: 0.9 };
    const customRun = new Run(ultraCalm);
    customRun.setTutorialEase(true);
    expect(customRun.diff.swingAmp).toBe(0.25);
    expect(customRun.diff.swingSpeed).toBe(TUTORIAL.ease.swingSpeed);
  });

  it('releases immediately when no block hangs and defers to next spawn without jumping a hanging block', () => {
    // Immediate release when !this.block (before first spawn).
    const idleRun = new Run(DIFFICULTY.normal);
    idleRun.setTutorialEase(true);
    expect(idleRun.diff.swingSpeed).toBe(TUTORIAL.ease.swingSpeed);
    expect(idleRun.tower.diff.sway).toBe(TUTORIAL.ease.sway);
    idleRun.setTutorialEase(false);
    expect(idleRun.diff).toBe(idleRun.baseDiff);
    expect(idleRun.tower.diff).toBe(idleRun.baseDiff);
    expect(idleRun.pendingDiff).toBeNull();

    // Deferred release while a block hangs: step to t ~ 2.6 s so mutating swingSpeed would teleport sin(w*t).
    const run = new Run(DIFFICULTY.normal);
    run.setTutorialEase(true);
    while (run.t < 2.6) { run.step(CFG.DT); run.drain(); }
    const hanging = need(run.block, 'hanging block');
    expect(hanging.state).toBe('hang');
    const xBefore = hanging.x, vxBefore = need(run.hook).vx;

    run.setTutorialEase(false);
    expect(run.diff.swingSpeed).toBe(TUTORIAL.ease.swingSpeed);
    expect(run.tower.diff.swingSpeed).toBe(TUTORIAL.ease.swingSpeed);
    expect(run.pendingDiff).toBe(run.baseDiff);

    // Every step while hanging stays smooth (no phase jump).
    for (let i = 0; i < 60; i++) {
      const px = hanging.x, pz = hanging.z, maxStep = (Math.hypot(need(run.hook).vx, need(run.hook).vz) + 0.5) * CFG.DT;
      run.step(CFG.DT); run.drain();
      expect(Math.hypot(hanging.x - px, hanging.z - pz)).toBeLessThanOrEqual(maxStep);
    }
    expect(Math.abs(hanging.x - xBefore)).toBeLessThan(2.5);
    expect(vxBefore).not.toBe(0);

    // Dropping and waiting until the next spawn cleanly switches to baseDiff.
    expect(run.drop()).toBe(true);
    let spawnedNext = false;
    for (let i = 0; i < 600 && !spawnedNext; i++) {
      run.step(CFG.DT);
      for (const ev of run.drain()) if (ev.type === 'spawn') spawnedNext = true;
    }
    expect(spawnedNext).toBe(true);
    expect(run.diff).toBe(run.baseDiff);
    expect(run.tower.diff).toBe(run.baseDiff);
    expect(run.pendingDiff).toBeNull();
    expect(need(run.block).x).toBeCloseTo(need(run.hook).x, 9);

    // Re-enabling cancels pendingDiff.
    run.setTutorialEase(false);
    expect(run.pendingDiff).toBe(run.baseDiff);
    run.setTutorialEase(true);
    expect(run.pendingDiff).toBeNull();
    expect(run.diff).toBe(run.easedDiff);
  });
});

// Closest-turnaround fallback for narrow Easy swings where playPlot's unbounded top.x + aim can exceed Ax.
function playPlotTurnaround(plot: Plot, skill: SkillId, seed: number, diff: Difficulty, maxSeconds = 600) {
  const run = new Run(diff, { level: plotLevel(city, plot), endless: false, windScale: plot.windScale });
  const S = SKILLS[skill], rnd = mulberry32(seed);
  const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let aim = 0, lastD: number | null = null, waitedFor = -1, dropAt = -1, lastVx = 0, turns = 0, prevAbsD = Infinity;
  for (let i = 0; i < maxSeconds / CFG.DT && !run.over; i++) {
    const b = run.block, h = run.hook;
    if (b && b.state === 'hang' && h) {
      if (waitedFor !== run.drops) { waitedFor = run.drops; aim = gauss(rnd) * S.aim * CFG.W; lastD = null; dropAt = -1; lastVx = h.vx; turns = 0; prevAbsD = Infinity; }
      const top = run.tower.n ? run.tower.top() : { x: run.tower.bx, z: run.tower.bz };
      const d = h.x + h.vx * 0.175 - (top.x + aim);
      const zOk = Math.abs(h.z - top.z) <= Math.max(S.zWait * CFG.W, 0);
      if (lastVx !== 0 && Math.sign(h.vx) !== Math.sign(lastVx)) turns++;
      lastVx = h.vx;
      const ad = Math.abs(d);
      if (dropAt < 0 && lastD !== null && Math.sign(d) !== Math.sign(lastD) && zOk) dropAt = run.t + rnd() * S.jitter;
      else if (dropAt < 0 && turns >= 2 && ad > prevAbsD && zOk) dropAt = run.t + rnd() * S.jitter;
      prevAbsD = ad; lastD = d;
      if (dropAt >= 0 && run.t >= dropAt) run.drop();
    }
    run.step(CFG.DT); run.drain();
  }
  const r = run.result;
  return { height: r ? r.floors : run.bestHeight, reached: !!(r && r.completed), livesLost: r ? r.livesLost : diff.lives, perfects: run.perfects, landings: run.landings, stars: r ? r.stars : 0 };
}

type Rate = { completion: number; stars: number; timeouts: number; failures: number };
type TierTable = Record<SkillId, Rate[]>;

function measureTier(diff: Difficulty): TierTable {
  const out = {} as TierTable;
  for (const skill of ['sloppy', 'average', 'good'] as const) {
    out[skill] = district.plots.map((plot) => {
      let ok = 0, stars = 0, timeouts = 0, failures = 0;
      for (let s = 1; s <= N; s++) {
        const res = playPlot(city, plot, skill, s * 7919, diff);
        const st = plotStars(plot, res);
        stars += st;
        if (st > 0) ok++;
        else if (!res.reached && res.landings === res.height) timeouts++;
        else failures++;
      }
      return { completion: ok / N, stars: stars / N, timeouts, failures };
    });
  }
  return out;
}

describe('three-tier Kosice balance', () => {
  let easy: TierTable, normal: TierTable, hard: TierTable;
  let easyTurn: Record<'sloppy' | 'average', number[]>;

  beforeAll(() => {
    easy = measureTier(DIFFICULTY.easy);
    normal = measureTier(DIFFICULTY.normal);
    hard = measureTier(DIFFICULTY.hard);
    easyTurn = {
      sloppy: district.plots.map((plot) => {
        let ok = 0;
        for (let s = 1; s <= N; s++) if (plotStars(plot, playPlotTurnaround(plot, 'sloppy', s * 7919, DIFFICULTY.easy)) > 0) ok++;
        return ok / N;
      }),
      average: district.plots.map((plot) => {
        let ok = 0;
        for (let s = 1; s <= N; s++) if (plotStars(plot, playPlotTurnaround(plot, 'average', s * 7919, DIFFICULTY.easy)) > 0) ok++;
        return ok / N;
      }),
    };
  }, 60_000);

  it('orders difficulty presets and meters from Easy to Hard', () => {
    const { easy: e, normal: n, hard: h } = DIFFICULTY;
    for (const k of ['swingAmp', 'swingSpeed', 'wind', 'sway', 'slide', 'score'] as const) {
      expect(e[k]).toBeLessThan(n[k]);
      expect(n[k]).toBeLessThan(h[k]);
    }
    for (const k of ['perfect', 'good'] as const) {
      expect(e[k]).toBeGreaterThan(n[k]);
      expect(n[k]).toBeGreaterThan(h[k]);
    }
    expect(e.lives).toBeGreaterThan(n.lives);
    expect(n.lives).toBeGreaterThanOrEqual(h.lives);
    expect(TUTORIAL.ease.swingAmp).toBeLessThan(e.swingAmp);
    expect(TUTORIAL.ease.swingSpeed).toBeLessThan(e.swingSpeed);
    expect(TUTORIAL.ease.wind).toBeLessThan(e.wind);
    expect(TUTORIAL.ease.sway).toBeLessThan(e.sway);
    expect(TUTORIAL.ease.slide).toBeLessThan(e.slide);
  });

  it('keeps Easy relaxed and achievable across all five plots', () => {
    // Good bot clears every plot at 100 % with 3.00 stars via playPlot.
    for (let i = 0; i < district.plots.length; i++) {
      expect(easy.good[i].completion).toBe(1);
      expect(easy.good[i].stars).toBe(3);
      // Average has zero failures and sloppy has at most rare failures (<= 2/30) on Easy; most non-completions in raw playPlot are 600s timeouts from out-of-envelope aim on the calm swing.
      expect(easy.average[i].failures).toBe(0);
      expect(easy.sloppy[i].failures).toBeLessThanOrEqual(2);
    }
    // Dropping at the swing edge instead of timing out achieves the relaxed Easy targets.
    expect(easyTurn.average[0]).toBeGreaterThanOrEqual(0.9);
    expect(easyTurn.average[1]).toBeGreaterThanOrEqual(0.9);
    expect(easyTurn.average[2]).toBeGreaterThanOrEqual(0.9);
    expect(easyTurn.sloppy[0]).toBeGreaterThanOrEqual(0.65);
  });

  it('keeps Hard clearly harder than Normal while good can still clear early plots and faces a real challenge late', () => {
    for (let i = 1; i <= 4; i++) {
      expect(hard.average[i].completion).toBeLessThan(normal.average[i].completion - 0.3);
    }
    for (let i = 2; i <= 4; i++) {
      expect(hard.sloppy[i].completion).toBeLessThanOrEqual(0.1);
    }
    // Good clears early plots reliably, and faces a serious challenge on plots 3-4.
    expect(hard.good[0].completion).toBeGreaterThanOrEqual(0.85);
    expect(hard.good[1].completion).toBeGreaterThanOrEqual(0.85);
    expect(hard.good[2].completion).toBeGreaterThanOrEqual(0.85);
    expect(hard.good[3].completion).toBeGreaterThan(0);
    expect(hard.good[3].completion).toBeLessThanOrEqual(0.5);
    expect(hard.good[4].completion).toBeGreaterThan(0);
    expect(hard.good[4].completion).toBeLessThanOrEqual(0.5);
    expect(hard.good[4].stars).toBeLessThan(normal.good[4].stars);
  });
});
