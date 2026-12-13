// S0006 27: frames of the flight-in to the Juzna plot (real game), at several moments. Usage: node tests/browser/s6-27-flight.mjs [outDir] [--app URL]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), out = args.find((a) => !a.startsWith('--') && a !== args[args.indexOf('--app') + 1]) || 'work/tasks/S0006-living-kosice-and-story/shots/27/flight', i = args.indexOf('--app'), app = i >= 0 ? args[i + 1] : 'http://localhost:8023';
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.addInitScript(() => {
  const plots = {}; for (const id of ['terasa']) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: false } } }));
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high', hints: false, difficulty: 'easy', music: 0, sfx: 0 }));
});
await page.goto(`${app}/#juzna`, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 60000 }); await page.waitForTimeout(1500);
await page.evaluate(() => { if (!document.querySelector('#sMap').offsetParent) { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); } });
await page.waitForSelector('[data-play="juzna"]', { timeout: 20000 }); await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('[data-play="juzna"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
for (let k = 0; k < 6; k++) { await page.waitForTimeout(1800); await page.screenshot({ path: join(out, `flight-${k}.png`) }); const it = await page.evaluate(() => window.__game.intro && { t: window.__game.intro.t ?? null, shot: window.__game.intro.shot }); console.log(k, JSON.stringify(it)); if (!it) break; }
await browser.close();
