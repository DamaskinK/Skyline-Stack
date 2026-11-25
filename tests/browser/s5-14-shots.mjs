// S0005 14: garage close-ups (the tiny footprints of every plot), ground views and eight views round the tower from 45 m up (the empty side of the square).
// Usage: node tests/browser/s5-14-shots.mjs --tag before|after [--app http://localhost:8005] [--quality high|low] [--plots 0,1,2,3,4] [--only garages,round,ground]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8005'), quality = opt('quality', 'high'), tag = opt('tag', 'after'), out = opt('out', 'tests/browser/out-s5-14'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number), only = opt('only', 'garages,round,ground').split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/far\.bin|404/.test(m.text()) && errs.push(m.text()));
await page.addInitScript((q) => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(app + '/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate(() => document.body.classList.remove('menu-bg'));
const snap = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
};
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(4500);
  if (only.includes('garages')) {
    // the four tiny footprints (under 45 m2) nearest to the tower, each seen from the side of the tower, 14 m away
    const sites = await page.evaluate(() => {
      const o = window.__scene.getObjectByName('near-ring')?.userData.plan?.osm; if (!o) return [];
      const area = (p) => { let a = 0; for (let i = 0, k = p.length / 2; i < k; i++) { const j = (i + 1) % k; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; } return Math.abs(a / 2); };
      const c = [];
      for (const b of o.buildings) { const a = area(b.p); if (a < 8 || a >= 45 || (b.h ?? 0) >= 5.5) continue; let x = 0, z = 0; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; } x /= b.p.length / 2; z /= b.p.length / 2; c.push({ x, z, a, d: Math.hypot(x, z) }); }
      c.sort((p, q) => p.d - q.d); const pick = [];
      for (const q of c) if (q.d > 20 && pick.length < 4 && pick.every((p) => Math.hypot(p.x - q.x, p.z - q.z) > 25)) pick.push(q);
      return pick;
    });
    for (const [k, c] of sites.entries()) { const d = Math.hypot(c.x, c.z) || 1; await snap(`${tag}-${quality}-p${n}-garage${k}.png`, { pos: [c.x - c.x / d * 20 + 6, 9, c.z - c.z / d * 20 + 6], look: [c.x, 1, c.z] }); }
    console.log('plot', n, 'garage sites', sites.length);
  }
  if (only.includes('round')) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; await snap(`${tag}-${quality}-p${n}-round${k}.png`, { pos: [Math.sin(a) * 60, 42, -Math.cos(a) * 60], look: [-Math.sin(a) * 40, 0, Math.cos(a) * 40] }); }
  if (only.includes('ground')) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; await snap(`${tag}-${quality}-p${n}-ground${k}.png`, { pos: [Math.sin(a) * 30, 14, -Math.cos(a) * 30], look: [-Math.sin(a) * 60, 0, Math.cos(a) * 60] }); }
}
if (errs.length) console.log('errors', errs.slice(0, 4));
await browser.close();
