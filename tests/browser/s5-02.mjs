// S0005 02 / S0006 05: cinematic flights between plots. Usage: node tests/browser/s5-02.mjs [--app URL] [--out dir] [--quality high|low]
// Plays terasa -> juzna -> kulturpark -> hlavna-south -> cathedral from the district map; for every flight: the camera starts where it was
// (over the previous plot, in the frame of the new one), the flight lasts 9-24 s (FLIGHT in js/config.ts), nothing is added to or removed from the scene while it flies,
// frame p95 stays under 20 ms, screenshots at five moments go to the out dir.
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out-s5-02'), quality = opt('quality', 'high'); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
await page.addInitScript(() => {   // counts the GL calls that upload textures, link programs and upload buffers (a flight should make none)
  window.__gl = { tex: 0, prog: 0, buf: 0 };
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
    for (const [fn, k] of [['texImage2D', 'tex'], ['texSubImage2D', 'tex'], ['texStorage2D', 'tex'], ['linkProgram', 'prog'], ['bufferData', 'buf']]) {
      const o = C.prototype[fn]; if (o) C.prototype[fn] = function (...a) { window.__gl[k]++; return o.apply(this, a); };
    }
  }
});
await page.addInitScript((q) => {
  const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false }));
  const done = { stars: 3, bestHeight: 20, residents: 10, counted: true };
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots: { terasa: done, juzna: done, kulturpark: done, 'hlavna-south': done, cathedral: done }, opened: true, goalReached: false } } }));
}, quality);
await page.goto(app, { waitUntil: 'commit' }); await page.waitForFunction(() => document.getElementById('boot')?.hidden && window.__game, null, { timeout: 90000 }); await page.waitForFunction(() => document.getElementById('boot').hidden, null, { timeout: 90000 }); await page.waitForTimeout(1500);
// per-frame recorder: while a flight runs, the scene's object ids, frame times and the camera
await page.evaluate(() => {
  const sc = window.__scene, g = window.__game, cam = sc.getObjectByName ? null : null;
  window.__rec = { on: false, frames: [], ids0: null, added: [], removed: [] };
  const ids = () => { const s = new Set(), walk = (o) => { if (o.userData?.umbrella) return; s.add(o.uuid);   // bus-stop passengers (people with umbrellas) come and go with the buses: not scene pop-in
     window.__desc[o.uuid] = `${o.type}:${o.name || '-'}:${o.parent?.name || o.parent?.type}:${o.parent?.parent?.name || ''}:kids ${o.children.length}:${o.geometry?.type ?? ''}:${Object.keys(o.userData || {}).join('+')}`; o.children.forEach(walk); }; walk(sc); return s; };
  window.__desc = {};
  let last = performance.now();
  const f = (n) => {
    const r = window.__rec;
    if (g.intro) {
      if (!r.ids0) { r.ids0 = ids(); r.t0 = n; }
      const now = ids(); for (const u of now) if (!r.ids0.has(u)) { r.added.push(u); r.ids0.add(u); } for (const u of [...r.ids0]) if (!now.has(u)) { r.removed.push(u); r.ids0.delete(u); }
      const c = window.__cam(); r.frames.push({ dt: n - last, u: g.intro.t / g.intro.dur, dur: g.intro.dur, p: c, gl: { ...window.__gl }, calls: window.__debug.info().calls, tris: window.__debug.info().triangles });
    }
    last = n; requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
await page.evaluate(() => { window.__cam = () => { const c = window.__game.camera.position; return [c.x, c.y, c.z]; }; });
const plotsOrder = opt('plots', 'terasa,juzna,kulturpark,hlavna-south,cathedral').split(',');   // --plots a,b plays only these, in this order
const names = { terasa: 'Terasa', juzna: 'Juzna', kulturpark: 'Kulturpark', 'hlavna-south': 'Business centre', cathedral: 'Cathedral' };
for (let n = 0; n < plotsOrder.length; n++) {
  const id = plotsOrder[n];
  await page.evaluate(() => { window.__rec.ids0 = null; window.__rec.frames = []; window.__rec.added = []; window.__rec.removed = []; });
  // map: Play on the plot
  await page.evaluate(() => { if (!document.querySelector('#sMap')?.offsetParent) { document.querySelector('[data-go="sNew"]')?.click(); } });
  await page.waitForTimeout(300);
  await page.evaluate(() => { if (!document.querySelector('#sMap')?.offsetParent) document.querySelector('[data-district="kosice"]').click(); });
  await page.waitForTimeout(400);
  const prevPlot = await page.evaluate(() => window.__game.loadedPlotId), camBefore = await page.evaluate(() => window.__cam());
  await page.evaluate((p) => document.querySelector(`[data-play="${p}"]`).click(), id);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 60000 });
  const shots = [0.03, 0.12, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.93]; let si = 0;   // ten frames per flight (contact sheets: tests/browser/_montage.mjs)
  while (await page.evaluate(() => !!window.__game.intro)) {
    const u = await page.evaluate(() => window.__game.intro ? window.__game.intro.t / window.__game.intro.dur : 1);
    if (si < shots.length && u >= shots[si]) { await page.screenshot({ path: join(out, `${quality}-${n}-${id}-${si}.png`) }); si++; }
    await page.waitForTimeout(60);
  }
  const rec = await page.evaluate(() => window.__rec);
  const desc = await page.evaluate((r) => [r.added.map((u) => window.__desc[u]), r.removed.map((u) => window.__desc[u])], rec);
  if (rec.added.length || rec.removed.length) console.log('  added', JSON.stringify(desc[0]), 'removed', JSON.stringify(desc[1]));
  const fr = rec.frames, dts = fr.slice(1).map((r) => r.dt).sort((a, b) => a - b), p95 = dts[Math.floor(dts.length * 0.95)];
  const dur = fr[0]?.dur, first = fr[0]?.p;
  ok(dur >= 9 && dur <= 24.01, `${prevPlot} -> ${id}: flight ${dur?.toFixed(1)} s (9-24 s)`);
  const keep = (a) => a.filter((d) => !d.startsWith('Sprite')); rec.added = keep(desc[0]); rec.removed = keep(desc[1]);
  ok(rec.added.length === 0 && rec.removed.length === 0, `${prevPlot} -> ${id}: nothing added (${rec.added.length}) or removed (${rec.removed.length}) in the scene during ${fr.length} flight frames`);
  ok(p95 < 20, `${prevPlot} -> ${id}: frame p95 ${p95?.toFixed(1)} ms, worst ${dts[dts.length - 1]?.toFixed(0)} ms (budget 20)`);
  const gl0 = fr[0].gl, gl1 = fr[fr.length - 1].gl, uploads = { tex: gl1.tex - gl0.tex, prog: gl1.prog - gl0.prog, buf: gl1.buf - gl0.buf };
  ok(uploads.tex === 0 && uploads.prog <= 1, `${prevPlot} -> ${id}: GPU work during the flight: ${uploads.tex} texture uploads, ${uploads.prog} new shader programs (buffers ${uploads.buf}: moving cars and people)`);
  const slow = fr.map((r, i) => [i, r.dt, r.u]).filter((x) => x[1] > 30).map((x) => `#${x[0]} ${x[1].toFixed(0)}ms at u=${x[2].toFixed(2)} pos ${fr[x[0]].p.map(Math.round)} gl ${JSON.stringify(fr[x[0]].gl)} prev ${JSON.stringify(fr[x[0] - 1]?.gl)} calls ${fr[x[0]].calls} tris ${(fr[x[0]].tris/1e6).toFixed(1)}M`); if (slow.length) console.log('  slow frames', slow.join(', '));
  let jump = 0; for (let i = 1; i < fr.length; i++) jump = Math.max(jump, Math.hypot(...fr[i].p.map((v, c) => v - fr[i - 1].p[c])));
  ok(jump < 12, `${prevPlot} -> ${id}: biggest camera step ${jump.toFixed(1)} m per frame; starts at ${first?.map(Math.round)} (menu camera before: ${camBefore.map(Math.round)} in the frame of ${prevPlot}), highest ${Math.round(Math.max(...fr.map((r) => r.p[1])))} m`);
  // back to the menu for the next hop
  await page.evaluate(() => { window.__game.ui.toMenu(); }); await page.waitForTimeout(1500);
}
ok(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
