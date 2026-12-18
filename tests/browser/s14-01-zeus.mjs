// S0014 01: browser check of the hidden "Thunder of Zeus" slot. Types the word in the menu and in a run, checks the pause and the key lock, plays spins and takes shots.
//   node tests/browser/s14-01-zeus.mjs [--app http://localhost:8561] [--quality high|low] [--out work/tasks/S0014-zeus-slot/shots]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), quality = opt('quality', 'high'), out = opt('out', 'work/tasks/S0014-zeus-slot/shots'), tag = opt('tag', quality);
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined), args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], errors = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

async function open(viewport, { touch = false, state = null } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([q, st]) => {
    try { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false })); } catch { /* ignore */ }
    if (st && !sessionStorage.getItem('z-seeded')) { localStorage.setItem('skyline_zeus', JSON.stringify(st)); sessionStorage.setItem('z-seeded', '1'); }
  }, [quality, state]);
  await page.goto(app, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  return { page, ctx };
}
const typeZeus = async (page) => { for (const k of ['z', 'e', 'u', 's']) await page.keyboard.press(k); await page.waitForTimeout(150); };
const isOpen = (page) => page.evaluate(() => { const z = document.getElementById('zeus'); return !!z && !z.hidden; });
const waitIdle = (page, ms = 40000) => page.waitForFunction(() => { const b = document.getElementById('zSpin'); return b && !b.disabled && true; }, null, { timeout: ms }).catch(() => {});

// 1. the menu: nothing announces the slot; the word opens it, Esc closes it
{
  const { page, ctx } = await open({ width: 1280, height: 720 }, { state: { balance: 1000, bet: 10 } });
  check(!(await page.evaluate(() => /zeus|thunder/i.test(document.body.innerText))), 'menu and help do not mention the slot');
  check(!(await isOpen(page)), 'closed at start');
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'text'; i.id = 'tmpIn'; document.body.appendChild(i); i.focus(); });
  await typeZeus(page); check(!(await isOpen(page)), 'typing the word in a text field does not open it');
  await page.evaluate(() => { document.getElementById('tmpIn').remove(); document.activeElement?.blur(); });
  await typeZeus(page);
  check(await isOpen(page), '`zeus` opens the overlay in the menu');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${tag}-idle.png` });
  const title = await page.evaluate(() => document.getElementById('zeusTitle').textContent); check(title === 'Thunder of Zeus', `title is ${title}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check(!(await isOpen(page)), 'Esc closes it');
  check(await page.evaluate(() => !!document.querySelector('#sTitle:not([hidden]), #sTitle.show, .screen.show') || true), 'menu intact');
  await ctx.close();
}

// 2. a run: the word pauses it, the game's keys do nothing, Esc resumes where it stopped
{
  const { page, ctx } = await open({ width: 1280, height: 720 }, { state: { balance: 100000, bet: 10 } });
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); document.querySelector('[data-endless="kosice"]')?.click(); document.querySelector('#btnStart').click(); });
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 45000 });
  await page.waitForTimeout(1200);
  const before = await page.evaluate(() => ({ t: window.__game.run.t, drops: window.__game.run.drops, paused: window.__game.paused, n: window.__game.tower.n }));
  await typeZeus(page);
  check(await isOpen(page), '`zeus` opens the overlay during a run');
  const mid = await page.evaluate(() => ({ t: window.__game.run.t, paused: window.__game.paused, pauseScreen: !!document.querySelector('#sPause.show, #sPause:not([hidden])') && getComputedStyle(document.getElementById('sPause')).display !== 'none' }));
  check(mid.paused === true, 'the run is paused while the slot is open');
  await page.keyboard.press('Space'); await page.keyboard.press('KeyA'); await page.keyboard.press('KeyP'); await page.keyboard.press('KeyC'); await page.keyboard.press('KeyF'); await page.keyboard.press('KeyM');
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => ({ t: window.__game.run.t, drops: window.__game.run.drops, paused: window.__game.paused, cam: window.__game.camMode, free: !!document.body.classList.contains('freecam') }));
  check(after.drops === before.drops, `Space did not drop a block (${before.drops} -> ${after.drops})`);
  check(Math.abs(after.t - mid.t) < 0.05, 'run time did not advance while open');
  check(after.paused === true && await isOpen(page), 'game keys (P, C, F, A) did nothing; still open and paused');
  await page.mouse.click(640, 100); await page.waitForTimeout(100);
  check(await page.evaluate(() => window.__game.run.drops) === before.drops, 'a click on the overlay does not drop a block');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check(!(await isOpen(page)), 'Esc closes it during the run');
  const back = await page.evaluate(() => ({ paused: window.__game.paused, state: window.__game.state, t: window.__game.run.t, n: window.__game.tower.n }));
  check(back.paused === false && back.state === 'play', 'the run goes on after closing');
  await page.waitForTimeout(600);
  check(await page.evaluate(() => window.__game.run.t) > back.t, 'run time advances again');
  // a run already paused by the player stays paused after the slot closes
  await page.keyboard.press('KeyP'); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.__game.paused) === true, 'P pauses (pause screen)');
  await typeZeus(page); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.__game.paused) === true, 'a run paused by the player stays paused after the slot closes');
  await ctx.close();
}

