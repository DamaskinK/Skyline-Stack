// Screenshots of the Blender models in the game: the stacked tower (lobby, floors, crown), the tram and its wire, near houses and the near/far facade switch.
// node tests/browser/model-poses.mjs --out <dir> [--plots 0,1,2,3,4] [--quality high] [--tag before] [--hour 22]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-models'), tag = opt('tag', 'shot');
const [W, H] = opt('size', '1280x720').split('x').map(Number), hour = opt('hour', null), only = opt('only', null);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { } }, quality);
await page.goto(app + '/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 20000 }); await page.waitForTimeout(800);
await page.evaluate(() => document.body.classList.remove('menu-bg'));
const want = (k) => !only || only.split(',').some((o) => k.startsWith(o));
const snap = async (name, p) => {
  if (!want(name)) return;
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  const f = join(out, `${tag}-${name}`); writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); console.log('shot', f);
};
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3000);
  if (hour !== null) await page.evaluate((h) => window.__debug.setHour(Number(h)), hour);
  // a finished tower of the plot's building type beside the site, so lobby, floors and crown show at game distance
  const tw = await page.evaluate(async (n) => {
    const E = await import('/js/entities.js'), C = await import('/js/config.js'), L = await import('/js/levels.js');
    const type = L.cityById('kosice').district.plots[n].buildingType, g = window.__game, CFG = C.CFG, x = 0, z = 0;
    window.__demoTower?.forEach((o) => o.parent?.remove(o));
    const objs = [E.makeFoundation(x, z, type, 'Kosice')];
    const colors = [0xd9d4c4, 0xcfc8b6, 0xd9d4c4, 0xe0dacb, 0xd9d4c4, 0xcfc8b6, 0xd9d4c4];
    for (let i = 0; i < 7; i++) { const b = E.makeBlockMesh(colors[i], false, 0, type === 'panel' ? 'panel' : type); b.position.set(x, CFG.FOUND_H + CFG.H / 2 + i * CFG.H, z); objs.push(b); }
    objs.push(E.makeRoof(new (objs[0].position.constructor)(x, CFG.FOUND_H + 7 * CFG.H, z), type));
    window.__demoTower = objs; g.paused = true;
    return { type, top: CFG.FOUND_H + 7 * CFG.H };
  }, n);
  const t = tw.top;
  await snap(`p${n}-game.png`, { pos: [23, 12, 0], look: [0, 8, 0] });
  await snap(`p${n}-game2.png`, { pos: [-16, 14, 16], look: [0, 6, 0] });
  // the three camera offsets of the game (CAM_OFFSETS in js/config.ts) on the top storeys of the tower
  for (const [k, [dx, dy, dz]] of [[-22, 8, -19], [24, 5, 10], [0, 21, 10]].entries()) await snap(`p${n}-gamecam${k}.png`, { pos: [dx, t + dy - 6, dz], look: [0, t - 5, 0] });
  await snap(`p${n}-tower-crown.png`, { pos: [9, t + 4, 9], look: [0, t, 0] });
  await snap(`p${n}-tower-floors.png`, { pos: [10, t * 0.55, 8], look: [0, t * 0.5, 0] });
  await snap(`p${n}-tower-lobby.png`, { pos: [8, 2.6, 9], look: [0, 2, 0] });
  const spots = await page.evaluate(() => window.__debug.houseSpots());
  for (const kind of ['old', 'panel', 'mid']) {
    const s = spots[kind]; if (!s) continue;
    const d = Math.hypot(s.x, s.z) || 1, ux = -s.x / d, uz = -s.z / d;
    await snap(`p${n}-house-${kind}.png`, { pos: [s.x + ux * 18 - uz * 6, 5, s.z + uz * 18 + ux * 6], look: [s.x, Math.min(s.h * 0.45, 10), s.z] });
  }
  // the near/far switch: from 26 m out, look along a ring sector that crosses the kit radius
  for (const a of [0.4, 2.0, 3.6, 5.2]) {
    const cx = Math.cos(a) * 26, cz = Math.sin(a) * 26;
    await snap(`p${n}-switch-${a}.png`, { pos: [cx, 9, cz], look: [Math.cos(a) * 70, 7, Math.sin(a) * 70] });
  }
  // all trams on, then step the timetable until one is within 90 m of the tower
  const tram = await page.evaluate(async () => {
    const T = (await import('/js/trams.js')).Trams; T.setCount(3);
    for (let k = 0; k < 400; k++) {
      const w = T.line ? T.line.where().filter((q) => Math.hypot(q.x, q.z) < 90 && Math.hypot(q.x, q.z) > 30)[0] : null;
      if (w) return w;
      T.update(1.5);
    }
    return null;
  });
  if (tram) {
    const hx = tram.hx ?? 1, hz = tram.hz ?? 0;
    await snap(`p${n}-tram-close.png`, { pos: [tram.x + 16, 5, tram.z + 10], look: [tram.x, 1.8, tram.z] });
    await snap(`p${n}-tram-side.png`, { pos: [tram.x - hz * 22, 3.2, tram.z + hx * 22], look: [tram.x, 2.6, tram.z] });
    await snap(`p${n}-tram-roof.png`, { pos: [tram.x - hz * 9 + hx * 4, 7.5, tram.z + hx * 9 + hz * 4], look: [tram.x, 4.6, tram.z] });
    await snap(`p${n}-tram-far.png`, { pos: [tram.x - hz * 60, 16, tram.z + hx * 60], look: [tram.x, 2, tram.z] });
  }
  console.log(JSON.stringify({ plot: n, tower: tw, tram, info: await page.evaluate(() => window.__debug.info()) }));
}
if (errs.length) console.log('console errors', errs.slice(0, 6));
await browser.close();
