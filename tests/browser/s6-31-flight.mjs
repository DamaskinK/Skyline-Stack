// S0006 31: perf and frame strips of the flights (city detail along the flight routes). For each hop: loads the previous plot (the camera starts there), plays the next one
// from the map, records every frame of the flight (rAF delta, draw calls, triangles), ten screenshots. Usage:
// node tests/browser/s6-31-flight.mjs [--app URL] [--out dir] [--quality low|high] [--hops terasa:juzna,hlavna-south:cathedral] [--tag before|after] [--shots 1] [--uncapped 1] [--ts 0.3,1.2] [--query '&corridor=0']
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8026'), out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/31'), quality = opt('quality', 'high'), tag = opt('tag', 'run');
const ts = opt('ts', '').split(',').filter(Boolean).map(Number);   // optional: screenshots at these seconds of the flight instead of ten even ones
const hops = opt('hops', 'terasa:juzna,hlavna-south:cathedral').split(',').map((h) => h.split(':')), shots = opt('shots', '1') === '1'; mkdirSync(out, { recursive: true });
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(opt('uncapped', '0') === '1' ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] });   // --uncapped 1: no vsync cap, so the frame times are what the frames really cost
const result = [];
for (const [from, to] of hops) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([q, done]) => {
    const plots = {}; for (const id of done) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: false } } }));
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  }, [quality, story.slice(0, story.indexOf(to))]);
  await page.goto(`${app}/?tutorial=0${opt('query', '')}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 90000 }); await page.waitForTimeout(1200);
  await page.evaluate(async (n) => { await window.__debug.loadPlot(n); }, story.indexOf(from)); await page.waitForTimeout(800);
  await page.evaluate(() => {
    const r = window.__fr = { dt: [], calls: [], tris: [], t: [], on: false }; let last = 0;
    const f = (now) => { const g = window.__game; if (g.intro) { r.on = true; if (last) { r.dt.push(now - last); const i = window.__debug.info(); r.calls.push(i.calls); r.tris.push(i.triangles); r.t.push(g.intro.t); } last = now; } else { last = 0; } requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForSelector(`[data-play="${to}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  const t0 = Date.now();
  await page.evaluate((id) => document.querySelector(`[data-play="${id}"]`).click(), to);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  const loadMs = Date.now() - t0; const dur = await page.evaluate(() => window.__game.intro.dur);
  const cor = await page.evaluate(async () => { const m = await import('/js/corridor.js'); return m.Corridor.info; });
  let k = 0;
  while (true) {
    if (ts.length) { const st0 = await page.evaluate(() => window.__game.intro ? window.__game.intro.t : -1); if (st0 < 0) break; if (k < ts.length && st0 >= ts[k]) { await page.screenshot({ path: join(out, `${tag}-${quality}-${from}-to-${to}-t${String(ts[k]).replace('.', '_')}.png`) }); k++; } await page.waitForTimeout(5); continue; }
    const st = await page.evaluate(() => window.__game.intro ? { t: window.__game.intro.t, dur: window.__game.intro.dur } : null);
    if (!st) break;
    if (shots && st.t >= k * st.dur / 10 && k < 10) { await page.screenshot({ path: join(out, `${tag}-${quality}-${from}-to-${to}-f${String(k).padStart(2, '0')}.png`) }); k++; }
    await page.waitForTimeout(30);
  }
  const fr = await page.evaluate(() => window.__fr), q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const rec = { from, to, quality, dur: +dur.toFixed(1), loadMs, corridor: cor && { chunks: cor.chunks, length: Math.round(cor.length), buildings: cor.buildings, churches: cor.churches, roads: cor.roads, tris: cor.tris, ms: Math.round(cor.ms) }, frames: fr.dt.length, p50: +q(fr.dt, 0.5).toFixed(1), p95: +q(fr.dt, 0.95).toFixed(1), max: +Math.max(...fr.dt).toFixed(1), callsMax: Math.max(...fr.calls), callsMed: q(fr.calls, 0.5), trisMax: Math.max(...fr.tris), trisMed: q(fr.tris, 0.5), spikes: fr.dt.map((d, i) => [d, fr.t[i]]).filter(([d]) => d > 12).slice(0, 8).map(([d, t]) => `${d.toFixed(0)}ms@${t.toFixed(2)}s`), errors: errors.slice(0, 3) };
  console.log(JSON.stringify(rec)); result.push(rec); await page.close();
}
writeFileSync(join(out, `${tag}-${quality}.json`), JSON.stringify(result, null, 1)); await browser.close();
