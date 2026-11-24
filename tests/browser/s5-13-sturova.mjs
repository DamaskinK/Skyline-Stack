// S0005 13: the Blender models of the business district round Sturova (Business Centre Kosice, Krajsky sud, Steel Arena, Business Centre Kosice III)
// in the game. Loads Kosice plots, shoots each model from street level, from above and from the game camera, prints draw calls / triangles.
// Usage: node tests/browser/s5-13-sturova.mjs [--app http://localhost:8000] [--quality high|low] [--plots 1] [--out dir] [--size 1280x720] [--hour 17]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-13'), [W, H] = opt('size', '1280x720').split('x').map(Number);
const plots = opt('plots', '1').split(',').map(Number), hour = opt('hour', '');
mkdirSync(out, { recursive: true });
// plot sites in the city frame (js/levels.ts, plotOffset): terasa, juzna, kulturpark, hlavna-south, cathedral
const OFF = [[-1674, 212], [-619, 735], [-59, 719], [609, 288], [0, 0]];
// model spots (city frame) and camera poses relative to them: [eye dx, eye y, eye dz, look y]
const MODELS = {
  bck: { at: [-530, 425], poses: { front: [8, 22, 140, 22], street: [10, 2, 78, 18], aerial: [130, 120, 110, 12] } },
  court: { at: [-640, 445], poses: { front: [10, 14, 140, 12], aerial: [-50, 120, 200, 4] } },
  arena: { at: [-698, 655], poses: { east: [150, 14, 110, 12], aerial: [110, 110, 110, 6] } },
  bck3: { at: [-560, 560], poses: { corner: [110, 4, -110, 18], aerial: [120, 110, 120, 8] } },
};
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
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3000);
  if (hour) await page.evaluate((h) => window.__debug.setHour(+h), hour);
  const [ox, oz] = OFF[n];
  await shoot(`p${n}-game`, { pos: [0, 32, 46], look: [0, 4, -10] });
  for (const [id, m] of Object.entries(MODELS)) {
    const x = m.at[0] - ox, z = m.at[1] - oz;
    for (const [pn, [dx, y, dz, ly]] of Object.entries(m.poses)) await shoot(`p${n}-${id}-${pn}`, { pos: [x + dx, y, z + dz], look: [x, ly, z] });
  }
  const info = await page.evaluate(() => window.__debug.info());
  console.log(JSON.stringify({ plot: n, quality, calls: info.calls, triangles: info.triangles }));
}
if (errs.length) console.log('console errors', errs.slice(0, 6));
await browser.close();
