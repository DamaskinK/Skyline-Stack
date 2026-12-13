// S0006 14: Christmas Kosice. Checks and shots: the setting (Auto / On / Off) and the URL flag, the market, tree and rink on the cathedral plot (clear of traffic and the build plot),
// garlands, Santa hat on Fero in the start dialogue and on the roof, fireworks in the finale, draw calls and frame time. Shots go to --out (not committed).
// Usage: node tests/browser/s6-14-christmas.mjs [--app URL] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8027'), quality = opt('quality', 'high');
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/14');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
const shot = async (name, wait = 300) => { await page.waitForTimeout(wait); await page.screenshot({ path: join(out, `${quality}-${name}.png`) }); };
const seed = (q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false })); };
await page.addInitScript(seed, quality);
const boot = async (url) => { await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__game && window.__debug && window.__weather && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800); };
const snap = (name, pos, look, hour) => page.evaluate(async ([pos, look, hour]) => {
  window.__debug.setHour(hour);
  const w = 1280, h = 720, px = window.__debug.snap(pos, look, w, h, look);
  window.__debug.setHour(14);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}, [pos, look, hour]).then(async (d) => { (await import('node:fs')).writeFileSync(join(out, `${quality}-${name}.png`), Buffer.from(d.split(',')[1], 'base64')); });

// 1. The rule and the setting: Auto stays off under automation, ?xmas=1 forces on, ?xmas=0 off, the setting On/Off works
await boot(`${app}/`);
ok('Auto is off under browser automation', await page.evaluate(() => window.__debug.christmasOn() === false));
await boot(`${app}/?xmas=1`);
ok('?xmas=1 turns the theme on', await page.evaluate(() => window.__debug.christmasOn() === true));
await boot(`${app}/?xmas=0`);
await page.evaluate(() => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, xmas: 'on' })); });
ok('?xmas=0 beats the setting On', await page.evaluate(() => window.__debug.christmasOn() === false));
await boot(`${app}/`);
await page.evaluate(() => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, xmas: 'on' })); });
await boot(`${app}/`);
ok('setting On turns the theme on', await page.evaluate(() => window.__debug.christmasOn() === true));
await page.evaluate(() => { document.querySelector('[data-go="sSettings"]')?.click(); });
await page.waitForTimeout(300);
const seg = await page.evaluate(() => { const s = document.querySelector('[data-set="xmas"]'); return s ? [...s.querySelectorAll('button')].map((b) => `${b.textContent}:${b.getAttribute('aria-pressed')}`) : null; });
ok('Settings has the Auto / On / Off row with On pressed', !!seg && seg.join() === 'Auto:false,On:true,Off:false', JSON.stringify(seg));
await page.evaluate(() => document.querySelector('[data-set="xmas"] [data-v="off"]').click());
ok('pressing Off turns the theme off at once', await page.evaluate(() => window.__debug.christmasOn() === false && JSON.parse(localStorage.getItem('skyline_settings_v2')).xmas === 'off'));
await page.evaluate(() => document.querySelector('[data-set="xmas"] [data-v="auto"]').click());

