import { chromium } from 'playwright';
// S0009 04: the finale credits start with the author. Usage: node tests/browser/s9-04-credits.mjs OUTDIR [APP]
const out = process.argv[2], app = process.argv[3] || 'http://localhost:8073';
const b = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'low', hints: false, music: 0, sfx: 0, tutorial: false })); });
await page.goto(app + '/?tutorial=0', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 90000 });
await page.evaluate(async () => { await window.__debug.loadPlot(4); const m = await import('/js/story-ui.js'); window.__st = m.createStory(window.__game); window.__st.runFinale('kosice', 'cathedral', () => {}); });
await page.waitForTimeout(3500);
await page.screenshot({ path: out + '/credits-top.png' });
console.log(await page.evaluate(() => document.getElementById('finList')?.textContent.slice(0, 80)), errs);
await b.close();
