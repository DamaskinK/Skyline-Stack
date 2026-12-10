// S0006 44: look at Kulturpark (plot 2): top-down views and street-level shots.
// Usage: node tests/browser/s6-44-shots.mjs --out work/tasks/S0006-living-kosice-and-story/shots/44/game [--quality high] [--app http://localhost:8005] [--spec "name:x,y,z:lx,ly,lz;..."] [--wait 3500]
// Positions are in the frame of the plot (origin = tower site). `--spec` overrides the default list; `--plot 2` picks the plot.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = (opt('size', '1280x720')).split('x').map(Number), out = opt('out', 'tests/browser/out44');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const errs = await page.evaluate((k) => window.__debug.loadPlot(k, 'kosice'), Number(opt('plot', 2))); if (errs?.length) console.log('load errors', JSON.stringify(errs));
await page.waitForTimeout(Number(opt('wait', 3500)));
const shot = async (tag, pos, look) => {
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${tag}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
const hide = opt('hide', null);
if (hide) await page.evaluate((names) => { window.__debug.scene.traverse((o) => { if (names.includes(o.name)) o.visible = false; }); }, hide.split(','));
const spec = opt('spec', null);
for (const s of spec.split(';')) { const [n, p, l] = s.split(':'); await shot(n, p.split(',').map(Number), l.split(',').map(Number)); console.log('shot', n); }
await browser.close();