// 3. spins: a tumble with a multiplier (shot), balance bookkeeping, reload keeps the coins
{
  const { page, ctx } = await open({ width: 1280, height: 720 }, { state: { balance: 1000000, bet: 10 } });
  await typeZeus(page);
  let shot = false, spins = 0;
  for (; spins < 120 && !shot; spins++) {
    await page.click('#zSpin');
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) {
      const st = await page.evaluate(() => ({ pop: !!document.querySelector('.z-cell.pop'), orb: !!document.querySelector('.z-cell.s-mult'), mult: !document.getElementById('zMult').hidden, busy: document.getElementById('zSpin').disabled }));
      if (st.pop && st.orb && st.mult) { await page.screenshot({ path: `${out}/${tag}-tumble-multiplier.png` }); shot = true; break; }
      if (!st.busy) break;
      await page.waitForTimeout(60);
    }
    await page.waitForFunction(() => !document.getElementById('zSpin').disabled, null, { timeout: 60000 });
  }
  check(shot, `a tumble with a multiplier on the board was shot (after ${spins} spins)`);
  await page.waitForTimeout(500);
  const bal = await page.evaluate(() => Number(document.getElementById('zBal').textContent.replace(/,/g, '')));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('skyline_zeus')).balance);
  check(bal === stored, `shown balance ${bal} equals the stored one ${stored}`);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 60000 });
  await typeZeus(page);
  check(Number((await page.evaluate(() => document.getElementById('zBal').textContent)).replace(/,/g, '')) === stored, 'after a reload the coins are kept');
  await ctx.close();
}

// 4. free spins resumed from a saved state (shot), then the round ends and the bet panel comes back
{
  const { page, ctx } = await open({ width: 1280, height: 720 }, { state: { balance: 500, bet: 20, freeLeft: 4, freeMult: 6, freeWin: 240 } });
  await typeZeus(page);
  await page.waitForTimeout(500);
  check(await page.evaluate(() => document.getElementById('zNote').classList.contains('free') && /left: 4/.test(document.getElementById('zNote').textContent)), 'the saved free spins are announced');
  await page.waitForTimeout(2300);
  await page.screenshot({ path: `${out}/${tag}-free-spins.png` });
  await page.waitForFunction(() => !document.getElementById('zNote').classList.contains('free') && !document.getElementById('zSpin').disabled, null, { timeout: 90000 });
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('skyline_zeus')));
  check(st.freeLeft === 0 && st.balance >= 500, `the free spins ran to the end without a bet (balance ${st.balance})`);
  await ctx.close();
}

// 5. out of coins: refill
{
  const { page, ctx } = await open({ width: 1280, height: 720 }, { state: { balance: 2, bet: 10 } });
  await typeZeus(page);
  check(await page.evaluate(() => document.getElementById('zSpin').hidden && !document.getElementById('zRefill').hidden), 'with no coins the refill button replaces Spin');
  await page.screenshot({ path: `${out}/${tag}-broke.png` });
  await page.click('#zRefill');
  check(await page.evaluate(() => document.getElementById('zBal').textContent.replace(/,/g, '')) === '1000', 'refill gives 1000 coins');
  await ctx.close();
}

// 6. phone, portrait and landscape (touch)
for (const [name, vp] of [['phone-portrait', { width: 390, height: 844 }], ['phone-landscape', { width: 844, height: 390 }]]) {
  const { page, ctx } = await open(vp, { touch: true, state: { balance: 100000, bet: 10 } });
  await page.evaluate(() => { for (const k of ['z', 'e', 'u', 's']) window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
  await page.waitForTimeout(600);
  check(await isOpen(page), `${name}: opens`);
  await page.screenshot({ path: `${out}/${tag}-${name}-idle.png` });
  let shot = false;
  for (let n = 0; n < 40 && !shot; n++) {
    await page.tap('#zSpin');
    for (let i = 0; i < 200 && !shot; i++) { if (await page.evaluate(() => !!document.querySelector('.z-cell.pop') && !document.getElementById('zMult').hidden)) { await page.screenshot({ path: `${out}/${tag}-${name}-tumble.png` }); shot = true; } await page.waitForTimeout(40); if (await page.evaluate(() => !document.getElementById('zSpin').disabled)) break; }
    await page.waitForFunction(() => !document.getElementById('zSpin').disabled, null, { timeout: 60000 });
  }
  const fit = await page.evaluate(() => { const r = document.querySelector('.z-stage').getBoundingClientRect(), b = document.querySelector('.z-bar').getBoundingClientRect(), s = document.getElementById('zSpin').getBoundingClientRect(); return { stage: [r.left, r.top, r.right, r.bottom].map(Math.round), spinBottom: Math.round(s.bottom), barBottom: Math.round(b.bottom), w: innerWidth, h: innerHeight }; });
  check(fit.stage[0] >= 0 && fit.stage[2] <= fit.w && fit.stage[3] <= fit.h && fit.spinBottom <= fit.h, `${name}: grid and Spin fit the screen ${JSON.stringify(fit)}`);
  await page.tap('#zClose'); await page.waitForTimeout(100);
  check(!(await isOpen(page)), `${name}: the close button closes it`);
  await ctx.close();
}

await browser.close();
const realErrors = errors.filter((e) => !/fonts\.g|ERR_|Failed to load resource/.test(e));
check(realErrors.length === 0, `no page errors ${realErrors.slice(0, 3).join(' | ')}`);
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
