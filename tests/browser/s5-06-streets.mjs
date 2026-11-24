// S0005 06: close-ups of the five sharpest street corners of every plot, and a moving-camera horizon sequence (before/after shots of the same poses).
// Usage: node tests/browser/s5-06-streets.mjs --tag before|after [--app http://localhost:8005] [--quality high|low] [--plots 0,1,2,3,4] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8005'), quality = opt('quality', 'high'), tag = opt('tag', 'after'), out = opt('out', 'tests/browser/out-s5-06'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number), only = opt('only', 'corners,horizon').split(',');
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
  if (only.includes('corners')) {
    // the five sharpest bends of carriageways between 25 and 130 m from the tower, at least 40 m apart
    const corners = await page.evaluate(() => {
      const o = window.__scene.getObjectByName('near-ring')?.userData.plan?.osm; if (!o) return [];
      const c = [];
      for (const r of o.roads) {
        if (!(r.k === 'main' || r.k === 'street' || r.k === 'lane') || r.w < 3) continue;
        const pts = [], cum = [0]; for (let i = 0; i < r.p.length / 2; i++) { pts.push([r.p[2 * i], r.p[2 * i + 1]]); if (i) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
        const at = (s) => { s = Math.max(0, Math.min(cum[cum.length - 1], s)); let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = (s - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1); return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f]; };
        for (let s = 8; s < cum[cum.length - 1] - 8; s += 3) {
          const p0 = at(s - 8), p1 = at(s), p2 = at(s + 8), ax = p1[0] - p0[0], az = p1[1] - p0[1], bx = p2[0] - p1[0], bz = p2[1] - p1[1], d = Math.hypot(p1[0], p1[1]); if (d < 25 || d > 130) continue;
          const phi = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); if (phi > 0.3) c.push({ x: p1[0], z: p1[1], phi, w: r.w, k: r.k });
        }
      }
      c.sort((a, b) => b.phi - a.phi); const pick = [];
      for (const q of c) if (pick.length < 5 && pick.every((p) => Math.hypot(p.x - q.x, p.z - q.z) > 40)) pick.push(q);
      return pick;
    });
    for (const [k, c] of corners.entries()) {
      const d = Math.hypot(c.x, c.z) || 1, ox = c.x / d * 12, oz = c.z / d * 12;     // from the side of the tower, so the view is not blocked by a house on the far side
      await snap(`${tag}-${quality}-p${n}-corner${k}.png`, { pos: [c.x - ox + 5, 6.5, c.z - oz + 5], look: [c.x, 0, c.z] });
    }
    console.log('plot', n, 'corners', corners.length);
  }
  if (only.includes('horizon')) {
    // a camera gliding along the ground-plan low over the streets, looking at the horizon: six frames 2 m apart
    for (let s = 0; s < 6; s++) await snap(`${tag}-${quality}-p${n}-horizon${s}.png`, { pos: [-8 + s * 2.1, 9, 26 - s * 0.9], look: [-60 + s * 2.1, 3, -120 - s * 0.9] });
  }
}
if (errs.length) console.log('errors', errs.slice(0, 4));
await browser.close();
