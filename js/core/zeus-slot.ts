// "Thunder of Zeus" (S0014 01), the hidden play-money slot: the rules, pure and seeded. No DOM, no Three.js, no use of the game's random,
// so a seed gives the same spins in Node tests and in the overlay (js/zeus-slot-ui.ts draws what this module decides).
// A 6 x 5 grid; 8 or more equal symbols anywhere pay; winners burst, the rest fall and new symbols drop in (tumble) until nothing wins;
// multiplier orbs that land during the tumble add up and multiply the spin's win; 4 or more temples give free spins.

export const COLS = 6, ROWS = 5;
export const MIN_CLUSTER = 8;
export const FREE_SPINS = 10, RETRIGGER_SPINS = 5, SCATTERS_NEEDED = 4;
export const MAX_WIN_X = 5000;   // a spin never pays more than this many bets
export const BIG_WIN_X = 20, MEGA_WIN_X = 50, EPIC_WIN_X = 100;
export const START_BALANCE = 1000;
export const BETS = [5, 10, 20, 50, 100] as const;
export const MAX_STEPS = 60;

/** Four gems (low), six high symbols, the temple (scatter) and the multiplier orb. */
export type SymId = 'drop' | 'lozenge' | 'oval' | 'star' | 'amphora' | 'wreath' | 'lyre' | 'owl' | 'helmet' | 'bolt' | 'temple' | 'mult';
export type PaySym = Exclude<SymId, 'temple' | 'mult'>;
export const PAY_SYMS: readonly PaySym[] = ['drop', 'lozenge', 'oval', 'star', 'amphora', 'wreath', 'lyre', 'owl', 'helmet', 'bolt'];
/** A cell of the grid; `m` is the value of a multiplier orb. */
export interface Cell { s: SymId; m?: number }

/** Pay in bets for 8-9, 10-11 and 12 or more equal symbols. */
export const PAYTABLE: Record<PaySym, readonly [number, number, number]> = {
  drop: [0.25, 0.75, 4], lozenge: [0.3, 1, 5], oval: [0.4, 1.2, 6], star: [0.5, 1.5, 8],
  amphora: [1, 3, 12], wreath: [1.2, 4, 16], lyre: [2, 5, 24], owl: [2.5, 8, 36], helmet: [4, 12, 60], bolt: [6, 25, 120],
};
export const payFactor = (s: PaySym, count: number): number => count < MIN_CLUSTER ? 0 : PAYTABLE[s][count >= 12 ? 2 : count >= 10 ? 1 : 0];

/** How often each symbol is drawn (weights), in the base game and in free spins. */
export const WEIGHTS: Record<SymId, number> = { drop: 15, lozenge: 14, oval: 13, star: 12, amphora: 8, wreath: 7, lyre: 6, owl: 5, helmet: 4, bolt: 3, temple: 2.2, mult: 1.1 };
export const FREE_WEIGHTS: Record<SymId, number> = { ...WEIGHTS, mult: 2.4 };
/** Multiplier orb values and their weights. */
export const ORBS: readonly (readonly [number, number])[] = [[2, 30], [3, 22], [4, 16], [5, 12], [6, 8], [8, 5], [10, 3.5], [12, 2], [15, 1.2], [20, 0.7], [25, 0.4], [50, 0.2]];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function pick<T>(list: readonly (readonly [T, number])[], rnd: () => number): T {
  let sum = 0; for (const [, w] of list) sum += w;
  let r = rnd() * sum;
  for (const [v, w] of list) { r -= w; if (r < 0) return v; }
  return list[list.length - 1][0];
}
const SYM_LIST = Object.keys(WEIGHTS) as SymId[];
export function drawCell(rnd: () => number, free: boolean): Cell {
  const w = free ? FREE_WEIGHTS : WEIGHTS;
  const s = pick(SYM_LIST.map((id) => [id, w[id]] as const), rnd);
  return s === 'mult' ? { s, m: pick(ORBS, rnd) } : { s };
}

