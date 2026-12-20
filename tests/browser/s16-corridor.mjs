// S0016: the detailed city corridor (js/city-tiles.ts) on the flights between plots and in the finale.
// For each hop: loads the previous plot (the camera starts there), plays the next one from the map and, every few frames of the flight, checks that the ground the
// camera can see (every point within the view distance that lies in the story zone and outside the plot square) is drawn in detail; records frame times and
// draw calls and takes shots. Then the finale over the Cathedral (all plots counted): shots at 0, 20, 40 and 60 s, the same check along its whole path
// (there the whole zone must be built and shown), and frame times while it runs.
// node tests/browser/s16-corridor.mjs [--app URL] [--quality high|low] [--hops terasa:hlavna-south,...] [--finale 1] [--out dir] [--tag after]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out/s16'), tag = opt('tag', 'run');
const hops = opt('hops', 'terasa:hlavna-south,kulturpark:juzna,juzna:cathedral').split(',').filter(Boolean).map((h) => h.split(':')), finale = opt('finale', '1') === '1';
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const result = { quality, flights: [], finale: null }, fails = [];
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };

async function open(done) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([qq, d]) => {
    const plots = {}; for (const id of d) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: false } } }));
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: qq, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
    localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
  }, [quality, done]);
  await page.goto(`${app}/?tutorial=0&story=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
  // the share of the ground within R of the camera (story zone, outside the plot square) that is drawn in detail
  await page.evaluate(() => {
    window.__s16cover = (R, step = 40) => {
      const ct = window.__cityTiles, c = window.__debug.camera.position; let n = 0, miss = 0;
      if (!ct) return { n: 0, miss: 0 };   // a build before S0016 (the before shots)
      for (let dx = -R; dx <= R; dx += step) for (let dz = -R; dz <= R; dz += step) { if (dx * dx + dz * dz > R * R) continue; n++; if (!ct.covered(c.x + dx, c.z + dz)) miss++; }
      return { n, miss };
    };
  });
  return { page, errors };
}

for (const [from, to] of hops) {
  const { page, errors } = await open(story.slice(0, story.indexOf(to)));
  await page.evaluate(async (n) => { await window.__debug.loadPlot(n); }, story.indexOf(from)); await page.waitForTimeout(800);
  await page.evaluate(() => {
    const r = window.__fr = { dt: [], calls: [], tris: [], cover: [], t: [] }; let last = 0, k = 0;
    const R = { high: 900, medium: 800, low: 650 }[JSON.parse(localStorage.getItem('skyline_settings_v2')).quality] - 20;
    const f = (now) => { const g = window.__game; if (g.intro) { if (last) { r.dt.push(now - last); const i = window.__debug.info(); r.calls.push(i.calls); r.tris.push(i.triangles); r.t.push(g.intro.t); if (k++ % 6 === 0) r.cover.push({ t: g.intro.t, ...window.__s16cover(R) }); } last = now; } else last = 0; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForSelector(`[data-play="${to}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  const t0 = Date.now();
  await page.evaluate((id) => document.querySelector(`[data-play="${id}"]`).click(), to);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  const loadMs = Date.now() - t0;
  let k = 0;
  for (;;) {
    const st = await page.evaluate(() => (window.__game.intro ? { t: window.__game.intro.t, dur: window.__game.intro.dur } : null));
    if (!st) break;
    if (k < 4 && st.t >= (k + 1) * st.dur / 5) { await page.screenshot({ path: join(out, `${tag}-${quality}-${from}-to-${to}-${k + 1}.png`) }); k++; }
    await page.waitForTimeout(30);
  }
  const fr = await page.evaluate(() => window.__fr), info = await page.evaluate(() => window.__cityTiles?.info() ?? { built: [], shown: [] });
  const miss = fr.cover.reduce((s, c) => s + c.miss, 0), n = fr.cover.reduce((s, c) => s + c.n, 0);
  const rec = { from, to, loadMs, frames: fr.dt.length, p50: +q(fr.dt, 0.5).toFixed(1), p90: +q(fr.dt, 0.9).toFixed(1), max: +Math.max(...fr.dt).toFixed(1), callsMax: Math.max(...fr.calls), callsMed: q(fr.calls, 0.5), trisMax: Math.max(...fr.tris), cover: { samples: n, missing: miss, worst: fr.cover.filter((c) => c.miss).slice(0, 4) }, built: info.built.length, errors: errors.slice(0, 3) };
  console.log(JSON.stringify(rec)); result.flights.push(rec);
  if (miss) fails.push(`${from}->${to}: ${miss} of ${n} ground samples not in detail`);
  if (errors.length) fails.push(`${from}->${to}: page errors`);
  await page.close();
}

if (finale) {
  const { page, errors } = await open(story.slice(0, 4));
  await page.evaluate(async () => { await window.__debug.loadPlot(4); });
  await page.addStyleTag({ content: '.screen { display: none !important }' });   // the finale runs here straight from the title screen; its menu would cover the shots
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await page.evaluate(async () => { const m = await import('/js/story-ui.js'); window.__s16story = m.createStory(window.__game); window.__s16story.runFinale('kosice', 'cathedral', () => {}); });
  await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
  const waitMs = Date.now() - t0;
  // frame times and draw calls over 15 s of the real flyover
  const run = await page.evaluate(() => new Promise((done) => {
    const r = { dt: [], calls: [] }; let last = performance.now();
    const f = (now) => { r.dt.push(now - last); last = now; r.calls.push(window.__debug.info().calls); if (r.dt.length < 900 && window.__game.finale) requestAnimationFrame(f); else done(r); };
    requestAnimationFrame(f);
  }));
  // the whole path: every 2 s, the camera there, everything of the zone it can see in detail
  const dur = await page.evaluate(() => window.__game.finale.dur), cover = [];
  for (let t = 0; t <= dur; t += 2) {
    await page.evaluate((tt) => { window.__game.finale.t = tt; }, t);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    cover.push({ t, ...(await page.evaluate(() => window.__s16cover(3000, 60))) });
    if ([0, 20, 40, 60].includes(t)) { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${tag}-${quality}-finale-${String(t).padStart(2, '0')}s.png`) }); }
  }
  const miss = cover.reduce((s, c) => s + c.miss, 0), n = cover.reduce((s, c) => s + c.n, 0), info = await page.evaluate(() => window.__cityTiles?.info() ?? { built: [], shown: [] });
  const rec = { waitMs, frames: run.dt.length, p50: +q(run.dt.slice(5), 0.5).toFixed(1), p90: +q(run.dt.slice(5), 0.9).toFixed(1), max: +Math.max(...run.dt.slice(5)).toFixed(1), callsMax: Math.max(...run.calls), callsMed: q(run.calls, 0.5), cover: { samples: n, missing: miss }, built: info.built.length, shown: info.shown.length, errors: errors.slice(0, 3) };
  console.log(JSON.stringify({ finale: rec })); result.finale = rec;
  if (miss) fails.push(`finale: ${miss} of ${n} ground samples not in detail`);
  if (errors.length) fails.push('finale: page errors');
  await page.close();
}
writeFileSync(join(out, `${tag}-${quality}.json`), JSON.stringify(result, null, 1));
await browser.close();
console.log(fails.length ? `RESULT FAIL\n  ${fails.join('\n  ')}` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
