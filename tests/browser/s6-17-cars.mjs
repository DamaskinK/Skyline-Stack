// S0006 17: the Slovak car fleet. Per plot: shots of moving traffic near and far, of parked cars near and far (a car park when the plot has one), and the fleet numbers.
// Usage: node tests/browser/s6-17-cars.mjs [--app http://localhost:8005] [--plots 0,2] [--quality high|low] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s6-17'), plots = opt('plots', '0,2').split(',').map(Number);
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
  // no car nearer than 40 m to the camera may be drawn in the far LOD (High and Medium; Low draws LOD1 only)
  const l = await page.evaluate(() => window.__debug.carInfo().lastLod1);
  if (quality !== 'low' && (l.moving < 40 || l.parked < 40)) { bad++; console.log(`FAIL ${name}: LOD1 car at ${Math.round(Math.min(l.moving, l.parked))} m`); }
};
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(9000);
  const { v, c } = await page.evaluate(() => ({ v: window.__debug.vehicleSpots().filter((s) => !s.bus), c: window.__debug.carInfo() }));
  const shown = c.parked.filter((p) => p.shown);
  console.log(JSON.stringify({ plot: n, quality, moving: v.length, parkedShown: shown.length, parkedAll: c.parked.length, bodies: [...new Set(shown.map((p) => p.body))].sort(), fleet: c.fleet }));
  const car = v.find((s) => Math.hypot(s.x, s.z) < 120) ?? v[0];
  if (car) {
    await shoot(`p${n}-traffic-near`, { pos: [car.x - car.hx * 9 + car.hz * 3, 3.2, car.z - car.hz * 9 - car.hx * 3], look: [car.x, 0.8, car.z] });
    await shoot(`p${n}-traffic-far`, { pos: [car.x - car.hx * 70, 45, car.z - car.hz * 70], look: [car.x, 0, car.z] });
  }
  // the densest group of parked cars (a car park): the one with most neighbours within 15 m
  let best = null, bn = -1; for (const p of shown) { const k = shown.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 15).length; if (k > bn) { bn = k; best = p; } }
  if (best) {
    await shoot(`p${n}-parked-near`, { pos: [best.x + 9, 4.5, best.z + 9], look: [best.x, 0.8, best.z] });
    await shoot(`p${n}-parked-far`, { pos: [best.x + 60, 40, best.z + 60], look: [best.x, 0, best.z] });
  }
  if (opt('rears', '')) for (let b = 0; b < 7; b++) {       // the rear of every body, 6 m behind, a little above
    const q = shown.find((p) => p.body === b); if (!q) continue;
    await shoot(`p${n}-rear-body${b}`, { pos: [q.x - Math.sin(q.r) * 6 + Math.cos(q.r) * 1.5, 1.8, q.z - Math.cos(q.r) * 6 - Math.sin(q.r) * 1.5], look: [q.x, 0.7, q.z] });
  }
}
console.log(bad ? 'LOD CHECK FAIL' : 'LOD check: PASS');
if (errs.length) console.log('console errors', errs.slice(0, 4)); else console.log('console errors: none');
await browser.close();
