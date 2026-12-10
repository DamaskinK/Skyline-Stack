// S0006 43: close shots of a cyclist (side, front, three-quarter) with the hands on the grips.
// Usage: node tests/browser/s6-43-cyclist.mjs [--quality high|low] [--plot 4] [--i 0] [--out dir] [--app http://localhost:8005]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/43'), q = opt('quality', 'high'), plot = +opt('plot', 4), idx = +opt('i', 0), W = 900, H = 700;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, q);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(3500);
const c = await page.evaluate((i) => window.__debug.cyclistStop(i), idx);
if (!c) { console.log('no cyclist'); process.exit(1); }
console.log(JSON.stringify(c));
const views = { side: [Math.PI / 2, 2.3], front: [0, 2.3], three: [Math.PI / 4, 2.4], threeback: [Math.PI * 0.8, 2.4] };   // [angle from the heading, distance]
for (const [name, [a, d]] of Object.entries(views)) {
  const yaw = c.yaw + a, pos = [c.x + Math.sin(yaw) * d, c.y + 1.5, c.z + Math.cos(yaw) * d], look = [c.x, c.y + 0.95, c.z];
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${q}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
