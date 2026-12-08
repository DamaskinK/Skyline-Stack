// S0006 01: traffic that obeys signals. Loads each Kosice plot and lets the traffic run for --secs of real time. Per plot it prints: signals (lights, bare arms,
// tram arms), vehicles (peak active, buses seen), overlaps, vehicles that appeared in view, vehicles seen standing > 20 s (stuckVisible), the longest queue at a red
// arm and walkers held at a zebra. It shoots a red light with a queue (as soon as an arm shows red with >= --queue vehicles waiting) and a bus at a stop.
// Usage: node tests/browser/s6-01-signals.mjs [--app http://localhost:8005] [--plots 0,1,2,3,4] [--secs 180] [--quality high|low] [--queue 2] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s6-01'), secs = +opt('secs', 180), plots = opt('plots', '0,1,2,3,4').split(',').map(Number), wantQueue = +opt('queue', 2);
const [W, H] = [1280, 720]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/land\.bin|404/.test(m.text()) && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, `${quality}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const first = await page.evaluate(() => ({ s: window.__debug.signalInfo(), t: window.__debug.trafficStats() }));
  const arms = first.s.lights.flatMap((l) => l.arms);
  const r = { plot: n, lights: first.s.lights.length, arms: arms.length, bare: arms.filter((a) => a.bare).length, tramArms: arms.filter((a) => a.tram).length, peak: 0, buses: 0, stuckVisible: 0, queue: 0, walkersWaiting: 0, shotQueue: false, shotBus: false };
  for (let t = 0; t < secs; t += 1) {
    await page.waitForTimeout(1000);
    const cur = await page.evaluate(() => ({ s: window.__debug.signalInfo(), t: window.__debug.trafficStats(), b: window.__debug.busSpots().length, st: window.__debug.stopInfo() }));
    if (cur.t.stuckVisible && opt('dump', '') && !r.dumped) { r.dumped = true; console.log('STUCK', JSON.stringify((await page.evaluate(() => window.__debug.vehicleSpots())).filter((v) => v.stuck > 5))); }
    r.peak = Math.max(r.peak, cur.t.active); r.buses = Math.max(r.buses, cur.b); r.stuckVisible = Math.max(r.stuckVisible, cur.t.stuckVisible); r.walkersWaiting = Math.max(r.walkersWaiting, cur.s.walkersWaiting);
    for (const l of cur.s.lights) for (const a of l.arms) {
      r.queue = Math.max(r.queue, a.queue);
      if (!r.shotQueue && a.state === 2 && !a.tram && a.queue >= wantQueue) {
        r.shotQueue = true; await shoot(`p${n}-red-queue`, { pos: [a.sx + a.tx * (a.queue * 6.5 + 12), 5.5, a.sz + a.tz * (a.queue * 6.5 + 12)], look: [a.sx - a.tx * 4, 1.2, a.sz - a.tz * 4] });
      }
    }
    if (!r.shotBus) { const d = cur.st.dwelling[0], s = d && cur.st.stops.find((q) => q.kind === 'bus' && q.id === d.stop); if (s && d.t < 4) { r.shotBus = true; await shoot(`p${n}-bus-at-stop`, { pos: [d.x - d.hx * 11 - Math.sin(s.rot) * 2.4, 2.6, d.z - d.hz * 11 - Math.cos(s.rot) * 2.4], look: [d.x - Math.sin(s.rot) * 0.4, 1.3, d.z - Math.cos(s.rot) * 0.4] }); } }
  }
  const s = await page.evaluate(() => window.__debug.trafficStats());
  Object.assign(r, { overlaps: s.overlaps, popInView: s.popInView, spawnedVisible: s.spawnedVisible, despawnedVisible: s.despawnedVisible, longestStuckVisible: +s.longestStuckVisible.toFixed(1), blocked: s.blocked });
  console.log(JSON.stringify(r));
  if (r.overlaps || r.popInView || r.stuckVisible || !r.buses) bad++;
}
if (errs.length) console.log('console errors', errs.slice(0, 4));
console.log(bad ? 'FAIL' : 'PASS'); await browser.close(); process.exit(bad ? 1 : 0);
