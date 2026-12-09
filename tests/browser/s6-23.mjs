// S0006 23: shadows and graphics settings. For one setup (preset or Custom fields) loads Terasa, takes a screenshot in the flight (4 s and 8 s in) and at floor 0
// after it, and measures frame times on the floor-0 view. Writes <out>/<tag>-flight4|flight8|floor0.png and prints one JSON line with the frame times.
// Usage: node tests/browser/s6-23.mjs --tag high [--app URL] [--quality low|medium|high] [--aa msaa4|smaa|fxaa|off] [--shadow 4096] [--dist 72] [--scale 150] [--viewport 1280x720]
//        [--shots 0] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), tag = opt('tag', 'run'), quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s6-23');
const [W, H] = opt('viewport', '1280x720').split('x').map(Number), shots = opt('shots', '1') === '1';
const gfx = {}; for (const [k, f] of [['aa', 'aa'], ['shadowSize', 'shadow'], ['shadowDist', 'dist'], ['scale', 'scale'], ['draw', 'draw']]) { const v = opt(f, null); if (v !== null) gfx[k] = k === 'aa' ? v : +v; }
const custom = Object.keys(gfx).length > 0; mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(opt('uncapped', '0') === '1' ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });   // --uncapped 1: frame times without the 60 Hz limit
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(opt('dpr', 1)) }), errors = []; 
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(([q, c, g]) => {
  localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3');
  const base = { quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 }; if (c) { base.custom = true; base.gfx = { shadowDist: 72, shadowSize: 4096, aa: 'msaa4', scale: 150, draw: 30000, ...g }; }
  localStorage.setItem('skyline_settings_v2', JSON.stringify(base));
}, [quality, custom, gfx]);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800);   // the flight's length depends on where the menu camera is: a fixed wait gives the same flight (11 s)
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
await page.keyboard.press('Enter');   // skip the flight of the menu start
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 }); await page.waitForTimeout(2500);
if (shots) await page.screenshot({ path: join(out, `${tag}-floor0.png`) });
// a flight like the ones of ticket 22 (11 s, 150 m up), built here from far off to the floor-0 view and held at 4 s and 8 s: the real flight's length depends on where the menu camera happens to be
if (shots) {
  for (const t of [4, 8]) {
    await page.evaluate(async (tt) => {
      const g = window.__game, c = g.camera, { buildFlight } = await import('/js/core/flight-path.js');
      const p = c.position.toArray(), dir = c.getWorldDirection(new c.position.constructor()).toArray();
      const end = { p, l: [p[0] + dir[0] * 60, p[1] + dir[1] * 60, p[2] + dir[2] * 60] }, start = { p: [p[0] + 260, 150, p[2] + 260], l: [p[0], 0, p[2]] };
      const flight = buildFlight({ start, end, route: [], pois: [] });
      g.intro = { get t() { return tt; }, set t(v) { /* held at tt */ }, dur: flight.dur, flight, shot: -1, done() { g.intro = null; }, onShot() {} };
    }, t);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${tag}-flight${t}.png`) });
    await page.evaluate(() => window.__game.intro?.done()); await page.waitForTimeout(600);
  }
}
const d = await page.evaluate(() => new Promise((done) => { const a = []; let last = performance.now(); const tick = (now) => { a.push(now - last); last = now; if (a.length < 300) requestAnimationFrame(tick); else done(a); }; requestAnimationFrame(tick); }));
const s = d.slice(10).sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
const info = await page.evaluate(() => ({ calls: window.__debug.info().calls, ratio: window.__renderer?.getPixelRatio?.() }));
console.log(JSON.stringify({ tag, quality, gfx: custom ? gfx : 'preset', p50: +q(0.5).toFixed(1), p90: +q(0.9).toFixed(1), calls: info.calls, errors }));
await browser.close();