/** One winning symbol on one board: how many, where ([col, row]) and the pay in coins before the multiplier. */
export interface Win { sym: PaySym; count: number; cells: [number, number][]; pay: number }
/** One board of a spin. `grid[col][row]`, row 0 on top. `fall[col][row]` is how many rows that cell dropped to get here (a new cell comes from above the grid). */
export interface Step {
  grid: Cell[][]; fall: number[][]; wins: Win[]; pay: number;
  landed: [number, number][];   // multiplier orbs that arrived with this board
  mult: number;                 // the sum of the orbs so far (free spins: including the ones kept from earlier spins)
}
export interface SpinResult {
  free: boolean; bet: number; cost: number;
  steps: Step[];
  base: number;          // all tumble wins added, before the multiplier
  mult: number;          // sum of the orbs (0 when none landed)
  total: number;         // what the spin pays: base x max(1, mult), capped
  scatters: number;      // temples on the final board
  awarded: number;       // free spins this spin gave
  balanceAfterCost: number; balance: number;
  freeLeft: number;      // free spins still to play after this spin
  freeTotal: number;     // free spins: everything won in the round so far (this spin included)
}

/** Celebration tier of a spin's win relative to the bet (S0014 02): over 20x, 50x, 100x. */
export type WinTier = 'none' | 'big' | 'mega' | 'epic';
export function winTier(total: number, bet: number): WinTier {
  if (bet <= 0 || total <= 0) return 'none';
  const x = total / bet;
  return x > EPIC_WIN_X ? 'epic' : x > MEGA_WIN_X ? 'mega' : x > BIG_WIN_X ? 'big' : 'none';
}

export interface WinLine { sym: PaySym; count: number; pay: number }
export interface SpinSummary { wins: WinLine[]; base: number; mult: number; total: number; tier: WinTier; scatters: number; awarded: number; noWin: boolean }

/** What won on a spin (every winning cluster across all tumble steps), the multiplier sum, the total and whether anything won. */
export function spinSummary(r: SpinResult): SpinSummary {
  const wins: WinLine[] = [];
  for (const st of r.steps) for (const w of st.wins) wins.push({ sym: w.sym, count: w.count, pay: w.pay });
  return { wins, base: r.base, mult: r.mult, total: r.total, tier: winTier(r.total, r.bet), scatters: r.scatters, awarded: r.awarded, noWin: r.total <= 0 };
}

/** Coordinates [col, row] of every temple scatter symbol on a board. */
export function scatterCells(grid: Cell[][]): [number, number][] {
  const out: [number, number][] = [];
  for (let c = 0; c < grid.length; c++) for (let r = 0; r < grid[c].length; r++) if (grid[c][r].s === 'temple') out.push([c, r]);
  return out;
}

export function cloneGrid(g: Cell[][]): Cell[][] { return g.map((col) => col.map((c) => ({ ...c }))); }

/** The wins of one board: every symbol with 8 or more, paid in coins at `bet`. */
export function evaluate(grid: Cell[][], bet: number): Win[] {
  const at = new Map<PaySym, [number, number][]>();
  for (let c = 0; c < grid.length; c++) for (let r = 0; r < grid[c].length; r++) {
    const s = grid[c][r].s; if (s === 'temple' || s === 'mult') continue;
    const l = at.get(s); if (l) l.push([c, r]); else at.set(s, [[c, r]]);
  }
  const wins: Win[] = [];
  for (const [sym, cells] of at) if (cells.length >= MIN_CLUSTER) wins.push({ sym, count: cells.length, cells, pay: Math.round(bet * payFactor(sym, cells.length)) });
  return wins;
}

/** Removes the winners, lets the rest fall and fills from above. Returns the next board and how far each cell fell. */
export function tumble(grid: Cell[][], wins: Win[], rnd: () => number, free: boolean): { grid: Cell[][]; fall: number[][]; fresh: [number, number][] } {
  const gone = new Set<number>(); for (const w of wins) for (const [c, r] of w.cells) gone.add(c * 100 + r);
  const out: Cell[][] = [], fall: number[][] = [], fresh: [number, number][] = [];
  for (let c = 0; c < grid.length; c++) {
    const keep: { cell: Cell; fell: number }[] = []; let removedBelow = 0;
    for (let r = grid[c].length - 1; r >= 0; r--) { if (gone.has(c * 100 + r)) removedBelow++; else keep.push({ cell: grid[c][r], fell: removedBelow }); }
    keep.reverse();
    const k = grid[c].length - keep.length, col: Cell[] = [], f: number[] = [];
    for (let i = 0; i < k; i++) { const cell = drawCell(rnd, free); col.push(cell); f.push(k); fresh.push([c, i]); }
    for (const x of keep) { col.push(x.cell); f.push(x.fell); }
    out.push(col); fall.push(f);
  }
  return { grid: out, fall, fresh };
}

