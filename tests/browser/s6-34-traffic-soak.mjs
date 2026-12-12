// S0006 34: soak of the vehicle agents. Per plot, the traffic (cars, buses, trams) runs for --secs of simulated time (1/30 s steps) with the game camera of floor 0 posed over the plot,
// and every vehicle, seen or not, is counted by __debug.trafficAudit:
//   uturns   heading turned by more than 150 degrees within 3 s while moving
//   redRuns  a vehicle front crossed the stop line of a signal arm that showed red
//   overlaps pairs of vehicle bounding boxes (or a tram section and a vehicle) that intersect
//   walkerOff  (S0006 36, walkers step too) frames a walker or dog stood on asphalt outside every zebra
//   conflicts  (S0006 36) meetings of a car box with a walker on the carriageway closer than 1.5 m
//   jams     vehicles that stood still for more than 45 s (one full signal cycle and a margin), not at a bus stop with the doors open
// All four must be 0 on all 5 plots, High and Low. Exit code 1 when one is not.
// Usage: node tests/browser/s6-34-traffic-soak.mjs [--app http://localhost:8005] [--plots 0,1,2,3,4] [--secs 300] [--quality high|low|both] [--count N] [--seed N] [--yaw DEG] [--v]
// The run starts from a fresh simulation state (seeded, clocks at 0, 1/30 s steps), so two runs with the same --seed give identical counters. --yaw overrides the camera yaw of every plot.
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const secs = +opt('secs', 300), qualities = opt('quality', 'both') === 'both' ? ['high', 'low'] : [opt('quality', 'high')], verbose = args.includes('--v'), plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
const [W, H] = [1280, 720], CAM = [-22, 8, -19];
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
let bad = 0; const rows = [];
for (const quality of qualities) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
  await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
  const count = +opt('count', quality === 'low' ? 24 : 90);       // the most the preset lets out (js/fx.ts MAX_LIFE)
  for (const n of plots) {
    await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
    const yawDeg = args.includes('--yaw') ? +opt('yaw', 0) : await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n), yaw = yawDeg * Math.PI / 180;
    const camY = 2.4 + 4.5, c = [CAM[0] * Math.cos(yaw) - CAM[2] * Math.sin(yaw), CAM[1], CAM[0] * Math.sin(yaw) + CAM[2] * Math.cos(yaw)];
    const pos = [c[0], camY + c[1], c[2]], look = [0, camY + 4.5, 0];
    const t0 = Date.now();
    const r = await page.evaluate(({ secs, pos, look, count, seed }) => window.__debug.trafficAudit(secs, pos, look, count, seed), { secs, pos, look, count, seed: +opt('seed', 20260524) });
    r.sparse = r.liveShare < 0.8 || r.inView / (secs / 60) < (quality === 'low' ? 1.5 : 4) || (r.trams > 0 && r.tramTrackInView && secs >= 120 && !r.tramView) ? 1 : 0;       // S0006 47: most streets near the tower can be driven, and vehicles pass through the game camera view (only require trams in view when an active track within 210 m enters camera 0)
    const flags = ['uturns', 'redRuns', 'overlaps', 'jams', 'walkerOff', 'conflicts', 'sparse'].filter((k) => r[k]); if (flags.length) bad++;
    rows.push({ quality, plot: n, uturns: r.uturns, redRuns: r.redRuns, overlaps: r.overlaps, jams: r.jams, walkerOff: r.walkerOff, conflicts: r.conflicts });
    console.log(`${quality} plot ${n}: uturns ${r.uturns} red ${r.redRuns} overlaps ${r.overlaps} jams ${r.jams} | walker-off-crossing ${r.walkerOff} car-walker-conflict ${r.conflicts} live-streets ${Math.round(r.liveShare * 100)}% of ${r.streetsNear} seen-in-view ${r.inView} within-150m ${r.near150} tram-in-view-samples ${r.tramView} deadlock-recycles ${r.deadlocks} (crossers ${r.crossers}, crossed ${r.crossed}, waiting frames ${r.waited}) | vehicles mean ${r.mean} peak ${r.peak} buses ${r.buses} trams ${r.trams} jumps ${r.jumps} (${((Date.now() - t0) / 1000).toFixed(0)} s)${flags.length ? '  <-- ' + flags.join(',') : ''}`);
    if (args.includes('--dead')) for (const d of r.deadLog) console.log('   DEAD', d.kind, d.t, d.ids.join(' | '));
    if (verbose || flags.length) for (const s of r.samples) console.log('   ', JSON.stringify(s));
  }
  if (errs.length) console.log('page errors', errs.slice(0, 3));
  await page.close();
}
console.log(bad ? `FAIL (${bad} runs)` : 'PASS'); await browser.close(); process.exit(bad ? 1 : 0);
