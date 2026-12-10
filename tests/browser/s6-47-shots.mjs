// S0006 47: game-camera shots of every plot after the traffic ran --secs of simulated time, and how many vehicles are within 150 m of the tower.
// Usage: node tests/browser/s6-47-shots.mjs [--app http://localhost:8005] [--out work/tasks/S0006-living-kosice-and-story/shots/47/after] [--plots 0,1,2,3,4] [--secs 25]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/47/after'), secs = +opt('secs', 25), plots = opt('plots', '0,1,2,3,4').split(',').map(Number), [W, H] = [1280, 720], CAM = [-22, 8, -19];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(() => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: 'high', hints: false })); } catch { /* ignore */ } });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const yaw = (await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n)) * Math.PI / 180, camY = 2.4 + 4.5;
  const c = [CAM[0] * Math.cos(yaw) - CAM[2] * Math.sin(yaw), CAM[1], CAM[0] * Math.sin(yaw) + CAM[2] * Math.cos(yaw)], pos = [c[0], camY + c[1], c[2]], look = [0, camY + 4.5, 0];
  const res = await page.evaluate(async ({ secs, pos, look }) => {
    const T = (await import('/js/world.js')).traffic; window.__debug.poseCam(pos, look);
    const count = () => T.spots().filter((s) => Math.hypot(s.x, s.z) < 150).length;
    let max = 0, sum = 0, k = 0;
    for (let i = 0; i < secs * 30; i++) { window.__debug.stepOnce(); if (i % 30 === 0) { const c = count(); max = Math.max(max, c); sum += c; k++; } }
    return { mean: Math.round(sum / k * 10) / 10, max, now: count() };
  }, { secs, pos, look });
  const url = await page.evaluate(async ({ pos, look, w, h }) => {
    window.__debug.poseCam(pos, look); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `plot${n}.png`), Buffer.from(url.split(',')[1], 'base64'));
  console.log(`plot ${n}: vehicles within 150 m of the tower after ${secs} s: now ${res.now}, mean ${res.mean}, max ${res.max}`);
}
await browser.close();
