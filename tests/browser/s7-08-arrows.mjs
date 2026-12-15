// S0007 08: close views of a signal head with a green turn arrow, lit and dark, on every plot that has one.
// Usage: node tests/browser/s7-08-arrows.mjs [--app http://localhost:8000] [--out work/tasks/S0007-roads-and-traffic/shots/08] [--plots 0,1,3] [--quality high]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0007-roads-and-traffic/shots/08'), plots = opt('plots', '0,1,3').split(',').map(Number), quality = opt('quality', 'high');
const [W, H] = [1280, 720], NAMES = ['terasa', 'business-centre', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', (e) => console.log('page error', e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  for (const want of [true, false]) {
    const r = await page.evaluate(async ({ want, w, h }) => {
      const L = window.__debug.scene.getObjectByName('near-ring').userData.streetLights, { arrowLit } = await import('/js/core/signals.js'), { lightState } = await import('/js/core/street-detail.js');
      const a = L.arrows[0]; if (!a) return null;
      const arm = a.arrow.light.arms[a.arrow.arm], lit = () => arrowLit(a.arrow.at, a.arrow.len, L.time());
      for (let i = 0; i < 900 && lit() === want; i++) window.__debug.stepOnce();       // (the start of the window, not its end)
      for (let i = 0; i < 1200 && !(lit() === want && lightState(a.arrow.light, arm.group, L.time()) === 2); i++) window.__debug.stepOnce();
      for (let i = 0; i < 60; i++) window.__debug.stepOnce();       // 2 s into it
      const s = Math.sin(a.head.rot), c = Math.cos(a.head.rot), pos = [a.head.x + s * 7 - c * 3.2, 2.2, a.head.z + c * 7 + s * 3.2], look = [a.head.x, 3.4, a.head.z];
      window.__debug.poseCam(pos, look); await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)));
      const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d'), im = g.createImageData(w, h);
      for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      g.putImageData(im, 0, 0);
      return { lit: lit(), light: lightState(a.arrow.light, arm.group, L.time()), heads: L.arrows.length, arrows: new Set(L.arrows.map((q) => q.arrow)).size, len: a.arrow.len, url: cv.toDataURL('image/png') };
    }, { want, w: W, h: H });
    if (!r) { console.log(`plot ${n}: no arrow`); break; }
    const file = `arrow-${want ? 'lit' : 'dark'}-${NAMES[n]}${quality === 'high' ? '' : `-${quality}`}.png`; writeFileSync(join(out, file), Buffer.from(r.url.split(',')[1], 'base64'));
    console.log(`plot ${n}: ${r.arrows} arrows on ${r.heads} heads; wanted ${want ? 'lit' : 'dark'}: arrow ${r.lit ? 'lit' : 'dark'}, light ${['green', 'amber', 'red'][r.light]} -> ${file}`);
  }
}
await browser.close();
