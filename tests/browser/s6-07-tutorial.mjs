// S0006 07 + 52: the tutorial with the foreman and his dialogue (live 3D Fero, typing text, voice blips, right-panel steps). Plays the first Terasa run through every step (real key presses / taps), shot of each step,
// checks that tap steps hold the game, that the seen flag is stored, that a reload does not show it again, that Skip works and Replay brings it back.
// Usage: node tests/browser/s6-07-tutorial.mjs [--app URL] [--quality low|medium|high] [--phone 1] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8009'), quality = opt('quality', 'high'), phone = opt('phone', '0') === '1', out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/52');
const tag = phone ? 'phone' : 'desktop'; mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext(phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage(), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
await page.addInitScript((q) => {
  if (!sessionStorage.getItem('s607')) { sessionStorage.setItem('s607', '1'); localStorage.removeItem('skyline_tutorial_v1'); localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3'); }
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 }));
}, quality);
const URL = `${app}/?tutorial=1`;
const boot = async () => { await page.goto(URL, { waitUntil: 'load' }); await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800); };
const startTerasa = async () => {
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
};
const innerHeightOf = () => (phone ? 812 : 720);
const info = () => page.evaluate(() => { const g = window.__game, T = g.tower, t = document.getElementById('tut'); return { shown: !t.hidden, hold: t.classList.contains('hold'), line: document.getElementById('tutLine').textContent, typing: document.getElementById('tutBox').classList.contains('typing'), fig: (() => { const r = document.getElementById('tutFig').getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, bottom: innerHeight - r.bottom }; })(), prog: document.getElementById('tutProg').textContent, next: !document.getElementById('tutNext').hidden, nextLabel: document.getElementById('tutNext').textContent, ring: document.getElementById('tutRing').classList.contains('on'), paused: g.paused, n: T?.n ?? 0, drops: g.drops, t: g.run?.t ?? 0 }; });
const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: join(out, `${tag}-${name}.png`) }); };
// a tap step: wait until the line is typed and "Next" shows, then tap it (a tap while typing only finishes the line)
const nextTap = async () => { await page.waitForFunction(() => !document.getElementById('tutNext').hidden && !document.getElementById('tutBox').classList.contains('typing'), null, { timeout: 15000 }); await tap('#tutNext'); };
const tap = async (sel) => { if (phone) await page.tap(sel); else await page.click(sel); };
// the bot drops when the block is nearly over the tower top; `perfect` waits for a tighter hit
const botOn = (tol) => page.evaluate((tol) => { clearInterval(window.__bot); window.__bot = setInterval(() => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < tol && Math.abs(b.z - top.z) < tol) g.drop(); }, 5); }, tol);
const botOff = () => page.evaluate(() => clearInterval(window.__bot));
// waits for step n; a luck step that offers Continue is moved on by a tap, like a player who is stuck would
const waitStep = async (n) => { for (let k = 0; k < 900; k++) { const r = await page.evaluate((n) => { const t = document.getElementById('tut'), nb = document.getElementById('tutNext'); const at = +document.getElementById('tutProg').textContent.split(' ')[0]; if (t.hidden || at >= n) return 'ok'; return !nb.hidden && !t.classList.contains('hold') ? 'cont' : 'wait'; }, n); if (r === 'ok') return; if (r === 'cont') await page.evaluate(() => document.getElementById('tutNext').click()); await page.waitForTimeout(100); } throw new Error(`step ${n} not reached`); };

