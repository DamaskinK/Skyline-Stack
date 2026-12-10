// S0006 40: look at Hlavna on the centre plots: top-down views and 1.7 m shots along it.
// Usage: node tests/browser/s6-40-hlavna.mjs --out work/tasks/S0006-living-kosice-and-story/shots/40 [--plots 3,4] [--quality high] [--views "tag:x,y,z:lx,ly,lz;..."]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], out = opt('out', 'tests/browser/out40');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shot = async (tag, pos, look) => {
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${tag}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
const views = JSON.parse(opt('views', '{}'));   // { "3": [["tag",[px,py,pz],[lx,ly,lz]], ...] }
for (const n of opt('plots', '3,4').split(',').map(Number)) {
  await page.evaluate((k) => window.__debug.loadPlot(k, 'kosice'), n); await page.waitForTimeout(3500);
  for (const [tag, pos, look] of views[n] || [[`top`, [0, 220, 0.01], [0, 0, 0]]]) await shot(`p${n}-${tag}`, pos, look);
}
await browser.close();
