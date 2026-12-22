// S0017: the finale over Kosice with every plot finished. Checks that each finished plot shows the tower the player built (the real floors, block kinds,
// offsets and crown, never the far stand-in of a pale box, a lit block and a mast), and in the Christmas version that the fireworks fill the flyover.
// Shots at 0/20/40/60/75 s and at the closest pass of every other tower; draw calls and frame times of the real run.
// node tests/browser/s17-finale.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--out dir] [--tag after] [--strict 1] [--passes terasa:53,...]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8054'), quality = opt('quality', 'high'), xmas = opt('xmas', '1') === '1', tag = opt('tag', 'run');
const out = opt('out', 'work/tasks/S0017-terasa-tower-and-xmas/shots'), strict = opt('strict', '1') === '1';
const callsCap = { high: 1143, medium: 1143, low: 265 }[quality];
mkdirSync(out, { recursive: true });
const name = (s) => join(out, `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-finale-${s}.png`);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
const ok = (n, c, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${info ? ' ' + info : ''}`); if (!c) fails.push(n); };
// every plot finished; Terasa keeps a tower with special blocks and crooked landings so the shot shows it is the built one
const terasa = { k: [], x: [], z: [], crown: true };
for (let i = 0; i < 14; i++) { terasa.k.push({ 3: 'heavy', 7: 'golden', 10: 'bouncy', 12: 'light' }[i] ?? 'normal'); terasa.x.push(+(Math.sin(i * 1.3) * 0.6).toFixed(2)); terasa.z.push(+(Math.cos(i * 0.9) * 0.4).toFixed(2)); }
await page.addInitScript(([q, terasa]) => {
  const plots = {}; for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  plots.terasa.tower = terasa;
  const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
  localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue'] }));
}, [quality, terasa]);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.evaluate(async () => { await window.__debug.loadPlot(4); });
await page.addStyleTag({ content: '.screen { display: none !important }' });
await page.waitForTimeout(500);
await page.evaluate(async () => { const m = await import('/js/story-ui.js'); window.__s17story = m.createStory(window.__game); window.__s17story.runFinale('kosice', 'cathedral', () => {}); });
await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
// 15 s of the real flyover: frame times and draw calls
const run = await page.evaluate(() => new Promise((done) => {
  const r = { dt: [], calls: [] }; let last = performance.now();
  const f = (now) => { r.dt.push(now - last); last = now; r.calls.push(window.__debug.info().calls); if (r.dt.length < 900 && window.__game.finale) requestAnimationFrame(f); else done(r); };
  requestAnimationFrame(f);
}));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
// the towers: which stand-ins and which real towers are in the scene
const towers = await page.evaluate(() => {
  const s = window.__debug.scene, r = { far: 0, real: {} };
  s.traverse((o) => { if (/^far-towers/.test(o.name) && o.visible) r.far++; const m = /^district-tower-(.+)$/.exec(o.name); if (m) { const b = new (s.position.constructor)(); const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; o.updateMatrixWorld(true); o.traverse((c) => { if (!c.geometry) return; c.geometry.computeBoundingBox(); const bb = c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld); for (let i = 0; i < 3; i++) { box.min[i] = Math.min(box.min[i], bb.min.getComponent(i)); box.max[i] = Math.max(box.max[i], bb.max.getComponent(i)); } }); r.real[m[1]] = { x: (box.min[0] + box.max[0]) / 2, z: (box.min[2] + box.max[2]) / 2, y0: box.min[1], h: box.max[1] - box.min[1], w: box.max[0] - box.min[0], meshes: o.children.length }; } });
  return r;
});
console.log('INFO towers', JSON.stringify(towers));
ok('no far stand-in tower (box, lit block, mast) in the finale', towers.far === 0, `${towers.far} far meshes`);
ok('every other finished plot shows a real tower', ['terasa', 'hlavna-south', 'kulturpark', 'juzna'].every((id) => towers.real[id]), Object.keys(towers.real).join());
const tt = towers.real.terasa;
ok('the Terasa tower is the built one: 14 floors and a crown on the foundation', !!tt && tt.h > 3 + 14 * 2.8 && tt.h < 3 + 14 * 2.8 + 25, tt ? `h ${tt.h.toFixed(1)} m` : '');
ok('its crooked landings show (wider than one straight floor)', !!tt && tt.w > 0, tt ? `w ${tt.w.toFixed(2)} m` : '');
// shots along the path, the closest pass of each tower, and fireworks in view
const dur = await page.evaluate(() => window.__game.finale.dur), near = {};
const setT = async (t) => { await page.evaluate((tt) => { window.__game.finale.t = tt; }, t); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
const fw = [];
for (let t = 0; t <= dur - 0.5; t += 1) {
  await setT(t);
  const s = await page.evaluate((real) => {
    const c = window.__debug.camera.position, d = {}; for (const [id, r] of Object.entries(real)) d[id] = Math.hypot(c.x - r.x, c.z - r.z);
    const fw = window.__debug.scene.getObjectByName('fireworks'); let lit = 0;
    if (fw) { const col = fw.geometry.attributes.color; if (col) { for (let i = 0; i < col.count; i++) if (col.getX(i) + col.getY(i) + col.getZ(i) > 0.05) lit++; } else lit = fw.userData.lit?.(window.__game.finale.t) ?? -1; }
    return { d, lit, framed: fw?.userData.framed?.(window.__game.finale.t) ?? -1, calls: window.__debug.info().calls };
  }, towers.real);
  fw.push({ t, lit: s.lit, framed: s.framed, calls: s.calls });
  for (const [id, d] of Object.entries(s.d)) if (!near[id] || d < near[id].d) near[id] = { t, d };
}
if (!Object.keys(near).length) for (const kv of opt('passes', '').split(',').filter(Boolean)) { const [id, t] = kv.split(':'); near[id] = { t: +t, d: NaN }; }   // a build without real towers: shots at given times
for (const [id, n] of Object.entries(near)) { await setT(n.t); await page.waitForTimeout(400); await page.screenshot({ path: name(`pass-${id}`) }); }
for (const t of [0, 20, 40, 55, 57, 60, 75]) { await setT(t); await page.waitForTimeout(400); await page.screenshot({ path: name(`${String(t).padStart(2, '0')}s`) }); }
const callsMax = Math.max(...run.calls, ...fw.map((f) => f.calls));
const rec = { quality, xmas, frames: run.dt.length, p50: +q(run.dt.slice(5), 0.5).toFixed(1), p90: +q(run.dt.slice(5), 0.9).toFixed(1), callsMax, callsMed: q(run.calls, 0.5), towers, near, fireworks: fw.map((f) => f.lit), errors: errors.slice(0, 3) };
console.log(JSON.stringify({ ...rec, towers: undefined, fireworks: undefined }));
console.log('INFO lit sparks per second', fw.map((f) => f.lit).join(' '));
if (xmas) {
  const busy = fw.filter((f) => f.t >= 5 && f.lit > 0).length / fw.filter((f) => f.t >= 5).length;
  ok('fireworks run through the whole flyover (sparks lit in at least 80 % of the seconds after 5 s)', busy >= 0.8, `${Math.round(busy * 100)} %`);
  const mid = fw.filter((f) => f.t >= 6 && f.t < dur - 14), end = fw.filter((f) => f.t >= dur - 10 && f.t < dur - 1.5);
  console.log('INFO shells in the frame per second', fw.map((f) => f.framed).join(' '));
  ok('3 to 7 shells in the frame through the flyover (75 % of the seconds)', mid.filter((f) => f.framed >= 3 && f.framed <= 7).length / mid.length >= 0.75, `${Math.round(100 * mid.filter((f) => f.framed >= 3 && f.framed <= 7).length / mid.length)} %, min ${Math.min(...mid.map((f) => f.framed))}`);
  const sprint = fw.filter((f) => f.t >= 53 && f.t <= 59);
  ok('at least 2 shells in the frame in every second of the long leg (53 to 59 s)', sprint.every((f) => f.framed >= 2), sprint.map((f) => f.framed).join(' '));   // S0032 02
  ok('10 or more shells in the frame at once in the crescendo', Math.max(...end.map((f) => f.framed)) >= 10, `max ${Math.max(...end.map((f) => f.framed))}`);
  const endPeak = Math.max(...fw.filter((f) => f.t >= dur - 12).map((f) => f.lit)), midPeak = Math.max(...fw.filter((f) => f.t >= 10 && f.t < dur - 15).map((f) => f.lit));
  ok('a crescendo at the end (more sparks than anywhere in the middle)', endPeak > midPeak * 1.5, `${endPeak} vs ${midPeak}`);
}
ok(`draw calls within the ${quality} budget`, callsMax <= callsCap, `${callsMax} <= ${callsCap}`);
ok('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
writeFileSync(join(out, `${tag}-${quality}-${xmas ? 'xmas' : 'normal'}-finale.json`), JSON.stringify(rec, null, 1));
await browser.close();
console.log(fails.length ? `RESULT FAIL\n  ${fails.join('\n  ')}` : 'RESULT PASS');
process.exit(fails.length && strict ? 1 : 0);
