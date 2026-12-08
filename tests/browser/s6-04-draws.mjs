// S0006 04: draw calls, triangles and frame time of the game start pose (camera 0, floor 0) of each plot, with and without the living ground
// (every mesh that carries userData.gl: clumps, flowers, shrubs, beds, worn earth, leaf litter). The lawn mesh replaces the old park mesh one for one.
// Usage: node tests/browser/s6-04-draws.mjs [--quality high|low] [--app http://localhost:8005] [--size 1280x720] [--plots 0,1,2,3,4]
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = opt('size', '1280x720').split('x').map(Number), quality = opt('quality', 'high');
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const CAM = [-22, 8, -19];
for (const plot of opt('plots', '0,1,2,3,4').split(',').map(Number)) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(3000);
  const yawDeg = await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, plot), yaw = yawDeg * Math.PI / 180;
  const c = [CAM[0] * Math.cos(yaw) - CAM[2] * Math.sin(yaw), CAM[1], CAM[0] * Math.sin(yaw) + CAM[2] * Math.cos(yaw)], camY = 2.4 + 4.5, pos = [c[0], camY + c[1], c[2]], look = [0, camY - 0.5 + 5, 0];
  const r = await page.evaluate(({ pos, look, w, h }) => {
    const gl = [], near = window.__scene.getObjectByName('near-ring');
    near.traverse((o) => { if (o.userData.gl) gl.push(o); });
    const measure = () => { const a = window.__debug.info(); window.__debug.snap(pos, look, w, h); const i = window.__debug.info(); return { calls: i.calls - a.calls, tris: i.triangles - a.triangles }; };      // renderer.info is cumulative here: the difference of one snap
    const seq = [];
    for (let k = 0; k < 2; k++) { measure(); seq.push(measure()); gl.forEach((o) => { o.visible = false; }); measure(); seq.push(measure()); gl.forEach((o) => { o.visible = true; }); }
    const withGl = seq[2], without = seq[3];      // the second pair: every cache and LOD pass has settled (one render = shadow pass + main pass)
    window.__seq = seq.map((x) => x.calls);
    const counts = {}; gl.forEach((o) => { counts[o.name] = (counts[o.name] || 0) + (o.count || 0); });
    return { withGl, without, meshes: gl.length, counts, seq: window.__seq };
  }, { pos, look, w: W, h: H });
  console.log(`${quality} plot ${plot}: draw calls ${r.withGl.calls} (without the living ground ${r.without.calls}, +${r.withGl.calls - r.without.calls}) · triangles ${r.withGl.tris} (+${r.withGl.tris - r.without.tris}) · ${r.meshes} meshes seq ${r.seq}  ${JSON.stringify(r.counts)}`);
}
await browser.close();
