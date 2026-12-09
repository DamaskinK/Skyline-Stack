// S0006 30: free camera. Loads Terasa, enters the free camera with F and with the HUD button, flies (keys, Shift, mouse drag, touch), checks the limits (floor, ceiling, city
// radius, a building wall), leaves with F / Esc / the button and checks that the run is exactly where it stopped. Screenshots go to <out> (default
// work/tasks/S0006-living-kosice-and-story/shots/30). Usage: node tests/browser/s6-30-freecam.mjs [--app URL] [--quality low|medium|high] [--phone 1] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8005'), quality = opt('quality', 'high'), phone = opt('phone', '0') === '1', out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/30');
const tag = phone ? 'phone' : 'desktop'; mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext(phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage(), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message));
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
await page.addInitScript((q) => {
  localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3');
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 }));
}, quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__freecam && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800);
const free = () => page.evaluate(() => ({ body: document.body.classList.contains('freecam'), paused: window.__game.paused, ...window.__freecam.info(), bar: getComputedStyle(document.getElementById('freeBar')).display, hud: getComputedStyle(document.getElementById('hud')).display }));
const snap = () => page.evaluate(() => { const g = window.__game, r = g.run, b = r.block; return { t: r.t, score: r.score, drops: r.drops, lives: r.lives, wx: r.wind.x, wz: r.wind.z, craneY: r.craneY, bx: b?.x, by: b?.y, bz: b?.z, bstate: b?.state, n: r.tower.n, hx: r.hook?.x, hz: r.hook?.z }; });
const key = async (code, ms) => { await page.keyboard.down(code); await page.waitForTimeout(ms); await page.keyboard.up(code); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const touch = (client, type, pts) => client.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });

// start Terasa and wait for the flight, where F must do nothing
await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 });
await page.keyboard.press('KeyF'); await page.waitForTimeout(200);
let f = await free(); ok('F does nothing during the plot flight', !f.body && f.phase === 'off' && !f.paused);
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 }); await page.waitForTimeout(2500);
if (phone) await page.screenshot({ path: join(out, `${tag}-0-game.png`) }); else await page.screenshot({ path: join(out, `${tag}-0-game.png`) });

// 1. enter with F (desktop) or the button (phone, no keyboard)
let before = await snap();
if (phone) await page.tap('#btnFree'); else await page.keyboard.press('KeyF');
await page.waitForTimeout(400); f = await free(); before = await snap();   // the run's state at the moment the game stopped (the key press itself takes a few ms)
ok('enters the free camera (body class, game paused, bar shown, HUD hidden)', f.body && f.paused && f.phase === 'on' && f.bar !== 'none' && f.hud === 'none', JSON.stringify({ body: f.body, paused: f.paused, bar: f.bar, hud: f.hud }));
ok('the building and landmark obstacles of the plan are loaded', f.obstacles > 50, `n=${f.obstacles}`);
await page.screenshot({ path: join(out, `${tag}-1-enter.png`) });

if (!phone) {
  // 2. keys: W moves along the view, Shift is faster, Q goes down, E up
  const p0 = (await free()).pos; await key('KeyW', 1000); const p1 = (await free()).pos; const slow = dist(p0, p1);
  await page.waitForTimeout(500); const q0 = (await free()).pos; await page.keyboard.down('Shift'); await key('KeyW', 1000); await page.keyboard.up('Shift'); const q1 = (await free()).pos;
  ok('W flies forward', slow > 8, `d=${slow.toFixed(1)} m in 1 s`);
  ok('Shift is faster', dist(q0, q1) > slow * 1.6, `${dist(q0, q1).toFixed(1)} m vs ${slow.toFixed(1)} m`);
  const y0 = (await free()).pos[1]; await key('KeyE', 700); const y1 = (await free()).pos[1]; await key('KeyQ', 1200); const y2 = (await free()).pos[1];
  ok('E rises, Q sinks', y1 > y0 + 5 && y2 < y1 - 5, `${y0.toFixed(1)} -> ${y1.toFixed(1)} -> ${y2.toFixed(1)}`);
  // 3. mouse drag looks
  const yaw0 = (await free()).yaw; await page.mouse.move(640, 360); await page.mouse.down(); await page.mouse.move(740, 330, { steps: 5 }); await page.mouse.up(); const f2 = await free();
  ok('mouse drag turns the view', Math.abs(f2.yaw - yaw0) > 0.15, `yaw ${yaw0.toFixed(2)} -> ${f2.yaw.toFixed(2)}`);
  // wheel flies forward
  const w0 = (await free()).pos; await page.mouse.wheel(0, -300); await page.waitForTimeout(100); ok('wheel flies forward', dist(w0, (await free()).pos) > 3);
} else {
  const client = await ctx.newCDPSession(page);
  const yaw0 = (await free()).yaw;
  await touch(client, 'touchStart', [[180, 400]]); for (let i = 1; i <= 6; i++) await touch(client, 'touchMove', [[180 + i * 20, 400 - i * 6]]); await touch(client, 'touchEnd', []);
  const f2 = await free(); ok('one-finger drag turns the view', Math.abs(f2.yaw - yaw0) > 0.2, `yaw ${yaw0.toFixed(2)} -> ${f2.yaw.toFixed(2)}`);
  const p0 = f2.pos; await touch(client, 'touchStart', [[120, 500], [260, 500]]);
  for (let i = 1; i <= 8; i++) await touch(client, 'touchMove', [[120 - i * 6, 500 - i * 14], [260 + i * 6, 500 - i * 14]]);   // spread (pinch out) and drag up
  await touch(client, 'touchEnd', []); const p1 = (await free()).pos;
  ok('two-finger drag / pinch moves the camera', dist(p0, p1) > 5, `d=${dist(p0, p1).toFixed(1)} m`);
}

