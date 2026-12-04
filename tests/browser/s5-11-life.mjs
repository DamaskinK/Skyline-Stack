// S0005 11: the life on the construction site (js/site-life.ts): workers, excavator, drum. Per plot: which workers stand, and shots from the gameplay cameras
// at floor 0 and floor 10 plus close-ups of the workers at chosen clock times.
// Usage: node tests/browser/s5-11-site.mjs [--app http://localhost:8000] [--quality high|low] [--plots 0,1,2,3,4] [--out dir] [--size 1280x720]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-11-life'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, `${quality}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
const CAMS = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
const floors = opt('floors', '0,10').split(',').map(Number), times = opt('times', '3,9').split(',').map(Number);
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  const info = await page.evaluate(() => {
    const site = window.__scene.getObjectByName('construction-site'), life = site?.userData.life;
    return life ? { skipped: life.skipped, workers: life.workers.map((w) => w.kind) } : null;
  });
  console.log(`plot ${n}: ${info ? `workers ${info.workers.join(',')}; skipped ${JSON.stringify(info.skipped)}` : 'no site'}`);
  for (const t of times) {
    await page.evaluate((t) => { const l = window.__scene.getObjectByName('construction-site').userData.life; l.clock = 0; for (let i = 0; i < t * 20; i++) l.update(0.05, i % 2 === 0, [2, 2]); }, t);
    for (const f of floors) {
      const camY = 2.4 + 4.5 + f * 2.8;
      for (let i = 0; i < 3; i++) { const o = CAMS[i]; await shoot(`p${n}-f${f}-t${t}-cam${i}`, { pos: [o[0], camY + o[1], o[2]], look: [0, camY - 0.5 + (i < 2 ? 5 : 0), 0] }); }
    }
    if (opt('close', '1') === '1') {
      const ws = await page.evaluate(() => window.__scene.getObjectByName('construction-site').userData.life.workers.map((w) => [w.kind, w.g.position.x, w.g.position.y, w.g.position.z]));
      const seen = {};
      for (const [k, x, y, z] of ws) { seen[k] = (seen[k] || 0) + 1; await shoot(`p${n}-t${t}-${k}${seen[k]}`, { pos: [x + 3.2, y + 2.4, z + 3.6], look: [x, y + 0.9, z] }); }
      await shoot(`p${n}-t${t}-above`, { pos: [26, 40, 30], look: [0, 0, 0] });
      await shoot(`p${n}-t${t}-cabins`, { pos: [-4, 4, 21], look: [-11, 1.5, 10] });
      await shoot(`p${n}-t${t}-excav`, { pos: [19, 7, -2], look: [10, 2, -10] });
    }
  }
}
console.log(errs.length ? `errors:\n${errs.slice(0, 8).join('\n')}` : 'no errors');
await browser.close();
