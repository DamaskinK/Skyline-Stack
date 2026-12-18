// S0013 03: the Christmas theme is decided before a level starts and is the same on every plot of the run. Runs every path in the browser:
// on at start, off at start, switched in the menu both ways, switched during a run both ways (warning, then the same level restarts), then plot changes.
// (Music files are not counted: they stream in behind the level by design, are not part of the scene and cannot make a frame jump.)
// Per plot: the theme is there from the first frame the level is shown (garlands built, winter trees ready), and after that no asset request and no long frame.
// Usage: node tests/browser/s13-03-christmas.mjs [--app URL] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8072'), quality = opt('quality', 'high');
const out = opt('out', 'work/tasks/S0013-demo-fixes/shots/03');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
let page, ctx;
const errors = [], fails = [];
let watching = false; const late = [];
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
const shot = async (name, wait = 200) => { await page.waitForTimeout(wait); await page.screenshot({ path: join(out, `${quality}-${name}.png`) }); };
const seed = ([q, xmas, full]) => { const k = 'skyline_settings_v2'; if (!sessionStorage.getItem('s13')) { sessionStorage.setItem('s13', '1'); const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, difficulty: 'easy', xmas })); if (full) { const done = (h) => ({ stars: 3, bestHeight: h, residents: h * 10, counted: true }); localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: { terasa: done(12), juzna: done(14), kulturpark: done(16), 'hlavna-south': done(20) } } } })); } else localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_story_v1'); localStorage.removeItem('skyline_tutorial_v1'); } };
const boot = async (xmas, full = true) => {
  await ctx?.close(); ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); page = await ctx.newPage();   // a fresh browser profile per path
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (watching && /\.(glb|json|hdr|png|jpg|bin|webp|ktx2)(\?|$)/.test(r.url())) late.push(r.url().split('/').pop()); });
  await page.addInitScript(seed, [quality, xmas, full]);
  await page.goto(app, { waitUntil: 'load' });
  await booted();
  await recorder();
};
const booted = async () => {
  await page.waitForFunction(() => window.__game && window.__debug && window.__weather && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
  await page.waitForTimeout(600);
};
const recorder = async () => {
  await page.evaluate(() => {   // frame recorder: the longest frame while `window.__watch` is on
    window.__rec = { max: 0, n: 0, last: 0 };
    const tick = (t) => { if (window.__watch) { const d = window.__rec.last ? t - window.__rec.last : 0; window.__rec.max = Math.max(window.__rec.max, d); window.__rec.n++; } window.__rec.last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
};
// what the level on screen shows of the theme
const look = () => page.evaluate(() => {
  const i = window.__debug.christmas(); let winter = 0, greens = 0, garland = 0;
  window.__debug.scene.traverse((o) => { if (o.userData?.xmas) garland++; if (o.userData?.tree && o.isInstancedMesh) { if (o.userData.placed) greens++; else winter++; } });
  return { on: window.__debug.christmasOn(), built: i.built, spans: i.garlands?.spans.length ?? 0, market: !!i.market?.stalls?.length, garland, winter, greens, setting: JSON.parse(localStorage.getItem('skyline_settings_v2')).xmas, plot: window.__game.plotId };
});
const quitToMenu = async () => {
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('sPause').hidden, null, { timeout: 5000 });
  await page.click('#btnQuit'); await page.waitForFunction(() => window.__game.state === 'menu', null, { timeout: 15000 });
  await page.waitForTimeout(800);
};
const openMap = () => page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }).then(() => page.waitForTimeout(500));
// a plot from the map: through the loader and the flight (skipped with Enter); returns when the game plays
const play = async (plotId) => {
  watching = false; late.length = 0;
  await page.evaluate((id) => document.querySelector(`[data-play="${id}"]`).click(), plotId);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
  await afterShown();
};
// the level is shown: watch frames and requests for a few seconds, in clear weather and then in snow
const afterShown = async () => {
  watching = true; late.length = 0; await page.evaluate(() => { window.__rec.max = 0; window.__rec.n = 0; window.__watch = true; });
  const first = await look();
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__weather.set('snow')); await page.waitForTimeout(2500);
  await page.evaluate(() => window.__weather.set(null));
  const rec = await page.evaluate(() => { window.__watch = false; return { ...window.__rec }; }); watching = false;
  return Object.assign(first, { maxFrame: Math.round(rec.max), frames: rec.n, late: [...late] });
};
const expect = (label, st, want) => {
  ok(`${label}: theme is ${want ? 'on' : 'off'} in the scene`, st.on === want && st.built === want && (st.spans > 0) === want, JSON.stringify({ on: st.on, built: st.built, spans: st.spans, market: st.market, garland: st.garland }));
  ok(`${label}: winter trees ready before snow (${st.winter} winter, ${st.greens} green meshes)`, st.winter > 0 && st.winter >= st.greens - 1);
  ok(`${label}: no request after the level is shown`, st.late.length === 0, st.late.join(','));
  ok(`${label}: no frame over 50 ms after the level is shown (max ${st.maxFrame} ms over ${st.frames} frames)`, st.maxFrame <= 50);
};
const results = {};
const only = opt('only', '');
const run = async (name, fn) => { if (only && only !== name) return; console.log(`\n== ${name}`); try { await fn(); } catch (e) { ok(`${name} ran`, false, e.message.split('\n')[0]); await shot(`${name.replace(/\W+/g, '-')}-error`); } };
const nextVia = async () => { // plot change through the map after a quit
  await quitToMenu(); await openMap();
};

