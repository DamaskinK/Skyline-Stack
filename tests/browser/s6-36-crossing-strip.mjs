// S0006 36: frame strips of a signalled crossing and of an unsignalled zebra: walkers wait at the kerb, cross when the lamps / the cars let them, cars stand before the stripes.
// Steps traffic, trams and people together; one frame every --step seconds of simulated time. Frames and a contact sheet info line go to --out.
// Usage: node tests/browser/s6-36-crossing-strip.mjs [--app http://localhost:8005] [--plot 0] [--out work/tasks/S0006-living-kosice-and-story/shots/36] [--step 1.5] [--frames 8] [--kind both|signal|zebra]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/36'), plot = +opt('plot', 0), step = +opt('step', 1.5), frames = +opt('frames', 8), kinds = opt('kind', 'both') === 'both' ? ['signal', 'zebra'] : [opt('kind', 'both')];
const [W, H] = [1280, 720]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(() => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: 'high', hints: false })); } catch { /* ignore */ } });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(2500);
const shoot = async (name, pos, look) => {
  const url = await page.evaluate(async ({ pos, look, w, h }) => {
    window.__debug.poseCam(pos, look); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
};
await page.evaluate(async () => { const T = (await import('/js/world.js')).traffic; (await import('/js/fx.js')).People.setDistrictLife(5); T.setCount(90); T.resetSim(20260524); });
for (const kind of kinds) {
  // the crossing: the one with most walkers, signalled or not
  const pick = await page.evaluate(async (kind) => {
    const { People } = await import('/js/fx.js'), near = window.__debug.scene.getObjectByName('near-ring'), off = near.position;
    const per = new Map(); for (const w of People.walkers) if (w.cw) per.set(w.cw.c, (per.get(w.cw.c) || 0) + 1);
    let best = null; for (const z of People.zebras) { if (z.sig !== (kind === 'signal') || !per.has(z.c)) continue; if (!best || per.get(z.c) > per.get(best.c)) best = z; }
    if (!best) return null; const c = best.c;
    // from behind the cars on one side, 5 m up, looking at the zebra
    return { x: c.x + off.x, z: c.z + off.z, tx: c.tx, tz: c.tz, ux: c.ux, uz: c.uz, half: c.half, n: per.get(c) };
  }, kind);
  if (!pick) { console.log(`${kind}: no crossing with walkers on this plot`); continue; }
  const side = 1, dist = 15, pos = [pick.x - pick.tx * dist * side + pick.ux * 4, 5.2, pick.z - pick.tz * dist * side + pick.uz * 4], look = [pick.x, 0.8, pick.z];
  console.log(`${kind}: crossing at ${pick.x.toFixed(1)}, ${pick.z.toFixed(1)}, half ${pick.half}, ${pick.n} walkers`);
  for (let f = 0; f < frames; f++) {
    await page.evaluate(async (secs) => { const { People } = await import('/js/fx.js'); for (let i = 0; i < secs * 30; i++) { window.__debug.stepOnce(); People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false); } }, f === 0 ? 4 : step);
    await shoot(`${kind}-${String(f).padStart(2, '0')}.png`, pos, look);
  }
}
await browser.close();
