// S0005 11: the construction site round the tower (js/construction-site.ts, assets/levels/kosice/sitekit.glb) on every Kosice plot.
// Shoots each plot from the three gameplay cameras at floor 0, from above and from the street, prints the site's triangles and meshes.
// Usage: node tests/browser/s5-11-site.mjs [--app http://localhost:8000] [--quality high|low] [--plots 0,1,2,3,4] [--out dir] [--size 1280x720]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-11'), [W, H] = opt('size', '1280x720').split('x').map(Number);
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
// floor 0: the camera sits at the tower top + 4.5 m + CAM_OFFSETS (js/main.ts), the tower top is the foundation (2.4 m)
const camY = 2.4 + 4.5;
const CAMS = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  const info = await page.evaluate(() => {
    const site = window.__scene.getObjectByName('construction-site');
    if (!site) return null;
    let tris = 0, meshes = 0;
    site.traverse((m) => { if (m.isMesh) { meshes++; const g = m.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3; tris += t * (m.isInstancedMesh ? m.count : 1); } });
    return { tris: Math.round(tris), meshes, gate: site.userData.gate };
  });
  console.log(`plot ${n}: site ${info ? `${info.meshes} meshes, ${info.tris} triangles, gate ${JSON.stringify(info.gate)}` : 'not found'}`);
  for (let i = 0; i < 3; i++) { const o = CAMS[i]; await shoot(`p${n}-floor0-cam${i}`, { pos: [o[0], camY + o[1], o[2]], look: [0, camY - 0.5 + (i < 2 ? 5 : 0), 0] }); }
  await shoot(`p${n}-above`, { pos: [26, 40, 30], look: [0, 0, 0] });
  await shoot(`p${n}-street`, { pos: [-24, 1.7, 22], look: [-8, 2, 6] });
}
console.log(errs.length ? `errors:\n${errs.slice(0, 8).join('\n')}` : 'no errors');
await browser.close();
