// S0021: frames of the finale flyover at fixed times, normal and Christmas, High and Low, with the credits on screen; draw calls at each.
// node tests/browser/s21-finale.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--t 3,8,15,25,35,48,58] [--out dir] [--tag after] [--keep 1: the full-size PNG too] [--js "code run in the page before the shots"]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8059'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run'), js = opt('js', '');
const times = opt('t', '3,8,15,25,35,48,58').split(',').map(Number), out = opt('out', 'work/tasks/S0021-menu-crane-and-finale/shots');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
await page.addInitScript((q) => {
  const plots = {}; for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
  localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue'] }));
}, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.evaluate(async () => { await window.__debug.loadPlot(4); });
await page.addStyleTag({ content: '.screen { display: none !important }' });
await page.waitForTimeout(500);
await page.evaluate(async () => { const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); });
await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
if (js) console.log('js:', JSON.stringify(await page.evaluate(js)));
const calls = [], t0 = Date.now();
for (const t of times) {
  // the camera glides over the last second to its place and stands there (a jump would leave the anti-aliasing a smeared history); the light eases in over seconds: a
  // frame is taken only after as much real time as in a real run (at most 16 s)
  await page.evaluate((t) => { const f = window.__game.finale; let v = Math.max(0, t - 1); Object.defineProperty(f, 't', { configurable: true, get: () => v, set: (x) => { v = Math.min(t, x); } }); }, t);
  for (let k = 0; k < 8 || Date.now() - t0 < Math.min(t, 16) * 1000; k++) await page.waitForTimeout(250);
  const png = join(out, `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-${String(t).padStart(2, '0')}s.png`);
  await page.screenshot({ path: png });
  calls.push(await page.evaluate(() => window.__debug.info().calls));
  execFileSync('sips', ['-Z', '1200', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', png, '--out', png.replace(/png$/, 'jpg')], { stdio: 'ignore' });
  if (opt('keep', '0') !== '1') unlinkSync(png);
}
console.log(`${tag} ${quality} ${xmas ? 'xmas' : 'normal'} calls ${calls.join(' ')}${errors.length ? ' ERRORS ' + errors.slice(0, 2).join(' | ') : ''}`);
await browser.close();
