// S0005 01: contact sheets of the menu camera shots, 3 moments of each of the 3 shots of every plot (one png per plot).
// Usage: node tests/browser/s5-01-shots.mjs [--app URL] [--out dir] [--plots cathedral,juzna] [--w 1280 --h 720]
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out-s5-01-shots'); mkdirSync(out, { recursive: true });
const W = Number(opt('w', 1280)), H = Number(opt('h', 720)), plots = opt('plots', 'cathedral,kulturpark,hlavna-south,juzna,terasa').split(',');
const order = ['cathedral', 'kulturpark', 'hlavna-south', 'juzna', 'terasa'];
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.addInitScript(() => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high' })); } catch { /* */ } });
const page = await ctx.newPage(); const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(app, { waitUntil: 'load' }); await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 120000 });
await page.addStyleTag({ content: '.screen{display:none!important}' });
const sheet = await ctx.newPage();
for (const id of plots) {
  const i = order.indexOf(id), cells = [];
  for (let n = 0; n < 3; n++) for (const u of [0.05, 0.5, 0.95]) {
    await page.evaluate(([i, n, u]) => window.__menu.preview(i, n, u), [i, n, u]); await page.waitForTimeout(700);
    cells.push((await page.screenshot()).toString('base64'));
  }
  await sheet.setViewportSize({ width: 1500, height: 3 * 280 });
  await sheet.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(3,500px);gap:0">${cells.map((c) => `<img src="data:image/png;base64,${c}" style="width:500px;height:${Math.round(500 * H / W)}px">`).join('')}</body>`);
  await sheet.screenshot({ path: join(out, `${id}.png`), clip: { x: 0, y: 0, width: 1500, height: 3 * Math.round(500 * H / W) } });
  console.log('sheet', id);
}
console.log(errors.length ? 'errors ' + errors.join(' / ') : 'no errors');
await browser.close();
