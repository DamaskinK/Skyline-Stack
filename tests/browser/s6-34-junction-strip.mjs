// S0006 34: a frame strip of a signalled junction: cars wait at a red arm (a queue), the light turns green, they drive off. Looks at the arm from behind its queue, one frame
// every --step seconds of real time until the queue has gone. Frames go to --out; --montage writes a 3-column contact sheet next to them.
// Usage: node tests/browser/s6-34-junction-strip.mjs [--app http://localhost:8005] [--plot 0] [--out work/tasks/S0006-living-kosice-and-story/shots/34] [--queue 3] [--step 1.5] [--frames 8]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/34'), plot = +opt('plot', 0), wantQueue = +opt('queue', 3), step = +opt('step', 1.5), frames = +opt('frames', 8);
const [W, H] = [1280, 720]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(() => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: 'high', hints: false })); } catch { /* ignore */ } });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(2500);
const shoot = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
};
// wait for an arm that shows red with a queue
let target = null;
for (let t = 0; t < 300 && !target; t++) {
  const info = await page.evaluate(() => window.__debug.signalInfo());
  for (const l of info.lights) for (const a of l.arms) if (!target && !a.tram && a.state === 2 && a.queue >= wantQueue) target = { sx: a.sx, sz: a.sz, tx: a.tx, tz: a.tz, q: a.queue };
  if (!target) await page.waitForTimeout(1000);
}
if (!target) { console.log('no queue found'); await browser.close(); process.exit(1); }
const pose = { pos: [target.sx + target.tx * (target.q * 6.5 + 14), 5.5, target.sz + target.tz * (target.q * 6.5 + 14)], look: [target.sx - target.tx * 4, 1.2, target.sz - target.tz * 4] };
const files = [];
for (let k = 0; k < frames; k++) {
  const info = await page.evaluate(() => window.__debug.signalInfo()), st = info.lights.flatMap((l) => l.arms).find((a) => Math.hypot(a.sx - target.sx, a.sz - target.sz) < 1);
  const name = `frame-${String(k).padStart(2, '0')}-${['green', 'amber', 'red'][st?.state ?? 0]}-q${st?.queue ?? 0}.png`; await shoot(name, pose); files.push(join(out, name)); console.log(name);
  await page.waitForTimeout(step * 1000);
}
await browser.close();
if (args.includes('--montage')) { const { execFileSync } = await import('node:child_process'); execFileSync('node', ['tests/browser/_montage.mjs', join(out, 'strip.png'), '3', ...files], { stdio: 'inherit' }); }
