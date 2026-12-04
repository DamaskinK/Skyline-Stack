// S0005 10: OC Galeria (js/landmarks/galeria.ts, assets/levels/kosice/galeria.glb) seen from the Terasa plot: the tower start pose (gameplay camera 0 at
// floor 0), a zoom toward the mall from the same spot, and close views round the model; prints draw calls and triangles.
// Usage: node tests/browser/s5-10-galeria.mjs [--app http://localhost:8005] [--quality high|low] [--plots 0] [--tag after] [--out dir] [--size 1280x720] [--hour 17]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-10'), tag = opt('tag', 'after'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0').split(',').map(Number), hour = opt('hour', '');
mkdirSync(out, { recursive: true });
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
  writeFileSync(join(out, `${tag}-${quality}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
// plot sites in the city frame (js/levels.ts, plotOffset), the mall's centre in the city frame
const OFF = [[-1674, 212], [-619, 735], [-59, 719], [609, 288], [0, 0]], MALL = [-1430, 690];
const camY = 2.4 + 4.5;                                  // floor 0: tower top (foundation 2.4 m) + 4.5 m, gameplay camera 0 at (-22, 8, -19) from it (js/main.ts, CAM_OFFSETS)
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(4000);
  if (hour) await page.evaluate((h) => window.__debug.setHour(+h), hour);
  const [ox, oz] = OFF[n], x = MALL[0] - ox, z = MALL[1] - oz;
  await shoot(`p${n}-start`, { pos: [-22, camY + 8, -19], look: [0, camY + 4.5, 0] });
  const d = Math.hypot(x, z), ux = x / d, uz = z / d;
  await shoot(`p${n}-zoom`, { pos: [-22 + ux * (d - 200), camY + 8, -19 + uz * (d - 200)], look: [x, 8, z] });
  await shoot(`p${n}-sw`, { pos: [x - 170, 22, z + 120], look: [x + 10, 8, z] });
  await shoot(`p${n}-nw`, { pos: [x - 150, 45, z - 160], look: [x, 6, z] });
  await shoot(`p${n}-s`, { pos: [x + 30, 4, z + 140], look: [x, 10, z + 20] });
  await shoot(`p${n}-aerial`, { pos: [x - 120, 140, z + 140], look: [x, 0, z] });
  const info = await page.evaluate(() => window.__debug.info());
  console.log(JSON.stringify({ plot: n, quality, calls: info.calls, triangles: info.triangles }));
}
if (errs.length) console.log('console errors', errs.slice(0, 6));
await browser.close();