await boot();
await startTerasa(); await page.waitForTimeout(1200);
// 1 welcome: tap step, the game holds still
let i = await info();
ok('tutorial starts on the first Terasa run, welcome step holds the game', i.shown && i.hold && i.paused && i.prog.startsWith('1 /'), i.line.slice(0, 40));
const t0 = i.t; await page.waitForTimeout(500); i = await info(); ok('the game stands still during a tap step', i.t === t0);
await shot('1-welcome');
const poke = async () => { if (phone) await page.touchscreen.tap(187, 500); else await page.keyboard.press('Space'); };
await poke(); await page.waitForTimeout(200); i = await info(); ok('a first tap only finishes the typing', i.shown && i.hold && i.prog.startsWith('1 /') && !i.typing); await poke(); await waitStep(2); await page.waitForFunction(() => window.__game.block?.state === 'hang'); await page.waitForTimeout(300); i = await info();
ok('a tap goes to the drop step; the game runs and waits for the player', !i.hold && !i.paused && i.ring && !i.next && i.prog.startsWith('2 /'));
// the first block: wait until it hangs, shot, then drop it by hand (key press / tap on the scene)
await page.waitForFunction(() => window.__game.block?.state === 'hang'); await page.waitForTimeout(500); await shot('2-drop');
// frame times with the tutorial on screen (the figure, the ring, the bubble)
const fr = await page.evaluate(() => new Promise((done) => { const d = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; if (d.length < 240) requestAnimationFrame(tick); else done(d); }; requestAnimationFrame(tick); }));
const fs = fr.slice(10).sort((a, b) => a - b); console.log(`INFO frame p50 ${fs[Math.floor(fs.length * 0.5)].toFixed(1)} ms, p90 ${fs[Math.floor(fs.length * 0.9)].toFixed(1)} ms (${quality}, ${tag})`);
ok('frame time p90 within 18 ms with the tutorial on', fs[Math.floor(fs.length * 0.9)] <= 18.5);
const n0 = (await info()).n;
if (phone) await page.touchscreen.tap(187, 300); else await page.keyboard.press('Space');
await waitStep(3); i = await info(); ok('dropping and landing the first block moves to the timing step', i.prog.startsWith('3 /') && i.n === n0 + 1, `floors ${i.n}`);
await page.waitForFunction(() => window.__game.block?.state === 'hang'); await page.waitForTimeout(500); await shot('3-timing');
await botOn(0.5); await waitStep(4); i = await info(); ok('second landing moves to the perfect step', i.prog.startsWith('4 /'));
await botOff(); await page.waitForFunction(() => window.__game.block?.state === 'hang'); await page.waitForTimeout(300); await shot('4-perfect');
await botOn(0.06); await waitStep(5); i = await info(); ok('a perfect landing moves to the combo step', i.prog.startsWith('5 /') || i.prog.startsWith('6 /'), i.prog);
if (i.prog.startsWith('5 /')) { await botOff(); await page.waitForFunction(() => window.__game.block?.state === 'hang'); await page.waitForTimeout(300); await shot('5-combo'); await botOn(0.06); await waitStep(6); i = await info(); }
await botOff();
ok('a combo moves to the wind step, which holds the game', i.prog.startsWith('6 /') && i.hold && i.paused && i.ring, i.prog);
await shot('6-wind');
// typing: the line grows letter by letter; a tap in the box shows the whole line; blips are played per voiced letter
{
  await nextTap(); await waitStep(7); await page.waitForTimeout(150);
  const a1 = await info(); await page.waitForTimeout(250); const a2 = await info();
  ok('the line types in letter by letter', a1.typing && a2.line.length > a1.line.length && a2.line.length < 120, `${a1.line.length} -> ${a2.line.length} chars`);
  await shot('7-stability-typing');
  if (phone) await page.touchscreen.tap(250, 760); else await page.click('#tutBox');
  await page.waitForTimeout(150); const a3 = await info();
  ok('a tap while typing shows the whole line and stays on the step', !a3.typing && a3.line.length > a2.line.length && a3.prog.startsWith('7 /'), a3.line.slice(-30));
  const bl = await page.evaluate(() => { const r = document.querySelector('.hud.bl').getBoundingClientRect(); return { right: r.right, top: r.top }; });
  ok('Fero stands beside or above the wind panel, not in front of it', a3.fig.left >= bl.right - 30 || innerHeightOf() - a3.fig.bottom - a3.fig.h <= 0 || a3.fig.bottom >= innerHeightOf() - bl.top - 8, JSON.stringify({ bl, fig: a3.fig }));
  ok('Fero is large at the lower left (at least 30 % of the screen height)', a3.fig.h >= innerHeightOf() * 0.3 && a3.fig.left <= 240 && a3.fig.bottom <= 130, JSON.stringify(a3.fig));
}
i = await info(); ok('stability step rings the bar', i.hold && i.ring && i.prog.startsWith('7 /'));
await shot('7-stability'); await nextTap(); await waitStep(8); await page.waitForTimeout(2500); await shot('8-slowmo');
await nextTap(); await waitStep(9); await page.waitForTimeout(2500); await shot('9-anchor');
await nextTap(); await waitStep(10); await page.waitForFunction(() => !document.getElementById('tutNext').hidden, null, { timeout: 20000 }); i = await info(); ok('next-block step names the kinds', /Heavy/.test(i.line) && /Golden/.test(i.line), i.line.slice(-60)); await shot('10-nextblock');
await nextTap(); await waitStep(11); await page.waitForTimeout(2000); i = await info();
ok('population step holds and highlights', i.hold && i.ring && i.prog.startsWith('11 /'));
await shot('11-population'); await nextTap(); await waitStep(12); await page.waitForTimeout(2500); await shot('12-lives'); await nextTap(); await waitStep(13); await page.waitForTimeout(2500); i = await info();
ok('last step has the go button', i.nextLabel.length > 0 && i.prog.startsWith('13 /'), i.nextLabel); await shot('13-done');
await nextTap(); await page.waitForTimeout(400); i = await info();
ok('tutorial ends and the game runs on', !i.shown && !i.paused);
const seen = await page.evaluate(() => localStorage.getItem('skyline_tutorial_v1')); ok('seen flag stored', seen === '{"v":1,"done":true}', seen ?? '');
await page.waitForTimeout(1500); await page.screenshot({ path: join(out, `${tag}-10-after.png`) });
// a reload and a second Terasa run show no tutorial
await boot(); await startTerasa(); await page.waitForTimeout(800); i = await info(); ok('no tutorial on the second run', !i.shown && !i.paused);
// Replay in the settings starts Terasa with the tutorial again; Skip ends it and stores the flag
await page.evaluate(() => { window.__game.ui.toMenu(); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click()); await page.waitForTimeout(300); await shot('11-settings');
await page.evaluate(() => document.getElementById('btnTutorial').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 }); await page.waitForTimeout(1000); i = await info();
ok('Replay brings the tutorial back', i.shown && i.prog.startsWith('1 /'));
await tap('#tutSkip'); await page.waitForTimeout(300); i = await info();
ok('Skip ends it, resumes the game and stores the flag', !i.shown && !i.paused && (await page.evaluate(() => localStorage.getItem('skyline_tutorial_v1'))) === '{"v":1,"done":true}');
// automation default: without ?tutorial=1 the tutorial is off
await page.evaluate(() => localStorage.setItem('skyline_tutorial_v1', '{"v":1,"done":false}')); await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(500);
await startTerasa(); await page.waitForTimeout(600); i = await info(); ok('off for browser automation without ?tutorial=1', !i.shown);
if (errors.length) { fails.push('console'); console.log('console errors', errors.slice(0, 5)); }
console.log(fails.length ? `RESULT FAIL (${fails.join(', ')})` : 'RESULT PASS'); await browser.close(); process.exit(fails.length ? 1 : 0);
