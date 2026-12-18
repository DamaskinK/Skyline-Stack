// Scratch: ticket 27 shots of plot 1 (Juzna) at http://localhost:8023. Usage: node shots27.mjs <outDir> [quality]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const out = process.argv[2], quality = process.argv[3] || 'high', [W, H] = [1280, 720];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* */ } }, quality);
await page.goto('http://localhost:8023/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate(() => window.__debug.loadPlot(3, 'kosice')); await page.waitForTimeout(4000);
const off = await page.evaluate(async () => { const p = (await import('/js/levels.js')).LEVELS[0].district.plots[3]; const { camOffset } = await import('/js/config.js'); return [0, 1, 2].map((m) => camOffset(m, p.camYaw ?? 0, p.camScale ?? 1)); });
// plot frame: site (48.71619, 21.26157) is about (295.5, 535.4) m from the Kosice city site in the landmark frame
const C = (x, z) => [x - 295.5, z - 535.4];
const poses = {};
for (const f of [0, 10, 20]) { const camY = 2.4 + 4.5 + f * 2.8, low = Math.max(0, 1 - f / 10), o = off[0]; poses[`juzna-${f ? 'f' + f : 'start'}`] = { pos: [o[0], camY + o[1], o[2]], look: [0, camY - 0.5 + 5 * low, 0] }; }
const [cx, cz] = C(282, 433), [mx, mz] = C(229, 464), [ax, az] = C(420, 352);
poses['aupark-canopy-close'] = { pos: [cx - 38, 9, cz + 30], look: [cx, 6, cz] };
poses['aupark-canopy-under'] = { pos: [cx - 30, 3, cz + 12], look: [cx, 5, cz - 4] };
poses['osloboditelov-close'] = { pos: [mx - 28, 9, mz + 22], look: [mx, 3, mz] };
poses['aupark-tower-east'] = { pos: [ax + 180, 40, az + 60], look: [ax + 60, 20, az - 30] };
poses['juzna-aerial-overview'] = { pos: [-60, 190, 110], look: [-20, 0, -60] };
poses['juzna-site-top'] = { pos: [0.1, 90, 0.1], look: [0, 0, 0] };
for (const [name, p] of Object.entries(poses)) {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); console.log(name, JSON.stringify(p));
}
console.log('errors', errs.length, errs.slice(0, 3));
await browser.close();
