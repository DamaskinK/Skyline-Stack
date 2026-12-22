// S0024: the pause asks before it throws a run away. Restart and Quit to menu with the mouse and the keyboard, Cancel, Esc (also held), a double click,
// a run without a block (no question), a pause opened again, the texts of a plot and an Endless run, the tutorial button in Settings, and touch at phone width.
// Usage: node tests/browser/s24-pause-confirm.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8063'), quality = opt('quality', 'high'), xmas = opt('xmas', '0'), out = opt('out', 'work/tasks/S0024-pause-confirm/shots');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], errors = [], ok = (c, m, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c ? '' : ' ' + info}`); if (!c) fails.push(m); };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true }), page = await ctx.newPage(), t0 = Date.now();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.addInitScript((q) => localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 })), quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });

const look = () => page.evaluate(() => { const vis = (s) => !!document.querySelector(s)?.offsetParent, g = window.__game; return { pause: !document.getElementById('sPause').hidden, title: !document.getElementById('sTitle').hidden, ask: vis('#pauseAsk'), menu: vis('#sPause .menu'), text: document.getElementById('pauseAskText').textContent, yes: document.querySelector('#pauseAsk [data-ask="yes"]').textContent, focus: document.activeElement?.id || document.activeElement?.dataset.ask || document.activeElement?.tagName, state: g.state, paused: g.paused, n: g.tower?.n ?? -1, same: g.run === window.__run }; });
const start = async (target = 20) => { await page.evaluate((t) => { window.__game.startCustom({ location: 'juzna', weather: 'clear', target: t }); window.__run = window.__game.run; }, target); await page.waitForTimeout(150); };
const build = async () => { // an automatic player places one block
  await page.evaluate(() => new Promise((done) => { const f = () => { const g = window.__game, b = g.block, T = g.tower; if (g.run.landings) { done(); return; } if (b?.state === 'hang' && Math.abs(b.x - T.bx) < 0.5 && Math.abs(b.z - T.bz) < 0.5) g.drop(); requestAnimationFrame(f); }; f(); }));
};
const pause = async () => { await page.keyboard.press('KeyP'); await page.waitForSelector('#sPause:not([hidden])'); await page.waitForTimeout(350); };   // the panel has risen and the focus is set
const shot = (n) => page.screenshot({ path: join(out, `${quality}${xmas === '1' ? '-xmas' : ''}-${n}.jpg`), type: 'jpeg', quality: 85 });
const YES = '#pauseAsk [data-ask="yes"]', NO = '#pauseAsk [data-ask="no"]';
const LOST = 'Progress of this run is lost.';
let s;

// no block placed: both act at once
await start(); await pause(); await page.click('#btnRestart'); await page.waitForFunction(() => window.__game.run && window.__game.run !== window.__run && window.__game.state === 'play', null, { timeout: 20000 });
s = await look(); ok(!s.ask && !s.pause && !s.paused, 'no block: Restart starts a new run without a question', JSON.stringify(s));
await page.waitForTimeout(400); await pause(); await page.click('#btnQuit'); await page.waitForTimeout(100);
s = await look(); ok(s.title && s.state === 'menu' && !s.ask, 'no block: Quit goes to the menu without a question', JSON.stringify(s));

