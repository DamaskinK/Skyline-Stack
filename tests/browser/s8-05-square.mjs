// S0008 05: the square between Aupark and the Red Army monument (Juzna trieda, plot 1): from above, from the street and from the game camera, before / after.
// Usage: node tests/browser/s8-05-square.mjs [--app http://localhost:8054] [--out work/tasks/S0008-buildings-and-places/shots/05] [--tag after] [--quality high] [--hours 13,23] [--only name,name]
// Poses are in the frame of the plot (x east, z south, origin = build site); the monument is at (-66, -71), the Aupark canopy at (-13, -102).
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/05'), tag = opt('tag', 'after'), quality = opt('quality', 'high'), only = opt('only', null)?.split(',');
const hours = opt('hours', '13').split(',').map(Number), PLOT = 1, [W, H] = [Number(opt('w', 1280)), Number(opt('h', 720))];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8054')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), PLOT); await page.waitForTimeout(4000);
const off = await page.evaluate(async (n) => { const p = (await import('/js/levels.js')).LEVELS[0].district.plots[n], { camOffset } = await import('/js/config.js'); return camOffset(0, p.camYaw ?? 0, p.camScale ?? 1); }, PLOT);
const C = [-45, -92];             // the middle of the square
const POSES = {
  game: [[off[0], 6.9 + off[1], off[2]], [0, 11, 0]],
  above: [[C[0], 150, C[1] + 0.1], [C[0], 0, C[1]]],
  'above-low': [[C[0], 70, C[1] + 0.1], [C[0], 0, C[1]]],
  'aerial-aupark': [[-5, 40, -60], [-45, 0, -92]],
  'aerial-monument': [[-100, 34, -115], [-35, 0, -95]],
  'street-monument': [[-26, 1.7, -112], [-60, 1.2, -82]],
  'street-aupark': [[-62, 1.7, -78], [-30, 1.4, -106]],
  'street-lawn': [[-30, 1.7, -88], [-66, 2.0, -95]],
  'street-west': [[-72, 1.7, -108], [-35, 1.2, -92]],
  'street-low': [[-50, 1.1, -100], [-60, 1.0, -84]],
  ...JSON.parse(opt('extra', '{}')),
};
for (const h of hours) for (const [name, [pos, look]] of Object.entries(POSES)) {
  if (only && !only.includes(name)) continue;
  const url = await page.evaluate(({ pos, look, w, h, hour }) => {
    window.__debug.setHour(hour);
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, hour: h });
  writeFileSync(join(out, `${tag}-h${h}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
console.log('shots done', out, 'page errors', errs.length, errs.slice(0, 3));
await browser.close();
