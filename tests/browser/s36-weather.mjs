// S0036: every weather kind as the player sees it: from the game camera and from the free camera at street level, by day and by night, in a gust or a lull.
// node tests/browser/s36-weather.mjs [--app URL] [--quality high|low] [--plots 0,4] [--kinds clear,rain] [--hours 14,22] [--cams game,free] [--gust 1|0]
//                                    [--frames 1] [--step 300] [--floors 6] [--xmas 0|1] [--perf] [--out dir] [--tag name] [--flash]
//   --perf: frame times and draw calls of each kind; --flash: storm shots wait for a drawn lightning; prints the state of the weather with every shot.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; }, has = (k) => args.includes(`--${k}`);
const app = opt('app', 'http://localhost:8076'), quality = opt('quality', 'high'), tag = opt('tag', 'run'), out = opt('out', 'tests/browser/out/s36'), xmas = opt('xmas', '0');
const plots = opt('plots', '0').split(',').map(Number), kinds = opt('kinds', 'clear,partly,overcast,fog,drizzle,rain,snow,storm,heatHaze,sandstorm,typhoon').split(',');
const hours = opt('hours', '14').split(',').map(Number), cams = opt('cams', 'game').split(','), frames = Number(opt('frames', 1)), step = Number(opt('step', 300)), gust = opt('gust', '1');
const FREE = { 0: [-30, 3, -30, 2.356, 0.16], 4: [24, 3, 40, -0.5, 0.08] };        // x, y, z, yaw, pitch: at street level, the tower in the picture
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/fonts|ERR_|net::|GPU stall/.test(m.text())) errors.push(m.text().slice(0, 600)); });
await page.addInitScript((q) => {
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'normal', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'epilogue', 'finale'] }));
}, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 180000 });
for (const p of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), p);
  await page.evaluate(async ([n, floors]) => {
    const id = (await import('/js/levels.js')).cityById('kosice').district.plots[n].id, g = window.__game;
    g.startCustom({ location: id, weather: 'clear', target: null }); document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; });
    for (let i = 0; i < 120 * 200 && g.tower.n < floors && g.state === 'play'; i++) { const b = g.block, T = g.tower; if (b?.state === 'hang') { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < 0.12 && Math.abs(b.z - top.z) < 0.12) g.drop(); } g.step(1 / 120); }
  }, [p, Number(opt('floors', 6))]);
  await page.waitForTimeout(2500);
  for (const cam of cams) for (const hour of hours) for (const kind of kinds) {
    // the run's own weather, so its wind blows too; shown at once
    await page.evaluate(async ([kind, hour, gust]) => {
      const g = window.__game, { gustAt } = await import('/js/physics.js'), r = g.run;
      r.level.weather = [{ fromFloor: 0, kind }]; r.level.dayArc = { start: hour, end: hour };
      let t = r.t + 1; while (gust === '1' ? gustAt(t) < 0.78 : gustAt(t) > -0.6) t += 0.05; r.t = t - (gust === '1' ? 3.2 : 2.3);
      window.__weather.set(kind);
    }, [kind, hour, gust]);
    await page.waitForTimeout(1500);
    if (cam === 'free') await page.evaluate(([x, y, z, yaw, pitch]) => { window.__freecam.enter(window.__game, window.__debug.camera, window.__scene); window.__freecam.place(x, y, z, yaw, pitch); }, opt('cam', '') ? opt('cam', '').split(',').map(Number) : FREE[p] ?? FREE[0]);
    await page.waitForTimeout(1700);
    if (has('flash')) await page.waitForFunction(() => window.__wxSky?.flash > 0.5 || window.__game.flashV > 0.5, null, { timeout: 20000, polling: 'raf' }).catch(() => console.log('no flash'));
    const base = `${tag}-${quality}${xmas === '1' ? '-xmas' : ''}-p${p}-${cam}-${hour}-${kind}`;
    for (let i = 0; i < frames; i++) {
      const f = join(out, `${base}${frames > 1 ? `-${String(i).padStart(2, '0')}` : ''}.png`); await page.screenshot({ path: f });
      console.log(f, JSON.stringify(await page.evaluate(() => ({ calls: window.__debug.info().calls, wind: +(window.__game.wind?.speed ?? 0).toFixed(1), kind: window.__weather.look.kind, shows: window.__game.run.wx.kind }))));
      if (i < frames - 1) await page.waitForTimeout(step);
    }
    if (has('perf')) {
      const r = await page.evaluate(() => new Promise((done) => { const d = [], c = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; c.push(window.__debug.info().calls); if (d.length < 300) requestAnimationFrame(tick); else done({ d, c }); }; requestAnimationFrame(tick); }));
      const q = r.d.slice(10).sort((a, b) => a - b), at = (v) => q[Math.floor(v * (q.length - 1))].toFixed(1);
      console.log(`PERF ${base}: p50 ${at(0.5)} ms · p90 ${at(0.9)} ms · draw calls max ${Math.max(...r.c)}`);
    }
    if (cam === 'free') { await page.evaluate(() => window.__freecam.exit()); await page.waitForFunction(() => !window.__freecam.active, null, { timeout: 15000 }); }
  }
}
console.log(errors.length ? 'ERRORS ' + [...new Set(errors)].slice(0, 6).join('\n') : 'no page errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
