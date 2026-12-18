// S0008 03: the casino building and the hotel tower from the street, the game camera of Juzna trieda (plot 1) and above, by day and night; also the ground clearance report.
// Usage: node tests/browser/s8-03-casino.mjs [--app http://localhost:8321] [--out work/tasks/S0008-buildings-and-places/shots/03] [--quality high] [--hours 13,23] [--only name,name]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/03'), quality = opt('quality', 'high'), only = opt('only', null)?.split(',');
const hours = opt('hours', '13,23').split(',').map(Number), PLOT = 1, [W, H] = [1280, 720];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8321')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), PLOT); await page.waitForTimeout(4000);
const game = await page.evaluate(async (n) => {
  const p = (await import('/js/levels.js')).LEVELS[0].district.plots[n], { camOffset } = await import('/js/config.js');
  const g = window.__debug.scene.getObjectByName('casinohotel'); if (!g) return null; g.updateWorldMatrix(true, false);
  return { off: camOffset(0, p.camYaw ?? 0, p.camScale ?? 1), m: [g.matrixWorld.elements[12], g.matrixWorld.elements[13], g.matrixWorld.elements[14]] };
}, PLOT);
if (!game) { console.log('FAIL: no casinohotel group in the scene'); process.exit(1); }
const C = (x, y, z) => [x - 209.4 + game.m[0], y + game.m[1], z - 374 + game.m[2]];   // city frame -> world
const o = game.off, camY = 6.9;
const POSES = {
  game: [[o[0], camY + o[1], o[2]], [0, camY + 4.5, 0]],
  'game-f20': [[o[0], camY + 56 + o[1], o[2]], [0, camY + 55.5, 0]],
  'street-south': [C(180, 1.8, 350), C(210, 12, 385)], 'street-hlavna': [C(160, 1.8, 400), C(205, 10, 380)], 'street-north': [C(200, 1.8, 318), C(210, 14, 360)],
  'tram-tower': [C(236, 1.8, 340), C(210, 30, 390)], 'entrance': [C(198, 1.8, 322), C(200, 3, 338)], 'door': [C(176, 1.8, 372), C(181, 3, 382)],
  end: [C(260, 8, 420), C(215, 20, 385)], corner: [C(150, 14, 335), C(215, 20, 385)],
  above: [C(205, 150, 370), C(207, 0, 378)], aerial: [C(120, 90, 300), C(210, 10, 380)],
};
for (const hour of hours) for (const [name, [pos, look]] of Object.entries(POSES)) {
  if (only && !only.includes(name)) continue;
  const url = await page.evaluate(({ pos, look, w, h, hour }) => {
    window.__debug.setHour(hour);
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, hour });
  writeFileSync(join(out, `${name}-${hour >= 20 || hour < 5 ? 'night' : 'day'}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
