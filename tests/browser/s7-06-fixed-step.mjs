// S0007 06: the traffic steps on a fixed step, so the same seed gives the same traffic at any frame rate. Per plot, __debug.trafficRun plays the same game time from the seeded
// state in frames of 1/30 s, 1/144 s and an uneven mix (17, 5, 41, 9 and 33 ms), the walkers of the zebras included, and every vehicle (segment, place, speed) and every zebra
// walker must come out the same. Exit code 1 when they do not.
// Usage: node tests/browser/s7-06-fixed-step.mjs [--app http://localhost:8000] [--plots 0,1,2,3,4] [--secs 60]
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const secs = +opt('secs', 60) + 1 / 60, plots = opt('plots', '0,1,2,3,4').split(',').map(Number);       // (half a step over: the count of steps does not hang on rounding)
const patterns = { '30 fps': [1 / 30], '144 fps': [1 / 144], uneven: [0.017, 0.005, 0.041, 0.009, 0.033] };
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const runs = {};
  for (const [name, frames] of Object.entries(patterns)) runs[name] = await page.evaluate(({ secs, frames }) => window.__debug.trafficRun(secs, frames), { secs, frames });
  const ref = JSON.stringify(runs['30 fps']), same = Object.values(runs).every((r) => JSON.stringify(r) === ref);
  if (!same) bad++;
  console.log(`plot ${n}: ${Object.entries(runs).map(([k, r]) => `${k} ${r.steps.toFixed(2)} s, ${r.cars.length} vehicles, ${r.walkers.length} zebra walkers`).join(' | ')} -> ${same ? 'same' : 'DIFFERENT'}`);
  if (!same) for (const [k, r] of Object.entries(runs)) console.log('   ', k, r.cars.slice(0, 6).join(' '), '|', r.walkers.slice(0, 4).join(' '));
}
if (errs.length) { console.log('page errors', errs.slice(0, 3)); bad++; }
console.log(bad ? `FAIL (${bad})` : 'PASS'); await browser.close(); process.exit(bad ? 1 : 0);