// 4. limits
const lim = await page.evaluate(() => {
  const fc = window.__freecam, out = {};
  out.low = fc.place(0, -50, 0)[1]; out.high = fc.place(0, 5000, 0)[1];
  const far = fc.place(99999, 50, 0); out.radius = Math.hypot(far[0], far[2]);
  // inside a house: take the first building of the plan, put the camera in its middle at 4 m
  const plan = window.__scene.getObjectByName('near-ring').userData.plan, b = plan.site.buildings.find((x) => (plan.osm.buildings[x.i].h ?? 0) > 12) ?? plan.site.buildings[0];
  let cx = 0, cz = 0; const n = b.r.length / 2; for (let i = 0; i < n; i++) { cx += b.r[2 * i]; cz += b.r[2 * i + 1]; } cx /= n; cz /= n;
  const p = fc.place(cx, 4, cz); out.house = { from: [cx, cz], to: p, inRing: (() => { let c = false; const r = b.r; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = r[2 * i], zi = r[2 * i + 1], xj = r[2 * j], zj = r[2 * j + 1]; if ((zi > p[2]) !== (zj > p[2]) && p[0] < (xj - xi) * (p[2] - zi) / (zj - zi) + xi) c = !c; } return c; })() };
  return out;
});
ok('the floor stops the camera (min height)', lim.low >= 2.4 && lim.low <= 2.6, `y=${lim.low}`);
ok('the ceiling stops it (max height)', lim.high <= 420.01 && lim.high > 400, `y=${lim.high}`);
ok('the city edge stops it (radius)', lim.radius <= 2600.01 && lim.radius > 2500, `r=${lim.radius.toFixed(0)}`);
ok('a building pushes the camera out of its walls', !lim.house.inRing && Math.hypot(lim.house.to[0] - lim.house.from[0], lim.house.to[2] - lim.house.from[1]) > 0.5, JSON.stringify({ to: lim.house.to.map((v) => +v.toFixed(1)), inRing: lim.house.inRing }));

// 5. the Magistrat (ticket 25: not in any game camera): from 45 m up at the site, looking north-west
await page.evaluate(() => window.__freecam.place(5, 45, 25, -0.7, -0.12)); await page.waitForTimeout(700);
await page.screenshot({ path: join(out, `${tag}-2-magistrat.png`) });
await page.evaluate(() => window.__freecam.place(40, 150, 120, -2.55, -0.45)); await page.waitForTimeout(700);   // high over the plot, wide shadows must stay
await page.screenshot({ path: join(out, `${tag}-3-high.png`) });
await page.evaluate(() => window.__freecam.place(-30, 8, 20, 0.9, 0.0)); await page.waitForTimeout(700);   // street level
await page.screenshot({ path: join(out, `${tag}-4-street.png`) });

// 6. the game is frozen while flying
const during = await snap(); await page.waitForTimeout(1500); const during2 = await snap();
ok('the run is frozen while the camera flies (same state after 1.5 s)', JSON.stringify(during) === JSON.stringify(during2));
ok('the state at the end of the flight equals the state when it began', JSON.stringify(during) === JSON.stringify(before), JSON.stringify(before));

// 7. back to the game with F / the button; the camera blends back, then the run goes on from the same state
if (phone) await page.tap('#btnFreeBack'); else await page.keyboard.press('KeyF');
await page.waitForTimeout(250); f = await free();
ok('the way back starts (phase out, game still paused)', f.phase === 'out' && f.paused);
await page.screenshot({ path: join(out, `${tag}-5-returning.png`) });
await page.waitForFunction(() => window.__freecam.info().phase === 'off', null, { timeout: 5000 }); f = await free();
ok('back in the game (phase off, not paused, HUD back)', f.phase === 'off' && !f.paused && !f.body && f.hud !== 'none');
const t0 = Date.now(); await page.waitForTimeout(1000); const after = await snap(), dt = (Date.now() - t0) / 1000;
ok('the run resumes where it stopped (time only advanced by the real time since)', after.t >= before.t && after.t - before.t < dt + 1.2, `t ${before.t.toFixed(2)} -> ${after.t.toFixed(2)}`);
ok('score, drops, lives, tower floors unchanged', after.score === before.score && after.drops === before.drops && after.lives === before.lives && after.n === before.n);
await page.screenshot({ path: join(out, `${tag}-6-resumed.png`) });

// 8. Esc and the HUD button also work (desktop); pause screen untouched
if (!phone) {
  await page.click('#btnFree'); await page.waitForTimeout(300); f = await free(); ok('the HUD button enters', f.phase === 'on' && f.paused);
  await page.keyboard.press('KeyP'); await page.waitForTimeout(100); ok('P does nothing in the free camera (no pause screen)', await page.evaluate(() => document.getElementById('sPause').hidden));
  await page.keyboard.press('Escape'); await page.waitForFunction(() => window.__freecam.info().phase === 'off', null, { timeout: 5000 }); f = await free();
  ok('Esc flies back and resumes', !f.paused && !f.body);
  await page.keyboard.press('KeyP'); await page.waitForTimeout(200); const pz = await page.evaluate(() => window.__game.paused); ok('P still pauses the game normally', pz);
  await page.keyboard.press('KeyF'); await page.waitForTimeout(200); f = await free(); ok('F is not available behind the pause screen', f.phase === 'off');
  await page.keyboard.press('Escape');
}
ok('no page errors', errors.length === 0, errors.join(' | '));
console.log(fails.length ? `RESULT FAIL (${fails.join(', ')})` : 'RESULT PASS');
await browser.close(); process.exit(fails.length ? 1 : 0);