// 1. On at start, then two plot changes
await run('on-at-start', async () => {
  await boot('on'); await openMap();
  await play('terasa'); let st = await look(); await shot('on-terasa'); expect('on, plot 1 (terasa)', await afterShown(), true);
  await nextVia(); await play('juzna'); await shot('on-juzna'); expect('on, plot 2 (juzna)', await afterShown(), true);
  await nextVia(); await play('cathedral'); await shot('on-cathedral'); st = await afterShown(); expect('on, plot 3 (cathedral)', st, true); ok('on, cathedral: market built', st.market);
});
// 2. Off at start, then two plot changes
await run('off-at-start', async () => {
  await boot('off'); await openMap();
  await play('terasa'); await shot('off-terasa'); expect('off, plot 1 (terasa)', await afterShown(), false);
  await nextVia(); await play('juzna'); expect('off, plot 2 (juzna)', await afterShown(), false);
  await nextVia(); await play('cathedral'); await shot('off-cathedral'); expect('off, plot 3 (cathedral)', await afterShown(), false);
});
// 3. Switched in the menu: off -> on and on -> off, applies to the next level
const setInMenu = async (v) => {
  await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click()); await page.waitForTimeout(300);
  await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }), page.evaluate((v) => document.querySelector(`[data-set="xmas"] [data-v="${v}"]`).click(), v)]);
  await booted(); await recorder();
  const warn = await page.evaluate(() => !document.getElementById('xmasWarn').hidden);
  ok(`menu: switching to ${v} shows no warning, the page reloaded with the setting`, !warn && (await look()).setting === v);
  await shot(`menu-${v}-after-reload`, 400);
};
await run('menu-off-to-on', async () => {
  await boot('off'); await setInMenu('on'); await openMap();
  await play('terasa'); await shot('menu-on-terasa'); expect('menu off->on, plot 1', await afterShown(), true);
  await nextVia(); await play('juzna'); expect('menu off->on, plot 2', await afterShown(), true);
  await nextVia(); await play('cathedral'); expect('menu off->on, plot 3', await afterShown(), true);
});
await run('menu-on-to-off', async () => {
  await boot('on'); await setInMenu('off'); await openMap();
  await play('terasa'); expect('menu on->off, plot 1', await afterShown(), false);
  await nextVia(); await play('juzna'); expect('menu on->off, plot 2', await afterShown(), false);
  await nextVia(); await play('cathedral'); expect('menu on->off, plot 3', await afterShown(), false);
});
// 4. Switched during a run: warning, Cancel keeps everything, Restart reloads the same level through the loader
const duringRun = async (from, to) => {
  await boot(from); await openMap(); await play('juzna');
  const before = await look(); const plotBefore = before.plot;
  ok(`run ${from}->${to}: starts ${from === 'on'}`, before.on === (from === 'on') && before.built === (from === 'on'));
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('sPause').hidden, null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector('#sPause [data-go="sSettings"]').click()); await page.waitForTimeout(300);
  await page.evaluate((v) => document.querySelector(`[data-set="xmas"] [data-v="${v}"]`).click(), to);
  const w1 = await page.evaluate(() => ({ shown: !document.getElementById('xmasWarn').hidden, text: document.querySelector('#xmasWarn .rl').textContent, setting: JSON.parse(localStorage.getItem('skyline_settings_v2')).xmas, focus: document.activeElement?.id }));
  ok(`run ${from}->${to}: warning shows, setting not changed yet, focus on Restart`, w1.shown && w1.setting === from && w1.focus === 'xmasRestart', JSON.stringify(w1));
  ok(`run ${from}->${to}: warning text`, /Restart this level to apply\? Progress of this run is lost\./.test(w1.text));
  await shot(`run-${from}-${to}-warning`);
  // Cancel by keyboard: the level and the setting stay
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const c = await page.evaluate(() => ({ shown: !document.getElementById('xmasWarn').hidden, setting: JSON.parse(localStorage.getItem('skyline_settings_v2')).xmas, state: window.__game.state }));
  const after = await look();
  ok(`run ${from}->${to}: Cancel (keyboard) keeps setting, level and theme`, !c.shown && c.setting === from && c.state === 'play' && after.on === before.on && after.built === before.built, JSON.stringify(c));
  // again, then Restart by a tap on the button
  await page.evaluate((v) => document.querySelector(`[data-set="xmas"] [data-v="${v}"]`).click(), to);
  watching = false; late.length = 0;
  await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }), page.evaluate(() => document.getElementById('xmasRestart').click())]);   // saves, remembers the plot, reloads
  await page.waitForFunction(() => window.__game?.intro, null, { timeout: 120000 });   // the same plot starts by itself after the boot
  await recorder(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
  const st = await afterShown();
  expect(`run ${from}->${to}: after restart`, st, to === 'on');
  ok(`run ${from}->${to}: the same level (${plotBefore})`, st.plot === plotBefore && st.setting === to, `${st.plot} ${st.setting}`);
  await shot(`run-${from}-${to}-restarted`);
  await nextVia(); await play('terasa'); expect(`run ${from}->${to}: plot change 1`, await afterShown(), to === 'on');
  await nextVia(); await play('cathedral'); expect(`run ${from}->${to}: plot change 2`, await afterShown(), to === 'on');
};
await run('run-on-to-off', () => duringRun('on', 'off'));
await run('run-off-to-on', () => duringRun('off', 'on'));
// 5. The "Next plot" button after a won plot keeps the theme
await run('next-button', async () => {
  await boot('on', false); await openMap();
  await page.evaluate(async () => { const m = await import('/js/levels.js'); for (const p of m.cityById('kosice').district.plots) p.target = 2; });
  await page.evaluate(() => { window.__bot = setInterval(() => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play') return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) g.drop(); }, 8); });
  await play('terasa'); expect('next button, plot 1', await afterShown(), true);
  await page.waitForFunction(() => !document.getElementById('sPlot').hidden, null, { timeout: 120000 });
  await page.evaluate(() => clearInterval(window.__bot));
  await page.click('#btnPlotNext'); watching = false;
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
  const st = await afterShown(); expect(`next button, plot 2 (${st.plot})`, st, true);
});
console.log(`\npage errors: ${errors.length}`); errors.slice(0, 5).forEach((e) => console.log('  ' + e));
ok('no page errors', errors.length === 0);
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASS'); process.exit(fails.length ? 1 : 0);
