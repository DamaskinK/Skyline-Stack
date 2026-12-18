// S0008 06 / 07: shots of a plot from the game camera, from above and from the street (poses in the frame of the plot: x east, z south, origin = build site).
// Usage: node tests/browser/s8-06-ground.mjs [--app http://localhost:8437] [--plot 2] [--out work/tasks/S0008-buildings-and-places/shots/06] [--tag after] [--quality high]
//        [--hours 13] [--only name,name] [--extra '{"name":[[x,y,z],[x,y,z]]}'] [--centre x,z] [--sim 0]   (--sim: seconds of traffic run before the shots)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/06'), tag = opt('tag', 'after'), quality = opt('quality', 'high'), only = opt('only', null)?.split(',');
const hours = opt('hours', '13').split(',').map(Number), PLOT = Number(opt('plot', 2)), [W, H] = [Number(opt('w', 1280)), Number(opt('h', 720))];
const C = opt('centre', '0,0').split(',').map(Number), sim = Number(opt('sim', 0));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8437')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), PLOT); await page.waitForTimeout(4000);
const off = await page.evaluate(async (n) => { const p = (await import('/js/levels.js')).LEVELS[0].district.plots[n], { camOffset } = await import('/js/config.js'); return camOffset(0, p.camYaw ?? 0, p.camScale ?? 1); }, PLOT);
const POSES = {
  game: [[off[0], 6.9 + off[1], off[2]], [0, 11, 0]],
  'game-low': [[off[0], 3 + off[1] * 0.4, off[2]], [0, 2, 0]],
  above: [[C[0], 220, C[1] + 0.1], [C[0], 0, C[1]]],
  'above-low': [[C[0], 90, C[1] + 0.1], [C[0], 0, C[1]]],
  ...JSON.parse(opt('extra', '{}')),
};
for (const h of hours) for (const [name, [pos, look]] of Object.entries(POSES)) {
  if (only && !only.includes(name)) continue;
  const url = await page.evaluate(({ pos, look, w, h, hour, sim }) => {
    window.__debug.setHour(hour);
    if (sim) window.__debug.runTraffic?.(sim);
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, hour: h, sim });
  writeFileSync(join(out, `${tag}-h${h}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
console.log('shots done', out, 'page errors', errs.length, errs.slice(0, 3));
await browser.close();
