// S0007 07: the road simulation's warm-up (WARM_S of steps) runs behind the black of the plot load, not in the first frame. Loads every Kosice plot and
// times the traffic update of the first frames after it (first: the first one, next: the slowest of the next 19) and the load itself (ms).
// Usage: node tests/browser/s7-07-warm.mjs [high|low] [--app http://localhost:8000]
import { chromium } from 'playwright';
const args = process.argv.slice(2), q = args.find((a) => !a.startsWith('--') && !a.startsWith('http')) || 'high', app = args[args.indexOf('--app') + 1] && args.includes('--app') ? args[args.indexOf('--app') + 1] : 'http://localhost:8000';
const b = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript((q) => { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); }, q);
await p.goto(`${app}/`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await p.waitForTimeout(800);
const out = [];
for (const n of [0, 1, 2, 3, 4]) {
  const r = await p.evaluate(async (n) => {
    const { traffic } = await import('/js/world.js'); const f = traffic.updateRoutes; const ds = [];
    traffic.updateRoutes = function (dt) { const t0 = performance.now(); f.call(this, dt); ds.push(performance.now() - t0); };
    const t0 = performance.now(); await window.__debug.loadPlot(n, 'kosice'); const load = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 1500)); traffic.updateRoutes = f;
    return { load: Math.round(load), first: Math.round(ds[0] ?? -1), next: Math.round(Math.max(...ds.slice(1, 20))) };
  }, n);
  out.push({ n, ...r });
}
const bad = out.filter((r) => r.first > 20);
console.log(q, JSON.stringify(out)); console.log(bad.length ? 'FAIL' : 'PASS'); await b.close(); process.exit(bad.length ? 1 : 0);
