// "Thunder of Zeus" (S0014 01): the hidden slot's overlay. Typing `zeus` (no text field focused) opens it; Esc or the close button shuts it. A run in progress is paused while
// it is open and goes on where it stopped. The rules are in js/core/zeus-slot.ts, the drawings in js/zeus-art.ts; this file only shows what the rules decided.
// Nothing here is in the menu or the help. Play coins only, kept in localStorage.
import { BETS, COLS, ROWS, START_BALANCE, ZeusSlot, drawCell, evaluate, mulberry32, type Cell, type SlotState, type SpinResult } from './core/zeus-slot.js';
import { SPRITE, ZEUS_SVG, symbolSvg } from './zeus-art.js';
import { S, UI } from './strings.js';
import { Sfx } from './audio.js';
import type { Game } from './game.js';

const KEY = 'skyline_zeus', WORD = 'zeus', CANCELLED = Symbol('cancelled');
const T = { fall: 520, burst: 620, between: 160, orb: 700, bolt: 1500 };   // ms; scaled down for reduced motion

function load(): Partial<SlotState> {
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<SlotState>; return { balance: Number(o.balance), bet: Number(o.bet), freeLeft: Number(o.freeLeft) || 0, freeMult: Number(o.freeMult) || 0, freeWin: Number(o.freeWin) || 0 }; } catch { return {}; }
}
function sane(s: Partial<SlotState>): Partial<SlotState> {
  const ok = Number.isFinite(s.balance) && (s.balance as number) >= 0;
  return { balance: ok ? Math.floor(s.balance as number) : START_BALANCE, bet: BETS.includes(s.bet as typeof BETS[number]) ? s.bet : BETS[1], freeLeft: Math.max(0, Math.floor(s.freeLeft ?? 0)), freeMult: s.freeMult ?? 0, freeWin: s.freeWin ?? 0 };
}

