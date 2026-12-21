// S0009 02: one start view for every plot, no camera jump after the flight.
// For each hop (the previous plot is played to `--floors` floors first, so the game camera carries the height of a real tower into the next flight),
// the next plot is started from the map; every frame of the end of the flight and the first seconds of the game is recorded (camera y, look direction, fov).
// Reports: the vertical reversals in that window (the jump up and down), and the settled pose against the reference framing (Terasa, turned by the plot's yaw):
// horizontal distance, height and pitch must match within 0.5 m and 1 degree, the turn by the plot's camYaw within 1 degree. Shots: the settled start view of each plot.
// Usage: node tests/browser/s9-02-camera.mjs [--app URL] [--out dir] [--quality low|high] [--floors 8] [--hops terasa:hlavna-south,...] [--shots 1]
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8073'), out = opt('out', 'work/tasks/S0009-plots-camera-story/shots/02'), quality = opt('quality', 'low'), floors = Number(opt('floors', 8)), shots = opt('shots', '1') === '1';
const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const hops = opt('hops', story.slice(1).map((p, i) => `${story[i]}:${p}`).join(',')).split(',').map((h) => h.split(':'));
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const fails = [], report = [];
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
const DEG = 180 / Math.PI, wrap = (a) => a - 360 * Math.round(a / 360);

