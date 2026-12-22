// S0033 01: draw calls outside plain play, with the objects that make them. Every frame is counted; for the worst frame of each scene the calls are listed by object.
//   play / snow / rain / storm / typhoon / fog / sandstorm  every plot, towers of --floors, the three play cameras, clear or that weather
//   flight       from the menu into every plot, and the four hops of the story, in real time
//   finale       the flyover with every plot finished (stepped, 0.5 s)
// node tests/browser/s33-calls.mjs [--app URL] [--quality low|high] [--xmas 0|1] [--parts play,snow,flight,finale] [--plots 0,1,2,3,4] [--floors 0,12,30,50] [--top 12] [--cap 265] [--shots dir --tag x]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8071'), quality = opt('quality', 'low'), xmas = opt('xmas', '0'), parts = opt('parts', 'play,snow,flight,finale').split(','), plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
const floors = opt('floors', '0,12,30,50').split(',').map(Number), top = +opt('top', 12), cap = +opt('cap', quality === 'low' ? 265 : 1143), shots = opt('shots', ''), tag = opt('tag', 'run');
const ids = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const errors = [], over = []; let page;
async function open(done) {
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await page.addInitScript(([q, ids, done]) => {
    const plots = {}, k = Array.from({ length: 14 }, (_, i) => ({ 3: 'heavy', 7: 'golden', 10: 'bouncy', 12: 'light' })[i] ?? 'normal');       // every finished tower has each special floor: the most materials
    if (done) for (const id of ids) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true, tower: { k, x: k.map((_, i) => +(Math.sin(i * 1.3) * 0.6).toFixed(2)), z: k.map((_, i) => +(Math.cos(i * 0.9) * 0.4).toFixed(2)), crown: true } };
    const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: done } } });
    localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
    localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
  }, [quality, ids, done]);
  await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
  // counts the calls of a frame by object: the nearest three named parents and the material
  await page.evaluate(async () => {
    const { renderer } = await import('/js/world.js'), base = renderer.renderBufferDirect.bind(renderer); let cur = new Map();
    const nameOf = (o, m) => { const n = []; for (let p = o; p && p.parent; p = p.parent) if (p.name && p.name !== 'level' && n.length < 3) n.push(p.name); return `${n.reverse().join('/') || o.type}[${m.name || m.type}]`; };
    renderer.renderBufferDirect = (cam, sc, geo, mat, obj, grp) => { const k = obj.isMesh && !obj.parent && !obj.name ? 'post' : nameOf(obj, mat); cur.set(k, (cur.get(k) || 0) + 1); base(cam, sc, geo, mat, obj, grp); };
    const W = window.__s33 = { on: false, max: 0, map: null, at: null, all: [], where: () => null, reset() { W.max = 0; W.map = null; W.all = []; W.on = true; } };
    const f = () => { requestAnimationFrame(f); const c = window.__debug.info().calls; if (W.on) { W.all.push(c); if (c > W.max) { W.max = c; W.map = [...cur]; W.at = W.where(); } } cur = new Map(); };
    requestAnimationFrame(f);
  });
}
const reset = (w) => page.evaluate((s) => { window.__s33.where = new Function(`return ${s}`); window.__s33.reset(); }, w);
async function report(label) {
  const r = await page.evaluate(() => { const W = window.__s33, s = [...W.all].sort((a, b) => a - b); W.on = false; return { max: W.max, at: W.at, med: s[s.length >> 1], n: s.length, map: W.map ?? [] }; });
  if (r.max > cap) over.push(`${label} ${r.max}`);
  console.log(`${r.max > cap ? 'OVER' : 'ok  '} ${label}: max ${r.max} at ${JSON.stringify(r.at)} median ${r.med} (${r.n} frames)`);
  if (top) { const by = r.map.sort((a, b) => b[1] - a[1]), g = {}; for (const [k, v] of by) { const t = k.split(/[/[]/)[0]; g[t] = (g[t] || 0) + v; } console.log(`       groups ${Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${k} ${v}`).join(' · ')}`); if (args.includes('--v')) for (const [k, v] of by.slice(0, 400)) console.log(`       ${String(v).padStart(4)}  ${k}`); }
  return r;
}
const shot = async (s) => { if (shots) await page.screenshot({ path: join(shots, `${tag}-${quality}-${xmas === '1' ? 'xmas' : 'normal'}-${s}.png`) }); };

for (const kind of ['play', 'snow', 'rain', 'storm', 'typhoon', 'fog', 'sandstorm']) if (parts.includes(kind)) {
  await open(false);
  for (const p of plots) {
    await page.evaluate((n) => window.__debug.loadPlot(n), p);
    await page.evaluate(([id, wx]) => { window.__game.startCustom({ location: id, weather: wx, target: 50 }); document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; }); }, [ids[p], kind === 'play' ? 'clear' : kind]);
    for (const n of floors) {
      // the tower grows fast: the steps of the simulation run without waiting, every block is let go over the middle
      await page.evaluate((n) => new Promise((done) => {
        const g = window.__game, DT = window.__CFG.DT; let guard = 0;
        const f = () => { for (let i = 0; i < 400 && g.state === 'play' && g.tower.n < n; i++) { const b = g.block, T = g.tower; if (b?.state === 'hang') { const t = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - t.x) < 0.12 && Math.abs(b.z - t.z) < 0.12) g.drop(); g.run.lives = 5; } g.step(DT); } if (g.state === 'play' && g.tower.n < n && guard++ < 3000) requestAnimationFrame(f); else done(); };
        f();
      }), n);
      if (await page.evaluate(() => window.__game.state) !== 'play') { console.log(`     ${kind} ${ids[p]}: the run ended before ${n} floors`); break; }
      await page.waitForTimeout(4500);       // the dust of the fast build is gone
      await reset(`({ cam: window.__game.camMode, floor: window.__game.tower?.n })`);
      // then real time: in every camera the bot lands two floors (dust, sparks, residents moving in), a third one misses (debris)
      for (const m of [0, 1, 2]) {
        await page.evaluate((m) => new Promise((done) => {
          const g = window.__game, from = g.tower.n, t0 = performance.now(); g.camMode = m; let missed = false;
          const f = () => {
            const b = g.block, T = g.tower;
            if (g.state !== 'play' || performance.now() - t0 > 16000) return done();
            if (b?.state === 'hang') { g.run.lives = 5; const t = T.n ? T.top() : { x: T.bx, z: T.bz }, d = Math.hypot(b.x - t.x, b.z - t.z); if (T.n < from + 2 ? d < 0.2 : d > window.__CFG.W * 1.05) { g.drop(); if (T.n >= from + 2) missed = true; } }
            if (missed && !window.__s33t) window.__s33t = performance.now(); if (missed && performance.now() - window.__s33t > 2500) { window.__s33t = 0; return done(); }
            requestAnimationFrame(f);
          };
          window.__s33t = 0; f();
        }), m);
        await shot(`${kind}-${ids[p]}-f${n}-m${m}`);
      }
      await page.evaluate(() => { window.__game.camMode = 0; });
      await report(`${kind} ${ids[p]} ${n} floors`);
    }
  }
  await page.close();
}
if (parts.includes('flight')) {
  await open(true);
  const fly = async (id, from) => {
    if (from) { await page.evaluate((n) => window.__debug.loadPlot(n), ids.indexOf(from)); await page.evaluate((pid) => { window.__game.startPlot('kosice', pid); window.__game.state = 'over'; document.getElementById('hud').hidden = true; }, from); await page.waitForTimeout(1000); }
    await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
    await page.waitForSelector(`[data-play="${id}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
    await page.evaluate(([pid, h]) => { if (h) window.__game.state = 'over'; document.querySelector(`[data-play="${pid}"]`).click(); }, [id, !!from]);
    await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
    await reset(`(window.__game.intro ? +window.__game.intro.t.toFixed(1) : 'end')`);
    await page.waitForFunction(() => !window.__game.intro, null, { timeout: 120000 }); await page.waitForTimeout(1500);
    const r = await report(`flight ${from ? `${from} to ${id}` : `menu to ${id}`}`);
    await page.close(); await open(true); return r;
  };
  for (const p of plots) await fly(ids[p]);
  for (const p of plots) if (p) await fly(ids[p], ids[p - 1]);
  if (plots.includes(0) && plots.includes(2)) await fly('kulturpark', 'terasa');
  await page.close();
}
if (parts.includes('finale')) {
  await open(true);
  await page.evaluate(() => window.__debug.loadPlot(4)); await page.addStyleTag({ content: '.screen { display: none !important }' });
  await page.evaluate(async () => { const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); });
  await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
  await reset(`(window.__game.finale ? +window.__game.finale.t.toFixed(1) : 'end')`);
  const dur = await page.evaluate(() => window.__game.finale.dur), per = [];
  await page.waitForTimeout(8000);
  for (let t = 0; t < dur - 0.5; t += 0.5) {
    per.push(await page.evaluate(async (t) => { window.__game.finale.t = t; for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); return window.__debug.info().calls; }, t));
    if (shots && t % 5 === 0) await shot(`finale-${String(t).padStart(2, '0')}s`);
  }
  await report('finale'); console.log(`       every 0.5 s: ${per.join(' ')}`);
  await page.close();
}
await browser.close();
console.log(errors.length ? `errors: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : 'console errors: none');
console.log(over.length ? `RESULT FAIL over ${cap}: ${over.join(' · ')}` : 'RESULT PASS');
process.exit(over.length || errors.length ? 1 : 0);
