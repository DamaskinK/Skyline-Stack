// S0005 07: traffic without pop-in. Loads each Kosice plot and lets the traffic run for --secs (default 120) of real time; the game camera looks at it.
// Prints per plot: popInView (vehicles that appeared in view), active vehicles, the peak, standing ones on average. (S0007 07: overlaps, stalls and jams
// of the road simulation are checked by tests/browser/s6-34-traffic-soak.mjs.)
// Usage: node tests/browser/s5-07-traffic.mjs [--app http://localhost:8000] [--plots 0,1,2,3,4] [--secs 120] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-07'), secs = +opt('secs', 120), plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(1500);
  const base = await page.evaluate(() => ({ ...window.__debug.trafficStats() }));
  let peak = 0, standing = 0, samples = 0;
  for (let t = 0; t < secs; t += 2) {
    await page.waitForTimeout(2000);
    const s = await page.evaluate(() => window.__debug.trafficStats()); peak = Math.max(peak, s.active); standing += s.waiting; samples++;
    if (t === Math.floor(secs / 2)) await page.screenshot({ path: join(out, `${quality}-p${n}.png`) });
  }
  const s = await page.evaluate(() => window.__debug.trafficStats());
  const r = { plot: n, secs, popInView: s.popInView, active: s.active, peak, avgStanding: +(standing / samples).toFixed(1) };       // (S0007 07: the road simulation's stats; overlaps, stalls and jams: tests/browser/s6-34-traffic-soak.mjs)
  console.log(JSON.stringify(r)); void base;
  if (r.popInView) bad++;
}
if (errs.length) console.log('console errors', errs.slice(0, 4));
console.log(bad ? 'FAIL' : 'PASS'); await browser.close(); process.exit(bad ? 1 : 0);