/** Installs the secret word listener. Call before the game's own keyboard handlers are added, so the open slot gets the keys first. */
export function installZeus(game: Game): void {
  let root: HTMLElement | null = null, grid: HTMLElement, god: HTMLElement, banner: HTMLElement, multEl: HTMLElement;
  let balEl: HTMLElement, winEl: HTMLElement, betEl: HTMLElement, spinBtn: HTMLButtonElement, refillBtn: HTMLButtonElement, upBtn: HTMLButtonElement, downBtn: HTMLButtonElement, noteEl: HTMLElement;
  let slot: ZeusSlot | null = null, open = false, busy = false, gen = 0, pausedByUs = false, typed = '';
  let shown: Cell[][] | null = null, boltTimer = 0, balShown = 0;
  const speed = (): number => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.45 : 1);

  const save = (): void => { if (slot) try { localStorage.setItem(KEY, JSON.stringify(slot.state())); } catch { /* storage may be blocked */ } };
  const sleep = async (ms: number): Promise<void> => { const g = gen; await new Promise<void>((r) => setTimeout(r, ms * speed())); if (g !== gen) throw CANCELLED; };
  const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

  /** Counts a number up or down in a text element. */
  async function count(el: HTMLElement, from: number, to: number, ms: number): Promise<void> {
    const g = gen, t0 = performance.now(), dur = Math.max(1, ms * speed());
    if (from === to) { el.textContent = fmt(to); return; }
    await new Promise<void>((res) => {
      const tick = (now: number): void => { if (g !== gen) { res(); return; } const u = Math.min(1, (now - t0) / dur); el.textContent = fmt(from + (to - from) * u * (2 - u)); if (u < 1) requestAnimationFrame(tick); else res(); };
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
  <div class="z-stage"><div class="z-grid" id="zGrid" role="img" aria-label="${UI['zeus.title']}"></div><div class="z-banner" id="zBanner" hidden aria-live="polite"></div></div>
</div>
<div class="z-bar">
  <div class="z-box z-bal"><span>${UI['zeus.balance']}</span><b id="zBal">0</b></div>
  <div class="z-box z-bet"><span>${UI['zeus.bet']}</span><div class="z-betrow"><button type="button" class="z-step" id="zDown" aria-label="${UI['zeus.betDown']}">&minus;</button><b id="zBet">10</b><button type="button" class="z-step" id="zUp" aria-label="${UI['zeus.betUp']}">+</button></div></div>
  <button type="button" class="z-spin" id="zSpin">${UI['zeus.spin']}</button>
  <button type="button" class="z-spin z-refill" id="zRefill" hidden>${UI['zeus.refill']}</button>
  <div class="z-box z-win"><span>${UI['zeus.win']}</span><b id="zWin">0</b></div>
</div>
<p class="z-note" id="zNote">${UI['zeus.note']}</p>`;
    document.body.appendChild(root);
    const q = <E extends HTMLElement>(id: string): E => root!.querySelector('#' + id) as E;
    grid = q('zGrid'); god = q('zGod'); banner = q('zBanner'); multEl = q('zMult'); balEl = q('zBal'); winEl = q('zWin'); betEl = q('zBet'); noteEl = q('zNote');
    spinBtn = q('zSpin'); refillBtn = q('zRefill'); upBtn = q('zUp'); downBtn = q('zDown');
    q('zClose').onclick = close;
    spinBtn.onclick = () => { void spin(); };
    refillBtn.onclick = () => { if (slot && !busy) { slot.refill(); save(); sync(); balShown = slot.balance; balEl.textContent = fmt(slot.balance); Sfx.uiOk(); } };
    upBtn.onclick = () => bet(1); downBtn.onclick = () => bet(-1);
  }

  /** The cells of one board. `fall` animates a drop; `pop` marks the cells that burst. */
  function render(g: Cell[][], fall?: number[][], pop?: Set<number>, flash?: Set<number>): void {
    let h = '';
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const cell = g[c][r], k = c * 10 + r, cls = ['z-cell', 's-' + cell.s, pop?.has(k) ? 'pop' : '', flash?.has(k) ? 'land' : ''].join(' ');
      h += `<div class="${cls}" style="--c:${c};--r:${r};--fall:${fall ? fall[c][r] : 0}">${symbolSvg(cell.s)}${cell.s === 'mult' ? `<span class="z-m">${S.zeus.multTag(cell.m ?? 0)}</span>` : ''}</div>`;
    }
    grid.innerHTML = h; shown = g;
  }
  function idleGrid(): Cell[][] {
    const rnd = mulberry32((Date.now() ^ 0x5eed) >>> 0);
    for (let tries = 0; tries < 50; tries++) {
      const g = Array.from({ length: COLS }, () => Array.from({ length: ROWS }, () => drawCell(rnd, false)));
      if (!evaluate(g, 1).length) return g;
    }
    return Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => ({ s: (['drop', 'lozenge', 'oval', 'star'] as const)[(c + r * 2) % 4] })));
  }

  function showBanner(text: string, ms: number, cls = ''): Promise<void> {
    banner.textContent = text; banner.className = 'z-banner ' + cls; banner.hidden = false; void banner.offsetWidth; banner.classList.add('in');
    return sleep(ms).then(() => { banner.hidden = true; }, (e) => { banner.hidden = true; throw e; });
  }
  function setMult(m: number): void { multEl.hidden = m <= 0; multEl.textContent = S.zeus.multTag(m); multEl.classList.remove('bump'); void multEl.offsetWidth; if (m > 0) multEl.classList.add('bump'); }
  function strike(): void {
    god.classList.add('raised'); root?.classList.remove('strike'); void root?.offsetWidth; root?.classList.add('strike'); Sfx.noise(0.5, 500, 0.22);
    clearTimeout(boltTimer); boltTimer = window.setTimeout(() => god.classList.remove('raised'), T.bolt * speed());
  }

  /** Buttons, coin boxes and the free spin strip follow the model. */
  function sync(): void {
    if (!slot) return;
    const free = slot.freeLeft > 0, broke = slot.canRefill();
    betEl.textContent = String(slot.bet);
    spinBtn.hidden = broke; refillBtn.hidden = !broke;
    spinBtn.textContent = free ? UI['zeus.freeSpin'] : UI['zeus.spin'];
    spinBtn.disabled = busy || !slot.canSpin();
    upBtn.disabled = downBtn.disabled = busy || free;
    root?.classList.toggle('free', free);
    noteEl.classList.toggle('free', free);   // during free spins the line under the bar shows the round
    noteEl.textContent = free ? `${S.zeus.freeLeft(slot.freeLeft)}  ·  ${S.zeus.freeWon(slot.freeWin)}` : broke ? UI['zeus.broke'] : slot.balance < slot.bet ? UI['zeus.rules'] : UI['zeus.note'];
  }
  function bet(d: number): void {
    if (!slot || busy || slot.freeLeft > 0) return;
    const i = Math.max(0, Math.min(BETS.length - 1, BETS.indexOf(slot.bet as typeof BETS[number]) + d)); slot.setBet(BETS[i]); save(); sync(); Sfx.ui();
  }

  /** Shows one spin: the boards in turn, the bursts, the orbs and the counting. */
  async function play(r: SpinResult): Promise<void> {
    if (!slot) return;
    const first = r.steps[0], startMult = first.mult - first.landed.reduce((a, [c, row]) => a + (first.grid[c][row].m ?? 0), 0);
    count(balEl, balShown, r.balanceAfterCost, 300).catch(() => {}); balShown = r.balanceAfterCost; setMult(startMult);
    winEl.textContent = '0'; let shownWin = 0; banner.hidden = true;
    for (const st of r.steps) {
      const flash = new Set(st.landed.map(([c, row]) => c * 10 + row));
      render(st.grid, st.fall, undefined, flash);
      await sleep(T.fall);
      if (st.landed.length) { setMult(st.mult); strike(); Sfx.uiOk(); await sleep(T.orb * 0.6); }
      if (st.wins.length) {
        const pop = new Set<number>(); for (const w of st.wins) for (const [c, row] of w.cells) pop.add(c * 10 + row);
        render(st.grid, undefined, pop, flash); Sfx.ui();
        const from = shownWin; shownWin += st.pay; void count(winEl, from, shownWin, T.burst).catch(() => {});
        await sleep(T.burst + T.between);
      }
    }
    if (r.base > 0 && r.mult > 1) {
      strike(); await showBanner(`${S.zeus.multTag(r.mult)}  ·  ${S.zeus.bigWin(r.total)}`, 1500, 'mult');
      await count(winEl, shownWin, r.total, 500);
    }
    if (r.total > 0) { Sfx.uiOk(); winEl.classList.add('flash'); setTimeout(() => winEl.classList.remove('flash'), 700); }
    await count(balEl, balShown, r.balance, 400); balShown = r.balance;
    if (r.awarded) { strike(); await showBanner(r.free ? S.zeus.freeMore(r.awarded) : S.zeus.freeStart(r.awarded), 1900, 'free'); }
    if (r.free && r.freeLeft === 0) await showBanner(S.zeus.freeEnd(r.freeTotal), 2200, 'free');
  }

  /** One spin, and then every free spin it gave, one after the other. */
  async function spin(): Promise<void> {
    if (!slot || busy || !open) return;
    busy = true; const g = gen;
    try {
      do {
        const r = slot.spin(); if (!r) break;
        save(); sync(); Sfx.ui();
        await play(r); sync();
        if (slot.freeLeft > 0) await sleep(650);
      } while (slot.freeLeft > 0);
    } catch (e) { if (e !== CANCELLED) throw e; }
    if (g === gen) { busy = false; sync(); spinBtn.focus({ preventScroll: true }); }
  }

  function openIt(): void {
    if (open) return;
    const boot = document.getElementById('boot'); if (boot && !boot.hidden) return;
    if (!root) build();
    slot = new ZeusSlot((Date.now() ^ (Math.random() * 4294967296)) >>> 0, sane(load()));   // the slot's own random: the game's physics random is not touched
    open = true; busy = false; gen++;
    pausedByUs = game.state === 'play' && !game.paused;
    if (pausedByUs) { game.paused = true; game.keys.focus = false; }
    Sfx.init();
    root!.hidden = false; god.classList.remove('raised'); balShown = slot.balance; balEl.textContent = fmt(slot.balance); winEl.textContent = '0'; setMult(slot.freeMult);
    render(shown ?? idleGrid());
    sync();
    if (slot.freeLeft > 0) { void showBanner(S.zeus.resume(slot.freeLeft), 1400, 'free').then(() => spin(), () => {}); }
    else spinBtn.focus({ preventScroll: true });
  }
  function close(): void {
    if (!open || !root) return;
    open = false; busy = false; gen++; save();
    root.hidden = true; banner.hidden = true; clearTimeout(boltTimer); god.classList.remove('raised');
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (pausedByUs && game.state === 'play') game.paused = false;
    pausedByUs = false; typed = '';
  }

  const isText = (t: EventTarget | null): boolean => {
    const el = t as HTMLElement | null; if (!el || !el.tagName) return false;
    return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'submit'].includes((el as HTMLInputElement).type));
  };
  // capture phase on window, registered before the game's handlers: while the slot is open no game key gets through
  window.addEventListener('keydown', (e) => {
    if (open) {
      if (e.ctrlKey || e.metaKey) return;
      e.stopImmediatePropagation();
      const onBtn = (e.target as HTMLElement | null)?.tagName === 'BUTTON';
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.code === 'Space' || e.key === 'Enter') { if (!onBtn) { e.preventDefault(); void spin(); } }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); bet(-1); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); bet(1); }
      else if (e.key !== 'Tab') e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.length !== 1 || isText(e.target)) return;
    typed = (typed + e.key.toLowerCase()).slice(-WORD.length);
    if (typed === WORD) { typed = ''; openIt(); }
  }, true);
  // keys that were down when the slot opened must not reach the game on release either
  window.addEventListener('keyup', (e) => { if (open) e.stopImmediatePropagation(); }, true);
}
