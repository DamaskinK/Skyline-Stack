// S0013 04: the clouds drift calmly. Plays a plot and records 60 s each in clear, snow and a gusty storm: a frame of the sky every 0.5 s (frame series, not committed)
// and, every rendered frame, the sky offset (rate and its change) and every 3D cloud (position, size): none may jump, none may wrap at full size.
// Usage: node tests/browser/s13-04-clouds.mjs [--app URL] [--quality high|low] [--out dir] [--seconds 60]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8072'), quality = opt('quality', 'high'), seconds = Number(opt('seconds', 60));
const out = opt('out', 'work/tasks/S0013-demo-fixes/shots/04');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
await page.addInitScript((q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, difficulty: 'easy' })); }, quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && window.__weather && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
await page.waitForTimeout(600);
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.evaluate(() => { window.__game.paused = false; document.getElementById('hud')?.setAttribute('hidden', ''); });

// in-page recorder: one sample per rendered frame while `window.__rec` is set
await page.evaluate(() => {
  window.__rec = null;
  const mesh = () => window.__scene.getObjectByName('clouds');
  const tick = (t) => {
    requestAnimationFrame(tick); const r = window.__rec; if (!r) return;
    const d = window.__cloudDrift, m = mesh(), e = m.instanceMatrix.array, PUFFS = 6, N = e.length / 16 / PUFFS;
    const cur = []; for (let i = 0; i < N; i++) { const o = i * PUFFS * 16; cur.push([e[o + 12], e[o + 14], e[o]]); }   // puff 0 of each cloud: x, z, scale
    if (r.prev) {
      const dt = (t - r.prev.t) / 1000;
      if (dt > 0 && dt < 0.5) {
        const dox = d.ox - r.prev.ox, doz = d.oz - r.prev.oz, rate = Math.hypot(dox, doz) / dt;
        r.maxRate = Math.max(r.maxRate, rate);
        if (r.prev.rate !== null) r.maxAccel = Math.max(r.maxAccel, Math.abs(rate - r.prev.rate) / dt);
        r.rate = rate; r.maxEased = Math.max(r.maxEased, Math.hypot(d.ex - r.prev.ew[0], d.ez - r.prev.ew[1]) / dt);
        for (let i = 0; i < N; i++) {
          const dx = cur[i][0] - r.prev.cur[i][0], dz = cur[i][1] - r.prev.cur[i][1];
          if (Math.abs(dx) > 100 || Math.abs(dz) > 100) { r.wraps++; r.wrapScale = Math.max(r.wrapScale, r.prev.cur[i][2], cur[i][2]); }
          else r.maxCloudSpeed = Math.max(r.maxCloudSpeed, Math.hypot(dx, dz) / dt);
          const ds = Math.abs(cur[i][2] - r.prev.cur[i][2]); r.maxScaleStep = Math.max(r.maxScaleStep, ds);
        }
      }
      r.prev = { t, ox: d.ox, oz: d.oz, cur, rate: r.rate ?? null, ew: [d.ex, d.ez] };
    } else r.prev = { t, ox: d.ox, oz: d.oz, cur, rate: null, ew: [d.ex, d.ez] };
    r.frames++; r.ox1 = d.ox; r.oz1 = d.oz; r.wind = window.__game.wind.speed; r.windMin = Math.min(r.windMin, r.wind); r.windMax = Math.max(r.windMax, r.wind);
  };
  requestAnimationFrame(tick);
});

const results = {};
// the wind of the run is gentle on Easy, so a wind of our own is fed to the game: gusts, turns and hard flips of direction (the sky must stay calm through all of it)
const WINDS = {
  clear: '(t) => ({ s: 1.5 + 1.0 * Math.sin(0.3 * t), a: 0.5 * Math.sin(0.05 * t) })',
  snow: '(t) => ({ s: 3 + 2.5 * Math.sin(0.9 * t), a: (Math.floor(t / 15) % 2 ? -2.0 : 0.8) })',                                  // gusts, and the direction flips every 15 s
  storm: '(t) => ({ s: 7 + 6.5 * Math.sin(1.1 * t) * Math.sin(0.23 * t), a: 1.6 * Math.sin(0.2 * t) + (Math.floor(t / 10) % 2 ? 1.3 : -1.3) })',   // strong gusts, turning, flips every 10 s
};
for (const kind of ['clear', 'snow', 'storm']) {
  console.log(`\n== ${kind}`);
  await page.evaluate(([k, fn]) => {
    window.__weather.set(k);
    const f = eval(fn), g = window.__game; window.__w0 = performance.now();
    Object.defineProperty(g, 'wind', { configurable: true, get() { const w = f((performance.now() - window.__w0) / 1000); return { x: w.s * Math.cos(w.a), z: w.s * Math.sin(w.a), speed: w.s, angle: w.a, trend: 0 }; } });
  }, [kind, WINDS[kind]]);
  await page.waitForTimeout(4000);
  await page.evaluate(() => { window.__rec = { prev: null, frames: 0, maxRate: 0, maxAccel: 0, wraps: 0, wrapScale: 0, maxCloudSpeed: 0, maxScaleStep: 0, windMin: 1e9, windMax: 0, maxEased: 0 }; });
  const dir = join(out, `${quality}-${kind}`); mkdirSync(dir, { recursive: true });
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < seconds * 1000) {
    await page.screenshot({ path: join(dir, `f${String(n).padStart(3, '0')}-${(n * 0.5).toFixed(1)}.jpg`), type: 'jpeg', quality: 45, clip: { x: 0, y: 0, width: 1280, height: 400 } });
    n++; const next = t0 + n * 500; const w = next - Date.now(); if (w > 0) await page.waitForTimeout(w);
  }
  const r = await page.evaluate(() => { const r = window.__rec; window.__rec = null; return { frames: r.frames, maxRate: r.maxRate, maxAccel: r.maxAccel, wraps: r.wraps, wrapScale: r.wrapScale, maxCloudSpeed: r.maxCloudSpeed, maxScaleStep: r.maxScaleStep, windMin: r.windMin, windMax: r.windMax, maxEased: r.maxEased, ox: r.ox1, oz: r.oz1 }; });
  results[kind] = r; console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v)));
  ok(`${kind}: sky offset rate at most 0.022 uv/s (max ${r.maxRate.toFixed(4)})`, r.maxRate <= 0.022 + 0.002);
  ok(`${kind}: the eased wind changes by at most 0.5 per second (max ${r.maxEased.toFixed(3)}; raw wind ${r.windMin.toFixed(1)}..${r.windMax.toFixed(1)})`, r.maxEased <= 0.5 + 0.05);
  ok(`${kind}: the sky rate changes slowly (max change ${r.maxAccel.toFixed(4)} uv/s per s)`, r.maxAccel <= 0.01);
  ok(`${kind}: 3D clouds wrap only at zero size (wraps ${r.wraps}, largest size seen at a wrap ${r.wrapScale.toFixed(3)})`, r.wrapScale < 0.05);
  ok(`${kind}: 3D clouds move at most 3 m/s (max ${r.maxCloudSpeed.toFixed(2)})`, r.maxCloudSpeed <= 3);
  ok(`${kind}: no cloud changes size by more than 0.15 in one frame (max ${r.maxScaleStep.toFixed(3)})`, r.maxScaleStep <= 0.15);
}
console.log(`\npage errors: ${errors.length}`); errors.slice(0, 5).forEach((e) => console.log('  ' + e));
ok('no page errors', errors.length === 0);
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASS'); process.exit(fails.length ? 1 : 0);
