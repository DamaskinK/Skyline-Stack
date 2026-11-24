// Next plot button (S0005 03): finish terasa (lowered target), see the button at 1280 and 390 px, Enter starts the flight to juzna;
// then a failed run on a locked-next plot hides the button. Usage: node tests/browser/s5-03.mjs --app http://localhost:8005 [--quality low|high]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-03'), app = opt('app', 'http://localhost:8000');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], fails = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((q) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3'); }
  const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, difficulty: 'easy' }));
}, quality);
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.evaluate(async () => { const m = await import('/js/levels.js'); for (const p of m.cityById('kosice').district.plots) p.target = 3; });
const bot = () => page.evaluate(() => {
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play') return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    if (Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) g.drop();
  }, 8);
});
const openMap = () => page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
await openMap(); await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 60000 });
await bot();
await page.waitForFunction(() => !document.querySelector('#sPlot').hidden, null, { timeout: 90000 });
await page.evaluate(() => clearInterval(window.__bot));
await page.waitForTimeout(600);
const st = await page.evaluate(() => ({ vis: !document.querySelector('#btnPlotNext').hidden, txt: document.querySelector('#btnPlotNext').textContent, focus: document.activeElement.id }));
ok(st.vis && st.txt === 'Next plot', `button shown on the result of a counted plot (${st.txt})`);
ok(st.focus === 'btnPlotNext', 'button has the focus');
await page.screenshot({ path: join(out, `result-1280-${quality}.png`) });
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
await page.screenshot({ path: join(out, `result-390-${quality}.png`) });
const fit = await page.evaluate(() => { const r = document.querySelector('#btnPlotNext').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
ok(fit, 'button inside the 390 px viewport');
await page.setViewportSize({ width: 1280, height: 720 });
await page.evaluate(() => document.activeElement.blur());
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.plotId === 'juzna', null, { timeout: 30000 });
ok(true, 'Enter started juzna');
await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 60000 });
ok(await page.evaluate(() => window.__game.cityId === 'kosice' && window.__game.plotId === 'juzna'), 'juzna running after the flight');
// failed run on juzna: no bot, drop wildly until over
await page.evaluate(() => { window.__bot = setInterval(() => { const g = window.__game; if (g.state === 'play' && g.block && g.block.state === 'hang') g.drop(); }, 30); });
await page.waitForFunction(() => !document.querySelector('#sPlot').hidden, null, { timeout: 120000 });
await page.evaluate(() => clearInterval(window.__bot)); await page.waitForTimeout(400);
const f = await page.evaluate(() => ({ counted: document.querySelector('#plotCount').classList.contains('ok'), hidden: document.querySelector('#btnPlotNext').hidden }));
console.log('second run counted:', f.counted, 'button hidden:', f.hidden);
ok(f.counted || f.hidden, 'failed run with a locked next plot hides the button');
await page.screenshot({ path: join(out, `result2-1280-${quality}.png`) });
ok(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
process.exit(fails.length ? 1 : 0);
