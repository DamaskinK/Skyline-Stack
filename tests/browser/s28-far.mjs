// S0028 03: the flights, measured: draw calls and frame times of the whole flight, and shots at fixed shares of it (deterministic: the pose depends on intro.t).
// node tests/browser/s28-far.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--out dir] [--tag x]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8066'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run'), out = opt('out', 'tests/browser/out/s28-far');
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const terasa = { k: [], x: [], z: [], crown: true };
for (let i = 0; i < 14; i++) { terasa.k.push('normal'); terasa.x.push(0); terasa.z.push(0); }
async function open() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([q, terasa, ids]) => {
    const plots = {}; for (const id of ids) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
    plots.terasa.tower = terasa;
    const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
    localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
    localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
  }, [quality, terasa, story]);
  await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
  return { page, errors };
}
async function shootAt(page, t, s) { await page.evaluate((tt) => { const g = window.__game; if (g.intro) g.intro.t = tt; }, t); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.waitForTimeout(250); await page.screenshot({ path: join(out, `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-${s}.png`) }); }
async function play(page, id, hop = false) {
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForSelector(`[data-play="${id}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  await page.evaluate(([pid, h]) => { if (h) window.__game.state = 'over'; document.querySelector(`[data-play="${pid}"]`).click(); }, [id, hop]);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
}
// the run on plot `id` is under way (its scene loaded, the game camera on it), as before "Next plot"
async function startAt(page, id) {
  await page.evaluate(async (n) => { await window.__debug.loadPlot(n); }, story.indexOf(id));
  await page.evaluate((pid) => { window.__game.startPlot('kosice', pid); window.__game.state = 'over'; document.getElementById('hud').hidden = true; }, id); await page.waitForTimeout(1500);
}
// freezes the flight (dt 0) so shots can be taken at chosen times, then lets it run out
const freeze = (page, on) => page.evaluate((f) => { const g = window.__game; if (!g.intro) return; if (f) { g.intro.__dur = g.intro.dur; g.intro.dur = 1e9; } else if (g.intro.__dur) { g.intro.dur = g.intro.__dur; } }, on);

const callsCap = quality === 'low' ? 265 : 1143;
let bad = false;
for (const [from, to] of [[null, 'terasa'], ['terasa', 'kulturpark'], ['juzna', 'cathedral']]) {
  const label = from ? `${from}-to-${to}` : `menu-to-${to}`;
  const a = await open();
  if (from) await startAt(a.page, from);
  await play(a.page, to, !!from);
  const r = await a.page.evaluate(() => new Promise((done) => {
    const r = { dt: [], calls: [] }; let last = performance.now();
    const f = (now) => { if (!window.__game.intro) return done(r); r.dt.push(now - last); last = now; r.calls.push(window.__debug.info().calls); requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }));
  const q = (v, p) => { const s = [...v].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const max = Math.max(...r.calls); if (max > callsCap) bad = true;
  console.log(`${label}: ${r.dt.length} frames, p50 ${q(r.dt.slice(5), 0.5).toFixed(1)} ms p90 ${q(r.dt.slice(5), 0.9).toFixed(1)} ms, calls median ${q(r.calls, 0.5)} max ${max}`);
  await a.page.close();
  const b = await open();
  if (from) await startAt(b.page, from);
  await play(b.page, to, !!from); await freeze(b.page, true);
  await b.page.addStyleTag({ content: 'body > *:not(canvas) { opacity: 0 !important }' });
  const dur = await b.page.evaluate(() => window.__game.intro.__dur);
  for (const k of [0.3, 0.55, 0.8]) await shootAt(b.page, dur * k, `${label}-${k * 100}`);
  if (a.errors.length || b.errors.length) { bad = true; console.log('errors', [...a.errors, ...b.errors].slice(0, 3).join(' | ')); }
  await b.page.close();
}
await browser.close();
console.log(bad ? 'RESULT FAIL' : 'RESULT PASS');
process.exit(bad ? 1 : 0);