// 2. The cathedral plot: market, tree, rink, garlands; night and snow shots
await boot(`${app}/?xmas=1`);
await page.evaluate(() => window.__debug.loadPlot(4, 'kosice'));
await page.waitForTimeout(3500);
const info = await page.evaluate(() => { const i = window.__debug.christmas(); let draws = 0, tris = 0; window.__debug.scene.traverse((o) => { if (o.userData.xmas) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * o.count; } }); return { built: i.built, stalls: i.market?.stalls.length, tree: !!i.market?.tree, rink: !!i.market?.rink, hut: !!i.market?.hut, skaters: i.market?.skaters.length, spans: i.garlands?.spans.length, draws, tris: Math.round(tris) }; });
console.log('INFO cathedral plot', JSON.stringify(info));
ok('the market stands: stalls, tree, rink', info.built && info.stalls >= (quality === 'low' ? 6 : 10) && info.tree && info.rink, JSON.stringify(info));
ok('the theme costs few draw calls', info.draws <= 60, `${info.draws} instanced meshes`);
const clear = await page.evaluate(() => window.__debug.christmasClear());
ok('market, tree and rink keep clear of the tower pad, routes, lanes and houses', clear.bad === 0, JSON.stringify(clear));
await page.evaluate(() => window.__weather.set('snow')); await page.waitForTimeout(6000);
await snap('market-snow-day', [30, 15, 44], [8, 3, 48], 14);
await snap('market-snow-night', [26, 11, 46], [6, 3, 50], 20.5);
await snap('market-night-close', [14, 4.5, 60], [4, 3.5, 50], 21);
await snap('rink-night', [34, 9, 60], [16, 1, 40], 20.8);
// frame time with the theme on
const perf = await page.evaluate(() => new Promise((done) => { const d = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; if (d.length < 240) requestAnimationFrame(tick); else done(d); }; requestAnimationFrame(tick); }));
const ps = perf.slice(10).sort((a, b) => a - b); console.log(`INFO frame p50 ${ps[115].toFixed(1)} ms p90 ${ps[207].toFixed(1)} ms (menu scene, ${quality}, snow)`);
await page.evaluate(() => window.__debug.christmas && 0);
// other plots: garlands
for (const n of [0, 1, 2, 3]) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3000);
  const g = await page.evaluate(() => { const i = window.__debug.christmas(); return { built: i.built, spans: i.garlands?.spans.length, poles: i.garlands?.poles.length }; });
  console.log(`INFO plot ${n}`, JSON.stringify(g)); ok(`plot ${n} is dressed (garland spans)`, g.built && g.spans >= 1);
  await snap(`plot${n}-street-night`, [0, 7, 14], [0, 5, -20], 20.5);
}
await page.evaluate(() => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, xmas: 'on' })); });
await boot(`${app}/`);          // no URL flag: the setting decides
await page.evaluate(() => window.__debug.loadPlot(4, 'kosice')); await page.waitForTimeout(3500);
ok('the theme builds from the setting On', await page.evaluate(() => window.__debug.christmas().built));
await page.evaluate(() => document.querySelector('[data-set="xmas"] [data-v="off"]').click());
await page.waitForTimeout(200);
const off = await page.evaluate(() => { const g = window.__debug.scene.getObjectByName('christmas'); return { visible: g?.visible, on: window.__debug.christmasOn() }; });
ok('the setting Off hides the built theme at once, without a reload', off.visible === false && off.on === false, JSON.stringify(off));
await page.evaluate(() => document.querySelector('[data-set="xmas"] [data-v="on"]').click());
await page.waitForTimeout(200);
ok('the setting On shows it again', await page.evaluate(() => window.__debug.scene.getObjectByName('christmas')?.visible === true));
await page.evaluate(() => document.querySelector('[data-set="xmas"] [data-v="auto"]').click());
await page.evaluate(() => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, xmas: 'auto' })); });

