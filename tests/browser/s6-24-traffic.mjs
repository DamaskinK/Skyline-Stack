// S0006 24: traffic soak from the game cameras. Per plot and camera pose (camera 0/1/2 at floor 0 and 10, as js/main.ts) the traffic runs for --secs of simulated time (1/30 s steps, trams running)
// and the counters of __debug.trafficSoak are printed: jumps, U-turns in view, vehicles inside house hulls, vehicles on a tram body, vehicles standing > 10 s in view, appear/gone in view.
// --legacy: junction connectors, tram yielding off (the traffic of before S0006 24).
// Usage: node tests/browser/s6-24-traffic.mjs [--app http://localhost:8005] [--plots 0,1,2,3,4] [--floors 0,10] [--cams 0,1,2] [--secs 300] [--count 90] [--quality high] [--v]
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], quality = opt('quality', 'high'), secs = +opt('secs', 300), count = +opt('count', 90), verbose = args.includes('--v'), junctions = !args.includes('--legacy');
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const CAMS = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
let bad = 0;
for (const n of opt('plots', '0,1,2,3,4').split(',').map(Number)) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  const yawDeg = await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n), yaw = yawDeg * Math.PI / 180;
  for (const f of opt('floors', '0,10').split(',').map(Number)) for (const i of opt('cams', '0,1,2').split(',').map(Number)) {
    const camY = 2.4 + 4.5 + f * 2.8, c = [CAMS[i][0] * Math.cos(yaw) - CAMS[i][2] * Math.sin(yaw), CAMS[i][1], CAMS[i][0] * Math.sin(yaw) + CAMS[i][2] * Math.cos(yaw)];
    const low = i < 2 ? Math.max(0, 1 - f / 10) : 0, pos = [c[0], camY + c[1], c[2]], look = [0, camY - 0.5 + 5 * low, 0];
    const r = await page.evaluate(({ secs, pos, look, count, junctions }) => window.__debug.trafficSoak(secs, pos, look, 1.2, count, junctions), { secs, pos, look, count, junctions });
    const flags = ['jumps', 'uturnsSeen', 'inHull', 'tramHits', 'standingSeen', 'appearSeen', 'goneSeen'].filter((k) => r[k]);
    if (flags.length) bad++;
    console.log(`plot ${n} floor ${f} cam ${i}: mean ${r.mean} peak ${r.peak} buses ${r.buses} | jumps ${r.jumps} uturnsSeen ${r.uturnsSeen} (hidden ${r.uturnsHidden}) inHull ${r.inHull} tram ${r.tramHits} standing ${r.standingSeen} appear ${r.appearSeen} gone ${r.goneSeen}${flags.length ? '  <-- ' + flags.join(',') : ''}`);
    if (r.stuck.length && args.includes('--stuck')) {
      console.log('   stuck now', JSON.stringify(r.stuck));
      const spots = await page.evaluate(() => window.__debug.vehicleSpots()), by = new Map(spots.map((c) => [c.id, c]));
      for (const rr of new Set(r.stuck.map((c) => c.r))) console.log('   route', rr, spots.filter((c) => c.r === rr).sort((a, b) => a.s - b.s).map((c) => `${c.id}${c.bus ? 'B' : ''}@${c.s.toFixed(0)}v${c.v.toFixed(1)}st${Math.round(c.stuck)}by${c.by}`).join(' '));
      for (const c of r.stuck) console.log('   chain', c.id, '->', [c.by, by.get(c.by)?.by, by.get(by.get(c.by)?.by ?? -9)?.by].join(' '), JSON.stringify({ r: c.r, s: c.s, bus: c.bus }), 'blocker', JSON.stringify(by.get(c.by) ? { r: by.get(c.by).r, s: +by.get(c.by).s.toFixed(1), v: +by.get(c.by).v.toFixed(1), st: Math.round(by.get(c.by).stuck) } : null));
      for (const c of r.stuck) { let h = by.get(c.id), hops = 0; while (h && h.by >= 0 && by.get(h.by) && hops++ < 30) h = by.get(h.by); if (h) console.log('   root of', c.id, '->', JSON.stringify({ id: h.id, r: h.r, s: +h.s.toFixed(1), len: Math.round(h.len), bus: h.bus, v: +h.v.toFixed(1), stuck: Math.round(h.stuck), by: h.by, x: Math.round(h.x), z: Math.round(h.z) })); }
    }
    if (verbose) console.log('   jumps at', JSON.stringify(r.jumpAt));
    if (verbose || flags.length) for (const s of r.samples) console.log('   ', JSON.stringify(s));
  }
}
if (errs.length) console.log('page errors', errs.slice(0, 3));
console.log(bad ? `FLAGGED ${bad}` : 'CLEAN'); await browser.close();
