// S0008 04 / 09: Dargov and the Urban shopping centre from the street, the game camera of Juzna trieda (plot 1) and above, by day and night; also the ground height under each footprint.
// Usage: node tests/browser/s8-04-09-shots.mjs [--app http://localhost:8321] [--out work/tasks/S0008-buildings-and-places/shots/wired] [--quality high] [--hours 13,23] [--only name,name]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/wired'), quality = opt('quality', 'high'), only = opt('only', null)?.split(',');
const hours = opt('hours', '13,23').split(',').map(Number), PLOT = 1, [W, H] = [1280, 720];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8321')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), PLOT); await page.waitForTimeout(4000);
const info = await page.evaluate(async (n) => {
  const p = (await import('/js/levels.js')).LEVELS[0].district.plots[n], { camOffset } = await import('/js/config.js'), { terrainY } = await import('/js/far-ring.js');
  const { KOSICE_LANDMARKS: L } = await import('/js/core/landmark-sites.js');
  const res = { off: camOffset(0, p.camYaw ?? 0, p.camScale ?? 1), groups: {}, ground: {} };
  for (const [name, key] of [['dargov', 'dargov'], ['urban-mall', 'urban-mall']]) {
    const g = window.__debug.scene.getObjectByName(name); if (!g) { res.groups[name] = null; continue; }
    g.updateWorldMatrix(true, false); res.groups[name] = [g.matrixWorld.elements[12], g.matrixWorld.elements[13], g.matrixWorld.elements[14]];
    const r = L[key], ys = []; for (let i = 0; i < r.length; i += 2) ys.push(terrainY(r[i], r[i + 1]));
    res.ground[name] = { min: Math.min(...ys), max: Math.max(...ys), centre: terrainY(name === 'dargov' ? 92 : -96, name === 'dargov' ? 440 : -498) };
  }
  return res;
}, PLOT);
console.log('groups (world pos)', JSON.stringify(info.groups)); console.log('ground under the footprint (terrainY, city frame)', JSON.stringify(info.ground));
const D = info.groups.dargov, U = info.groups['urban-mall'], o = info.off, camY = 6.9;
const Cd = (x, y, z) => [x - 92 + D[0], y + D[1], z - 440 + D[2]], Cu = (x, y, z) => [x + 96 + U[0], y + U[1], z + 498 + U[2]];
const POSES = {};
if (D) Object.assign(POSES, {
  'dargov-game': [[o[0], camY + o[1], o[2]], [0, camY + 4.5, 0]],
  'dargov-square': [Cd(60, 1.8, 505), Cd(100, 10, 450)], 'dargov-junction': [Cd(150, 1.8, 480), Cd(100, 10, 445)], 'dargov-arcade': [Cd(70, 1.8, 490), Cd(95, 3, 470)],
  'dargov-west': [Cd(20, 1.8, 440), Cd(80, 10, 435)], 'dargov-above': [Cd(95, 140, 445), Cd(95, 0, 440)], 'dargov-aerial': [Cd(40, 70, 520), Cd(100, 8, 440)],
});
if (U) Object.assign(POSES, {
  'urban-hlavna': [Cu(-175, 1.8, -478), Cu(-128, 6, -486)], 'urban-north': [Cu(-95, 1.8, -552), Cu(-95, 8, -515)], 'urban-south': [Cu(-100, 1.8, -455), Cu(-95, 8, -490)],
  'urban-corner': [Cu(-165, 1.8, -540), Cu(-100, 10, -500)], 'urban-above': [Cu(-96, 150, -495), Cu(-96, 0, -498)], 'urban-aerial': [Cu(-170, 70, -430), Cu(-100, 10, -500)], 'urban-far': [Cu(-300, 30, -300), Cu(-96, 10, -498)],
});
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
