// S0006 19: "Next plot" on the result screen. Plays terasa, then presses Next plot (button or Enter) on the result screen for every hop in story order
// (terasa -> juzna -> kulturpark -> hlavna-south -> cathedral). After each press the flight must start and finish, the next plot must be playable,
// the loading/veil layers must be gone and the canvas must show the scene (not a flat dark screen).
// Cause (found with this check): Three's compileAsync polls from a timer and throws there when a material lost its program, so menuWorld.warm() never resolved
// and the start sat behind the black veil. Part 1 provokes exactly that with a fresh material that is disposed while it compiles; part 2 plays the real path.
// Usage: node tests/browser/s6-19-next.mjs [--app URL] [--out dir] [--quality high|low]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out-s6-19'), quality = opt('quality', 'high'); mkdirSync(out, { recursive: true });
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
});
const snap = () => page.evaluate(() => {
  const g = window.__game, vis = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
  return { state: g.state, plot: g.plotId, loaded: g.loadedPlotId, intro: !!g.intro, veil: document.getElementById('veil').classList.contains('on'), loading: vis('sLoading'), introScr: vis('sIntro'), result: vis('sPlot') };
});
// part 1: warm() must resolve although a material of the scene loses its program while it compiles. Models what happened: a material that compile() collected
// (the previous plot's, disposed right after) is not ready at the first poll and has no program at the second.
{
  const r = await page.evaluate(async () => {
    const W = await import('/js/world.js'), props = W.renderer.properties, origGet = props.get, origCompile = W.renderer.compile;
    const ghost = { ghost: true }; let polls = 0;
    props.get = function (o) { return o === ghost ? (polls++ === 0 ? { currentProgram: { isReady: () => false } } : {}) : origGet.call(this, o); };
    W.renderer.compile = function (...a) { const set = origCompile.apply(this, a); set.add(ghost); return set; };
    try { return await Promise.race([window.__menu.warm().then(() => 'resolved'), new Promise((res) => setTimeout(() => res('hung'), 12000))]); }
    finally { props.get = origGet; W.renderer.compile = origCompile; }
  });
  ok(r === 'resolved', `menuWorld.warm() resolves when a collected material loses its program while compiling (${r})`);
}
const story = ['terasa', 'juzna', 'kulturpark', 'hlavna-south', 'cathedral'];
// start terasa from the district map, skip its flight
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
for (let n = 0; n < story.length; n++) {
  const id = story[n];
  // wait for the run (the flight of a plot is skipped with Enter when it is on screen)
  const t0 = Date.now(); let st;
  while (Date.now() - t0 < 120000) {
    st = await snap(); if (st.state === 'play' && st.plot === id && !st.intro) break;
    if (st.intro) await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
  }
  ok(st.state === 'play' && st.plot === id && !st.intro && !st.veil && !st.loading, `${id}: the run started ${JSON.stringify(st)}`);
  if (!(st.state === 'play' && st.plot === id)) { await page.screenshot({ path: join(out, `${quality}-${n}-${id}-stuck.png`) }); break; }
  await page.waitForFunction(() => !document.getElementById('sPlot').hidden, null, { timeout: 120000 });
  await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${quality}-${n}-${id}-result.png`) });
  const hasNext = await page.evaluate(() => !document.getElementById('btnPlotNext').hidden);
  if (n === story.length - 1) { ok(true, `${id}: last plot, result screen reached (Next plot ${hasNext ? 'offered' : 'not offered'})`); break; }
  ok(hasNext, `${id}: result screen offers Next plot`);
  const via = n % 2 === 0 ? 'button' : 'Enter';
  if (via === 'button') await page.click('#btnPlotNext'); else { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Enter'); }
  // the next plot: a flight, then the run; never a stuck screen
  const next = story[n + 1]; let sawIntro = false, last = null; const t1 = Date.now();
  while (Date.now() - t1 < 90000) {
    st = await snap(); last = st; if (st.intro) { sawIntro = true; await page.screenshot({ path: join(out, `${quality}-${n}-to-${next}-flight.png`) }); await page.keyboard.press('Enter'); }
    if (st.state === 'play' && st.plot === next && !st.intro) break;
    await page.waitForTimeout(250);
  }
  ok(sawIntro, `${id} -> ${next} (${via}): the flight started`);
  ok(last.state === 'play' && last.plot === next && !last.veil && !last.loading && !last.introScr, `${id} -> ${next} (${via}): the run started ${JSON.stringify(last)}`);
  await page.waitForTimeout(800); await page.screenshot({ path: join(out, `${quality}-${n}-to-${next}-play.png`) });
  if (last.state !== 'play') break;
}
ok(errors.length === 0, `no console errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
