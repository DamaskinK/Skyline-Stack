// S0035: the power buttons of the HUD panel are exactly as wide as the Stability and Slow-mo bars, in one column, with nothing cut.
// Usage: node tests/browser/s35-hud-panel.mjs [--app URL] [--out dir] [--lang en,sk,ru]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8074'), out = opt('out', 'work/tasks/S0035-hud-panel/shots'), langs = opt('lang', 'en').split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const fails = [], ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
for (const lang of langs) for (const [size, width, height, touch] of [['desktop', 1280, 720, false], ['tablet', 800, 1100, true], ['phone', 390, 844, true], ['small', 360, 740, true], ['landscape', 740, 360, true]]) {
  const name = lang === 'en' ? size : `${lang}-${size}`;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2 }), page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem('skyline_settings_v2', JSON.stringify({ lang: l, quality: 'low', hints: false, difficulty: 'easy', music: 0, sfx: 0 })), lang);
  await page.goto(`${app}/?tutorial=0&story=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
  await page.evaluate(() => window.__game.startCustom({ location: 'juzna', weather: 'snow', target: 20 })); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const box = (q) => { const e = document.querySelector(q), b = e.getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width, cut: e.scrollWidth > e.clientWidth + 1 }; };
    return { bars: ['#stabBar', '#focusBar'].map(box), btns: ['#anchorBtn', '#steadyBtn'].map(box), panel: box('.hud.br') };
  });
  const same = r.btns.every((b) => r.bars.every((s) => Math.abs(b.l - s.l) < 0.6 && Math.abs(b.r - s.r) < 0.6));
  ok(same, `${name}: buttons ${r.btns[0].w.toFixed(1)} px, bars ${r.bars[0].w.toFixed(1)} px, same edges`); ok(!r.btns.some((b) => b.cut), `${name}: no text cut`);
  // the widest counters, for as long as an anchor or Steady runs: every part of the text stays inside the button
  const inside = await page.evaluate(async () => {
    const { S } = await import(new URL('js/strings.js', location.href).href); await document.fonts.ready;
    const btns = ['anchorBtn', 'steadyBtn'].map((id) => document.getElementById(id)), counts = ['hAnchor', 'hSteady'].map((id) => document.getElementById(id)), was = counts.map((c) => c.textContent);
    counts.forEach((c) => { c.textContent = S.seconds(8.8); });
    const free = btns.map((b) => { const q = b.getBoundingClientRect(), parts = [...b.children].map((e) => e.getBoundingClientRect()).filter((e) => e.width > 0); return Math.min(Math.min(...parts.map((e) => e.left)) - q.left, q.right - Math.max(...parts.map((e) => e.right))); });
    counts.forEach((c, i) => { c.textContent = was[i]; });
    return Math.min(...free);
  });
  ok(inside >= 0, `${name}: ${inside.toFixed(1)} px free beside the longest text (a running counter)`);
  const clear = await page.evaluate(() => { const a = document.querySelector('.hud.br').getBoundingClientRect(); return ['#hTarget', '#hReq'].every((q) => { const e = document.querySelector(q); if (!e?.offsetParent || !e.textContent) return true; const b = e.getBoundingClientRect(); return b.bottom <= a.top || b.right <= a.left; }); });
  ok(clear, `${name}: the panel does not cover the target line`);
  const p = await page.locator('.hud.br').boundingBox();
  await page.screenshot({ path: join(out, `${name}.png`), clip: { x: Math.max(0, p.x - 12), y: Math.max(0, p.y - 12), width: Math.min(width - p.x + 12, p.width + 24), height: Math.min(height - p.y + 12, p.height + 24) } });
  await ctx.close();
}
await browser.close(); console.log(fails.length ? `RESULT FAIL (${fails.join(', ')})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);
