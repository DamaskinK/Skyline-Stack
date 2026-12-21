// S0023 01: how much the player sees of every Kosice landmark: the share of the frame it covers (occluded parts left out) in the game cameras of the plots (three camera
// modes, floors 0/8/16), along every menu shot, every flight (menu to plot and plot to plot) and the finale. Each landmark is drawn in its own flat colour, all else black.
// node tests/browser/s23-visibility.mjs [--app http://localhost:8062] [--out file.json] [--parts play,menu,flights,finale] [--shots dir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8062'), out = opt('out', 'work/tasks/S0023-landmark-review/shots/visibility.json'), parts = opt('parts', 'play,menu,flights,finale').split(','), shots = opt('shots', null);
if (shots) mkdirSync(shots, { recursive: true });
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
async function open() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.addInitScript((ids) => {
    const plots = {}; for (const id of ids) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } }));
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high', hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false, xmas: 'off' }));
    localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
  }, story);
  await page.goto(`${app}/?tutorial=0&story=0&xmas=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
  await page.evaluate(async () => {
    const T = await import('three'), W = 320, H = 180, { renderer } = await import('/js/world.js');
    const rt = new T.WebGLRenderTarget(W, H), px = new Uint8Array(W * H * 4), black = new T.MeshBasicMaterial({ color: 0, fog: false, toneMapped: false }), ids = [], mats = [];
    const NAMES = ['st-elisabeth', 'st-urban', 'st-michael-chapel', 'state-theatre', 'fountain', 'immaculata', 'business-centre-kosice', 'krajsky-sud', 'steel-arena', 'business-centre-kosice-3', 'magistrat', 'trade-center', 'police', 'galeria', 'galeria-lot',
      'kulturpark', 'kulturpark-halls', 'kulturpark-square', 'aupark', 'osloboditelov', 'casinohotel', 'dargov', 'urban-mall', 'duettcsob'];
    window.__s23groups = () => { const r = []; window.__debug.scene.traverse((o) => { if (o.isGroup && o.parent && o.children.some((c) => c.isLOD)) r.push(o.name); }); return [...new Set(r)]; };
    // `cam`: the camera to look through (the game camera by default). Returns { name: [share of the frame in %, distance in m] }
    window.__s23vis = (cam = window.__debug.camera) => {
      const scene = window.__debug.scene, swaps = [], hidden = [], pos = {};
      scene.traverse((o) => {
        if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
        let g = o, n = null; while (g) { if (g.isGroup && g.children.some((c) => c.isLOD) && g.name) { n = g.name; break; } g = g.parent; }
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!n && (!o.isMesh || m.transparent || !m.depthWrite || m.side === T.BackSide)) { if (o.visible) { hidden.push(o); o.visible = false; } return; }
        swaps.push([o, o.material]);
        if (!n) { o.material = black; return; }
        let i = ids.indexOf(n); if (i < 0) { i = ids.push(n) - 1; mats.push(new T.MeshBasicMaterial({ color: new T.Color().setRGB(((i + 1) * 8 % 256) / 255, Math.floor((i + 1) * 8 / 256) / 255, 1, T.LinearSRGBColorSpace), fog: false, toneMapped: false })); }
        o.material = mats[i]; if (!pos[n]) { const b = new T.Box3().setFromObject(g); pos[n] = b.distanceToPoint(cam.position); }
      });
      const bg = scene.background, ac = renderer.shadowMap.autoUpdate; scene.background = null; renderer.shadowMap.autoUpdate = false;
      const cc = renderer.getClearColor(new T.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 1);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px); renderer.setRenderTarget(null);
      renderer.setClearColor(cc, ca); scene.background = bg; renderer.shadowMap.autoUpdate = ac;
      for (const [o, m] of swaps) o.material = m; for (const o of hidden) o.visible = true;
      const n = {}; for (let i = 0; i < px.length; i += 4) if (px[i + 2] > 200) { const k = Math.round((px[i] + px[i + 1] * 256) / 8) - 1; if (ids[k]) n[ids[k]] = (n[ids[k]] ?? 0) + 1; }
      return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, [+(v / W / H * 100).toFixed(2), Math.round(pos[k])]]));
    };
    window.__s23cam = (p, l) => { const c = window.__debug.camera.clone(); c.position.set(...p); c.lookAt(...l); c.updateMatrixWorld(true); return c; };
  });
  return page;
}
const res = {}, add = (part, where, v) => { for (const [n, [s, d]] of Object.entries(v)) { const r = (res[n] ??= {})[part] ??= { max: 0, at: '', sum: 0, near: 1e9 }; r.sum += s; if (s > r.max) { r.max = s; r.at = where; } if (s > 0.05 && d < r.near) r.near = d; } };
const frames = { play: 0, menu: 0, flights: 0, finale: 0 };
const raf = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
if (parts.includes('play') || parts.includes('menu')) {
  const page = await open();
  for (let i = 0; i < story.length; i++) {
    await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), i); await page.waitForTimeout(2500);
    if (i === 0) console.log('groups', (await page.evaluate(() => window.__s23groups())).join());
    const r = await page.evaluate(async ([id, want]) => {
      const { settlePose } = await import('/js/core/flight-path.js'), { menuShots, menuPose, frameRight, MENU_PATH_SECONDS: S } = await import('/js/core/menu-path.js'), { CFG } = await import('/js/config.js');
      const p = (await import('/js/levels.js')).LEVELS[0].district.plots.find((q) => q.id === id), o = { play: [], menu: [] };
      if (want.includes('play')) for (const m of [0, 1, 2]) for (const f of [0, 8, 16]) { const q = settlePose(m, p.camYaw ?? 0, p.camScale ?? 1), h = f * CFG.H; o.play.push([`${id} cam${m} floor${f}`, window.__s23vis(window.__s23cam([q.p[0], q.p[1] + h, q.p[2]], [q.l[0], q.l[1] + h, q.l[2]]))]); }
      if (want.includes('menu')) menuShots(id).forEach((s, k) => { for (let t = 0; t <= S; t += 3) { const q = frameRight(menuPose(s, t, S), 16 / 9); o.menu.push([`${id} shot${k} ${t}s`, window.__s23vis(window.__s23cam(q.p, q.l))]); } });
      return o;
    }, [story[i], parts]);
    for (const k of ['play', 'menu']) for (const [w, v] of r[k]) { frames[k]++; add(k, w, v); }
  }
  await page.close();
}
if (parts.includes('flights')) for (let i = 0; i < story.length; i++) for (const from of [null, ...(i ? [story[i - 1]] : [])]) {
  const page = await open(), to = story[i];
  if (from) { await page.evaluate((n) => window.__debug.loadPlot(n), story.indexOf(from)); await page.evaluate((pid) => { window.__game.startPlot('kosice', pid); window.__game.state = 'over'; document.getElementById('hud').hidden = true; }, from); await page.waitForTimeout(1500); }
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForSelector(`[data-play="${to}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  await page.evaluate(([pid, h]) => { if (h) window.__game.state = 'over'; document.querySelector(`[data-play="${pid}"]`).click(); }, [to, !!from]);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  const dur = await page.evaluate(() => { const g = window.__game.intro, d = g.dur; g.dur = 1e9; return d; });
  for (let t = 0; t < dur; t += 1) {
    await page.evaluate((tt) => { window.__game.intro.t = tt; }, t); await raf(page);
    frames.flights++; add('flights', `${from ?? 'menu'}>${to} ${t}s`, await page.evaluate(() => window.__s23vis()));
    if (shots) { await raf(page); await page.screenshot({ path: join(shots, `flight-${from ?? 'menu'}-${to}-${String(t).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80 }); }
  }
  console.log('flight', from ?? 'menu', to, dur.toFixed(1), 's'); await page.close();
}
if (parts.includes('finale')) {
  const page = await open();
  await page.evaluate(async () => { await window.__debug.loadPlot(4); }); await page.addStyleTag({ content: '.screen { display: none !important }' }); await page.waitForTimeout(500);
  await page.evaluate(async () => { const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); });
  await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
  const dur = await page.evaluate(() => window.__game.finale.dur);
  for (let t = 0; t < dur - 0.5; t += 2) {
    await page.evaluate((tt) => { window.__game.finale.t = tt; }, t); await raf(page);
    frames.finale++; add('finale', `finale ${t}s`, await page.evaluate(() => window.__s23vis()));
    if (shots) { await raf(page); await page.screenshot({ path: join(shots, `finale-${String(t).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80 }); }
  }
  await page.close();
}
await browser.close();
for (const r of Object.values(res)) for (const [k, v] of Object.entries(r)) { v.mean = +(v.sum / frames[k]).toFixed(3); delete v.sum; }
writeFileSync(out, JSON.stringify({ frames, res }, null, 1));
const pad = (s, n) => String(s).padEnd(n);
for (const k of parts) { console.log(`\n${k} (${frames[k]} frames): mean %, max % at, nearest m`); for (const [n, r] of Object.entries(res).filter(([, r]) => r[k]).sort((a, b) => b[1][k].mean - a[1][k].mean)) console.log(pad(n, 28), pad(r[k].mean, 8), pad(r[k].max, 7), pad(r[k].at, 34), r[k].near); }
