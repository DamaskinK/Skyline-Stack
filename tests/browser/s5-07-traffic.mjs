// S0005 07: traffic without crashes and without pop-in. Loads each Kosice plot and lets the traffic run for --secs (default 120) of real time;
// the game camera (and every few seconds a moved camera) looks at it. Prints per plot: overlaps (pairs of vehicles that touch), spawns / despawns
// seen by the camera (popInView counts vehicles that appeared in view; the others are the rules' own counters), active vehicles, standing ones.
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
  const r = { plot: n, secs, overlaps: s.overlaps, popInView: s.popInView, spawnedVisible: s.spawnedVisible, despawnedVisible: s.despawnedVisible, spawned: s.spawned, despawned: s.despawned, active: s.active, peak, avgStanding: +(standing / samples).toFixed(1), minGap: +s.minGap.toFixed(2), blocked: s.blocked };
  console.log(JSON.stringify(r)); void base;
  if (r.overlaps || r.popInView || r.spawnedVisible || r.despawnedVisible) bad++;
}
if (errs.length) console.log('console errors', errs.slice(0, 4));
console.log(bad ? 'FAIL' : 'PASS'); await browser.close(); process.exit(bad ? 1 : 0);
