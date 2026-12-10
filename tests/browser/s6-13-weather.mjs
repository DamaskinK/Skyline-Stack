// S0006 13: a shot of every weather kind on plots, and the frame time in rain and snow. Usage:
//   node tests/browser/s6-13-weather.mjs [--app URL] [--quality low|high] [--plots 0,4] [--kinds clear,rain] [--out dir] [--perf]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8007'), quality = opt('quality', 'high'), out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/13');
const plots = opt('plots', '0,4').split(',').map(Number), kinds = opt('kinds', 'clear,partly,overcast,fog,drizzle,rain,snow,storm').split(',');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, difficulty: 'easy' })); }, quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && window.__weather, null, { timeout: 15000 });
await page.waitForTimeout(800);
for (const n of plots) {
  const errs = await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n);
  const id = await page.evaluate(async (n) => { const m = await import('/js/levels.js'); return m.cityById('kosice').district.plots[n].id; }, n);
  await page.evaluate((id) => { window.__game.startPlot('kosice', id); window.__game.run.wx.kind; }, id);
  await page.waitForTimeout(1500);
  // build a few floors with a bot so the tower stands in the picture
  await page.evaluate(() => { window.__bot = setInterval(() => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play') return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) g.drop(); }, 8); });
  await page.waitForFunction(() => window.__game.tower.n >= 5 || window.__game.state !== 'play', null, { timeout: 90000 }).catch(() => {});
  await page.evaluate(() => clearInterval(window.__bot)); await page.evaluate(() => { window.__game.paused = false; });
  console.log(`plot ${n} (${id}) load errors ${JSON.stringify(errs)}`);
  for (const k of kinds) {
    await page.evaluate((k) => window.__weather.set(k), k);
    await page.waitForTimeout(5000);
    const file = join(out, `p${n}-${id}-${k}-${quality}.png`);
    await page.screenshot({ path: file }); console.log(`shot ${file}`);
    if (args.includes('--perf') && ['rain', 'snow', 'storm', 'drizzle', 'clear'].includes(k)) {
      const r = await page.evaluate(() => new Promise((done) => { const d = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; if (d.length < 300) requestAnimationFrame(tick); else done(d); }; requestAnimationFrame(tick); }));
      const s = r.slice(10).sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      console.log(`perf ${quality} plot ${n} ${k}: p50 ${q(0.5).toFixed(1)} ms (${(1000 / q(0.5)).toFixed(0)} fps) p90 ${q(0.9).toFixed(1)} ms`);
    }
  }
}
console.log(errors.length ? `console errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'no console errors');
await browser.close();
