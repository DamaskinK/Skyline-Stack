// S0005 09: bus and tram stops with people. Loads Kosice plots, prints the stops (shelters, people, buses with stops), and shoots a boarding
// sequence: when a bus (or a tram) stands at a stop, frames at 0.3, 2, 4, 6 and 8 s of the dwell from the street side.
// Usage: node tests/browser/s5-09-stops.mjs [--app http://localhost:8000] [--plots 0,3] [--quality high|low] [--out dir] [--wait 120] [--size 1280x720]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out-s5-09'), [W, H] = opt('size', '1280x720').split('x').map(Number), maxWait = +opt('wait', '120');
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/land\.bin|404/.test(m.text()) && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, `${quality}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
// boarding view: from behind the vehicle, a little toward the street (bus) or from behind the platform (tram), looking at the door
const doorCam = (s, v) => { const fx = Math.sin(s.rot), fz = Math.cos(s.rot), k = s.kind === 'bus' ? -1 : 1;
  return s.kind === 'bus' ? { pos: [v.x - v.hx * 10 - fx * 2.4, 2.0, v.z - v.hz * 10 - fz * 2.4], look: [v.x - fx * 0.4, 1.1, v.z - fz * 0.4] }
    : { pos: [v.x + v.hx * 13 - fx * 2.2, 2.6, v.z + v.hz * 13 - fz * 2.2], look: [v.x - fx * 0.3, 1.0, v.z - fz * 0.3] }; };
const camFor = (s, k = 1) => { const fx = Math.sin(s.rot), fz = Math.cos(s.rot), rx = Math.cos(s.rot), rz = -Math.sin(s.rot); return { pos: [s.x + fx * 8.5 * k + rx * 3.5, 2.8, s.z + fz * 8.5 * k + rz * 3.5], look: [s.x + fx * 0.6, 1.1, s.z + fz * 0.6] }; };
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const info = await page.evaluate(() => window.__debug.stopInfo());
  console.log(JSON.stringify({ plot: n, stops: info.stops.map((s) => [s.kind, Math.round(s.x), Math.round(s.z), s.waiting, s.sitting]), busRoutes: info.busRoutes, onLine: info.onLine, withStops: info.routesWithStops, served: info.served }));
  const first = info.stops[0]; if (first) { await shoot(`p${n}-stop0`, camFor(first)); const second = info.stops.find((s) => s.kind !== first.kind) || info.stops[1]; if (second) await shoot(`p${n}-stop1`, camFor(second)); }
  // the boarding sequence: first stop where a vehicle stands
  const wantKinds = opt('kind', 'any'), marks = [0.3, 2, 4, 6, 8], done = new Set(); let seq = null, peak = { moving: 0 };
  for (let t = 0; t < maxWait * 1000 && !(seq && done.size === marks.length); t += 250) {
    const cur = await page.evaluate(() => window.__debug.stopInfo());
    if (!seq) {
      for (const s of cur.stops) {
        if (wantKinds !== 'any' && s.kind !== wantKinds) continue;
        const busy = s.kind === 'bus' ? cur.dwelling.find((d) => d.stop === s.id && d.t < 1.2) : cur.tramStopped.find((q) => Math.hypot(q.x - s.x, q.z - s.z) < 6.5 && q.t < 1.2);
        if (busy) { seq = { kind: s.kind, id: s.id, t0: Date.now(), v: busy }; break; }
      }
    }
    if (seq) {
      const s = cur.stops.find((q) => q.kind === seq.kind && q.id === seq.id), el = (Date.now() - seq.t0) / 1000;
      for (const m of marks) if (!done.has(m) && el >= m) { done.add(m); await shoot(`p${n}-board-${seq.kind}-${String(m).replace('.', '_')}s`, doorCam(s, seq.v)); console.log(JSON.stringify({ plot: n, boarding: seq.kind, at: m, waiting: s.waiting, moving: s.moving })); }
    }
    await page.waitForTimeout(250);
  }
  if (!seq) console.log(JSON.stringify({ plot: n, boarding: 'no vehicle stopped within ' + maxWait + ' s' }));
  const st = await page.evaluate(() => window.__debug.trafficStats());
  console.log(JSON.stringify({ plot: n, traffic: st }));
}
if (errs.length) console.log('console errors', errs.slice(0, 4));
await browser.close();
