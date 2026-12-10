// S0006 35: a frame strip of the signal heads of a junction. Each frame has two views (left: from behind the queue at the car heads, right: across the zebra at the pedestrian heads of the same arm); cars wait at a red head, it turns green, they leave, the walkers' heads show the opposite phase. Looks at the arm from behind its queue, one frame
// every --step seconds of real time until the queue has gone. Frames go to --out; --montage writes a 3-column contact sheet next to them.
// Usage: node tests/browser/s6-35-signal-strip.mjs [--app http://localhost:8005] [--plot 0] [--seed 0] [--out work/tasks/S0006-living-kosice-and-story/shots/35] [--queue 3]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/35'), plot = +opt('plot', 0), wantQueue = +opt('queue', 3), step = +opt('step', 1.5), frames = +opt('frames', 8);
const [W, H] = [1280, 720]; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(() => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: 'high', hints: false })); } catch { /* ignore */ } });
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(2500);
const advance = (sec) => page.evaluate((n) => { for (let i = 0; i < n * 30; i++) window.__debug.stepOnce(); }, sec);
const shoot = async (name, p) => {
  const url = await page.evaluate(async ({ p, w, h }) => {
    window.__debug.poseCam(p.pos, p.look); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
};
// wait for an arm that shows red with a queue
let target = null;   // (the menu swaps to another location every few seconds of real time, so everything below runs in a burst on the stepped simulation)
for (let t = 0; t < 300 && !target; t++) {
  const info = await page.evaluate(() => window.__debug.signalInfo());
  info.lights.forEach((l, li) => l.arms.forEach((a, ai) => { if (!target && !a.tram && a.state === 2 && a.queue >= wantQueue) target = { li, ai, stop: a.stop, sx: a.sx, sz: a.sz, tx: a.tx, tz: a.tz, q: a.queue }; }));
  if (!target) await advance(1);
}
if (!target) { console.log('no queue found'); await browser.close(); process.exit(1); }
const q0 = target.q, mkPose = (a) => ({ pos: [a.sx + a.tx * (q0 * 6.5 + 14), 5.5, a.sz + a.tz * (q0 * 6.5 + 14)], look: [a.sx - a.tx * 4, 1.2, a.sz - a.tz * 4] });
// the pedestrian heads of the arm (local coordinates of the near ring): the walker view stands 5 m in front of the first one that has a free view and looks at it
const peds = await page.evaluate(({ li, ai }) => { const n = window.__debug.scene.getObjectByName('near-ring'), off = n.position; return n.userData.streetLights.heads.filter((h) => h.kind === 'ped' && h.light === li && h.arm === ai).map((h) => ({ x: h.x + off.x, y: h.y, z: h.z + off.z, fx: Math.sin(h.rot), fz: Math.cos(h.rot) })); }, target);
console.log('pedestrian heads of the arm:', peds.length);
const walkPose = () => { const h = peds[0]; return h ? { pos: [h.x + h.fx * 5.5 + h.fz * 1.2, 1.7, h.z + h.fz * 5.5 - h.fx * 1.2], look: [h.x, h.y - 0.3, h.z] } : mkPose(target); };
const armOf = (info) => info.lights[target.li]?.arms[target.ai];
const files = [], stateOf = async () => armOf(await page.evaluate(() => window.__debug.signalInfo()))?.state ?? 0;
// run to the start of the next red of the arm (after its green), then one frame pair at each moment of the schedule: red (walk), red (stop), green, amber, red again
for (let k = 0; k < 400 && (await stateOf()) === 2; k++) await advance(0.1);      // out of the red the target stands in
for (let k = 0; k < 600 && (await stateOf()) !== 2; k++) await advance(0.1);        // through green and amber to the next red
const marks = [1.0, 5.0, 11.5, 15.5, 17.5, 21.0, 26.0, 30.0], arm0 = target; let t0 = 0;
for (const m of marks) {
  await advance(m - t0); t0 = m;
  const info = await page.evaluate(() => window.__debug.signalInfo()), st = armOf(info), state = st?.state ?? 0;
  const name = `frame-${String(files.length / 2).padStart(2, '0')}-t${String(m).replace('.', '_')}-${['green', 'amber', 'red'][state]}-q${st?.queue ?? 0}.png`; await shoot(name, mkPose(st ?? arm0)); files.push(join(out, name)); console.log(name);
  const wname = name.replace('frame-', 'walk-'); await shoot(wname, walkPose()); files.push(join(out, wname));
}
await browser.close();
if (args.includes('--montage')) { const { execFileSync } = await import('node:child_process'); execFileSync('node', ['tests/browser/_montage.mjs', join(out, 'strip.png'), '2', ...files], { stdio: 'inherit' }); }
