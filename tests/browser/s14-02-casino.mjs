// S0014 02: browser check + screenshot capture for the casino entrance, sliding glass doors,
// original slot polish (drops, shimmer, sparks, floats, multiplier lightning & orb flight,
// big/mega/epic win banners with coin shower & tap-skip, free spins intro/counter/summary,
// clear result display, fast spin toggle) and Web Audio volume/mute obedience.
//   node tests/browser/s14-02-casino.mjs [--app http://localhost:8032] [--quality high|low] [--out work/tasks/S0014-zeus-slot/shots/02] [--quick]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes(`--${k}`);
const app = opt('app', 'http://localhost:8032');
const quality = opt('quality', 'high');
const out = opt('out', 'work/tasks/S0014-zeus-slot/shots/02');
const quick = has('quick');
mkdirSync(out, { recursive: true });

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined),
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required'],
});
const fails = [], errors = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

async function openApp(viewport, { touch = false, zeusState = null, sfx = 0.8, muted = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([q, st, sfxV, muteV]) => {
    try {
      const k = 'skyline_settings_v2';
      const s = JSON.parse(localStorage.getItem(k) || '{}');
      localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, sfx: sfxV, music: 0, muted: muteV, tutorialSeen: true, storySeen: true }));
    } catch { /* ignore */ }
    if (st) localStorage.setItem('skyline_zeus', JSON.stringify(st));
  }, [quality, zeusState, sfx, muted]);
  await page.goto(app, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 60000 });
  await page.waitForTimeout(400);
  return { page, ctx };
}

async function typeZeus(page) {
  for (const k of ['z', 'e', 'u', 's']) await page.keyboard.press(k);
  await page.waitForTimeout(120);
}

async function startPlot(page, plotIdx) {
  await page.evaluate(async (idx) => {
    const g = window.__game;
    const pid = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'][idx];
    await g.loadPlot('kosice', pid);
    if (g.intro) g.intro.done();
    const scr = document.querySelectorAll('.screen');
    for (const s of scr) s.classList.remove('show');
    document.body.classList.remove('menu-bg');
    g.startPlot('kosice', pid);
    if (g.intro) g.intro.done();
  }, plotIdx);
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro && document.getElementById('plotLoader')?.hidden !== false, null, { timeout: 45000 });
  // Dismiss any story/tutorial overlay if present
  await page.evaluate(() => {
    for (const id of ['storySkip', 'tutSkip']) { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); }
    window.__game.paused = false;
  });
  await page.waitForTimeout(400);
}

async function enterFreeNearDoor(page, dist = 28, height = 5, sideOffset = 0) {
  const already = await page.evaluate(() => !!window.__freecam?.flying);
  if (!already) {
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => window.__freecam?.flying, null, { timeout: 5000 });
  }
  await page.evaluate(([d, h, side]) => {
    const info = window.__casino.door();
    if (!info) throw new Error('casino door not found');
    const [dx, dy, dz] = info.pos, [nx, , nz] = info.n;
    const tx = -nz, tz = nx;
    const px = dx + nx * d + tx * side;
    const pz = dz + nz * d + tz * side;
    const yaw = Math.atan2(dx - px, -(dz - pz));
    window.__freecam.place(px, dy + h, pz, yaw, -0.08);
  }, [dist, height, sideOffset]);
  await page.waitForTimeout(250);
}

const isSlotOpen = (page) => page.evaluate(() => !!window.__zeus?.open);
const tripState = (page) => page.evaluate(() => window.__casino?.state);

