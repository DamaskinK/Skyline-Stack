// S0007 09: shots of the centre bike route and the old tram tracks: the game camera of every plot, and close views (plot frame, metres) on Hlavna and round
// the cathedral (Cathedral square) and along the cycleway of the Business centre plot.
// Usage: node tests/browser/s7-09-shots.mjs [--app http://localhost:8000] [--out work/tasks/S0007-roads-and-traffic/shots/09] [--plots 0,1,2,3,4] [--tag after] [--quality high]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0007-roads-and-traffic/shots/09'), plots = opt('plots', '0,1,2,3,4').split(',').map(Number), quality = opt('quality', 'high'), tag = opt('tag', 'after');
const [W, H] = [1280, 720], CAM = [-22, 8, -19], NAMES = ['terasa', 'business-centre', 'kulturpark', 'juzna', 'cathedral'];
// close views: [name, look at x, z, camera offset dx, height, dz]
const SPOTS = {
  1: [['cycleway', 102, -56, 10, 9, 12], ['cycleway-top', 102, -56, 2, 45, 14]],
  4: [['hlavna-west', -17, 6, 10, 8, 12], ['hlavna-east', 34, -10, -10, 8, 12], ['hlavna-east-top', 34, -10, 0.5, 22, 3], ['hlavna-top', 8, 0, 4, 70, 30], ['cycleway-south', -3, 61, 10, 8, 10], ['cathedral', 40, 90, -14, 14, -16], ['north', -60, -120, 12, 10, 14]],
};
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (file, pos, look) => {
  const url = await page.evaluate(async ({ pos, look, w, h }) => {
    window.__debug.poseCam(pos, look); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, file), Buffer.from(url.split(',')[1], 'base64'));
};
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const yaw = (await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n)) * Math.PI / 180, camY = 6.9;
  const c = [CAM[0] * Math.cos(yaw) - CAM[2] * Math.sin(yaw), CAM[1], CAM[0] * Math.sin(yaw) + CAM[2] * Math.cos(yaw)];
  await shoot(`${tag}-${NAMES[n]}-game.png`, [c[0], camY + c[1], c[2]], [0, camY + 4.5, 0]);
  for (const [name, x, z, dx, y, dz] of SPOTS[n] ?? []) await shoot(`${tag}-${NAMES[n]}-${name}.png`, [x + dx, y, z + dz], [x, 0, z]);
  console.log(`plot ${n}: ${1 + (SPOTS[n]?.length ?? 0)} shots`);
}
await browser.close();
