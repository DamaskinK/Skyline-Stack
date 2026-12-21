// S0017: shots of Christmas Kosice for a look: the live menu, the plot map, and the start view of a plot (day and night), plus draw calls.
// node tests/browser/s17-xmas-shots.mjs [--app URL] [--quality high|low] [--out dir] [--tag after] [--plots 0,4]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8054'), quality = opt('quality', 'high'), tag = opt('tag', 'run'), out = opt('out', 'work/tasks/S0017-terasa-tower-and-xmas/shots/xmas');
const plots = opt('plots', '0,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const music = new Set(); page.on('request', (r) => { const m = /music\/([\w-]+)\.mp3/.exec(r.url()); if (m) music.add(m[1]); });
await page.addInitScript((q) => {
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0.5, sfx: 0, tutorial: false, xmas: 'on' }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'epilogue', 'finale'] }));
}, quality);
const name = (s) => join(out, `${tag}-${quality}-${s}.png`);
await page.goto(`${app}/?tutorial=0&story=0&xmas=1`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.mouse.click(1200, 650); await page.waitForTimeout(6000); await page.screenshot({ path: name('menu-1') });
console.log('menu music', [...music].join());
await page.waitForTimeout(5000); await page.screenshot({ path: name('menu-2') });
console.log('menu calls', await page.evaluate(() => window.__debug.info().calls));
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  await page.addStyleTag({ content: '.screen { display: none !important }' });
  for (const [h, lab] of [[14, 'day'], [20.5, 'night']]) {
    await page.evaluate((h) => window.__debug.setHour(h), h); await page.waitForTimeout(1500);
    await page.evaluate(() => { const c = window.__debug.camera; c.position.set(-26, 22, -30); c.lookAt(0, 12, 0); });
    await page.waitForTimeout(300); await page.screenshot({ path: name(`plot${n}-${lab}`) });
    console.log(`plot ${n} ${lab} calls`, await page.evaluate(() => window.__debug.info().calls));
  }
}
console.log('music files', [...music].join());
console.log(errors.length ? 'errors ' + errors.slice(0, 3).join(' | ') : 'no errors');
await browser.close();
