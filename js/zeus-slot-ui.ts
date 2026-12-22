// "Thunder of Zeus" (S0014 01-02): the hidden slot overlay, entered through the casino on Hlavna in the free camera on Juzna trieda.
// Rules live in js/core/zeus-slot.ts, artwork in js/zeus-art.ts, sounds in js/zeus-audio.ts, canvas FX in js/zeus-fx.ts,
// and the camera approach + sliding glass doors in js/casino-entry.ts. Play coins only, kept in localStorage.
import {
  BETS, COLS, ROWS, START_BALANCE, ZeusSlot, drawCell, evaluate, mulberry32, scatterCells, spinSummary, winTier,
  type Cell, type SlotState, type SpinResult, type SpinSummary, type WinTier,
} from './core/zeus-slot.js';
import { SPRITE, ZEUS_SVG, symbolSvg } from './zeus-art.js';
import { ZeusSfx } from './zeus-audio.js';
import { ZeusFX } from './zeus-fx.js';
import { CasinoTrip } from './casino-entry.js';
import { S, UI, onLanguage } from './strings.js';
import { Sfx } from './audio.js';
import type { Game } from './game.js';

const KEY = 'skyline_zeus', WORD = 'zeus', CANCELLED = Symbol('cancelled');
const T = {
  initDrop: 660, tumbleDrop: 420, burst: 560, between: 140,
  orbStrike: 520, orbFly: 480, multCount: 480, scatter: 900,
  freeIntro: 1850, freeEnd: 2400, bigWinBase: 2200, bolt: 1400,
};

interface SavedState extends Partial<SlotState> { fast?: boolean }

function load(): SavedState {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') as SavedState;
    return {
      balance: Number(o.balance), bet: Number(o.bet),
      freeLeft: Number(o.freeLeft) || 0, freeMult: Number(o.freeMult) || 0, freeWin: Number(o.freeWin) || 0,
      fast: !!o.fast,
    };
  } catch { return {}; }
}
function sane(s: SavedState): Partial<SlotState> {
  const ok = Number.isFinite(s.balance) && (s.balance as number) >= 0;
  return {
    balance: ok ? Math.floor(s.balance as number) : START_BALANCE,
    bet: BETS.includes(s.bet as typeof BETS[number]) ? s.bet : BETS[1],
    freeLeft: Math.max(0, Math.floor(s.freeLeft ?? 0)),
    freeMult: s.freeMult ?? 0,
    freeWin: s.freeWin ?? 0,
  };
}

