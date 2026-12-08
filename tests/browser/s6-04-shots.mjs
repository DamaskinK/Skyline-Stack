// S0006 04: free-camera shots of the living ground (close lawn, grazing views) on a plot.
// Usage: node tests/browser/s6-04-shots.mjs --plot 1 --pos 54,2.2,26 --look 60,0.3,20 [--tag close] [--out dir] [--quality high] [--app http://localhost:8005] [--size 1280x720]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = opt('size', '1280x720').split('x').map(Number), out = opt('out', '/private/tmp/claude-501/s/792968016112/scratchpad/s6-04/after'), plot = +opt('plot', 0);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 800)); });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(3500);
const pos = opt('pos', '0,3,10').split(',').map(Number), look = opt('look', '0,0.5,0').split(',').map(Number);
const url = await page.evaluate(({ pos, look, w, h }) => {
  const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
}, { pos, look, w: W, h: H });
writeFileSync(join(out, `${opt('tag', 'shot')}-p${plot}.png`), Buffer.from(url.split(',')[1], 'base64'));
await browser.close();
