// S0006 42: the default camera (camera 0) of each plot at the start and at a tall tower, played by a bot through the real game.
// Usage: node tests/browser/s6-42-shots.mjs [--plots terasa,juzna] [--floors 10,20] [--tag name] [--yaw terasa=-95,juzna=30] [--scale juzna=1.4] [--out dir] [--quality high] [--app URL]
// --yaw / --scale override the plot's camYaw / camScale for the run only, to try values before they go into js/levels.ts.
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8005'), quality = opt('quality', 'high'), out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/42'), floors = opt('floors', '10,20').split(',').map(Number), tag = opt('tag', '');
const plots = opt('plots', 'terasa,juzna,kulturpark,hlavna-south,cathedral').split(','), kv = (s) => Object.fromEntries((s || '').split(',').filter(Boolean).map((p) => p.split('=')));
const yaws = kv(opt('yaw', '')), scales = kv(opt('scale', ''));
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.addInitScript((q) => {
  // every plot but the one named in the URL hash is built, so the named one is open
  const only = location.hash.slice(1), plots = {}; for (const id of ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral']) if (id !== only) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: false } } }));
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 }));
}, quality);
const boot = async (id) => { await page.goto(`${app}/#${id}`, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__game && window.__debug && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800); await tune(); };
const tune = () => page.evaluate(async ({ yaws, scales }) => {
  const m = await import('/js/levels.js'); for (const p of m.cityById('kosice').district.plots) { p.target = 40; if (yaws[p.id] !== undefined) p.camYaw = +yaws[p.id]; if (scales[p.id] !== undefined) p.camScale = +scales[p.id]; }
}, { yaws, scales });
for (const id of plots) {
  await boot(id);
  await page.evaluate(() => { if (!document.querySelector('#sMap').offsetParent) { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); } });
  await page.waitForSelector(`[data-play="${id}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  await page.evaluate((p) => document.querySelector(`[data-play="${p}"]`).click(), id);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 }); await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, `${id}${tag}-start.png`) });
  await page.evaluate(() => {
    window.__bot = setInterval(() => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play') return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; const now = performance.now(); if (!g.__since) g.__since = now; if ((Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) || now - g.__since > 6000) { g.__since = 0; g.drop(); } }, 8);
  });
  for (const f of floors) {
    await page.waitForFunction((f) => window.__game.tower && window.__game.tower.n >= f || window.__game.state !== 'play', f, { timeout: 420000 });
    await page.evaluate(() => clearInterval(window.__bot)); await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, `${id}${tag}-f${f}.png`) });
    console.log(id, 'floor', await page.evaluate(() => window.__game.tower?.n), 'state', await page.evaluate(() => window.__game.state));
    await page.evaluate(() => { window.__bot = setInterval(() => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play') return; const top = T.n ? T.top() : { x: T.bx, z: T.bz }; const now = performance.now(); if (!g.__since) g.__since = now; if ((Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) || now - g.__since > 6000) { g.__since = 0; g.drop(); } }, 8); });
  }
  await page.evaluate(() => clearInterval(window.__bot));
}
await browser.close();
