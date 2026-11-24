// S0005 08: the DPMK buses in the game. Loads each Kosice plot, waits for the traffic, then shoots every bus from a street-level 3/4 view,
// from above (the bent articulated bus) and the whole plot from the game camera distance. Prints draw calls / triangles and the bus poses.
// Usage: node tests/browser/s5-08-buses.mjs [--app http://localhost:8000] [--quality high|low] [--plots 0,1,2,3,4] [--out dir] [--size 1280x720]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-08'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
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
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  let buses = await page.evaluate(() => window.__debug.busSpots());
  // the most bent articulated bus first (wait up to 20 s for one in a turn)
  for (let t = 0; t < 10 && !buses.some((b) => b.art && Math.abs(b.bend) > 0.12); t++) { await page.waitForTimeout(2000); buses = await page.evaluate(() => window.__debug.busSpots()); }
  console.log(JSON.stringify({ plot: n, buses: buses.map((b) => [Math.round(b.x), Math.round(b.z), +b.h.toFixed(2), +b.bend.toFixed(2), b.art ? 18 : 12]) }));
  await shoot(`p${n}-game`, { pos: [0, 32, 46], look: [0, 4, -10] });
  for (const [k, b] of buses.slice(0, 3).entries()) {
    const fx = Math.sin(b.h), fz = Math.cos(b.h), lx = fz, lz = -fx;                    // forward, left of the bus
    await shoot(`p${n}-bus${k}-street`, { pos: [b.x + fx * 16 - lx * 9, 2.2, b.z + fz * 16 - lz * 9], look: [b.x + fx * 3, 1.5, b.z + fz * 3] });
    if (k === 0) await shoot(`p${n}-bus${k}-wheel`, { pos: [b.x + fx * 9 - lx * 4.5, 1.3, b.z + fz * 9 - lz * 4.5], look: [b.x + fx * 5.5, 0.8, b.z + fz * 5.5] });   // the right front wheel
    await shoot(`p${n}-bus${k}-above`, { pos: [b.x + fx * 10 - lx * 16, 22, b.z + fz * 10 - lz * 16], look: [b.x, 1, b.z] });
  }
  const info = await page.evaluate(() => window.__debug.info());
  console.log(JSON.stringify({ plot: n, quality, calls: info.calls, triangles: info.triangles }));
}
if (errs.length) console.log('console errors', errs.slice(0, 4));
await browser.close();
