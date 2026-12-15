// S0007 08: shots of every plot at t0 and after --secs of simulated time: the game camera, and close views of the nearest tram and bus (their passengers).
// Usage: node tests/browser/s7-08-shots.mjs [--app http://localhost:8000] [--out work/tasks/S0007-roads-and-traffic/shots/08] [--plots 0,1,2,3,4] [--secs 60] [--quality high]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0007-roads-and-traffic/shots/08'), secs = +opt('secs', 60), plots = opt('plots', '0,1,2,3,4').split(',').map(Number), quality = opt('quality', 'high');
const [W, H] = [1280, 720], CAM = [-22, 8, -19], NAMES = ['terasa', 'business-centre', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (file, pos, look) => {
  const url = await page.evaluate(async ({ pos, look, w, h }) => {
    window.__debug.poseCam(pos, look); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, file), Buffer.from(url.split(',')[1], 'base64'));
};
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const yaw = (await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n)) * Math.PI / 180, camY = 6.9;
  const c = [CAM[0] * Math.cos(yaw) - CAM[2] * Math.sin(yaw), CAM[1], CAM[0] * Math.sin(yaw) + CAM[2] * Math.cos(yaw)], pos = [c[0], camY + c[1], c[2]], look = [0, camY + 4.5, 0];
  for (const t of [0, secs]) {
    if (t) await page.evaluate(({ secs, pos, look }) => { window.__debug.poseCam(pos, look); for (let i = 0; i < secs * 30; i++) window.__debug.stepOnce(); }, { secs, pos, look });
    await shoot(`t${t}-${NAMES[n]}-game.png`, pos, look);
    // the nearest tram and bus (from the tower), seen 6 m off at eye height
    const near = await page.evaluate(async () => {
      const { Trams } = await import('/js/trams.js'), w = Trams.line?.where() ?? [], b = window.__debug.busSpots();
      const tram = w.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? null;
      const bus = b.sort((a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z))[0] ?? null;
      return { tram, bus: bus && { x: bus.x, z: bus.z, hx: Math.sin(bus.h), hz: Math.cos(bus.h) } };
    });
    for (const [kind, v] of [['tram', near.tram], ['bus', near.bus]]) {
      if (!v) { console.log(`plot ${n} t${t}: no ${kind}`); continue; }
      const rx = -v.hz, rz = v.hx;       // the right of the heading (the door side, -x in the body frame)
      const side = kind === 'tram' ? -1 : 1, p = [v.x + side * rx * 6 - v.hx * 3, 2.0, v.z + side * rz * 6 - v.hz * 3], l = [v.x, 1.4, v.z];       // (the tram from the side away from its platform)
      await shoot(`t${t}-${NAMES[n]}-${kind}.png`, p, l);
    }
    console.log(`plot ${n} t${t}: tram ${near.tram ? `${near.tram.x.toFixed(0)},${near.tram.z.toFixed(0)} ${near.tram.moving ? 'moving' : 'standing'}` : '-'}, bus ${near.bus ? `${near.bus.x.toFixed(0)},${near.bus.z.toFixed(0)}` : '-'}`);
  }
}
await browser.close();