/** Installs the secret word listener. Call before the game's own keyboard handlers are added, so the open slot gets the keys first. */
export function installZeus(game: Game): void {
  let root: HTMLElement | null = null, grid: HTMLElement, floats: HTMLElement, god: HTMLElement, multEl: HTMLElement;
  let resultEl: HTMLElement, balEl: HTMLElement, winEl: HTMLElement, betEl: HTMLElement, noteEl: HTMLElement;
  let spinBtn: HTMLButtonElement, refillBtn: HTMLButtonElement, upBtn: HTMLButtonElement, downBtn: HTMLButtonElement, fastBtn: HTMLButtonElement;
  let modalEl: HTMLElement, modalTag: HTMLElement, modalMain: HTMLElement, modalSub: HTMLElement;
  let fx: ZeusFX | null = null;

  let slot: ZeusSlot | null = null, open = false, busy = false, gen = 0, fast = false, typed = '';
  let shown: Cell[][] | null = null, boltTimer = 0, hideTimer = 0, balShown = 0;
  let modalSkip: (() => void) | null = null;
  let lastSummary: SpinSummary | null = null;
  let nextSeed: number | null = null;

  const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speed = (): number => (fast ? 0 : reduced() ? 0.45 : 1);

  const save = (): void => {
    if (!slot) return;
    try { localStorage.setItem(KEY, JSON.stringify({ ...slot.state(), fast })); } catch { /* storage may be blocked */ }
  };
  const sleep = async (ms: number): Promise<void> => {
    const d = ms * speed();
    if (d <= 0) return;
    const g = gen;
    await new Promise<void>((r) => setTimeout(r, d));
    if (g !== gen) throw CANCELLED;
  };
  const fmt = (n: number): string => S.group(n);

  /** Viewport centre of a grid cell [c, r]. */
  function cellCenter(c: number, r: number): { x: number; y: number } {
    const gr = grid.getBoundingClientRect();
    const cw = gr.width / COLS, ch = gr.height / ROWS;
    return { x: gr.left + (c + 0.5) * cw, y: gr.top + (r + 0.5) * ch };
  }
  /** Viewport centre of an arbitrary DOM element. */
  function elCenter(el: HTMLElement): { x: number; y: number } {
    const rc = el.getBoundingClientRect();
    return { x: rc.left + rc.width * 0.5, y: rc.top + rc.height * 0.5 };
  }
  /** Viewport position of Zeus's raised lightning bolt tip. */
  function zeusBoltTip(): { x: number; y: number } {
    const rc = god.getBoundingClientRect();
    return { x: rc.left + rc.width * 0.74, y: rc.top + rc.height * 0.12 };
  }

  /** Counts a number up or down in a text element, optionally playing coin ticks and supporting tap-skip. */
  async function count(el: HTMLElement, from: number, to: number, ms: number, opts?: { tick?: boolean; skip?: () => boolean; onStep?: (v: number) => void }): Promise<void> {
    const g = gen, dur = ms * speed();
    if (from === to || dur <= 16) { el.textContent = fmt(to); opts?.onStep?.(to); return; }
    const t0 = performance.now();
    let lastTick = 0, tickN = 0;
    await new Promise<void>((res) => {
      const tick = (now: number): void => {
        if (g !== gen) { res(); return; }
        if (opts?.skip?.()) { el.textContent = fmt(to); opts.onStep?.(to); res(); return; }
        const u = Math.min(1, (now - t0) / dur);
        const v = from + (to - from) * (1 - (1 - u) * (1 - u));
        el.textContent = fmt(v);
        opts?.onStep?.(v);
        if (opts?.tick && now - lastTick >= 68 && u < 0.98) { lastTick = now; ZeusSfx.coinTick(tickN++); }
        if (u < 1) requestAnimationFrame(tick); else { el.textContent = fmt(to); res(); }
      };
      requestAnimationFrame(tick);
    });
    if (g !== gen) throw CANCELLED;
  }

  function build(): void {
    root = document.createElement('div');
    root.id = 'zeus'; root.className = 'zeus'; root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'zeusTitle');
    root.innerHTML = `${SPRITE}<div class="z-sky" aria-hidden="true"></div>
<button type="button" class="z-close" id="zClose" aria-label="${UI['zeus.close']}">&times;</button>
<h2 class="z-title" id="zeusTitle">${UI['zeus.title']}</h2>
<div class="z-main">
  <div class="z-god" id="zGod">${ZEUS_SVG}<div class="z-mult" id="zMult" hidden></div></div>
  <div class="z-stage">
    <div class="z-grid" id="zGrid" role="img" aria-label="${UI['zeus.title']}"></div>
    <div class="z-floats" id="zFloats" aria-hidden="true"></div>
  </div>
</div>
<div class="z-result" id="zResult" aria-live="polite"></div>
<div class="z-bar">
  <div class="z-box z-bal"><span>${UI['zeus.balance']}</span><b id="zBal">0</b></div>
  <div class="z-box z-bet"><span>${UI['zeus.bet']}</span><div class="z-betrow"><button type="button" class="z-step" id="zDown" aria-label="${UI['zeus.betDown']}">&minus;</button><b id="zBet">10</b><button type="button" class="z-step" id="zUp" aria-label="${UI['zeus.betUp']}">+</button></div></div>
  <button type="button" class="z-fast" id="zFast" aria-pressed="false" aria-label="${UI['zeus.fastAria']}">&#9889;<span>${UI['zeus.fast']}</span></button>
  <button type="button" class="z-spin" id="zSpin">${UI['zeus.spin']}</button>
  <button type="button" class="z-spin z-refill" id="zRefill" hidden>${UI['zeus.refill']}</button>
  <div class="z-box z-win"><span>${UI['zeus.win']}</span><b id="zWin">0</b></div>
</div>
<p class="z-note" id="zNote">${UI['zeus.note']}</p>
<div class="z-modal" id="zModal" hidden aria-live="assertive">
  <div class="z-modal-card">
    <div class="z-modal-tag" id="zModalTag"></div>
    <div class="z-modal-main" id="zModalMain"></div>
    <div class="z-modal-sub" id="zModalSub"></div>
  </div>
</div>`;
    document.body.appendChild(root);
    fx = new ZeusFX(root);
    window.addEventListener('resize', () => fx?.resize());
    const q = <E extends HTMLElement>(id: string): E => root!.querySelector('#' + id) as E;
    grid = q('zGrid'); floats = q('zFloats'); god = q('zGod'); multEl = q('zMult');
    resultEl = q('zResult'); balEl = q('zBal'); winEl = q('zWin'); betEl = q('zBet'); noteEl = q('zNote');
    spinBtn = q('zSpin'); refillBtn = q('zRefill'); upBtn = q('zUp'); downBtn = q('zDown'); fastBtn = q('zFast');
    modalEl = q('zModal'); modalTag = q('zModalTag'); modalMain = q('zModalMain'); modalSub = q('zModalSub');

    q('zClose').onclick = () => { ZeusSfx.click(); close(); };
    spinBtn.onclick = () => { void spin(); };
    refillBtn.onclick = () => {
      if (slot && !busy) {
        slot.refill(); save(); sync(); balShown = slot.balance; balEl.textContent = fmt(slot.balance);
        ZeusSfx.multHit();
      }
    };
    upBtn.onclick = () => bet(1);
    downBtn.onclick = () => bet(-1);
    fastBtn.onclick = () => { fast = !fast; syncFast(); save(); ZeusSfx.click(); };
    modalEl.addEventListener('pointerdown', (e) => { if (modalSkip) { e.preventDefault(); modalSkip(); } });
  }

  onLanguage(() => { if (root && !open) { clearTimeout(hideTimer); root.remove(); root = null; } });   // the texts are written once: the next visit builds the slot again

  function syncFast(): void {
    fastBtn.classList.toggle('on', fast);
    fastBtn.setAttribute('aria-pressed', String(fast));
  }

  /** Renders a board. `mode`: 'idle' (soft shimmer), 'init' (staggered column bounce), 'tumble' (eased fall), or 'still'. */
  function render(g: Cell[][], opts: { mode?: 'idle' | 'init' | 'tumble' | 'still'; fall?: number[][]; pop?: Set<number>; flash?: Set<number>; scatter?: Set<number> } = {}): void {
    const mode = opts.mode ?? 'still';
    let h = '';
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const cell = g[c][r], k = c * 10 + r, f = opts.fall ? opts.fall[c][r] : 0;
      const cls = ['z-cell', 's-' + cell.s];
      if (mode === 'idle') cls.push('shimmer');
      else if (mode === 'init' && !fast) cls.push('drop-init');
      else if (mode === 'tumble' && f > 0 && !fast) cls.push('drop-tumble');
      if (opts.pop?.has(k)) cls.push('pop');
      if (opts.flash?.has(k)) cls.push('land');
      if (opts.scatter?.has(k)) cls.push('scatter-hit');
      h += `<div class="${cls.join(' ')}" style="--c:${c};--r:${r};--fall:${f}">${symbolSvg(cell.s)}${cell.s === 'mult' ? `<span class="z-m">${S.zeus.multTag(cell.m ?? 0)}</span>` : ''}</div>`;
    }
    grid.innerHTML = h;
    shown = g;
  }

  function idleGrid(): Cell[][] {
    const rnd = mulberry32((Date.now() ^ 0x5eed) >>> 0);
    for (let tries = 0; tries < 50; tries++) {
      const g = Array.from({ length: COLS }, () => Array.from({ length: ROWS }, () => drawCell(rnd, false)));
      if (!evaluate(g, 1).length) return g;
    }
    return Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => ({ s: (['drop', 'lozenge', 'oval', 'star'] as const)[(c + r * 2) % 4] })));
  }

  /** Floating "+amount" label rising from the centroid of a winning cluster. */
  function spawnFloat(cells: [number, number][], amount: number): void {
    if (fast || !cells.length) return;
    let cx = 0, cy = 0;
    for (const [c, r] of cells) { cx += c + 0.5; cy += r + 0.5; }
    cx /= cells.length; cy /= cells.length;
    const el = document.createElement('div');
    el.className = 'z-float';
    el.textContent = `+${fmt(amount)}`;
    el.style.left = `${(cx / COLS) * 100}%`;
    el.style.top = `${(cy / ROWS) * 100}%`;
    floats.appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  /** Renders the spin result strip: winning clusters (symbol, count, amount), multiplier sum, spin total, or "No win". */
  function renderResult(summary: SpinSummary | null): void {
    lastSummary = summary;
    if (!summary) { resultEl.innerHTML = `<span class="z-res-hint">${UI['zeus.rules']}</span>`; return; }
    if (summary.noWin) { resultEl.innerHTML = `<span class="z-res-none">${UI['zeus.noWin']}</span>`; return; }
    const chips = summary.wins.map((w) => {
      const name = S.zeus.symNames[w.sym] ?? w.sym;
      return `<span class="z-chip">${symbolSvg(w.sym)}<span>${name} &times;${w.count}</span><b>+${fmt(w.pay)}</b></span>`;
    });
    if (summary.mult > 1) chips.push(`<span class="z-chip z-chip-mult">${UI['zeus.multSum']} <b>${S.zeus.multTag(summary.mult)}</b></span>`);
    chips.push(`<span class="z-chip z-chip-tot">${UI['zeus.total']} <b>${fmt(summary.total)}</b></span>`);
    resultEl.innerHTML = chips.join('');
  }

  function setMult(m: number): void {
    multEl.hidden = m <= 0;
    multEl.textContent = S.zeus.multTag(m);
    multEl.classList.remove('bump');
    void multEl.offsetWidth;
    if (m > 0) multEl.classList.add('bump');
  }

  function strike(sound = true): void {
    god.classList.add('raised');
    root?.classList.remove('strike'); void root?.offsetWidth; root?.classList.add('strike');
    if (sound) ZeusSfx.thunder();
    clearTimeout(boltTimer);
    boltTimer = window.setTimeout(() => god.classList.remove('raised'), Math.max(400, T.bolt * (reduced() ? 0.5 : 1)));
  }

  /** Full-screen modal banner (BIG/MEGA/EPIC win, FREE SPINS intro, FREE SPINS summary) — skippable by tap/click/Space. */
  async function showModal(opts: {
    cls: string; tag: string; main?: string; countTo?: number; bet?: number;
    sub?: string; holdMs: number; coins?: number;
  }): Promise<void> {
    const g = gen;
    let skipped = false;
    let resolveHold: (() => void) | null = null;
    modalSkip = () => {
      skipped = true;
      resolveHold?.();
    };
    modalEl.className = 'z-modal ' + opts.cls;
    modalTag.textContent = opts.tag;
    const hasMain = opts.countTo != null || !!opts.main;
    modalMain.hidden = !hasMain;
    modalMain.textContent = opts.countTo != null ? '0' : (opts.main ?? '');
    modalSub.textContent = opts.sub ?? UI['zeus.tapSkip'];
    modalEl.hidden = false;
    void modalEl.offsetWidth;
    modalEl.classList.add('in');
    if (opts.coins) fx?.startCoins(opts.coins);

    try {
      if (opts.countTo != null && opts.countTo > 0) {
        const tierOf = (v: number): string => {
          if (!opts.bet) return opts.tag;
          const t = winTier(v, opts.bet);
          return t === 'epic' ? UI['zeus.epicWin'] : t === 'mega' ? UI['zeus.megaWin'] : UI['zeus.bigWin'];
        };
        const dur = Math.min(3400, T.bigWinBase + (opts.coins ?? 1) * 550);
        await count(modalMain, 0, opts.countTo, dur, {
          tick: true,
          skip: () => skipped,
          onStep: opts.bet ? (v) => {
            const label = tierOf(v);
            if (modalTag.textContent !== label) modalTag.textContent = label;
          } : undefined,
        });
        if (opts.bet) modalTag.textContent = opts.tag;
      }
      if (!skipped) {
        const hold = Math.max(250, opts.holdMs * (reduced() ? 0.5 : 1));
        await new Promise<void>((res) => {
          resolveHold = res;
          setTimeout(res, hold);
        });
      }
    } finally {
      fx?.stopCoins();
      modalSkip = null;
      modalEl.classList.remove('in');
      modalEl.hidden = true;
    }
    if (g !== gen) throw CANCELLED;
  }

  /** Buttons, coin boxes and the free spin counter follow the model. */
  function sync(): void {
    if (!slot) return;
    const free = slot.freeLeft > 0, broke = slot.canRefill();
    betEl.textContent = String(slot.bet);
    spinBtn.hidden = broke; refillBtn.hidden = !broke;
    spinBtn.textContent = free ? UI['zeus.freeSpin'] : UI['zeus.spin'];
    spinBtn.disabled = busy || !slot.canSpin();
    upBtn.disabled = downBtn.disabled = busy || free;
    root?.classList.toggle('free', free);
    noteEl.classList.toggle('free', free);
    noteEl.textContent = free
      ? `${S.zeus.freeLeft(slot.freeLeft)}  ·  ${S.zeus.freeWon(slot.freeWin)}`
      : broke ? UI['zeus.broke'] : slot.balance < slot.bet ? UI['zeus.rules'] : UI['zeus.note'];
  }

  function bet(d: number): void {
    if (!slot || busy || slot.freeLeft > 0) return;
    const i = Math.max(0, Math.min(BETS.length - 1, BETS.indexOf(slot.bet as typeof BETS[number]) + d));
    slot.setBet(BETS[i]); save(); sync(); ZeusSfx.click();
  }

  /** Plays one spin with full animations & sound, or skips animations when Fast spin is on. */
  async function play(r: SpinResult): Promise<void> {
    if (!slot) return;
    const g = gen;
    const summary = spinSummary(r);
    const first = r.steps[0];
    const startMult = first.mult - first.landed.reduce((a, [c, row]) => a + (first.grid[c][row].m ?? 0), 0);
    floats.innerHTML = '';
    fx?.clear();

    // Fast spin: jump straight to final board, clear result display, crisp sound, no animation delays
    if (fast) {
      ZeusSfx.spin();
      balShown = r.balance; balEl.textContent = fmt(r.balance);
      winEl.textContent = fmt(r.total);
      setMult(r.mult);
      const last = r.steps[r.steps.length - 1];
      render(last.grid, { mode: 'idle' });
      renderResult(summary);
      if (r.total > 0) {
        winEl.classList.remove('flash'); void winEl.offsetWidth; winEl.classList.add('flash');
        if (summary.tier !== 'none') ZeusSfx.bigWin(summary.tier); else ZeusSfx.burst(0);
      } else {
        ZeusSfx.reelStop(3);
      }
      if (r.awarded) ZeusSfx.scatter();
      if (r.free && r.freeLeft === 0) ZeusSfx.freeEnd();
      await new Promise<void>((res) => setTimeout(res, 90));
      if (g !== gen) throw CANCELLED;
      return;
    }

    ZeusSfx.spin();
    count(balEl, balShown, r.balanceAfterCost, 280).catch(() => {});
    balShown = r.balanceAfterCost;
    setMult(startMult);
    winEl.textContent = '0';
    let shownWin = 0;
    const liveWins: SpinSummary['wins'] = [];
    resultEl.innerHTML = '';

    // Track last seen multiplier orb positions so final multiplication can strike/fly from them
    let orbCells: [number, number][] = [];

    for (let si = 0; si < r.steps.length; si++) {
      const st = r.steps[si];
      const flash = new Set(st.landed.map(([c, row]) => c * 10 + row));
      render(st.grid, { mode: si === 0 ? 'init' : 'tumble', fall: st.fall, flash });

      if (si === 0) {
        // Staggered column reel-stop sounds matching CSS column animation delays
        const s = speed();
        for (let c = 0; c < COLS; c++) {
          const delay = Math.round((240 + c * 62) * s);
          window.setTimeout(() => { if (g === gen && open) ZeusSfx.reelStop(c); }, delay);
        }
        await sleep(T.initDrop);
      } else {
        ZeusSfx.tumble();
        await sleep(T.tumbleDrop);
      }

      if (st.landed.length) {
        orbCells = st.landed;
        strike(true);
        const tip = zeusBoltTip();
        for (const [c, row] of st.landed) {
          const pt = cellCenter(c, row);
          fx?.lightning(tip.x, tip.y, pt.x, pt.y, 440);
        }
        setMult(st.mult);
        await sleep(T.orbStrike);
      }

      if (st.wins.length) {
        const pop = new Set<number>();
        for (const w of st.wins) {
          for (const [c, row] of w.cells) {
            pop.add(c * 10 + row);
            const pt = cellCenter(c, row);
            fx?.sparks(pt.x, pt.y, 10, false);
          }
          spawnFloat(w.cells, w.pay);
          liveWins.push({ sym: w.sym, count: w.count, pay: w.pay });
        }
        render(st.grid, { mode: 'still', pop, flash });
        ZeusSfx.burst(si);
        renderResult({ ...summary, wins: [...liveWins], total: shownWin + st.pay, mult: 0, noWin: false });
        const from = shownWin; shownWin += st.pay;
        void count(winEl, from, shownWin, T.burst, { tick: true }).catch(() => {});
        await sleep(T.burst + T.between);
      }
    }

    // Multiplier strike & orb flight to win box
    if (r.base > 0 && r.mult > 1) {
      strike(true);
      const tip = zeusBoltTip();
      const target = elCenter(winEl);
      // Prefer flying from a visible orb cell on the board, otherwise from Zeus's storm multiplier pill
      const lastGrid = r.steps[r.steps.length - 1].grid;
      const visibleOrbs: [number, number][] = [];
      for (let c = 0; c < COLS; c++) for (let row = 0; row < ROWS; row++) if (lastGrid[c][row].s === 'mult') visibleOrbs.push([c, row]);
      const sourcePt = visibleOrbs.length ? cellCenter(visibleOrbs[0][0], visibleOrbs[0][1])
        : orbCells.length ? cellCenter(orbCells[0][0], orbCells[0][1])
          : elCenter(multEl);
      fx?.lightning(tip.x, tip.y, sourcePt.x, sourcePt.y, 420);
      await sleep(220);
      ZeusSfx.multFly();
      await new Promise<void>((res) => {
        if (!fx) { res(); return; }
        fx.flyOrb(sourcePt.x, sourcePt.y, target.x, target.y, S.zeus.multTag(r.mult), T.orbFly * speed(), () => {
          ZeusSfx.multHit();
          winEl.classList.remove('flash'); void winEl.offsetWidth; winEl.classList.add('flash');
          res();
        });
      });
      if (g !== gen) throw CANCELLED;
      await count(winEl, shownWin, r.total, T.multCount, { tick: true });
    } else if (r.total > 0) {
      winEl.classList.remove('flash'); void winEl.offsetWidth; winEl.classList.add('flash');
    }

    // Final idle board with soft shimmer + clear spin result display
    const lastBoard = r.steps[r.steps.length - 1].grid;
    render(lastBoard, { mode: 'idle' });
    renderResult(summary);

    // Big / Mega / Epic win celebration (> 20x / > 50x / > 100x)
    if (summary.tier !== 'none') {
      const label = summary.tier === 'epic' ? UI['zeus.epicWin'] : summary.tier === 'mega' ? UI['zeus.megaWin'] : UI['zeus.bigWin'];
      const intensity = summary.tier === 'epic' ? 2.2 : summary.tier === 'mega' ? 1.5 : 1.0;
      ZeusSfx.bigWin(summary.tier);
      await showModal({
        cls: `z-bigwin t-${summary.tier}`, tag: label, countTo: r.total, bet: r.bet,
        sub: UI['zeus.tapSkip'], holdMs: 1200, coins: intensity,
      });
    }

    await count(balEl, balShown, r.balance, 380, { tick: r.total > 0 });
    balShown = r.balance;

    // Temple scatter animation + Free Spins intro banner
    if (r.awarded) {
      const temples = scatterCells(lastBoard);
      const scatSet = new Set(temples.map(([c, row]) => c * 10 + row));
      render(lastBoard, { mode: 'still', scatter: scatSet });
      strike(false);
      ZeusSfx.scatter();
      for (const [c, row] of temples) {
        const pt = cellCenter(c, row);
        fx?.sparks(pt.x, pt.y, 14, true);
      }
      await sleep(T.scatter);
      await showModal({
        cls: 'z-free-intro',
        tag: r.free ? S.zeus.freeMore(r.awarded) : S.zeus.freeStart(r.awarded),
        sub: UI['zeus.freeIntroSub'],
        holdMs: T.freeIntro,
      });
      render(lastBoard, { mode: 'idle' });
    }

    // Free spins end summary
    if (r.free && r.freeLeft === 0) {
      ZeusSfx.freeEnd();
      const big = winTier(r.freeTotal, r.bet) !== 'none';
      await showModal({
        cls: 'z-free-end',
        tag: UI['zeus.freeEndTitle'],
        countTo: r.freeTotal,
        sub: UI['zeus.tapSkip'],
        holdMs: T.freeEnd,
        coins: big ? 1.3 : 0,
      });
    }
  }

  /** One spin, and then every free spin it gave, one after the other. */
  async function spin(): Promise<void> {
    if (!slot || busy || !open) return;
    busy = true; const g = gen;
    try {
      do {
        const r = slot.spin(); if (!r) break;
        save(); sync();
        await play(r); sync();
        if (slot.freeLeft > 0) await sleep(520);
      } while (slot.freeLeft > 0);
    } catch (e) { if (e !== CANCELLED) throw e; }
    if (g === gen) { busy = false; sync(); spinBtn.focus({ preventScroll: true }); }
  }

  function openIt(fade = true): void {
    if (open) return;
    const boot = document.getElementById('boot'); if (boot && !boot.hidden) return;
    clearTimeout(hideTimer);
    if (!root) build();
    const saved = load();
    fast = !!saved.fast;
    const seed = nextSeed ?? ((Date.now() ^ (Math.random() * 4294967296)) >>> 0);
    nextSeed = null;
    slot = new ZeusSlot(seed, sane(saved));   // the slot's own random: the game's physics random is not touched
    open = true; busy = false; gen++;
    Sfx.init();
    root!.hidden = false;
    root!.classList.toggle('fade', fade);
    if (fade) {
      root!.classList.remove('shown');
      void root!.offsetWidth;
      requestAnimationFrame(() => { if (open && root) root.classList.add('shown'); });
    } else {
      root!.classList.add('shown');
    }
    fx?.resize();
    god.classList.remove('raised');
    balShown = slot.balance; balEl.textContent = fmt(slot.balance); winEl.textContent = '0';
    setMult(slot.freeMult);
    syncFast();
    render(shown ?? idleGrid(), { mode: 'idle' });
    renderResult(null);
    sync();
    if (slot.freeLeft > 0) {
      void showModal({ cls: 'z-free-intro', tag: S.zeus.resume(slot.freeLeft), sub: UI['zeus.freeIntroSub'], holdMs: 1200 })
        .then(() => spin(), () => {});
    } else {
      spinBtn.focus({ preventScroll: true });
    }
  }

  function close(): void {
    if (!open || !root) return;
    open = false; busy = false; gen++; save();
    modalSkip = null;
    fx?.clear();
    clearTimeout(boltTimer);
    god.classList.remove('raised');
    modalEl.hidden = true; modalEl.classList.remove('in');
    (document.activeElement as HTMLElement | null)?.blur?.();
    typed = '';
    // Fade the overlay out while the camera backs out through the casino doors
    root.classList.remove('shown');
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => { if (!open && root) root.hidden = true; }, 320);
    CasinoTrip.back();
  }

  const isText = (t: EventTarget | null): boolean => {
    const el = t as HTMLElement | null; if (!el || !el.tagName) return false;
    return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
      || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'submit'].includes((el as HTMLInputElement).type));
  };

  let typedAt = 0;
  // Capture phase on window, registered before the game's handlers: while entering/inside/exiting the casino no game key gets through
  window.addEventListener('keydown', (e) => {
    const trip = CasinoTrip.state;
    if (open) {
      if (e.ctrlKey || e.metaKey) return;
      e.stopImmediatePropagation();
      const onBtn = (e.target as HTMLElement | null)?.tagName === 'BUTTON';
      if (e.key === 'Escape') { e.preventDefault(); ZeusSfx.click(); close(); }
      else if (modalSkip && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); modalSkip(); }
      else if (e.code === 'Space' || e.key === 'Enter') { if (!onBtn) { e.preventDefault(); void spin(); } }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); bet(-1); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); bet(1); }
      else if (e.key !== 'Tab') e.preventDefault();
      return;
    }
    if (trip !== 'off') {
      if (e.ctrlKey || e.metaKey) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape' && trip === 'in') { e.preventDefault(); CasinoTrip.back(); }
      else e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isText(e.target)) return;
    // Match latin key (works on QWERTY & Slovak QWERTZ) or physical key code (works on Russian/non-latin keyboard layouts)
    const raw = e.key.length === 1 ? e.key.toLowerCase() : '';
    const codeChar = /^Key([A-Z])$/.test(e.code) ? e.code[3].toLowerCase() : '';
    const ch = (raw >= 'a' && raw <= 'z') ? raw : codeChar;
    if (!ch) return;
    const now = performance.now();
    if (now - typedAt > 1800) typed = '';
    typedAt = now;
    const nearCasino = CasinoTrip.can(game);
    const nextExpected = WORD[typed.length];
    if (ch === nextExpected) {
      typed += ch;
      // While typing `zeus` near the casino door in FreeCam, swallow E/S so the camera does not fly up or back mid-word
      if (nearCasino && typed.length >= 2) { e.stopImmediatePropagation(); e.preventDefault(); }
    } else {
      typed = ch === WORD[0] ? WORD[0] : '';
    }
    if (typed === WORD) {
      typed = '';
      if (!nearCasino) return;   // only works in free camera on Juzna trieda within ~100 m of the casino door; silent elsewhere
      e.stopImmediatePropagation(); e.preventDefault();
      Sfx.init();
      CasinoTrip.start({
        onFade: () => openIt(true),
        onInside: () => { if (!open) openIt(true); },
        sound: (name) => ZeusSfx.door(name),
      });
    }
  }, true);

  window.addEventListener('keyup', (e) => {
    if (open || CasinoTrip.state !== 'off') e.stopImmediatePropagation();
  }, true);

  // Test / inspection handle for automated browser checks (deterministic seeds without touching game physics RNG)
  window.__zeus = {
    get open() { return open; },
    get busy() { return busy; },
    get fast() { return fast; },
    summary: () => lastSummary,
    state: () => slot?.state() ?? null,
    setSeed: (s: number) => {
      nextSeed = s >>> 0;
      if (slot) slot = new ZeusSlot(nextSeed, slot.state());
    },
    setFast: (on: boolean) => { fast = !!on; if (root) syncFast(); save(); },
  };
}
