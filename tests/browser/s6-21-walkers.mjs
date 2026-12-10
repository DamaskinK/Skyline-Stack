// S0006 21: soak of everybody on foot or on a bike on a plot (default: the cathedral square, plot 4): simulated seconds in steps of 1/30 s; counts frames with a jump of more than
// 2 m (a teleport), once-a-second samples where somebody's feet are more than 5 cm under the surface (ground layers, lawn relief, landmark models) and agent-frames spent inside a
// house or landmark hull (out of sight). 0, 0 and 0 are required.
// Usage: node tests/browser/s6-21-walkers.mjs [--app http://localhost:8005] [--plots 4] [--secs 120] [--life 5] [--quality high|low]   (life = finished plots: 5 = the most people)
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const plots = opt('plots', '4').split(',').map(Number), secs = +opt('secs', 120), life = +opt('life', 5), quality = opt('quality', 'high');
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  const r = await page.evaluate(([s, l]) => window.__debug.walkSoak(s, 2, l), [secs, life]);
  console.log(`plot ${n} (${quality}): ${r.agents} agents, ${r.seconds} s: teleport frames ${r.jumpFrames}/${r.frames}, below ground ${r.below}/${r.samples} samples, inside a house or landmark ${r.inside} agent-frames, walker-on-bikelane ${r.onBike} (standing folk ${r.folkOnBike})`);   // S0006 40
  if (r.insideAt.length) console.log('  inside', JSON.stringify(r.insideAt.slice(0, 6)));
  if (r.jumps.length) console.log('  jumps', JSON.stringify(r.jumps.slice(0, 6)));
  if (r.onBikeAt.length) console.log('  on a bike lane', JSON.stringify(r.onBikeAt.slice(0, 6)));
  if (r.belowAt.length) console.log('  below', JSON.stringify(r.belowAt.slice(0, 6)));
  if (r.jumpFrames || r.below || r.inside || r.onBike) bad++;
}
await browser.close();
console.log(errs.length ? `errors: ${errs.join(' | ')}` : 'no errors'); console.log(bad ? 'FAIL' : 'OK'); process.exit(bad ? 1 : 0);
