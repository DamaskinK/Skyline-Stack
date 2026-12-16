// S0013 08: with Christmas on, a fresh profile starting Terasa shows one Fero at a time: the story dialogue (prologue + Christmas start line), then, after he has left, the tutorial.
// Samples the two dialogue boxes every 50 ms and fails if both are shown at once. Usage: node tests/browser/s13-08-one-fero.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8097') + '/?story=1&tutorial=1', out = opt('out', 'tests/browser/out'); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const fails = []; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i ? ' ' + i : ''}`); if (!c) fails.push(n); };
await page.addInitScript(() => { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high', xmas: 'on', difficulty: 'easy' })); });
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
await page.evaluate(() => { window.__both = 0; window.__seen = { story: 0, tut: 0 }; setInterval(() => { const s = !document.getElementById('story').hidden, t = !document.getElementById('tut').hidden; if (s) window.__seen.story++; if (t) window.__seen.tut++; if (s && t) window.__both++; }, 50); });
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
await page.waitForFunction(() => !document.getElementById('story').hidden, null, { timeout: 30000 });
await page.waitForTimeout(1500); await page.screenshot({ path: join(out, 'one-fero-story.png') });
// click through the story lines until the tutorial shows
for (let i = 0; i < 40; i++) {
  const st = await page.evaluate(() => ({ s: !document.getElementById('story').hidden, t: !document.getElementById('tut').hidden }));
  if (st.t && !st.s) break;
  await page.keyboard.press('Space'); await page.waitForTimeout(350);
}
await page.waitForTimeout(2500); await page.screenshot({ path: join(out, 'one-fero-tutorial.png') });
const r = await page.evaluate(() => ({ both: window.__both, seen: window.__seen, xmas: window.__debug.christmasOn() }));
ok('Christmas is on', r.xmas); ok('the story dialogue showed', r.seen.story > 0); ok('the tutorial showed after it', r.seen.tut > 0);
ok('never both boxes at once', r.both === 0, JSON.stringify(r));
await browser.close(); console.log(fails.length ? 'FAILED' : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
