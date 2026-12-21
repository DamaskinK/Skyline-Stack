// S0017 04: the towers the player built stand in every flight. Three runs, every plot finished (Terasa with a crooked tower of special blocks):
//  1. the menu: each plot it shows has the real built towers, its own one too, and no far stand-in (pale box, lit block, mast);
//  2. from the menu into Terasa: the other four plots show their real towers all the way, Terasa itself is the empty site with its crane;
//  3. a flight between plots (--hop, default terasa:kulturpark, past Business centre): every finished plot it passes shows its real tower.
// Every few frames of each flight: no visible far stand-in, the district towers shown, the entered plot without a tower. Shots at the closest pass of each tower.
// node tests/browser/s17-flights.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--hop terasa:kulturpark] [--parts menu,enter,hop] [--out dir] [--tag after]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8054'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run');
const out = opt('out', 'work/tasks/S0017-terasa-tower-and-xmas/shots'), [hopFrom, hopTo] = opt('hop', 'terasa:kulturpark').split(':');
const parts = opt('parts', 'menu,enter,hop').split(',');
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const fails = [], ok = (n, c, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${info ? ' ' + info : ''}`); if (!c) fails.push(n); };
const shot = (page, s) => page.screenshot({ path: join(out, `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-flight-${s}.png`) });
const terasa = { k: [], x: [], z: [], crown: true };
for (let i = 0; i < 14; i++) { terasa.k.push({ 3: 'heavy', 7: 'golden', 10: 'bouncy', 12: 'light' }[i] ?? 'normal'); terasa.x.push(+(Math.sin(i * 1.3) * 0.6).toFixed(2)); terasa.z.push(+(Math.cos(i * 0.9) * 0.4).toFixed(2)); }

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
  // what the scene holds now: visible far stand-ins, the real towers by plot with their centre, whether the district group and the run's own floors are shown
  await page.evaluate(async () => {
    window.__s17Box3 = (await import('three')).Box3;
    window.__s17t = () => {
      const s = window.__debug.scene, r = { far: 0, group: true, real: {}, floorsShown: 0 };
      s.traverse((o) => {
        if (/^far-towers/.test(o.name) && o.visible && o.count !== 0) r.far++;
        if (o.name === 'district-towers') r.group = o.visible;
        const m = /^district-tower-(.+)$/.exec(o.name);
        if (m && o.visible) {   // the centre of its world bounds (the group sits at the scene origin, the meshes carry the plot offset)
          if (!o.userData.s17c) { const b = new window.__s17Box3().setFromObject(o); o.userData.s17c = { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }; }
          r.real[m[1]] = o.userData.s17c;
        }
      });
      for (const m of window.__game.floorMeshes) if (m.visible) r.floorsShown++;
      return r;
    };
  });
  return { page, errors };
}
// watches a running flight: checks every 30 ms, keeps the closest pass of each real tower in the frame, shoots there afterwards
async function watchFlight(page, entered, label) {
  const near = {}, bad = { far: 0, hidden: 0, entered: 0, floors: 0 }, seen = new Set(); let n = 0;
  for (;;) {
    const s = await page.evaluate(() => {
      const g = window.__game; if (!g.intro) return null;
      const cam = window.__debug.camera, c = cam.position, t = window.__s17t(), d = {};
      for (const [id, p] of Object.entries(t.real)) {   // only while the tower (its middle, 25 m up) is well inside the frame
        const v = c.clone().set(p.x, 25, p.z).project(cam);
        if (v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9) d[id] = Math.hypot(c.x - p.x, c.z - p.z);
      }
      return { t: g.intro.t, dur: g.intro.dur, ...t, d };
    });
    if (!s) break;
    n++; if (s.far) bad.far++; if (!s.group) bad.hidden++; if (s.real[entered]) bad.entered++; if (s.floorsShown) bad.floors++;
    for (const id of Object.keys(s.real)) seen.add(id);
    for (const [id, d] of Object.entries(s.d)) if (!near[id] || d < near[id].d) near[id] = { t: s.t, d };
    await page.waitForTimeout(30);
  }
  console.log(`INFO ${label}: ${n} samples, towers ${[...seen].join()}, closest ${JSON.stringify(Object.fromEntries(Object.entries(near).map(([k, v]) => [k, `${Math.round(v.d)} m at ${v.t.toFixed(1)} s`])))}`);
  ok(`${label}: no far stand-in in any frame`, bad.far === 0, `${bad.far} of ${n}`);
  ok(`${label}: the district towers are shown in every frame`, bad.hidden === 0, `${bad.hidden} of ${n}`);
  ok(`${label}: the entered plot (${entered}) has no tower, only its site`, bad.entered === 0 && bad.floors === 0, `${bad.entered} tower / ${bad.floors} floor frames`);
  ok(`${label}: every other finished plot has its real tower`, story.filter((id) => id !== entered).every((id) => seen.has(id)), [...seen].join());
  return near;
}
// replays the flight from the start and stops at time t (the flight is deterministic: its pose depends on intro.t only)
async function shootAt(page, t, s) { await page.evaluate((tt) => { const g = window.__game; if (g.intro) g.intro.t = tt; }, t); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.waitForTimeout(250); await shot(page, s); }
// `hop`: the flight leaves from the plot on screen as after a finished run (the game is not in the menu), not the local approach the menu gets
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

// 1. the menu
if (parts.includes('menu')) {
  const { page, errors } = await open();
  for (let i = 0; i < story.length; i++) {
    await page.evaluate(async (k) => { await window.__menu.preview(k, 0, 0.3); }, i); await page.waitForTimeout(600);
    const s = await page.evaluate(() => ({ plot: window.__menu.stats.plot, ...window.__s17t() }));
    ok(`menu over ${s.plot}: real towers on all five finished plots, no far stand-in`, s.far === 0 && s.group && story.every((id) => s.real[id]), `${Object.keys(s.real).join()} far ${s.far}`);
    if (i === 0) await shot(page, `menu-${s.plot}`);
  }
  ok('menu: no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.close();
}
// 2. from the menu into Terasa
if (parts.includes('enter')) {
  const { page, errors } = await open();
  await play(page, 'terasa');
  const near = await watchFlight(page, 'terasa', 'menu to Terasa');
  await page.close();
  const p2 = await open(); await play(p2.page, 'terasa'); await freeze(p2.page, true);
  const dur = await p2.page.evaluate(() => window.__game.intro.__dur);
  for (const k of [1, 2, 3, 4]) await shootAt(p2.page, dur * k / 5, `menu-to-terasa-${k}`);
  for (const [id, n] of Object.entries(near)) if (n.d < 1500) await shootAt(p2.page, n.t, `menu-to-terasa-pass-${id}`);
  ok('menu to Terasa: no page errors', errors.length === 0 && p2.errors.length === 0, [...errors, ...p2.errors].slice(0, 2).join(' | '));
  await p2.page.close();
}
// 3. a flight between plots
if (parts.includes('hop')) {
  const { page, errors } = await open();
  await startAt(page, hopFrom);
  await play(page, hopTo, true);
  const near = await watchFlight(page, hopTo, `${hopFrom} to ${hopTo}`);
  await page.close();
  const passed = Object.entries(near).filter(([, n]) => n.d < 1500);
  ok(`${hopFrom} to ${hopTo}: has at least two finished towers in the frame within 1500 m`, passed.length >= 2, passed.map(([id, n]) => `${id} ${Math.round(n.d)} m`).join(', '));
  const p2 = await open();
  await startAt(p2.page, hopFrom);
  await play(p2.page, hopTo, true); await freeze(p2.page, true);
  for (const [id, n] of passed) await shootAt(p2.page, n.t, `${hopFrom}-to-${hopTo}-pass-${id}`);
  ok(`${hopFrom} to ${hopTo}: no page errors`, errors.length === 0 && p2.errors.length === 0, [...errors, ...p2.errors].slice(0, 2).join(' | '));
  await p2.page.close();
}
await browser.close();
console.log(fails.length ? `RESULT FAIL\n  ${fails.join('\n  ')}` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
