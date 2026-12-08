// S0006 03: walk a plot from the three gameplay cameras at chosen floors (the same pose as js/main.ts: the camera offset turned by the plot's camYaw, the look point level with the camera
// minus 0.5 m, plus the low-tower lift), to look for crooked ground, kerbs, roads and buildings that the audit misses, and to compare camera yaws.
// Usage: node tests/browser/s6-03-cams.mjs --plot 0 [--floors 0,6,12] [--cams 0,1,2] [--yaw -50] [--out dir] [--tag name] [--app http://localhost:8005] [--quality high]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], out = opt('out', '/private/tmp/claude-501/s/792968016112/scratchpad/s6-03/cams'), quality = opt('quality', 'high'), plot = +opt('plot', 0);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(3500);
const CAMS = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
const yawDeg = opt('yaw', null) !== null ? +opt('yaw', 0) : await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, plot);
const yaw = yawDeg * Math.PI / 180, turn = (c) => [c[0] * Math.cos(yaw) - c[2] * Math.sin(yaw), c[1], c[0] * Math.sin(yaw) + c[2] * Math.cos(yaw)];
for (const f of opt('floors', '0,6,12').split(',').map(Number)) for (const i of opt('cams', '0,1,2').split(',').map(Number)) {
  const camY = 2.4 + 4.5 + f * 2.8, c = turn(CAMS[i]), pos = [c[0], camY + c[1], c[2]], low = i < 2 ? Math.max(0, 1 - f / 10) : 0, look = [0, camY - 0.5 + 5 * low, 0];       // at a low tower the look point rises 5 m (CFG_LOW_LIFT of js/main.ts)
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${opt('tag', 'p' + plot)}-f${f}-cam${i}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
