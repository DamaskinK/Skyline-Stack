// S0006 20: the weather change notice. Plays two plots with a bot; at each weather change the card #wxCard must show
// (a notice one floor ahead and one when the change starts), with the hints setting on. Usage: node tests/browser/s6-20.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'tests/browser/out-s6-20'), app = opt('app', 'http://localhost:8000');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], fails = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  localStorage.removeItem('skyline_district_v1');
  const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: 'low', hints: true, difficulty: 'easy' }));
});
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.evaluate(async () => { const m = await import('/js/levels.js'); const p = m.cityById('kosice').district.plots; for (let i = 0; i < 5; i++) { p[i].target = 9; p[i].weather = [{ fromFloor: 0, kind: 'clear' }, { fromFloor: 4, kind: 'rain' }, { fromFloor: 7, kind: 'fog' }]; } });
await page.evaluate(() => {
  // bot + a watcher that logs the card: { floor, shown, name, text } on every change of visibility or text
  window.__wxLog = []; let last = '';
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, T = g.tower;
    const c = document.querySelector('#wxCard'), s = `${!c.hidden}|${document.querySelector('#wxCardName').textContent}|${document.querySelector('#wxCardText').textContent}`;
    if (g.state === 'play' && s !== last) { last = s; window.__wxLog.push({ floor: T.n, shown: !c.hidden, name: document.querySelector('#wxCardName').textContent, text: document.querySelector('#wxCardText').textContent }); }
    if (!b || b.state !== 'hang' || g.state !== 'play') return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    if (Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) g.drop();
  }, 8);
});
async function play(plotId, rainAt) {
  await page.evaluate(() => { const g = window.__game; if (!document.querySelector('#sMap').offsetParent) { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); } });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__wxLog.length = 0; });
  await page.evaluate((id) => document.querySelector(`[data-play="${id}"]`).click(), plotId);
  await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 90000 });
  // the notice a floor ahead (title 'Clouds coming in'), then the one at the change (title 'Rain'); a screenshot of each
  for (const [tag, title] of [['ahead', 'Clouds coming in'], ['start', 'Rain']]) {
    const hit = await page.waitForFunction((t) => !document.querySelector('#wxCard').hidden && document.querySelector('#wxCardName').textContent === t, title, { timeout: 40000 }).then(() => true, () => false);
    await page.waitForTimeout(450);   // the slide-in is done
    if (hit) await page.screenshot({ path: join(out, `${plotId}-${tag}.png`) });
    ok(hit, `${plotId}: the card shows "${title}" (${tag})`);
  }
  await page.waitForFunction(() => window.__game.state === 'over', null, { timeout: 120000 });
  const log = await page.evaluate(() => window.__wxLog);
  console.log(plotId, 'card log', JSON.stringify(log));
  ok(log.some((e) => e.shown && e.name === 'Clouds coming in' && e.floor === rainAt - 1), `${plotId}: ahead notice came at floor ${rainAt - 1}`);
  ok(log.some((e) => e.shown && e.name === 'Rain' && e.floor === rainAt), `${plotId}: change notice came at floor ${rainAt}`);
  ok(log.some((e) => e.shown && e.name === 'Fog' && e.floor === 7), `${plotId}: the second change (Fog) is announced too`);
  return log;
}
const l1 = await play('terasa', 4);
await page.waitForFunction(() => !document.querySelector('#sPlot').hidden, null, { timeout: 10000 });
const l2 = await play('juzna', 4);
console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors');
ok(errors.length === 0, 'no console errors');
await browser.close();
process.exit(fails.length ? 1 : 0);
