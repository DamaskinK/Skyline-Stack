// S0005 far-object AO check: game camera on each plot, GTAO on/off, screenshots of the horizon.
//   node tests/browser/s5-ao-far.mjs [--app URL] [--quality high] [--out DIR] [--hour N]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8002'), quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-ao'), hour = opt('hour', null);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(opt('dpr', 1)) });
await page.addInitScript((q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false })); }, quality);
await page.addInitScript(() => {
  const n = Number(sessionStorage.getItem('seedN') || 0), ids = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'], d = { cities: { kosice: { plots: {} } } };
  ids.slice(0, n).forEach((p) => { d.cities.kosice.plots[p] = { stars: 3, bestHeight: 10, residents: 0, counted: true }; });
  localStorage.setItem('skyline_district_v1', JSON.stringify(d));
});
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 15000 });
await page.waitForTimeout(800);
const IDS = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
for (const [i, id] of IDS.entries()) {
  await page.evaluate(async ([i, id]) => { await window.__debug.loadPlot(i, 'kosice'); window.__game.startPlot('kosice', id); }, [i, id]);
  await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 60000 });
  if (hour !== null) await page.evaluate((h) => window.__debug.setHour(Number(h)), hour);
  await page.waitForTimeout(1500);
  const modes = quality === 'high' ? ['ao', 'noao', 'nonormals'] : ['ao'];   // nonormals = city-plain without its normal attribute (the old look)
  for (const m of modes) {
    await page.evaluate((m) => { const g = window.__post.gtao; if (!g) return; g.enabled = m !== 'noao'; if (m === 'nonormals') for (const c of window.__scene.getObjectByName('middle-far-ring').children) if (c.name === 'city-plain') c.geometry.deleteAttribute('normal'); }, m);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${id}-${quality}${hour !== null ? '-h' + hour : ''}-${m}.png`) });
  }
}
await browser.close();