for (const [from, to] of hops) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([q, done]) => {
    const plots = {}; for (const id of done) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
    localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: false } } }));
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  }, [quality, story.slice(0, story.indexOf(to))]);
  await page.goto(`${app}/?tutorial=0&story=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 90000 }); await page.waitForTimeout(1000);
  const play = async (id) => {
    await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
    await page.waitForSelector(`[data-play="${id}"]`, { timeout: 20000 }); await page.waitForTimeout(300);
    await page.evaluate((p) => document.querySelector(`[data-play="${p}"]`).click(), id);
    await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
  };
  // 1. play the previous plot to `floors` floors, so the game camera has risen with a real tower
  await play(from); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.__bot = setInterval(() => {
      const g = window.__game, b = g.block, h = g.hook, T = g.tower;
      if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
      const top = T.n ? T.top() : { x: T.bx, z: T.bz };
      const px = b.x + 0.17 * (h?.vx ?? 0), pz = b.z + 0.17 * (h?.vz ?? 0);
      if (Math.abs(px - top.x) < 0.22 && (T.n < 15 || Math.abs(pz - top.z) < 0.22)) g.drop();
    }, 5);
  });
  await page.waitForFunction((n) => window.__game.tower && window.__game.tower.n >= n, floors, { timeout: 120000 }); await page.waitForTimeout(1500);   // the camera follows the tower up
  await page.evaluate(() => { clearInterval(window.__bot); document.getElementById('btnPause').click(); document.getElementById('btnQuit').click(); document.querySelector('#pauseAsk [data-ask="yes"]').click(); });   // S0024: quitting a run with floors asks first
  await page.waitForTimeout(800);
  // 2. record, then play the next plot from the map
  await page.evaluate(() => {
    const r = window.__cam = { s: [], on: true }, cam = window.__debug.camera;
    const f = (now) => {
      if (!r.on) return;
      const g = window.__game, v = cam.getWorldDirection(new cam.position.constructor());
      r.s.push({ t: now, intro: !!g.intro, it: g.intro ? g.intro.t : null, state: g.state, p: cam.position.toArray(), d: v.toArray(), fov: cam.fov, n: g.tower ? g.tower.n : -1 });
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await play(to);
  await page.waitForFunction(() => { const s = window.__cam.s; return s.length && !s[s.length - 1].intro && s.some((q) => q.intro); }, null, { timeout: 60000 });
  await page.waitForTimeout(3500);   // the first seconds of the game on the empty site
  const info = await page.evaluate(async () => {
    window.__cam.on = false; const lv = await import('/js/levels.js'), cfg = await import('/js/config.js');
    const plots = lv.cityById('kosice').district.plots, g = window.__game, def = plots.find((p) => p.id === g.plotDef?.id);
    return { s: window.__cam.s, yaw: def?.camYaw ?? 0, scale: def?.camScale ?? 1, terasaYaw: plots.find((p) => p.id === 'terasa').camYaw ?? 0, off: cfg.camOffset(0, 0, 1), foundH: cfg.CFG.FOUND_H, plot: def?.id, mode: g.camMode };
  });
  const s = info.s, iEnd = s.findIndex((q, i) => i && s[i - 1].intro && !q.intro);
  // the window: the last second of the flight and 2.5 s of game
  const t0 = s[iEnd].t - 1000, t1 = s[iEnd].t + 2500, w = s.filter((q) => q.t >= t0 && q.t <= t1);
  const dys = w.slice(1).map((q, i) => q.p[1] - w[i].p[1]);
  let rev = 0, last = 0; for (const d of dys) { if (Math.abs(d) < 0.002) continue; const sg = Math.sign(d); if (last && sg !== last) rev++; last = sg; }
  const yMax = Math.max(...w.map((q) => q.p[1])), yMin = Math.min(...w.map((q) => q.p[1])), yEnd = w[w.length - 1].p[1], yFlightEnd = s[iEnd - 1].p[1];
  // settled pose against the reference: Terasa's offset (mode 0, scale 1) turned by the plot's yaw
  const fin = s[s.length - 1], horiz = Math.hypot(fin.p[0], fin.p[2]), ref = Math.hypot(info.off[0], info.off[2]);
  const bearing = Math.atan2(fin.p[0], -fin.p[2]) * DEG, refBearing = Math.atan2(info.off[0], -info.off[2]) * DEG;   // the camera's position bearing about the tower
  const turn = wrap(bearing - refBearing), pitch = Math.asin(fin.d[1]) * DEG;
  const refY = info.foundH + 4.5 + info.off[1], dy = fin.p[1] - refY;
  const rec = { from, to, plot: info.plot, camYaw: info.yaw, camScale: info.scale, rev, yMin: +yMin.toFixed(2), yMax: +yMax.toFixed(2), yFlightEnd: +yFlightEnd.toFixed(2), yEnd: +yEnd.toFixed(2),
    horiz: +horiz.toFixed(2), ref: +ref.toFixed(2), dy: +dy.toFixed(2), turn: +turn.toFixed(1), pitch: +pitch.toFixed(1), fov: +fin.fov.toFixed(1), floorsBuiltBefore: floors };
  report.push(rec); console.log(JSON.stringify(rec));
  ok(rev === 0 && Math.abs(yEnd - yFlightEnd) < 0.1, `${from} -> ${to}: no vertical reversal into the pose (${rev} reversals, y ${yMin.toFixed(2)}..${yMax.toFixed(2)}, flight end ${yFlightEnd.toFixed(2)}, settled ${yEnd.toFixed(2)})`);
  ok(Math.abs(horiz - ref) <= 0.5 && Math.abs(dy) <= 0.5, `${to}: distance ${horiz.toFixed(2)} m (ref ${ref.toFixed(2)}), height off by ${dy.toFixed(2)} m`);
  ok(Math.abs(wrap(turn - info.yaw)) <= 1, `${to}: turn about the tower ${turn.toFixed(1)} deg, the plot's camYaw ${info.yaw}`);
  if (shots) await page.screenshot({ path: join(out, `${quality}-${to}-start.png`) });
  ok(!errors.length, `${to}: no console errors ${errors.slice(0, 2).join(' | ')}`);
  await page.close();
}
// the pitch is the same on every plot (reference: the first plot of the run)
const pitches = report.map((r) => r.pitch); ok(Math.max(...pitches) - Math.min(...pitches) <= 1, `pitch equal on all plots within 1 degree (${pitches.join(', ')})`);
writeFileSync(join(out, `${quality}-report.json`), JSON.stringify(report, null, 1));
await browser.close();
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS'); process.exit(fails.length ? 1 : 0);