// mouse
await start(); await build(); await pause(); await shot('pause');
for (const [btn, text, yes] of [['btnRestart', `Restart this level? ${LOST}`, 'Restart'], ['btnQuit', `Quit to menu? ${LOST}`, 'Quit']]) {
  await page.click(`#${btn}`); await page.waitForTimeout(150); s = await look();
  ok(s.ask && !s.menu && s.text === text && s.yes === yes && s.same && s.paused, `mouse: ${yes} asks "${text}"`, JSON.stringify(s));
  ok(s.focus === 'no', `mouse: ${yes}: Cancel has the focus with the mouse still in place`, s.focus);
  await shot(`ask-${yes.toLowerCase()}`);
  await page.click(NO); await page.waitForTimeout(100); s = await look();
  ok(!s.ask && s.menu && s.pause && s.same && s.focus === btn, `mouse: ${yes}: Cancel leaves the pause as it was, focus on the button`, JSON.stringify(s));
  await page.dblclick(`#${btn}`); await page.waitForTimeout(100); s = await look();
  ok(s.pause && s.same && s.state === 'play', `mouse: a double click on ${yes} does not lose the run`, JSON.stringify(s));
  if (s.ask) await page.keyboard.press('Escape');
}
// keyboard
for (const btn of ['btnRestart', 'btnQuit']) {
  await page.focus(`#${btn}`); await page.keyboard.press('Enter'); await page.waitForTimeout(80); s = await look();
  ok(s.ask && s.focus === 'no', `keyboard: Enter on ${btn} asks, Cancel has the focus`, JSON.stringify(s));
  await page.keyboard.press('ArrowLeft'); const f1 = (await look()).focus; await page.keyboard.press('ArrowRight'); const f2 = (await look()).focus; await page.keyboard.press('ArrowRight'); const f3 = (await look()).focus;
  ok(f1 === 'yes' && f2 === 'no' && f3 === 'yes', `keyboard: ${btn}: the arrow keys move between the two answers only`, `${f1} ${f2} ${f3}`);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter'); s = await look();
  ok(!s.ask && s.pause && s.same && s.focus === btn, `keyboard: ${btn}: Enter on Cancel goes back to the pause menu`, JSON.stringify(s));
  await page.keyboard.press('Enter'); await page.waitForTimeout(80); await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.up('Escape'); s = await look();
  ok(!s.ask && s.pause && s.paused && s.same && s.focus === btn, `keyboard: ${btn}: Esc, also held, closes the question and stays in the pause`, JSON.stringify(s));
}
// S0039: the mouse only highlights; the focus stays, and Enter presses what is under the cursor
const paint = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById('btnResume')); return `${c.color}|${c.outlineStyle}`; });
await page.mouse.move(2, 2); const was = (await look()).focus, rest = await paint();
await page.hover('#btnResume'); s = await look(); const over = await paint();
ok(was === 'btnQuit' && s.focus === was && over !== rest && over.endsWith('|none'), 'mouse: moving onto a button highlights it and leaves the focus where it was', `${was} ${s.focus} ${rest} ${over}`);
await page.mouse.move(2, 2); ok(await paint() === rest, 'mouse: the highlight goes with the cursor');
await page.hover('#btnRestart');
// a pause opened again shows its menu
await page.keyboard.press('Enter'); await page.waitForTimeout(80); s = await look(); ok(s.ask && s.yes === 'Restart' && s.focus === 'no', 'keyboard after mouse: Enter presses the hovered button, not the focused one', JSON.stringify(s));
await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); s = await look();
ok(!s.pause && !s.paused && s.same, 'a second Esc resumes the run', JSON.stringify(s));
await pause(); s = await look(); ok(s.menu && !s.ask && s.focus === 'btnResume', 'the pause opened again shows no old question', JSON.stringify(s));
await page.click('#btnQuit'); await page.evaluate(() => { document.getElementById('btnResume').click(); }); await page.waitForTimeout(80); await pause(); s = await look();
ok(s.menu && !s.ask, 'resumed with a question open: the next pause shows no question', JSON.stringify(s));
// Settings: the tutorial button throws the run away too
const tut = () => page.evaluate(() => ({ ask: !!document.getElementById('tutorialAsk').offsetParent, text: document.getElementById('tutorialAskText').textContent, xmas: !!document.getElementById('xmasWarn').offsetParent, focus: document.activeElement?.dataset.ask || document.activeElement?.id, settings: !document.getElementById('sSettings').hidden, same: window.__game.run === window.__run }));
await page.click('#sPause [data-go="sSettings"]'); await page.waitForTimeout(350); await page.click('#btnTutorial'); await page.waitForTimeout(100); let u = await tut();
ok(u.ask && u.focus === 'no' && u.text === `Start the tutorial? ${LOST}` && u.same, 'settings: the tutorial asks', JSON.stringify(u)); await shot('ask-tutorial');
await page.click('[data-set="xmas"] [data-v="on"]'); u = await tut(); ok(u.xmas && !u.ask, 'settings: the Christmas warning closes the tutorial question', JSON.stringify(u));
await page.click('#btnTutorial'); u = await tut(); ok(u.ask && !u.xmas, 'settings: and the other way round', JSON.stringify(u));
await page.keyboard.press('Escape'); u = await tut(); ok(!u.ask && u.settings && u.focus === 'btnTutorial', 'settings: Esc closes the question only', JSON.stringify(u));
await page.keyboard.press('Escape'); await page.waitForTimeout(350);
// the actions: Restart by keyboard, Quit by mouse
await page.focus('#btnRestart'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.run && window.__game.run !== window.__run && window.__game.state === 'play', null, { timeout: 20000 }); await page.waitForTimeout(400); s = await look();
ok(!s.pause && !s.paused && s.n === 0, 'keyboard: Restart starts the run again', JSON.stringify(s));
await build(); await pause(); await page.click('#btnQuit'); await page.click(YES); await page.waitForTimeout(100); s = await look();
ok(s.title && s.state === 'menu', 'mouse: Quit goes to the menu', JSON.stringify(s));
// Endless and a plot: the texts are true there too; touch at phone width
await page.setViewportSize({ width: 360, height: 740 }); await start(null); await build(); await pause();
for (const [btn, text] of [['btnRestart', 'Restart this run? The tower and its score are lost.'], ['btnQuit', 'Quit to menu? The tower and its score are lost.']]) {
  await page.tap(`#${btn}`); await page.waitForTimeout(150); s = await look();
  const fit = await page.evaluate(() => { const p = document.querySelector('#sPause .panel').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#pauseAsk .rl, #pauseAsk button')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right && (e.tagName !== 'BUTTON' || r.height >= 40); }); });
  ok(s.ask && s.text === text && s.focus === 'no' && fit, `touch, 360 px, Endless: "${text}" fits`, JSON.stringify({ ...s, fit })); await shot(`phone-${btn}`);
  await page.tap(NO); await page.waitForTimeout(80); s = await look(); ok(!s.ask && s.menu && s.same, `touch: ${btn}: Cancel`, JSON.stringify(s));
}
await page.tap('#btnQuit'); await page.waitForTimeout(80); await page.tap(YES); await page.waitForTimeout(100); s = await look(); ok(s.title && s.state === 'menu', 'touch: Quit goes to the menu', JSON.stringify(s));
await page.evaluate(() => { window.__game.startPlot('kosice', 'juzna', 'easy'); window.__run = window.__game.run; }); await build(); await pause(); await page.tap('#btnRestart'); await page.waitForTimeout(80); s = await look();
ok(s.ask && s.text === `Restart this level? ${LOST}`, 'plot: the question names the level', JSON.stringify(s));
ok(!errors.length, 'no page errors', errors.slice(0, 5).join(' | '));
await browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);