export interface SlotState { balance: number; bet: number; freeLeft: number; freeMult: number; freeWin: number }

export class ZeusSlot {
  balance: number; bet: number; freeLeft: number; freeMult: number; freeWin: number;
  private rnd: () => number;

  constructor(seed: number, s: Partial<SlotState> = {}) {
    this.rnd = mulberry32(seed);
    this.balance = s.balance ?? START_BALANCE; this.bet = s.bet ?? BETS[1]; this.freeLeft = s.freeLeft ?? 0; this.freeMult = s.freeMult ?? 0; this.freeWin = s.freeWin ?? 0;
  }
  state(): SlotState { return { balance: this.balance, bet: this.bet, freeLeft: this.freeLeft, freeMult: this.freeMult, freeWin: this.freeWin }; }
  canSpin(): boolean { return this.freeLeft > 0 || this.balance >= this.bet; }
  /** Only a bet from BETS is kept; a bet the balance cannot pay is lowered to the highest one it can. */
  setBet(b: number): void { this.bet = BETS.includes(b as typeof BETS[number]) ? b : this.bet; }
  affordableBet(): number { let best: number = BETS[0]; for (const b of BETS) if (b <= this.balance && b <= this.bet) best = b; return best; }
  /** The refill button: only when not even the smallest bet can be paid. */
  canRefill(): boolean { return this.freeLeft === 0 && this.balance < BETS[0]; }
  refill(): void { if (this.canRefill()) { this.balance = START_BALANCE; this.bet = BETS[1]; } }

  /** Plays one spin (a free spin while any are left), or returns null when the bet cannot be paid. */
  spin(): SpinResult | null {
    if (!this.canSpin()) return null;
    const free = this.freeLeft > 0, bet = this.bet, cost = free ? 0 : bet;
    if (free) this.freeLeft--; else this.balance -= cost;
    const balanceAfterCost = this.balance, rnd = this.rnd;
    let mult = free ? this.freeMult : 0;
    const grid0: Cell[][] = [], fall0: number[][] = [], landed0: [number, number][] = [];
    for (let c = 0; c < COLS; c++) {
      const col: Cell[] = []; for (let r = 0; r < ROWS; r++) { const cell = drawCell(rnd, free); col.push(cell); if (cell.s === 'mult') landed0.push([c, r]); }
      grid0.push(col); fall0.push(new Array(ROWS).fill(ROWS));
    }
    const orbSum = (g: Cell[][], at: [number, number][]): number => at.reduce((a, [c, r]) => a + (g[c][r].m ?? 0), 0);
    mult += orbSum(grid0, landed0);
    const steps: Step[] = [];
    let grid = grid0, fall = fall0, landed = landed0, base = 0;
    for (let n = 0; n < MAX_STEPS; n++) {
      const wins = evaluate(grid, bet), pay = wins.reduce((a, w) => a + w.pay, 0);
      steps.push({ grid: cloneGrid(grid), fall, wins, pay, landed, mult }); base += pay;
      if (!wins.length) break;
      const t = tumble(grid, wins, rnd, free);
      grid = t.grid; fall = t.fall; landed = t.fresh.filter(([c, r]) => grid[c][r].s === 'mult');
      mult += orbSum(grid, landed);
    }
    const total = Math.min(bet * MAX_WIN_X, base > 0 ? Math.round(base * Math.max(1, mult)) : 0);
    const scatters = grid.reduce((a, col) => a + col.filter((c) => c.s === 'temple').length, 0);
    const awarded = scatters >= SCATTERS_NEEDED ? (free ? RETRIGGER_SPINS : FREE_SPINS) : 0;
    this.balance += total;
    if (free) { this.freeMult = mult; this.freeWin += total; }
    this.freeLeft += awarded;
    const freeTotal = this.freeWin;
    if (this.freeLeft === 0) { this.freeMult = 0; this.freeWin = 0; }
    return { free, bet, cost, steps, base, mult, total, scatters, awarded, balanceAfterCost, balance: this.balance, freeLeft: this.freeLeft, freeTotal };
  }
}
