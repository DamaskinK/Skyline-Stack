// S0022: the snow of every weather and the blizzard, as shots and bursts of frames (a still picture says little about a storm).
// node tests/browser/s22-blizzard.mjs --shots "plot:kind:hour[:mode[:frames]],..." [--app URL] [--quality high|low] [--xmas 0|1] [--floors 6] [--step 350] [--tag run] [--out dir] [--perf 1] [--viewport 1280x720] [--reduced 1]
//   mode: play (default) | menu | flight | finale | free (street level, free camera); frames: pictures in the burst (default 1), `--step` ms apart
import { chromium } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8060'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run'), floors = Number(opt('floors', 6)), step = Number(opt('step', 350));
const out = opt('out', 'work/tasks/S0022-blizzard/shots'), perf = opt('perf', '0') === '1', [vw, vh] = opt('viewport', '1280x720').split('x').map(Number);
const shots = opt('shots', '0:snow:14').split(',').map((s) => { const [plot, kind, hour, mode = 'play', frames = '1'] = s.split(':'); return { plot: +plot, kind, hour: +hour, mode, frames: +frames }; });
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: vw, height: vh }, reducedMotion: opt('reduced', '0') === '1' ? 'reduce' : 'no-preference' }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/fonts|ERR_|net::|GPU stall/.test(m.text())) errors.push(m.text().slice(0, 400)); });
await page.addInitScript((q) => {
  const plots = {}; for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
  localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'normal', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'epilogue', 'finale'] }));
}, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
const save = async (name) => { const png = join(out, `${name}.png`), jpg = join(out, `${name}.jpg`); await page.screenshot({ path: png }); execFileSync('sips', ['-Z', '1200', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', png, '--out', jpg], { stdio: 'ignore' }); rmSync(png); return jpg; };
const state = () => page.evaluate(() => ({ calls: window.__debug.info().calls, wind: +(window.__game.wind?.speed ?? 0).toFixed(1), storm: window.__storm ? { gust: +window.__storm.gust.toFixed(2), build: +window.__storm.build.toFixed(2) } : null }));
let cur = '';
for (const s of shots) {
  const key = `${s.plot}/${s.mode}/${s.hour}`;
  if (key !== cur) {
    cur = key;
    const id = await page.evaluate(async (n) => (await import('/js/levels.js')).cityById('kosice').district.plots[n].id, s.plot);
    if (s.mode === 'play' || s.mode === 'free') {
      await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), s.plot);
      await page.evaluate(([id, h, floors, kind]) => {
        const g = window.__game; g.startCustom({ location: id, weather: kind, target: null }); /* the run's own weather, so its wind blows too */ document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; });
        if (h > 0) g.run.level.dayArc = { start: h, end: h };
        for (let i = 0; i < 120 * 200 && g.tower.n < floors && g.state === 'play'; i++) { const b = g.block, T = g.tower; if (b?.state === 'hang') { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < 0.12 && Math.abs(b.z - top.z) < 0.12) g.drop(); } g.step(1 / 120); }
      }, [id, s.hour, floors, s.kind]);
      await page.evaluate((m) => { window.__game.camMode = m; }, Number(opt('cammode', 0)));
      await page.waitForTimeout(2500);
      if (s.mode === 'free') await page.evaluate(([x, y, z, yaw, pitch]) => { window.__freecam.enter(window.__game, window.__debug.camera, window.__scene); window.__freecam.place(x, y, z, yaw, pitch); }, opt('cam', '30,3,30,0,0').split(',').map(Number));
    } else if (s.mode === 'finale') {
      await page.evaluate((n) => window.__debug.loadPlot(n), s.plot); await page.addStyleTag({ content: '.screen { display: none !important }' });
      await page.evaluate(async () => { const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); });
      await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
    } else if (s.mode === 'flight') {
      await page.addStyleTag({ content: '.screen { display: none !important }' });
      await page.evaluate((n) => { const el = document.querySelector('[data-go="sNew"]'); el.click(); setTimeout(() => { document.querySelector('[data-district="kosice"]').click(); setTimeout(() => document.querySelectorAll('[data-play]')[n]?.click(), 700); }, 100); }, s.plot);
      await page.waitForFunction(() => window.__game.intro, null, { timeout: 60000 }).catch(() => console.log('no flight'));
    }
  }
  await page.evaluate((k) => window.__weather.set(k), s.kind);
  await page.waitForTimeout(s.mode === 'flight' ? 1500 : 3500);
  if (s.mode === 'finale') await page.evaluate((t) => { window.__game.finale.t = t; }, s.hour || 20);
  // --gust 1 | 0: the burst starts just before the next full gust | lull of the run's own wind
  if (opt('gust', '') !== '') await page.evaluate(async (up) => { const { gustAt } = await import('/js/physics.js'), r = window.__game.run; if (!r) return; let t = r.t + 1; while (up ? gustAt(t) < 0.78 : gustAt(t) > -0.6) t += 0.05; r.t = t - (up ? 1.2 : 0.3); }, opt('gust') === '1');
  if (opt('gust', '') !== '') await page.waitForTimeout(1300);
  if (opt('build', '') !== '') await page.evaluate((b) => { window.__storm.build = b; }, Number(opt('build')));   // drifts as after a long storm
  const base = `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-p${s.plot}-${s.kind}-${s.mode}-${s.hour}`;
  for (let i = 0; i < s.frames; i++) { const f = await save(s.frames > 1 ? `${base}-${String(i).padStart(2, '0')}` : base); console.log(f, JSON.stringify(await state())); if (i < s.frames - 1) await page.waitForTimeout(step); }
  if (perf) {
    const r = await page.evaluate(() => new Promise((done) => { const d = [], c = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; c.push(window.__debug.info().calls); if (d.length < 400) requestAnimationFrame(tick); else done({ d, c }); }; requestAnimationFrame(tick); }));
    const q = r.d.slice(10).sort((a, b) => a - b), at = (p) => q[Math.floor(p * (q.length - 1))].toFixed(1);
    console.log(`PERF ${base}: p50 ${at(0.5)} ms · p90 ${at(0.9)} ms · p99 ${at(0.99)} ms · draw calls max ${Math.max(...r.c)}`);
  }
}
console.log(errors.length ? 'ERRORS ' + [...new Set(errors)].slice(0, 6).join('\n') : 'no page errors');
await browser.close();
