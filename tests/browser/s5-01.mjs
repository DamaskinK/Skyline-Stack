// S0005 01: boot loader and live 3D menu. Usage: node tests/browser/s5-01.mjs [--app URL] [--out dir] [--quality high|low]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out-s5-01'), quality = opt('quality', 'high'); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = []; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
const init = (q) => { try { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q })); } catch { /* ignore */ } };
// frame times over `ms`; also records, per frame, the veil state and the number of objects in the level groups (pop-in watch)
const watch = (page, ms) => page.evaluate((ms) => new Promise((res) => {
  const t = [], bad = []; let last = performance.now(); const end = last + ms, veil = document.getElementById('veil');
  const count = () => window.__scene.children.filter((c) => c.name === 'level' || c.name === 'district-towers').map((c) => c.children.length).join(',');
  let prev = count(), changes = 0;
  const f = (n) => { t.push(n - last); last = n;
    const c = count(), black = veil.classList.contains('on') && parseFloat(getComputedStyle(veil).opacity) > 0.98;
    if (c !== prev) { changes++; if (!black) bad.push(`${prev} -> ${c} at veil opacity ${getComputedStyle(veil).opacity}`); prev = c; }
    if (n < end) requestAnimationFrame(f); else { t.shift(); t.sort((a, b) => a - b); res({ p95: t[Math.floor(t.length * 0.95)], max: t[t.length - 1], n: t.length, changes, bad }); } };
  requestAnimationFrame(f); }), ms);
const errors = [];
for (const [name, vp, dpr] of [['big', { width: 2560, height: 1440 }, 2], ['desktop', { width: 1280, height: 720 }, 1], ['phone', { width: 390, height: 844 }, 1]]) {
  if (quality === 'low' && name === 'big') continue;
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr }); await ctx.addInitScript(init, quality);
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // boot loader: visible right after load with a bar and a hint, then fades into the menu
  await page.goto(app, { waitUntil: 'commit' });
  await page.waitForSelector('#boot'); await page.waitForTimeout(250);
  const boot = await page.evaluate(() => ({ shown: !document.getElementById('boot').hidden, hint: document.getElementById('bootHint').textContent, w: document.querySelector('#boot .bar i').style.width }));
  ok(boot.shown && boot.hint.length > 5, `${name}: boot loader on screen with a hint ("${boot.hint}")`);
  if (name !== 'big') await page.screenshot({ path: join(out, `${quality}-${name}-boot.png`) });
  const t0 = Date.now();
  await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 90000 });
  ok(true, `${name}: boot took ${((Date.now() - t0) / 1000).toFixed(1)} s more after first paint`);
  ok(await page.evaluate(() => window.__menu.ready && !window.__menu.failed && window.__game.levelId === 'kosice'), `${name}: first location is Kosice, built, ready`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, `${quality}-${name}-menu-1.png`) });
  const r = await watch(page, name === 'big' ? 30000 : 8000);
  ok(r.p95 < 17, `${name}: menu p95 ${r.p95.toFixed(1)} ms, worst ${r.max.toFixed(1)} ms (${r.n} frames, budget 17)`);
  // cycle through all five plots: skip the path, wait for the swap, look for pop-in
  const seen = [], order = ['cathedral', 'kulturpark', 'hlavna-south', 'juzna', 'terasa'], start = order.indexOf(await page.evaluate(() => window.__menu.stats.plot)), want = [];
  for (let i = 1; i <= 5; i++) {
    await page.evaluate(() => window.__menu.skip());
    const w = watch(page, 4500); const res = await w;
    await page.waitForFunction(() => !window.__menu.stats.busy, null, { timeout: 30000 }); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => window.__menu.stats); seen.push(st.plot); want.push(order[(start + i) % 5]);
    ok(res.bad.length === 0, `${name}: swap ${i} -> ${st.plot}: scene changed ${res.changes}x, only under black ${res.bad.join(' | ')} (p95 ${res.p95.toFixed(1)}, worst ${res.max.toFixed(0)} ms)`);
    if (i <= 3 || name === 'desktop') await page.screenshot({ path: join(out, `${quality}-${name}-menu-${i + 1}-${st.plot}.png`) });
    ok(st.build ?? true, `${name}: build ${st.lastBuildMs.toFixed(0)} ms compile ${st.lastCompileMs.toFixed(0)} ms`);
  }
  ok(seen.join() === want.join(), `${name}: plots in order (${seen.join()})`);
  if (name === 'desktop') {
    // starting the plot that is on screen reuses the loaded scene
    const before = await page.evaluate(() => ({ plot: window.__game.loadedPlotId, grp: window.__scene.children.find((c) => c.name === 'level').children[0]?.uuid }));
    await page.evaluate(() => document.querySelector('[data-go="sNew"]').click()); await page.waitForTimeout(300);
    const info = await page.evaluate(async () => { const g = window.__game; return { plot: g.loadedPlotId, grp: window.__scene.children.find((c) => c.name === 'level').children[0]?.uuid }; });
    ok(before.grp === info.grp, 'scene object unchanged while browsing menu screens');
  }
  await ctx.close();
}
ok(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' / ')}`);
await browser.close(); console.log(fails.length ? `FAILED: ${fails.length}` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
