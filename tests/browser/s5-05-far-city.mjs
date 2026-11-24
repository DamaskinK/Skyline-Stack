// S0005 05: the real far city and the outer relief. Per plot: a shot toward the city centre, toward the hills (north, west) and east/south, from a pose above the plot;
// prints draw calls / triangles and the far-city numbers. Usage: node tests/browser/s5-05-far-city.mjs [--app URL] [--quality high|low] [--plots 0,1,2,3,4] [--out dir] [--hour 12] [--eye 55]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-05'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number), hour = opt('hour', ''), eye = Number(opt('eye', 55)), only = opt('only', '');
mkdirSync(out, { recursive: true });
const OFF = [[-1674, 212], [-619, 735], [-59, 719], [609, 288], [0, 0]];   // plot sites in the city frame (js/levels.ts, plotOffset)
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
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
for (const n of plots) {
  const t0 = Date.now();
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  if (hour) await page.evaluate((h) => window.__debug.setHour(+h), hour);
  const [ox, oz] = OFF[n];
  if (opt('at', '')) { const a = opt('at', '').split(',').map(Number), l = opt('look', '').split(',').map(Number); await shoot(`p${n}-${opt('name', 'spot')}`, { pos: [a[0] - ox, a[1], a[2] - oz], look: [l[0] - ox, l[1], l[2] - oz] }); continue; }   // --at/--look: city-frame spot
  const toCity = (Math.atan2(-ox, oz) * 180 / Math.PI + 360) % 360;       // bearing 0 = north (-z), 90 = east
  const dirs = { city: toCity, north: 0, west: 270, east: 90, south: 180 };
  for (const [k, b] of Object.entries(dirs)) {
    if (only && !only.split(',').includes(k)) continue;
    if (k === 'city' && n === 4) continue;
    const r = b * Math.PI / 180, sx = Math.sin(r), sz = -Math.cos(r);
    await shoot(`p${n}-${k}`, { pos: [0, eye, 0], look: [sx * 3000, eye - 70, sz * 3000] });
  }
  const info = await page.evaluate(() => window.__debug.info());
  const city = await page.evaluate(() => { const g = window.__debug.farCity?.(); return g || null; });
  console.log(JSON.stringify({ plot: n, quality, calls: info.calls, triangles: info.triangles, load_ms: Date.now() - t0, city }));
}
if (errs.length) console.log('console errors', errs.slice(0, 6));
await browser.close();