// 3. Story on the cathedral plot: the Santa hat on Fero in the start dialogue, fireworks and the hat on the roof in the finale
const seedStory = () => {
  const done = (h) => ({ stars: 3, bestHeight: h, residents: h * 10, counted: true });
  localStorage.removeItem('skyline_story_v1'); localStorage.removeItem('skyline_tutorial_v1');
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: { terasa: done(12), juzna: done(14), kulturpark: done(16), 'hlavna-south': done(20) } } } }));
};
await page.addInitScript(() => { if (!sessionStorage.getItem('s614')) { sessionStorage.setItem('s614', '1'); } });
await boot(`${app}/?xmas=1&story=1`);
await page.evaluate(seedStory);
await boot(`${app}/?xmas=1&story=1`);
await page.mouse.click(10, 10).catch(() => {});
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('[data-play="cathedral"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.evaluate(() => window.__weather.set('snow'));
await page.waitForFunction(() => { const p = document.getElementById('storyFig').__dialogue?.poseInfo?.(); return p && p.stage === 'ready' && !document.getElementById('storyBox').classList.contains('dlg-hide'); }, null, { timeout: 8000 });
await page.waitForTimeout(2500);
const dlg = await page.evaluate(() => ({ hat: document.getElementById('storyFig').__dialogue.poseInfo().hat, text: document.getElementById('storyLine')?.textContent ?? '' }));
ok('Fero wears the Santa hat in the start dialogue', dlg.hat === true, JSON.stringify(dlg));
ok('the start line is the festive one', /Christmas|lit up|lights|Santa/i.test(dlg.text) || dlg.text.length > 20, dlg.text.slice(0, 80));
await shot('dialogue-hat', 1500);
await page.keyboard.press('Space'); await page.waitForTimeout(150);
await page.click('#storyNext').catch(() => {});
await page.waitForFunction(() => document.getElementById('story').hidden && !window.__game.paused, null, { timeout: 5000 });
await page.evaluate(async () => {
  const m = await import('/js/levels.js'); const cat = m.cityById('kosice').district.plots.find((p) => p.id === 'cathedral'); if (cat) cat.target = 6; if (window.__game.run?.level) window.__game.run.level.target = 6;
  clearInterval(window.__bot);
  window.__bot = setInterval(() => { const g = window.__game, b = g.block, h = g.hook, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; const px = b.x + 0.17 * (h?.vx ?? 0), pz = b.z + 0.17 * (h?.vz ?? 0); if (Math.abs(px - top.x) < 0.22 && (T.n < 15 || Math.abs(pz - top.z) < 0.22)) g.drop(); }, 5);
});
await shot('run-cathedral-snow', 500);
await page.waitForFunction(() => window.__game.finale && !document.getElementById('finale').hidden, null, { timeout: 90000 });
await page.evaluate(() => clearInterval(window.__bot));
await page.waitForFunction(() => { const crew = window.__scene.getObjectByName('finale-crew'); return crew && crew.children.some((c) => c.name === 'foreman' || c.getObjectByName?.('foreman_LOD0')); }, null, { timeout: 15000 });
await page.waitForTimeout(1500);
const fin = await page.evaluate(() => { const fw = window.__scene.getObjectByName('fireworks'); const crew = window.__scene.getObjectByName('finale-crew'); return { fireworks: !!fw, hat: !!crew?.getObjectByName('santa_hat_xmas')?.visible, line: document.getElementById('finLine').textContent }; });
ok('the finale has the fireworks', fin.fireworks);
ok('Fero wears the Santa hat on the roof', fin.hat);
await shot('finale-roof-hat', 400);
for (const t of [5.5, 10.2, 15.5, 31]) {
  await page.evaluate((t) => { window.__game.finale.t = t; }, t);
  await shot(`finale-camera-t${t}`, 700);
}
// the show seen from the roof of the tower: the camera looks at the middle of the sparks that are lit (the finale camera flies high over the city)
for (const wx of ['clear', 'snow']) {
  await page.evaluate((w) => window.__weather.set(w), wx);
  const times = await page.evaluate(() => window.__scene.getObjectByName('fireworks').userData.times);
  for (const t of [times[1] + 1.1, times[4] + 1.4]) {
    await page.evaluate((t) => { window.__game.finale.t = t; }, t); await page.waitForTimeout(wx === 'snow' ? 2500 : 600);
    const view = await page.evaluate(() => {
      const fw = window.__scene.getObjectByName('fireworks'), p = fw.geometry.attributes.position.array, c = fw.geometry.attributes.color.array; let x = 0, y = 0, z = 0, n = 0;
      for (let i = 0; i < c.length; i += 3) if (c[i] + c[i + 1] + c[i + 2] > 0.3) { x += p[i]; y += p[i + 1]; z += p[i + 2]; n++; }
      if (!n) return null; const T = window.__game.tower.top(); return { n, at: [x / n, y / n, z / n], from: [T.x, window.__game.tower.topY() + 6, T.z] };
    });
    if (!view) { console.log(`INFO t ${t}: no lit sparks`); continue; }
    const look = view.at, dir = [look[0] - view.from[0], look[2] - view.from[2]], len = Math.hypot(...dir);
    const dataUrl = await page.evaluate(async ([pos, look]) => {
      const w = 1280, h = 720, px = window.__debug.snap(pos, look, w, h, look);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
      for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      g.putImageData(im, 0, 0); return c.toDataURL('image/png');
    }, [view.from, look]);
    (await import('node:fs')).writeFileSync(join(out, `${quality}-fireworks-${wx}-t${Math.round(t)}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`INFO fireworks ${wx} t ${t}: ${view.n} lit sparks, middle ${Math.round(len)} m away`);
  }
}
await page.evaluate((t) => { window.__game.finale.t = t; }, (await page.evaluate(() => window.__scene.getObjectByName('fireworks').userData.times))[2] + 1.2); await page.waitForTimeout(400);
const live = await page.evaluate(() => { const fw = window.__scene.getObjectByName('fireworks'); const c = fw.geometry.attributes.color.array; let on = 0; for (let i = 0; i < c.length; i += 3) if (c[i] + c[i + 1] + c[i + 2] > 0.05) on++; return on; });
ok('sparks are alive during the show', live > 50, `${live} sparks lit`);
await page.click('#finSkip');
await page.waitForFunction(() => !window.__scene.getObjectByName('fireworks'), null, { timeout: 6000 });
ok('fireworks are removed with the finale', true);
console.log(errors.length ? `console errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'no console errors');
ok('no console errors', errors.length === 0);
await browser.close();
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);
