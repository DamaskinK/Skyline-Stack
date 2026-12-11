// S0006 53: winter trees in snow - a dusk shot with the festive lights and the frame time in snow. Usage:
//   node tests/browser/s6-53-winter.mjs [--app URL] [--quality low|high] [--plot 0] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8012'), quality = opt('quality', 'high'), n = Number(opt('plot', 0)), out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/53');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false })); }, quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && window.__weather, null, { timeout: 15000 });
await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n);
await page.waitForTimeout(1000);
await page.evaluate(() => window.__weather.set('snow'));
await page.waitForTimeout(3000);
const stats = await page.evaluate(() => { const s = window.__debug.scene; let green = 0, winter = 0; s.traverse((o) => { if (o.isInstancedMesh && o.userData.tree && o.visible) winter++; }); return { visibleTreeMeshes: winter }; });
console.log('visible tree meshes in snow', JSON.stringify(stats));
const shot = (name, pos, look, hour) => page.evaluate(async ([pos, look, hour]) => {
  window.__debug.setHour(hour);
  const w = 1280, h = 720, px = window.__debug.snap(pos, look, w, h, look);
  window.__debug.setHour(14);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}, [pos, look, hour]).then((d) => { writeFileSync(join(out, `dusk-p${n}-${quality}-${name}.png`), Buffer.from(d.split(',')[1], 'base64')); console.log('shot', name); });
await shot('a', [30, 14, 36], [0, 3, 0], 19.5);
await shot('b', [-24, 8, 30], [-6, 3, 0], 21);
const r = await page.evaluate(() => new Promise((done) => { const d = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; if (d.length < 300) requestAnimationFrame(tick); else done(d); }; requestAnimationFrame(tick); }));
const s = r.slice(10).sort((a, b) => a - b);
console.log(`perf ${quality} plot ${n} snow (menu scene): p50 ${s[150].toFixed(1)} ms p90 ${s[270].toFixed(1)} ms`);
console.log(errors.length ? `console errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'no console errors');
await browser.close();
