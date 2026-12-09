// S0006 38: look at the roads of every plot: a top-down view, junction close-ups from above, and street-level shots (1.7 m eye, 8 m) along the main streets.
// Usage: node tests/browser/s6-38-roads.mjs --out work/tasks/S0006-living-kosice-and-story/shots/38/before [--plots 0,1,2,3,4] [--quality high] [--app http://localhost:8005]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], out = opt('out', 'tests/browser/out38');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shot = async (tag, pos, look) => {
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${tag}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
for (const n of opt('plots', '0,1,2,3,4').split(',').map(Number)) {
  await page.evaluate((k) => window.__debug.loadPlot(k, 'kosice'), n); await page.waitForTimeout(3500);
  // the roads of the plan, near the site: main streets by length, and junctions (a node shared by 3 or more car roads)
  const spots = await page.evaluate(async (k) => {
    const L = await import('/js/levels.js'), P = await import('/js/core/placement.js'), plots = L.LEVELS[0].district.plots, id = plots[k].id;
    const osm = await (await fetch(`/assets/levels/kosice/plots/${id}.json`)).json();
    const off = (o) => ({ x: (o.lon - L.LEVELS[0].site.lon) * 111320 * Math.cos(L.LEVELS[0].site.lat * Math.PI / 180), z: -(o.lat - L.LEVELS[0].site.lat) * 111320 });
    const plan = P.planNearRing(osm, {}); const cars = plan.osm.roads.filter((r) => r.k === 'main' || r.k === 'street');
    const nodes = new Map();
    for (const r of cars) for (const e of [[r.p[0], r.p[1]], [r.p[r.p.length - 2], r.p[r.p.length - 1]]]) { const key = `${Math.round(e[0] / 3)},${Math.round(e[1] / 3)}`; const o = nodes.get(key) || { x: e[0], z: e[1], n: 0 }; o.n++; nodes.set(key, o); }
    const junctions = [...nodes.values()].filter((o) => o.n >= 3 && Math.abs(o.x) < 120 && Math.abs(o.z) < 120).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 3);
    const streets = cars.map((r) => { let best = null; for (let i = 0; i + 3 < r.p.length; i += 2) { const mx = (r.p[i] + r.p[i + 2]) / 2, mz = (r.p[i + 1] + r.p[i + 3]) / 2, l = Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]); const d = Math.hypot(mx, mz); if (d < 100 && l > 8 && (!best || d < best.d)) best = { x: mx, z: mz, dx: (r.p[i + 2] - r.p[i]) / l, dz: (r.p[i + 3] - r.p[i + 1]) / l, d, w: r.w, k: r.k }; } return best; }).filter(Boolean).sort((a, b) => b.w - a.w || a.d - b.d).slice(0, 3);
    return { junctions, streets };
  }, n);
  const p = `p${n}`;
  await shot(`${p}-top`, [0, 120, 0.01], [0, 0, 0]);
  for (const [i, j] of spots.junctions.entries()) await shot(`${p}-junction${i}-top`, [j.x, 38, j.z + 0.01], [j.x, 0, j.z]);
  for (const [i, s] of spots.streets.entries()) {
    const back = 14;
    await shot(`${p}-street${i}-eye`, [s.x - s.dx * back, 1.7, s.z - s.dz * back], [s.x + s.dx * 20, 1.2, s.z + s.dz * 20]);
    await shot(`${p}-street${i}-8m`, [s.x - s.dx * back, 8, s.z - s.dz * back], [s.x + s.dx * 20, 0, s.z + s.dz * 20]);
  }
  console.log(p, JSON.stringify(spots));
}
await browser.close();
