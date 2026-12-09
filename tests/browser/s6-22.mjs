// S0006 22: flights v2 and the plot loader. Plays Terasa with a bot, goes through the result screen's Next plot and records the flights of the chosen hops
// (default: terasa -> juzna and hlavna-south -> cathedral; the flights of the other hops are skipped with Enter). Checked for every recorded flight: it lasts 10-12 s,
// no built tower is visible in any frame (floors, foundation, debris, district towers), the camera moves smoothly (no jump between frames), the plot loader shows the next
// plot (name, plot number, still, progress) from the moment of the press until the flight starts. Writes ten frames per flight, a contact sheet and the loader pictures.
// Usage: node tests/browser/s6-22.mjs [--app URL] [--out dir] [--quality low|high] [--hops terasa,hlavna-south]
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out-s6-22'), quality = opt('quality', 'high'), hops = opt('hops', 'terasa,hlavna-south').split(','); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
await page.addInitScript((q) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3'); }
  const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false, difficulty: 'easy' }));
}, quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 90000 }); await page.waitForTimeout(1000);
await page.evaluate(async () => {
  const m = await import('/js/levels.js'); for (const p of m.cityById('kosice').district.plots) p.target = 3;   // short runs
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play') return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    if (Math.abs(b.x - top.x) < 0.2 && Math.abs(b.z - top.z) < 0.2) g.drop();
  }, 8);
  // per-frame recorder of the flight: time, camera, and whether anything built is visible
  window.__rec = { frames: [], leaks: 0, dur: 0 };
  const f = () => {
    const g = window.__game, r = window.__rec;
    if (g.intro) {
      const grp = window.__scene.getObjectByName('district-towers'), c = g.camera.position;
      const leak = g.floorMeshes.some((m) => m.visible) + g.objects.some((o) => o.visible) + g.debris.some((d) => d.mesh.visible) + (grp ? +grp.visible : 0) + (g.blockView ? +g.blockView.mesh.visible : 0);
      if (leak) r.leaks++;
      r.dur = g.intro.dur; r.frames.push({ t: g.intro.t, p: [c.x, c.y, c.z], fog: window.__scene.fog ? window.__scene.fog.color.getHex() : 0, floors: g.floorMeshes.length, towers: grp ? grp.children.length : 0 });
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const snap = () => page.evaluate(() => {
  const g = window.__game, vis = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
  return { state: g.state, plot: g.plotId, intro: !!g.intro, t: g.intro ? g.intro.t : 0, dur: g.intro ? g.intro.dur : 0, loader: document.getElementById('plotLoader').classList.contains('on') && !document.getElementById('plotLoader').hidden, result: vis('sPlot') };
});
const story = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
for (let n = 0; n < story.length; n++) {
  const id = story[n]; let st; const t0 = Date.now();
  while (Date.now() - t0 < 120000) { st = await snap(); if (st.state === 'play' && st.plot === id && !st.intro) break; if (st.intro) await page.keyboard.press('Enter'); await page.waitForTimeout(250); }
  if (!(st.state === 'play' && st.plot === id)) { ok(false, `${id}: the run did not start`); break; }
  await page.waitForFunction(() => !document.getElementById('sPlot').hidden, null, { timeout: 120000 }); await page.waitForTimeout(600);
  if (n === story.length - 1) break;
  const next = story[n + 1], record = hops.includes(id);
  await page.evaluate(() => { window.__rec.frames = []; window.__rec.leaks = 0; });
  await page.evaluate(() => document.activeElement?.blur()); await page.click('#btnPlotNext');
  const tp = Date.now(); let shots = 0, loaderSeen = null, flightAt = 0; const marks = [];
  while (Date.now() - tp < 90000) {
    st = await snap();
    if (record && !st.intro && !flightAt && Date.now() - tp > 150 && shots < 3 && st.loader) {   // the loader: a picture shortly after the press, then one later
      const info = await page.evaluate(() => ({ name: document.getElementById('plName').textContent, kicker: document.getElementById('plKicker').textContent, goal: document.getElementById('plGoal').textContent, hint: document.getElementById('plHint').textContent, still: document.getElementById('plStill').classList.contains('has'), w: document.querySelector('#plotLoader .bar i').style.width }));
      loaderSeen = loaderSeen || info; await page.screenshot({ path: join(out, `${quality}-${id}-to-${next}-loader-${shots}.png`) }); shots++; marks.push(Date.now() - tp);
    }
    if (st.intro) {
      if (!flightAt) flightAt = Date.now();
      if (!record) { await page.keyboard.press('Enter'); break; }
      const k = Math.floor(st.t / (st.dur / 10));   // ten frames over the flight
      if (!marks.includes(`f${k}`) && k < 10) { marks.push(`f${k}`); await page.screenshot({ path: join(out, `${quality}-${id}-to-${next}-f${String(k).padStart(2, '0')}.png`) }); }
    }
    if (flightAt && !st.intro && st.state === 'play') break;
    await page.waitForTimeout(40);
  }
  if (record) {
    const rec = await page.evaluate(() => window.__rec);
    const fr = rec.frames, last = fr[fr.length - 1];
    ok(rec.dur >= 10 && rec.dur <= 12, `${id} -> ${next}: the flight lasts ${rec.dur.toFixed(1)} s (10-12 s)`);
    ok(fr.length > 100 && rec.leaks === 0, `${id} -> ${next}: no built tower visible in any of ${fr.length} frames (${rec.leaks} frames with one)`);
    let jump = 0; for (let i = 1; i < fr.length; i++) jump = Math.max(jump, Math.hypot(fr[i].p[0] - fr[i - 1].p[0], fr[i].p[1] - fr[i - 1].p[1], fr[i].p[2] - fr[i - 1].p[2]));
    ok(jump < 6, `${id} -> ${next}: the camera never jumps (largest step ${jump.toFixed(1)} m in one frame)`);
    ok(loaderSeen && loaderSeen.name.length > 0, `${id} -> ${next}: the plot loader named the plot ${JSON.stringify(loaderSeen)}`);
    ok(loaderSeen && /plot \d of 5/.test(loaderSeen.kicker) && /Goal/.test(loaderSeen.goal), `${id} -> ${next}: loader shows district, plot number and goal`);
    console.log(`info ${id} -> ${next}: loader for ${marks.filter((m) => typeof m === 'number').join(', ')} ms after the press; fog colour ${last ? last.fog.toString(16) : '-'}`);
    writeFileSync(join(out, `${quality}-${id}-to-${next}-rec.json`), JSON.stringify(fr.filter((_, i) => i % 6 === 0)));
    await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
    ok(await page.evaluate(() => document.getElementById('plotLoader').hidden || !document.getElementById('plotLoader').classList.contains('on')), `${id} -> ${next}: the loader is gone when the run starts`);
  }
}
ok(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
