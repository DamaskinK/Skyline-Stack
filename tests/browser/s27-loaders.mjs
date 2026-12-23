// S0027: the loading screens show the season of the mode. Switches the Christmas mode both ways in one browser profile and checks that the plot loader
// shows the still of the current mode (or none), that the two stills really look different, and that the boot screen has its season before the game's
// modules load. Usage: node tests/browser/s27-loaders.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8065'), out = opt('out', 'work/tasks/S0027-xmas-loaders-and-trees/shots');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
await page.addInitScript(() => {
  if (localStorage.getItem('s27')) return;
  localStorage.setItem('s27', '1');
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'low', hints: false, xmas: 'off' }));
  const done = (h) => ({ stars: 3, bestHeight: h, residents: h * 10, counted: true });
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: { terasa: done(12), juzna: done(14), kulturpark: done(16), 'hlavna-south': done(20) } } } }));
  localStorage.setItem('skyline_still_v1_terasa', 'data:image/jpeg;base64,old');
});
const booted = () => page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 40000 });
const stills = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('skyline_still')).map((k) => [k, localStorage.getItem(k)])));
const switchTo = async (v) => { await Promise.all([page.waitForEvent('load'), page.evaluate((v) => document.querySelector(`[data-set="xmas"] [data-v="${v}"]`).click(), v)]); await booted(); };
// share of near-white pixels in the lower half of a picture: snow on the ground
const white = (url) => page.evaluate(async (url) => {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, im.height / 2, im.width, im.height / 2).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 185 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 40) n++;
  return n / (d.length / 4);
}, url);
// the plot loader of `plot`, from the map
const loader = async (plot, name) => {
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForFunction((p) => document.querySelector(`[data-play="${p}"]`), plot, { timeout: 8000 });
  await page.evaluate((p) => document.querySelector(`[data-play="${p}"]`).click(), plot);
  await page.waitForFunction(() => !document.getElementById('plotLoader').hidden, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `loader-${name}.jpg`), type: 'jpeg', quality: 85 });
  return page.evaluate(() => ({ bg: document.getElementById('plStill').style.backgroundImage.replace(/^url\("?|"?\)$/g, ''), xmas: document.body.classList.contains('xmas') }));
};

try {
  await page.goto(app, { waitUntil: 'load' }); await booted();
  let s = await stills();
  const plot = Object.keys(s).find((k) => k.startsWith('skyline_still_v2_normal_'))?.split('_').pop();
  ok('old keys of unknown season are dropped', !Object.keys(s).some((k) => k.includes('_v1_')), Object.keys(s).join(','));
  ok('normal menu keeps a normal still', !!plot);
  const other = plot === 'terasa' ? 'juzna' : 'terasa';
  await page.evaluate((o) => localStorage.setItem(`skyline_still_v2_normal_${o}`, localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('skyline_still_v2_normal_')))), other);
  await switchTo('on');
  s = await stills();
  const n = s[`skyline_still_v2_normal_${plot}`], x = s[`skyline_still_v2_xmas_${plot}`];
  ok('both seasons are stored side by side', !!n && !!x && n !== x, `${Math.round(Object.values(s).join('').length / 1024)} KB`);
  const wn = await white(n), wx = await white(x);
  ok('the Christmas still is the snowy one', wx > wn + 0.15, `white share normal ${wn.toFixed(2)}, xmas ${wx.toFixed(2)}`);
  let l = await loader(other, 'xmas-no-still');
  const arrives = (name) => page.waitForFunction((n) => { const e = document.getElementById('plStill'); return e.style.backgroundImage.includes(n) && e.classList.contains('has'); }, name, { timeout: 5000 }).then(() => true, () => false);
  if (!l.bg) { await arrives(`xmas-${other}.jpg`); l = { ...l, bg: await page.evaluate(() => document.getElementById('plStill').style.backgroundImage.replace(/^url\("?|"?\)$/g, '')) }; }   // over a real network it may come a moment later (S0044)
  ok('Christmas, plot with only a normal still: the shipped Christmas picture (S0042)', l.bg.endsWith(`assets/ui/stills/xmas-${other}.jpg`) && l.xmas, JSON.stringify({ bg: l.bg.slice(0, 30), xmas: l.xmas }));
  await page.reload({ waitUntil: 'load' }); await booted();
  l = await loader(plot, 'xmas');
  ok('Christmas: the loader shows the Christmas still', l.bg === x || l.bg === (await stills())[`skyline_still_v2_xmas_${plot}`], plot);
  await page.reload({ waitUntil: 'load' }); await booted();
  await switchTo('off');
  l = await loader(plot, 'normal');
  const now = (await stills())[`skyline_still_v2_normal_${plot}`];
  ok('back to normal: the loader shows the normal still', l.bg === now && !l.xmas && (await white(l.bg)) < wx - 0.15, plot);
  // S0042: a skipped flight leaves no picture (it ends somewhere over the city), a whole one does
  const flown = async (skip) => {
    await page.waitForFunction(() => window.__game.intro, null, { timeout: 60000 }); await page.waitForTimeout(800);
    await page.evaluate((k) => localStorage.setItem(k, 'mark'), `skyline_still_v2_normal_${plot}`);
    if (skip) await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__game.intro && window.__game.state === 'play', null, { timeout: 60000 }); await page.waitForTimeout(700);
    return page.evaluate((k) => localStorage.getItem(k), `skyline_still_v2_normal_${plot}`);
  };
  ok('a skipped flight leaves the picture alone', (await flown(true)) === 'mark');
  await page.evaluate((k) => localStorage.removeItem(k), `skyline_still_v2_normal_${plot}`); await page.goto(`${app}/?story=0&tutorial=0&xmas=0`, { waitUntil: 'load' }); await booted(); await loader(plot, 'again');
  ok('a whole flight stores its last frame', (await flown(false)).startsWith('data:image/jpeg'));
  // S0044: a slow network: the loader opens without the picture and takes it when it comes
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('skyline_still')) localStorage.removeItem(k); });
  await page.reload({ waitUntil: 'load' }); await booted();
  await page.evaluate((k) => localStorage.removeItem(k), `skyline_still_v2_normal_${other}`);
  await page.route('**/assets/ui/stills/*', async (r) => { await new Promise((f) => setTimeout(f, 1500)); await r.continue(); });
  l = await loader(other, 'slow');
  ok('slow network: the loader opens at once, the picture follows', !l.bg && await arrives(`normal-${other}.jpg`), JSON.stringify(l.bg.slice(0, 40)));
  await page.unroute('**/assets/ui/stills/*');
  // the boot screen before the modules load
  await page.route('**/js/main.js*', (r) => r.abort());
  for (const [q, want] of [['?xmas=1', true], ['?xmas=0', false], ['?campaign=xmas', true], ['', false]]) {
    await page.goto(`${app}/${q}`, { waitUntil: 'domcontentloaded' });
    const is = await page.evaluate(() => document.body.classList.contains('xmas'));
    ok(`boot screen ${q || '(setting off)'}: ${want ? 'winter' : 'normal'}`, is === want);
    if (q === '?xmas=1') { await page.waitForTimeout(400); await page.screenshot({ path: join(out, 'boot-xmas.jpg'), type: 'jpeg', quality: 85 }); }
  }
} catch (e) { ok('the run finished', false, e.message.split('\n')[0]); }
ok('no console errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '));
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'all passed');
process.exit(fails.length ? 1 : 0);
