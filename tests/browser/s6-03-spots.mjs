// S0006 03: screenshots of given spots of a plot's near ring (oblique from the south-west, or straight down with --top 1) to look at findings of the geometry audit.
// Usage: node tests/browser/s6-03-spots.mjs --plot 0 --pts x:z,x:z --out dir [--r 14] [--h 9] [--top 1] [--quality high] [--app http://localhost:8005] [--tag name]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], out = opt('out', '/private/tmp/claude-501/s/792968016112/scratchpad/s6-03/spots'), quality = opt('quality', 'high');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), +opt('plot', 0)); await page.waitForTimeout(3500);
const r = +opt('r', 14), h = +opt('h', 9), top = opt('top', '0') === '1', yawDeg = +opt('yaw', 225);
let i = 0;
for (const pt of opt('pts', '0:0').split(',')) {
  const [x, z, lh] = pt.split(':').map(Number);
  const a = yawDeg * Math.PI / 180, pos = top ? [x, h + 20, z + 0.01] : [x + Math.cos(a) * r, h, z + Math.sin(a) * r], look = [x, lh ?? 0, z];
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${opt('tag', 'spot')}-${i++}-${Math.round(x)}_${Math.round(z)}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
