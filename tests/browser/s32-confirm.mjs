// S0032 01: nothing is lost without a question. An unsaved Endless score (Menu, Play again), closing or reloading the tab during a run,
// "Story of the crew: Replay" and a graphics preset over Custom values. Keyboard, mouse and touch at phone width.
// Usage: node tests/browser/s32-confirm.mjs [--app URL] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8070'), quality = opt('quality', 'high'), out = opt('out', 'work/tasks/S0032-last-gaps/shots');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], errors = [], ok = (c, m, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c ? '' : ' ' + info}`); if (!c) fails.push(m); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await ctx.newPage(), t0 = Date.now();
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.addInitScript((q) => { if (!localStorage.getItem('skyline_settings_v2')) localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 })); }, quality);
const boot = () => page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.goto(`${app}/?tutorial=0&story=0&xmas=0`, { waitUntil: 'load' }); await boot();
const shot = (n) => page.screenshot({ path: join(out, `${quality}-${n}.jpg`), type: 'jpeg', quality: 85 });
const look = (row) => page.evaluate((id) => { const r = document.getElementById(id), p = r.closest('.panel').getBoundingClientRect();
  return { ask: !!r.offsetParent, text: r.querySelector('.rl').textContent, yes: r.querySelector('[data-ask="yes"]').textContent, focus: document.activeElement?.dataset.ask || document.activeElement?.id || document.activeElement?.dataset.v,
    fit: document.documentElement.scrollWidth <= innerWidth && [...r.querySelectorAll('.rl, button')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= p.left && b.right <= p.right; }) }; }, row);
const guarded = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const build = () => page.evaluate(() => new Promise((done) => { const f = () => { const g = window.__game, b = g.block, T = g.tower; if (g.run.landings) { done(); return; } if (b?.state === 'hang' && Math.abs(b.x - T.bx) < 0.5 && Math.abs(b.z - T.bz) < 0.5) g.drop(); requestAnimationFrame(f); }; f(); }));
const lose = () => page.evaluate(() => window.__game.run.end());   // the run ends by its own rule, as after the last life
const endless = async () => { await page.evaluate(() => window.__game.startCustom({ location: 'juzna', weather: 'clear', target: null })); await page.waitForTimeout(200); };
const result = async () => { await endless(); await build(); await lose(); await page.waitForSelector('#sOver:not([hidden])', { timeout: 30000 }); await page.waitForTimeout(400); };
const title = () => page.evaluate(() => !document.getElementById('sTitle').hidden);

// closing or reloading the tab
ok(!(await guarded()), 'menu: the tab closes without a question');
await endless(); ok(!(await guarded()), 'a run without a floor: no question');
await build(); ok(await guarded(), 'a run with a floor: the browser asks');
await page.keyboard.press('KeyP'); ok(await guarded(), 'paused run: the browser asks');
await page.tap('#btnResume'); await page.tap('#btnPause');
let asked = ''; page.once('dialog', (d) => { asked = d.type(); void d.dismiss(); });
await page.evaluate(() => { setTimeout(() => location.reload(), 0); }); await page.waitForTimeout(800);
ok(asked === 'beforeunload' && await page.evaluate(() => !!window.__game.run?.landings), 'a real reload is stopped by the browser question, the run stays', asked);
await page.tap('#btnResume');

// an unsaved score
await lose(); await page.waitForSelector('#sOver:not([hidden])', { timeout: 30000 }); await page.waitForTimeout(400);
ok(!(await guarded()), 'result screen: closing the tab asks nothing (the run is over)');
let s;
for (const [btn, text, yes, name] of [['btnMenu', 'Back to the menu? Your score is not saved.', 'Leave', 'menu'], ['btnAgain', 'Play again? Your score is not saved.', 'Play again', 'again']]) {
  await page.tap(`#${btn}`); await page.waitForTimeout(150); s = await look('overAsk');
  ok(s.ask && s.text === text && s.yes === yes && s.focus === 'no' && s.fit, `touch: ${btn} asks "${text}"`, JSON.stringify(s));
  await shot(`ask-score-${name}`);
  await page.tap('#overAsk [data-ask="no"]'); await page.waitForTimeout(100); s = await look('overAsk');
  ok(!s.ask && s.focus === btn && await page.evaluate(() => !!document.getElementById('btnSave').offsetParent), `${btn}: Cancel gives the form and the buttons back`, JSON.stringify(s));
  await page.focus(`#${btn}`); await page.keyboard.press('Enter'); await page.waitForTimeout(80); s = await look('overAsk'); await page.keyboard.press('ArrowRight'); const f = (await look('overAsk')).focus;
  ok(s.ask && s.focus === 'no' && f === 'yes', `keyboard: ${btn}: Enter asks, arrows reach the answer`, `${JSON.stringify(s)} ${f}`);
  await page.keyboard.press('Escape'); s = await look('overAsk'); ok(!s.ask && s.focus === btn, `keyboard: ${btn}: Esc is Cancel`, JSON.stringify(s));
}
await page.tap('#btnSave'); await page.tap('#btnMenu'); await page.waitForTimeout(100); ok(await title(), 'a saved score: Menu leaves at once');
await result(); await page.tap('#btnMenu'); await page.tap('#overAsk [data-ask="yes"]'); await page.waitForTimeout(100); ok(await title(), 'Leave goes to the menu');
await result(); await page.tap('#btnAgain'); await page.tap('#overAsk [data-ask="yes"]');
await page.waitForFunction(() => window.__game.state === 'play' && document.getElementById('sOver').hidden, null, { timeout: 30000 }); ok(true, 'Play again starts a new run');
await page.waitForTimeout(400); await page.tap('#btnPause'); await page.tap('#btnQuit'); await page.waitForTimeout(150);

