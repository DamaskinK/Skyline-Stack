// S0014 01: the rules of the "Thunder of Zeus" slot (js/core/zeus-slot.ts): fill, pay anywhere, tumble, multiplier orbs, free spins, payouts, the seeded random.
import { describe, expect, it } from 'vitest';
import { BETS, BIG_WIN_X, COLS, EPIC_WIN_X, FREE_SPINS, MAX_WIN_X, MEGA_WIN_X, MIN_CLUSTER, PAYTABLE, ROWS, START_BALANCE, ZeusSlot, cloneGrid, evaluate, mulberry32, payFactor, scatterCells, spinSummary, tumble, winTier, type Cell, type SpinResult } from '../../js/core/zeus-slot.js';

const gridOf = (f: (c: number, r: number) => Cell): Cell[][] => Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => f(c, r)));
const plain = (c: number, r: number): Cell => ({ s: (['drop', 'lozenge', 'oval', 'star'] as const)[(c + r * 2) % 4] });   // no symbol reaches 8

describe('pay anywhere', () => {
  it('pays nothing below 8 and steps up at 8, 10 and 12', () => {
    expect(payFactor('lyre', 7)).toBe(0);
    expect(payFactor('lyre', MIN_CLUSTER)).toBe(PAYTABLE.lyre[0]);
    expect(payFactor('lyre', 9)).toBe(PAYTABLE.lyre[0]);
    expect(payFactor('lyre', 10)).toBe(PAYTABLE.lyre[1]);
    expect(payFactor('lyre', 12)).toBe(PAYTABLE.lyre[2]);
    expect(payFactor('lyre', 30)).toBe(PAYTABLE.lyre[2]);
  });
  it('counts equal symbols wherever they lie, and never counts temples or orbs', () => {
    const g = gridOf(plain);
    for (let i = 0; i < 8; i++) g[i % COLS][(i * 3) % ROWS] = { s: 'owl' };
    const own = g.flat().filter((c) => c.s === 'owl').length;
    const w = evaluate(g, 10);
    const owl = w.find((x) => x.sym === 'owl');
    expect(own).toBeGreaterThanOrEqual(MIN_CLUSTER - 3);
    if (own >= MIN_CLUSTER) expect(owl?.pay).toBe(Math.round(10 * payFactor('owl', own)));
    const t = gridOf(() => ({ s: 'temple' })); expect(evaluate(t, 10)).toEqual([]);
    const m = gridOf(() => ({ s: 'mult', m: 2 })); expect(evaluate(m, 10)).toEqual([]);
  });
  it('finds a win of exactly 8 anywhere', () => {
    const g = gridOf(plain), spots: [number, number][] = [[0, 0], [5, 4], [2, 2], [3, 1], [1, 3], [4, 0], [0, 4], [5, 1]];
    for (const [c, r] of spots) g[c][r] = { s: 'helmet' };
    const w = evaluate(g, 20);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ sym: 'helmet', count: 8, pay: Math.round(20 * PAYTABLE.helmet[0]) });
  });
});

describe('tumble', () => {
  it('removes the winners, drops the rest in order and fills from above, with the right fall distances', () => {
    const g = gridOf((c, r) => ({ s: 'drop', m: c * 10 + r }));   // m marks every cell so its path can be followed
    for (const r of [0, 1, 3]) g[2][r] = { s: 'owl', m: 200 + r };   // column 2: rows 0, 1 and 3 win
    const wins = [{ sym: 'owl' as const, count: 3, cells: [[2, 0], [2, 1], [2, 3]] as [number, number][], pay: 1 }];
    const t = tumble(g, wins, mulberry32(1), false);
    expect(t.grid[2]).toHaveLength(ROWS);
    expect(t.grid[2].slice(3).map((c) => c.m)).toEqual([22, 24]);   // the two survivors (rows 2 and 4) now sit at the bottom, order kept
    expect(t.fall[2].slice(3)).toEqual([1, 0]);                       // row 2 had one removed cell below, row 4 none
    expect(t.fall[2].slice(0, 3)).toEqual([3, 3, 3]);                 // three new cells drop in from above
    expect(t.fresh.filter(([c]) => c === 2)).toHaveLength(3);
    expect(t.grid[0].map((c) => c.m)).toEqual([0, 1, 2, 3, 4]);       // other columns are untouched
    expect(t.fall[0]).toEqual([0, 0, 0, 0, 0]);
  });
});