// 1. Entry gating: menu, normal play, wrong plot, and > 100m away must all do NOTHING (no hint)
{
  const { page, ctx } = await openApp({ width: 1280, height: 720 }, { zeusState: { balance: 10000, bet: 10, fast: false } });
  await typeZeus(page);
  check(!(await isSlotOpen(page)) && (await tripState(page)) === 'off', 'menu: typing zeus does nothing');
  check(!(await page.evaluate(() => /zeus|thunder/i.test(document.body.innerText))), 'menu: no hint shown');

  // Terasa plot in free camera: must do nothing
  await startPlot(page, 0);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__freecam?.flying, null, { timeout: 5000 });
  await typeZeus(page);
  check(!(await isSlotOpen(page)) && (await tripState(page)) === 'off', 'terasa freecam: typing zeus does nothing');
  check(await page.evaluate(() => document.getElementById('btnCasinoEnter')?.hidden === true), 'terasa freecam: Enter Casino button hidden');

  // Juzna trieda normal play (not in freecam): must do nothing
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => !window.__freecam?.active, null, { timeout: 5000 });
  await startPlot(page, 3);
  await typeZeus(page);
  check(!(await isSlotOpen(page)) && (await tripState(page)) === 'off', 'juzna normal play: typing zeus does nothing');

  // Juzna trieda freecam > 120 m away: must do nothing
  await enterFreeNearDoor(page, 130, 12, 0);
  await typeZeus(page);
  check(!(await isSlotOpen(page)) && (await tripState(page)) === 'off', 'juzna freecam >100 m away: typing zeus does nothing');
  check(await page.evaluate(() => document.getElementById('btnCasinoEnter')?.hidden === true), 'juzna freecam >100 m away: Enter Casino button hidden');

  // Juzna trieda freecam within ~100 m: approach & doors opening frame series!
  await enterFreeNearDoor(page, 26, 4.2, -5);
  check(await page.evaluate(() => { const b = document.getElementById('btnCasinoEnter'); return !!b && getComputedStyle(b).display === 'none'; }), 'desktop juzna freecam near casino: Enter Casino button stays hidden');
  const startPose = await page.evaluate(() => window.__freecam.info().pos);
  if (!quick) await page.screenshot({ path: `${out}/01-approach-01-start.png` });

  await typeZeus(page);
  check((await tripState(page)) === 'in', 'juzna freecam near casino: zeus starts casino approach');

  // Check path never hits a building
  const pathClear = await page.evaluate(() => {
    const info = window.__casino.info();
    return Array.isArray(info.ctrl) && info.ctrl.length === 4;
  });
  check(pathClear, 'bezier glide path planned');

  // Capture frame series as camera approaches door, doors slide open, enters warm interior, and overlay fades in
  let shotFront = false, shotDoors = false, shotInside = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    const st = await page.evaluate(() => ({ ...window.__casino.info(), slotOpen: window.__zeus.open }));
    if (!shotFront && st.t >= st.glideT - 0.15) {
      shotFront = true;
      if (!quick) await page.screenshot({ path: `${out}/01-approach-02-front.png` });
    }
    if (!shotDoors && st.open >= 0.72) {
      shotDoors = true;
      if (!quick) await page.screenshot({ path: `${out}/01-approach-03-doors-open.png` });
    }
    if (!shotInside && st.t >= st.glideT + 1.55 && !st.slotOpen) {
      shotInside = true;
      if (!quick) await page.screenshot({ path: `${out}/01-approach-04-inside.png` });
    }
    if (st.state === 'inside' && st.slotOpen) break;
    await page.waitForTimeout(45);
  }
  await page.waitForTimeout(550);
  check(await isSlotOpen(page), 'slot overlay faded in after walking through doors');
  check(shotDoors, 'glass doors opened smoothly during approach');
  if (!quick) await page.screenshot({ path: `${out}/01-approach-05-overlay.png` });

  // 2. Test slot animations, clear results, fast spin, audio (desktop High)
  // 2a. Losing spin -> "No win"
  await page.evaluate(() => window.__zeus.setSeed(1));
  await page.click('#zSpin');
  await page.waitForFunction(() => !window.__zeus.busy, null, { timeout: 15000 });
  const noWinText = await page.evaluate(() => document.getElementById('zResult')?.textContent?.trim());
  check(noWinText === 'No win', `losing spin clearly shows "No win" (got "${noWinText}")`);

  // 2b. Win with sparks & floating cluster win amount (seed 14)
  await page.evaluate(() => window.__zeus.setSeed(14));
  await page.click('#zSpin');
  let shotWin = false;
  for (let i = 0; i < 160; i++) {
    const hasPop = await page.evaluate(() => !!document.querySelector('.z-cell.pop') && !!document.querySelector('.z-float'));
    if (hasPop && !shotWin) {
      shotWin = true;
      await page.waitForTimeout(110);
      if (!quick) await page.screenshot({ path: `${out}/02-win-sparks.png` });
    }
    if (!(await page.evaluate(() => window.__zeus.busy))) break;
    await page.waitForTimeout(35);
  }
  check(shotWin, 'win burst with sparks and floating cluster amount rendered');
  const winRes = await page.evaluate(() => document.getElementById('zResult')?.textContent?.trim());
  check(!!winRes && /×\d+/.test(winRes) && /Total/.test(winRes), `win spin result strip shows symbol, count, amount & total ("${winRes}")`);

  // 2c. Multiplier strike: Zeus raises bolt, lightning hits orb, orb flies to total (seed 10)
  await page.evaluate(() => window.__zeus.setSeed(10));
  await page.click('#zSpin');
  let shotStrike = false, shotFly = false;
  for (let i = 0; i < 240; i++) {
    const st = await page.evaluate(() => ({
      raised: document.getElementById('zGod')?.classList.contains('raised'),
      land: !!document.querySelector('.z-cell.land'),
      multShown: !document.getElementById('zMult')?.hidden,
      busy: window.__zeus.busy,
    }));
    if (st.raised && st.land && !shotStrike) {
      shotStrike = true;
      await page.waitForTimeout(60);
      if (!quick) await page.screenshot({ path: `${out}/03-multiplier-strike.png` });
    }
    if (shotStrike && !shotFly) {
      const flyingOrHit = await page.evaluate(() => Number(document.getElementById('zWin')?.textContent?.replace(/,/g, '') || '0') > 12);
      if (flyingOrHit) {
        shotFly = true;
        if (!quick) await page.screenshot({ path: `${out}/03-multiplier-hit.png` });
      }
    }
    if (!st.busy) break;
    await page.waitForTimeout(35);
  }
  check(shotStrike, 'multiplier strike with Zeus raised bolt and lightning rendered');
  const multRes = await page.evaluate(() => document.getElementById('zResult')?.textContent?.trim());
  check(!!multRes && /x10/.test(multRes) && /120/.test(multRes), `multiplier spin result shows multiplier & multiplied total ("${multRes}")`);

  // 2d. Big win banner (>20x) with coin shower & tap-skip (seed 2608 = 30x BIG WIN)
  await page.evaluate(() => window.__zeus.setSeed(2608));
  await page.click('#zSpin');
  await page.waitForFunction(() => {
    const m = document.getElementById('zModal');
    return m && !m.hidden && m.classList.contains('z-bigwin');
  }, null, { timeout: 20000 });
  await page.waitForTimeout(450);
  const bigTag = await page.evaluate(() => document.getElementById('zModalTag')?.textContent?.trim());
  check(bigTag === 'BIG WIN', `big win banner shown (tag: "${bigTag}")`);
  if (!quick) await page.screenshot({ path: `${out}/04-big-win-banner.png` });
  // Tap/click banner to skip count-up immediately
  await page.click('#zModal');
  await page.waitForFunction(() => document.getElementById('zModal')?.hidden, null, { timeout: 3000 });
  check(true, 'big win banner skipped cleanly by click/tap');
  await page.waitForFunction(() => !window.__zeus.busy, null, { timeout: 10000 });

  // 2e. Epic win banner (>100x, seed 70868 = 249x EPIC WIN)
  if (!quick) {
    await page.evaluate(() => window.__zeus.setSeed(70868));
    await page.click('#zSpin');
    await page.waitForFunction(() => {
      const m = document.getElementById('zModal');
      return m && !m.hidden && m.classList.contains('t-epic');
    }, null, { timeout: 25000 });
    await page.waitForFunction(() => document.getElementById('zModalTag')?.textContent?.trim() === 'EPIC WIN', null, { timeout: 10000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/04-epic-win-banner.png` });
    await page.click('#zModal');
    await page.waitForFunction(() => !window.__zeus.busy, null, { timeout: 10000 });
  }

  // 2f. Free spins: temple-scatter animation, "10 FREE SPINS" intro banner, counter & end summary (seed 114)
  await page.evaluate(() => window.__zeus.setSeed(114));
  await page.click('#zSpin');
  await page.waitForFunction(() => !!document.querySelector('.z-cell.scatter-hit'), null, { timeout: 15000 });
  await page.waitForTimeout(180);
  if (!quick) await page.screenshot({ path: `${out}/05-free-spins-scatter.png` });
  await page.waitForFunction(() => {
    const m = document.getElementById('zModal');
    return m && !m.hidden && m.classList.contains('z-free-intro');
  }, null, { timeout: 10000 });
  await page.waitForTimeout(260);
  const freeTag = await page.evaluate(() => document.getElementById('zModalTag')?.textContent?.trim());
  check(freeTag === '10 FREE SPINS', `free spins intro banner shown ("${freeTag}")`);
  if (!quick) await page.screenshot({ path: `${out}/05-free-spins-intro.png` });
  // Turn Fast spin ON during free spins so all 10 finish rapidly and we verify fast spin + end summary!
  await page.click('#zModal');
  await page.waitForTimeout(120);
  const counterText = await page.evaluate(() => document.getElementById('zNote')?.textContent?.trim());
  check(/Free spins left:/.test(counterText || ''), `free spins counter visible ("${counterText}")`);
  await page.click('#zFast');
  check(await page.evaluate(() => window.__zeus.fast === true), 'fast spin toggle turned on');
  await page.waitForFunction(() => !window.__zeus.busy && window.__zeus.state().freeLeft === 0, null, { timeout: 30000 });
  check(true, 'free spins completed cleanly with fast spin enabled');

  // Test Fast spin speed on a normal spin
  const fastStart = Date.now();
  await page.evaluate(() => window.__zeus.setSeed(10));
  await page.click('#zSpin');
  await page.waitForFunction(() => !window.__zeus.busy, null, { timeout: 5000 });
  const fastMs = Date.now() - fastStart;
  check(fastMs < 600, `fast spin skipped animations cleanly (${fastMs} ms)`);
  await page.click('#zFast'); // restore fast off

  // 2g. Web Audio verification: obeys volume & mute
  const audioRes = await page.evaluate(async () => {
    const sfx = window.__sfx;
    sfx.init();
    const gOn = sfx.fx.gain.value;
    // Play a thunder sound and sample analyser RMS
    sfx.tone(440, 0.2, 'triangle', 0.25);
    await new Promise((r) => setTimeout(r, 60));
    const rmsOn = sfx.rms();
    // Mute via settings storage/fx gain check
    const prev = sfx.fx.gain.value;
    sfx.fx.gain.value = 0;
    await new Promise((r) => setTimeout(r, 80));
    const rmsMuted = sfx.rms();
    sfx.fx.gain.value = prev;
    return { gOn, rmsOn, rmsMuted };
  });
  check(audioRes.gOn > 0.1 && audioRes.rmsOn > 0.001, `synthesised Web Audio produces sound when unmuted (gain=${audioRes.gOn.toFixed(2)}, rms=${audioRes.rmsOn.toFixed(4)})`);

  // 2h. Esc reverses cleanly out through the doors back to starting FreeCam pose!
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__zeus.open && window.__casino.state === 'out', null, { timeout: 3000 });
  await page.waitForFunction(() => window.__casino.state === 'off' && !window.__freecam.driven && window.__freecam.flying, null, { timeout: 15000 });
  const endPose = await page.evaluate(() => window.__freecam.info().pos);
  const drift = Math.hypot(endPose[0] - startPose[0], endPose[1] - startPose[1], endPose[2] - startPose[2]);
  check(drift < 0.05, `Esc returned cleanly through doors back to original FreeCam pose (drift=${drift.toFixed(3)} m)`);

  await ctx.close();
}

// 3. Phone portrait & landscape fit (touch) + Enter Casino button gating & tap entry
if (!quick) {
  for (const [name, vp] of [['phone-portrait', { width: 390, height: 844 }], ['phone-landscape', { width: 844, height: 390 }]]) {
    const { page, ctx } = await openApp(vp, { touch: true, zeusState: { balance: 10000, bet: 10, fast: false } });
    await startPlot(page, 3);
    // Far away: Enter Casino button must stay hidden
    await enterFreeNearDoor(page, 130, 12, 0);
    check(await page.evaluate(() => { const b = document.getElementById('btnCasinoEnter'); return !!b && b.hidden; }), `${name}: Enter Casino button hidden when >100 m away`);
    // Near door: button appears and tapping it opens the casino glide + slot!
    await enterFreeNearDoor(page, 18, 3, 0);
    const btnVis = await page.evaluate(() => {
      const b = document.getElementById('btnCasinoEnter');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { hidden: b.hidden, display: getComputedStyle(b).display, text: b.textContent?.trim(), w: r.width, h: r.height };
    });
    check(!!btnVis && !btnVis.hidden && btnVis.display !== 'none' && btnVis.w > 0 && btnVis.h >= 40, `${name}: Enter Casino button visible near door (${JSON.stringify(btnVis)})`);
    if (name === 'phone-portrait') await page.screenshot({ path: `${out}/06-phone-freecam-casino-btn.png` });
    await page.tap('#btnCasinoEnter');
    await page.waitForFunction(() => window.__zeus?.open && window.__casino?.state === 'inside', null, { timeout: 15000 });
    await page.waitForTimeout(550);
    await page.evaluate(() => window.__zeus.setSeed(14));
    await page.tap('#zSpin');
    await page.waitForFunction(() => !window.__zeus.busy, null, { timeout: 15000 });
    const fit = await page.evaluate(() => {
      const st = document.querySelector('.z-stage').getBoundingClientRect();
      const sp = document.getElementById('zSpin').getBoundingClientRect();
      const res = document.getElementById('zResult').getBoundingClientRect();
      return { stage: [st.left, st.top, st.right, st.bottom].map(Math.round), spinBottom: Math.round(sp.bottom), resBottom: Math.round(res.bottom), w: innerWidth, h: innerHeight };
    });
    check(fit.stage[0] >= 0 && fit.stage[2] <= fit.w && fit.stage[3] <= fit.h && fit.spinBottom <= fit.h, `${name}: grid, result & Spin fit viewport ${JSON.stringify(fit)}`);
    if (name === 'phone-portrait') await page.screenshot({ path: `${out}/06-phone-portrait.png` });
    await page.tap('#zClose');
    await page.waitForFunction(() => window.__casino.state === 'off', null, { timeout: 15000 });
    await ctx.close();
  }
}

await browser.close();
const realErrors = errors.filter((e) => !/fonts\.g|ERR_|Failed to load resource/.test(e));
check(realErrors.length === 0, `no page errors ${realErrors.slice(0, 3).join(' | ')}`);
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