// story replay
await page.tap('#sTitle [data-go="sSettings"]'); await page.waitForTimeout(350);
await page.tap('#btnStory'); s = await look('storyAsk'); ok(!s.ask && await page.textContent('#btnStory') === 'Done', 'story: nothing seen, no question', JSON.stringify(s));
const seen = () => page.evaluate(() => JSON.parse(localStorage.getItem('skyline_story_v1')).seen.length);
await page.evaluate(() => localStorage.setItem('skyline_story_v1', JSON.stringify({ v: 1, seen: ['prologue', 'start:terasa'] })));
await page.tap('#btnStory'); await page.waitForTimeout(150); s = await look('storyAsk');
ok(s.ask && s.text === 'Replay the story? The game forgets which lines you have seen.' && s.yes === 'Replay' && s.focus === 'no' && s.fit && await seen() === 2, 'story: asks', JSON.stringify(s));
await shot('ask-story');
await page.tap('#storyAsk [data-ask="no"]'); ok(await seen() === 2 && !(await look('storyAsk')).ask, 'story: Cancel keeps the lines');
await page.tap('#btnStory'); await page.tap('#storyAsk [data-ask="yes"]'); ok(await seen() === 0, 'story: Replay forgets them');

// a preset over Custom values
const stored = () => page.evaluate(() => { const v = JSON.parse(localStorage.getItem('skyline_settings_v2')); return { custom: !!v.custom, quality: v.quality, aa: v.gfx?.aa }; });
await page.tap('[data-preset] [data-v="low"]'); ok(!(await look('graphicsAsk')).ask, 'preset over preset: no question');
await page.tap('[data-gfx="aa"] [data-v="msaa4"]'); ok((await stored()).custom, 'a detail row switches to Custom');
await page.tap('[data-preset] [data-v="high"]'); await page.waitForTimeout(150); s = await look('graphicsAsk');
ok(s.ask && s.text === 'Switch to High? Your Custom graphics values are lost.' && s.yes === 'Switch' && s.focus === 'no' && s.fit, 'preset over Custom values: asks', JSON.stringify(s));
await shot('ask-preset');
await page.keyboard.press('Escape'); let v = await stored(); ok(v.custom && v.aa === 'msaa4' && !(await look('graphicsAsk')).ask, 'preset: Esc keeps the Custom values', JSON.stringify(v));
await page.tap('[data-preset] [data-v="medium"]'); await page.tap('#graphicsAsk [data-ask="yes"]'); v = await stored(); ok(!v.custom && v.quality === 'medium', 'preset: Switch applies it', JSON.stringify(v));
await page.tap('[data-preset] [data-v="custom"]'); await page.tap('[data-preset] [data-v="high"]'); v = await stored(); ok(!v.custom && v.quality === 'high' && !(await look('graphicsAsk')).ask, 'Custom equal to a preset: no question', JSON.stringify(v));

// the reload for the Christmas setting never asks the browser question
await page.keyboard.press('Escape'); await page.waitForTimeout(350);
await page.evaluate(() => { window.__game.startPlot('kosice', 'juzna', 'easy'); }); await build(); await page.tap('#btnPause'); await page.tap('#sPause [data-go="sSettings"]'); await page.waitForTimeout(350);
let dialogs = 0; page.on('dialog', (d) => { dialogs++; void d.accept(); });
await page.evaluate(() => { window.__old = true; }); await page.tap('[data-set="xmas"] [data-v="on"]'); await page.tap('#xmasRestart');
await page.waitForFunction(() => !window.__old && window.__game, null, { timeout: 120000 });
ok(dialogs === 0, 'Christmas restart reloads without the browser question', String(dialogs));
ok(!errors.length, 'no page errors', errors.slice(0, 5).join(' | '));
await browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);
