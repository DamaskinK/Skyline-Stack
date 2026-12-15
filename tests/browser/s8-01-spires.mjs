// S0008 01: the buildings that carry a spire, seen from the same cameras before and after the class fix.
// Usage: node tests/browser/s8-01-spires.mjs [--app http://localhost:8053] [--out work/tasks/S0008-buildings-and-places/shots/01] [--tag after] [--quality high] [--plot 0] [--only a,b]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/01'), tag = opt('tag', 'after'), quality = opt('quality', 'high'), plot = Number(opt('plot', 0)), only = opt('only', null)?.split(',');
const [W, H] = [1280, 720], OFF = [-6, -4];       // city frame (far.bin origin) -> world of the Cathedral plot: the plot site lies 6 m east and 4 m south of the city site
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8053')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(4000);
const at = (x, z, dx, dy, dz, ly = 8) => [[x + OFF[0] + dx, dy, z + OFF[1] + dz], [x + OFF[0], ly, z + OFF[1]]];
const POSES = {
  trinity: at(29, -150, 60, 45, 70), evangelical: at(258, -7, 60, 45, 70), synagogue: at(324, 79, 60, 45, 70), 'greek-cath': at(-350, 54, 60, 45, 70),
  calvin: at(173, -214, 50, 35, 60), 'mid-sq': at(195, 218, 50, 35, 60), michael: at(-147, -109, 60, 45, 70), antona: at(-40, -349, 70, 50, 80),
  'cathedral-sq-high': [[-6 + 150, 160, -4 + 200], [-6 + 120, 0, -4 + 20]], 'cathedral-sq-wide': [[-6 - 250, 120, -4 + 300], [-6 + 100, 0, -4 - 50]],
  monastery: at(113, 1319, 60, 45, 70), 'monastery-east': at(-4740, 3051, 60, 45, 70), 'karmelit': at(-4740, 3051, 60, 45, 70),
  'flyover-low': [[-6 + 450, 140, -4 + 250], [-6 + 250, 5, -4 - 50]],
};
const shoot = async (file, [pos, look], hour) => {
  const url = await page.evaluate(({ pos, look, w, h, hour }) => {
    window.__debug.setHour(hour);
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, hour });
  (await import('node:fs')).writeFileSync(join(out, file), Buffer.from(url.split(',')[1], 'base64'));
};
for (const [name, pose] of Object.entries(POSES)) { if (only && !only.includes(name)) continue; await shoot(`${tag}-${name}.png`, pose, 13); }
console.log(errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
await browser.close();