function run(seed: number, spins: number, state = {}): SpinResult[] {
  const s = new ZeusSlot(seed, { balance: 1e9, ...state }), out: SpinResult[] = [];
  for (let i = 0; i < spins; i++) { const r = s.spin(); if (r) out.push(r); }
  return out;
}

describe('a spin', () => {
  const rs = run(11, 400);
  it('is deterministic: the same seed gives the same spins, another seed does not', () => {
    expect(JSON.stringify(run(11, 60))).toBe(JSON.stringify(rs.slice(0, 60)));
    expect(JSON.stringify(run(12, 60))).not.toBe(JSON.stringify(rs.slice(0, 60)));
  });
  it('does not use the game random', () => {
    const orig = Math.random; let calls = 0; Math.random = () => { calls++; return 0.5; };
    try { run(3, 50); } finally { Math.random = orig; }
    expect(calls).toBe(0);
  });
  it('tumbles until nothing wins: every board but the last pays, the last pays nothing', () => {
    for (const r of rs) {
      r.steps.forEach((st, i) => { expect(st.wins.length > 0).toBe(i < r.steps.length - 1); expect(st.grid).toHaveLength(COLS); for (const col of st.grid) expect(col).toHaveLength(ROWS); });
      expect(r.base).toBe(r.steps.reduce((a, s) => a + s.pay, 0));
    }
    expect(rs.some((r) => r.steps.length > 2)).toBe(true);   // real tumbles happen
  });
  it('multiplies the win by the added-up orbs; a spin without a win keeps nothing', () => {
    let seen = 0;
    for (const r of rs.filter((x) => !x.free)) {
      const orbs = r.steps.flatMap((s, i) => s.landed.map(([c, row]) => s.grid[c][row].m ?? 0)).reduce((a, b) => a + b, 0);
      expect(r.mult).toBe(orbs);
      expect(r.total).toBe(r.base > 0 ? Math.min(r.bet * MAX_WIN_X, Math.round(r.base * Math.max(1, r.mult))) : 0);
      if (r.base > 0 && r.mult > 0) seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });
  it('keeps the balance honest: bet taken, win paid', () => {
    const s = new ZeusSlot(5, { balance: 500, bet: 20 }); const r = s.spin()!;
    expect(r.balanceAfterCost).toBe(480); expect(r.balance).toBe(480 + r.total); expect(s.balance).toBe(r.balance);
  });
  it('cannot spin without the bet; refill returns only when not even the smallest bet is left', () => {
    const s = new ZeusSlot(5, { balance: 12, bet: 20 });
    expect(s.canSpin()).toBe(false); expect(s.spin()).toBeNull(); expect(s.canRefill()).toBe(false);
    expect(s.affordableBet()).toBe(10);
    const broke = new ZeusSlot(5, { balance: BETS[0] - 1 });
    expect(broke.canRefill()).toBe(true); broke.refill(); expect(broke.balance).toBe(START_BALANCE);
  });
  it('rejects a bet that is not in the list', () => { const s = new ZeusSlot(1); s.setBet(7); expect(s.bet).toBe(BETS[1]); s.setBet(50); expect(s.bet).toBe(50); });
  it('pays about what it takes in (play-money RTP between 85 and 105 %)', () => {
    const s = new ZeusSlot(2024, { balance: 1e12, bet: 10 }); let paid = 0; const N = 40000;
    for (let i = 0; i < N; i++) { paid += s.spin()!.total; while (s.freeLeft > 0) paid += s.spin()!.total; }
    expect(paid / (N * 10)).toBeGreaterThan(0.85); expect(paid / (N * 10)).toBeLessThan(1.05);
  });
});

describe('free spins', () => {
  it('four or more temples give 10 free spins, played without a bet, that end with the round total', () => {
    const s = new ZeusSlot(99, { balance: 1e9, bet: 10 });
    let trig: SpinResult | null = null;
    for (let i = 0; i < 6000 && !trig; i++) { const r = s.spin()!; if (r.awarded) trig = r; }
    expect(trig).not.toBeNull();
    const t = trig as SpinResult;
    expect(t.scatters).toBeGreaterThanOrEqual(4); expect(t.free).toBe(false); expect(t.awarded).toBe(FREE_SPINS); expect(t.freeLeft).toBe(FREE_SPINS);
    let sum = 0, last: SpinResult | null = null;
    while (s.freeLeft > 0) { const before = s.balance, r = s.spin()!; expect(r.free).toBe(true); expect(r.cost).toBe(0); expect(r.balanceAfterCost).toBe(before); sum += r.total; last = r; }
    expect(last?.freeLeft).toBe(0); expect(last?.freeTotal).toBe(sum);
    expect(s.freeMult).toBe(0); expect(s.freeWin).toBe(0);
  });
  it('orbs of free spins add up from spin to spin', () => {
    const s = new ZeusSlot(7, { balance: 1e9, bet: 10, freeLeft: 8, freeMult: 0 });
    let prev = 0, grew = 0;
    while (s.freeLeft > 0) { const r = s.spin()!; expect(r.mult).toBeGreaterThanOrEqual(prev); if (r.mult > prev) grew++; prev = r.mult; }
    expect(grew).toBeGreaterThan(0);
  });
  it('the saved state carries the free spins left, and a resumed slot plays on', () => {
    const s = new ZeusSlot(4, { balance: 100, bet: 10, freeLeft: 3, freeMult: 5, freeWin: 40 });
    const st = s.state(); expect(st).toMatchObject({ freeLeft: 3, freeMult: 5, freeWin: 40 });
    const r = new ZeusSlot(8, st).spin()!; expect(r.free).toBe(true); expect(r.mult).toBeGreaterThanOrEqual(5);
  });
});

describe('grid helpers', () => {
  it('cloneGrid copies cells', () => { const g = gridOf(plain), c = cloneGrid(g); c[0][0].s = 'bolt'; expect(g[0][0].s).not.toBe('bolt'); });
  it('scatterCells finds every temple on a board', () => {
    const g = gridOf(plain);
    g[0][1] = { s: 'temple' }; g[3][4] = { s: 'temple' }; g[5][0] = { s: 'temple' };
    expect(scatterCells(g)).toEqual([[0, 1], [3, 4], [5, 0]]);
  });
});

describe('win tiers and spin summary (S0014 02)', () => {
  it('classifies big, mega and epic wins strictly above 20x, 50x and 100x the bet', () => {
    expect(winTier(0, 10)).toBe('none');
    expect(winTier(100, 0)).toBe('none');
    expect(winTier(BIG_WIN_X * 10, 10)).toBe('none');
    expect(winTier(BIG_WIN_X * 10 + 1, 10)).toBe('big');
    expect(winTier(MEGA_WIN_X * 10, 10)).toBe('big');
    expect(winTier(MEGA_WIN_X * 10 + 1, 10)).toBe('mega');
    expect(winTier(EPIC_WIN_X * 10, 10)).toBe('mega');
    expect(winTier(EPIC_WIN_X * 10 + 1, 10)).toBe('epic');
  });
  it('summarises every winning cluster, multiplier sum, total and no-win spins', () => {
    const rs = run(11, 400);
    const lose = rs.find((r) => r.total === 0)!;
    const loseSum = spinSummary(lose);
    expect(loseSum.noWin).toBe(true); expect(loseSum.wins).toEqual([]); expect(loseSum.total).toBe(0); expect(loseSum.tier).toBe('none');
    const winMult = rs.find((r) => r.total > 0 && r.mult > 1 && r.steps.length > 2)!;
    const ws = spinSummary(winMult);
    expect(ws.noWin).toBe(false);
    expect(ws.wins.length).toBeGreaterThanOrEqual(2);
    expect(ws.wins.reduce((a, w) => a + w.pay, 0)).toBe(winMult.base);
    expect(ws.mult).toBe(winMult.mult);
    expect(ws.total).toBe(winMult.total);
  });
});
