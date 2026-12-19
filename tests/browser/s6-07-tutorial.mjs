// S0006 07 + 52 + 55: the tutorial with the foreman (entrance/exit walks, pointing IK, moods, reactions, typing + lip sync, right-panel steps).
// Plays the first Terasa run through every step, measures pointing finger-ray angles on every target step (<= 10 deg),
// tests entrance skip, normal & fast exit, reactions (risky, lifeLost, perfect), Replay, Skip, and automation default.
// Usage: node tests/browser/s6-07-tutorial.mjs [--app URL] [--quality low|medium|high] [--phone 1] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8009'), quality = opt('quality', 'high'), phone = opt('phone', '0') === '1', out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/55');
const tag = phone ? 'phone' : 'desktop'; mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext(phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage(), errors = [], fails = [], angles = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
await page.addInitScript((q) => {
  if (!sessionStorage.getItem('s607')) { sessionStorage.setItem('s607', '1'); localStorage.removeItem('skyline_tutorial_v1'); localStorage.removeItem('skyline_district_v1'); localStorage.removeItem('skyline_progress_v3'); }
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0 }));
}, quality);
const URL = `${app}/?tutorial=1`;
const boot = async () => { await page.goto(URL, { waitUntil: 'load' }); await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(800); };
const startTerasa = async () => {
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); }); await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
};
const innerHeightOf = () => (phone ? 812 : 720);
const info = () => page.evaluate(() => {
  const g = window.__game, T = g.tower, t = document.getElementById('tut'), box = document.getElementById('tutBox');
  const pose = document.getElementById('tutFig').__dialogue?.poseInfo?.() ?? null;
  const fr = pose?.figRect ?? null;
  return {
    shown: !t.hidden,
    hold: t.classList.contains('hold'),
    panelHidden: box.classList.contains('dlg-hide'),
    line: document.getElementById('tutLine').textContent,
    typing: box.classList.contains('typing'),
    fig: fr ? { w: fr.w, h: fr.h, left: fr.left, top: fr.top, right: fr.right, bottom: innerHeight - fr.bottom, bottomY: fr.bottom } : null,
    pose,
    prog: document.getElementById('tutProg').textContent,
    next: !document.getElementById('tutNext').hidden,
    nextLabel: document.getElementById('tutNext').textContent,
    ring: document.getElementById('tutRing').classList.contains('on'),
    paused: g.paused,
    n: T?.n ?? 0,
    drops: g.drops,
    t: g.run?.t ?? 0,
  };
});
const shot = async (name, waitMs = 450) => { if (waitMs > 0) await page.waitForTimeout(waitMs); await page.screenshot({ path: join(out, `${tag}-${name}.png`) }); };
const tap = async (sel) => { if (phone) await page.tap(sel); else await page.click(sel); };
// wait until any reaction settles, pointing IK is active, and the arm finishes sweeping to the new target, then measure finger-ray angle error
const measurePoint = async (stepName) => {
  await page.waitForFunction(() => {
    const p = document.getElementById('tutFig').__dialogue?.poseInfo?.();
    return p && !p.reacting && p.pointMix >= 0.95 && p.ray;
  }, null, { timeout: 12000 });
  await page.waitForTimeout(380);
  const p = await page.evaluate(() => document.getElementById('tutFig').__dialogue.poseInfo());
  const deg = p.ray.angleDeg;
  angles.push({ step: stepName, deg: +deg.toFixed(2) });
  ok(`pointing angle <= 10 deg on ${stepName}`, deg <= 10, `${deg.toFixed(2)} deg`);
};
// a tap step: wait until the line is typed and "Next" shows, then tap it (a tap while typing only finishes the line)
const nextTap = async () => { await page.waitForFunction(() => !document.getElementById('tutNext').hidden && !document.getElementById('tutBox').classList.contains('typing'), null, { timeout: 15000 }); await tap('#tutNext'); };
// the bot drops when the predicted landing point (including hook velocity inheritance) is over the tower top
const botOn = (tol) => page.evaluate((tol) => {
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, h = g.hook, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    const px = b.x + 0.17 * (h?.vx ?? 0), pz = b.z + 0.17 * (h?.vz ?? 0);
    if (Math.abs(px - top.x) < tol && Math.abs(pz - top.z) < tol) g.drop();
  }, 5);
}, tol);
const botOff = () => page.evaluate(() => clearInterval(window.__bot));
// waits for step n; a luck step that offers Continue is moved on by a tap, like a player who is stuck would
const waitStep = async (n) => { for (let k = 0; k < 900; k++) { const r = await page.evaluate((n) => { const t = document.getElementById('tut'), nb = document.getElementById('tutNext'); const at = +document.getElementById('tutProg').textContent.split(' ')[0]; if (t.hidden || at >= n) return 'ok'; return !nb.hidden && !t.classList.contains('hold') ? 'cont' : 'wait'; }, n); if (r === 'ok') return; if (r === 'cont') await page.evaluate(() => document.getElementById('tutNext').click()); await page.waitForTimeout(100); } throw new Error(`step ${n} not reached`); };

await boot();
await startTerasa();

// Entrance walk-in: wait for figure loaded & entering, capture start + mid walk frames, verify panel opens only on arrival
await page.waitForFunction(() => { const p = document.getElementById('tutFig').__dialogue?.poseInfo?.(); return p && p.ready; }, null, { timeout: 15000 });
const e0 = await info();
ok('entrance starts with walk-in and panel hidden until arrival', e0.shown && e0.pose?.stage === 'entering' && e0.panelHidden, `stage=${e0.pose?.stage} figX=${e0.pose?.figX?.toFixed(2)}`);
await shot('0a-enter-start', 240);
await shot('0b-enter-mid', 320);
const e1 = await info();
ok('Fero walks rightward from the left edge during entrance', !e1.pose || e1.pose.stage !== 'entering' || e1.pose.figX > e0.pose.figX, `${e0.pose?.figX?.toFixed(2)} -> ${e1.pose?.figX?.toFixed(2)}`);
await page.waitForFunction(() => {
  const p = document.getElementById('tutFig').__dialogue?.poseInfo?.();
  return p && p.stage === 'ready' && !document.getElementById('tutBox').classList.contains('dlg-hide');
}, null, { timeout: 5000 });
await page.waitForTimeout(250);

// 1 welcome: tap step, the game holds still
let i = await info();
ok('tutorial starts on the first Terasa run, welcome step holds the game', i.shown && i.hold && i.paused && !i.panelHidden && i.prog.startsWith('1 /'), i.line.slice(0, 40));
const t0 = i.t; await page.waitForTimeout(450); i = await info(); ok('the game stands still during a tap step', i.t === t0);
await shot('1-welcome', 0);
const poke = async () => { if (phone) await page.touchscreen.tap(187, 500); else await page.keyboard.press('Space'); };
await poke(); await page.waitForTimeout(200); i = await info(); ok('a first tap only finishes the typing', i.shown && i.hold && i.prog.startsWith('1 /') && !i.typing); await poke(); await waitStep(2); await page.waitForFunction(() => window.__game.block?.state === 'hang');
await measurePoint('block');
await shot('2-drop', 100);
// frame times with the tutorial on screen (the figure, the ring, the bubble)
const fr = await page.evaluate(() => new Promise((done) => { const d = []; let last = performance.now(); const tick = (now) => { d.push(now - last); last = now; if (d.length < 240) requestAnimationFrame(tick); else done(d); }; requestAnimationFrame(tick); }));
const fs = fr.slice(10).sort((a, b) => a - b); console.log(`INFO frame p50 ${fs[Math.floor(fs.length * 0.5)].toFixed(1)} ms, p90 ${fs[Math.floor(fs.length * 0.9)].toFixed(1)} ms (${quality}, ${tag})`);
ok('frame time p90 within 18 ms with the tutorial on', fs[Math.floor(fs.length * 0.9)] <= 18.5);

const n0 = (await info()).n;
// Wait until the hanging block passes near the tower center so the first tap lands cleanly (leaving swing room for later reaction checks)
await page.waitForFunction(() => {
  const g = window.__game, b = g.block, h = g.hook, T = g.tower;
  if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return false;
  return Math.abs(b.x + 0.17 * (h?.vx ?? 0) - T.bx) < 0.55;
}, null, { timeout: 8000 });
if (phone) await page.touchscreen.tap(187, 300); else await page.keyboard.press('Space');
await waitStep(3); i = await info(); ok('dropping and landing the first block moves to the timing step', i.prog.startsWith('3 /') && i.n === n0 + 1, `floors ${i.n}`);
await page.waitForFunction(() => window.__game.block?.state === 'hang');
await measurePoint('marker');
await shot('3-timing', 100);

await botOn(0.15); await waitStep(4); i = await info(); ok('second landing moves to the perfect step', i.prog.startsWith('4 /'));
await botOff(); await page.waitForFunction(() => window.__game.block?.state === 'hang');
await measurePoint('marker-perfect');
await shot('4-perfect', 100);

// Reactions on step 4: risky landing (worried), lost life (facepalm), then perfect landing (thumbsup/cheer) without restarting typing
{
  await page.waitForFunction(() => !document.getElementById('tutBox').classList.contains('typing'), null, { timeout: 10000 });
  const lineBefore = (await info()).line;
  // Drop a risky block on whichever side of the tower has more swing reach so the opposite swing can cleanly miss
  const dir = await page.evaluate(() => {
    const g0 = window.__game, T0 = g0.tower, top0 = T0.n ? T0.top() : { x: T0.bx, z: T0.bz };
    const swingMid = T0.bx + 0.15 * Math.sign(g0.wind?.x ?? 0);
    const dir = top0.x <= swingMid ? 1 : -1;
    const iv = setInterval(() => {
      const g = window.__game, b = g.block, h = g.hook, T = g.tower;
      if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
      const top = T.n ? T.top() : { x: T.bx, z: T.bz };
      const px = (b.x + 0.17 * (h?.vx ?? 0) - top.x) * dir;
      if (px > 1.24 && px < 1.65) { clearInterval(iv); g.drop(); }
    }, 5);
    return dir;
  });
  await page.waitForFunction(() => document.getElementById('tutFig').__dialogue?.poseInfo?.().reacting, null, { timeout: 10000 });
  await page.waitForTimeout(180);
  const rRisky = await info();
  await shot('4a-react-risky', 0);
  ok('risky landing triggers worried reaction without restarting typing', rRisky.pose?.reacting && rRisky.pose?.clip === 'worried' && rRisky.line === lineBefore && !rRisky.typing, `${rRisky.pose?.clip}`);

  // Drop a miss on the far side (past risky > 0.50 W = 2.0 m) to lose a life
  await page.waitForFunction(() => !document.getElementById('tutFig').__dialogue?.poseInfo?.().reacting && window.__game.block?.state === 'hang', null, { timeout: 10000 });
  await page.evaluate((dir) => {
    const iv = setInterval(() => {
      const g = window.__game, b = g.block, h = g.hook, T = g.tower;
      if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
      const top = T.n ? T.top() : { x: T.bx, z: T.bz };
      const px = (b.x + 0.17 * (h?.vx ?? 0) - top.x) * dir;
      if (px < -2.12 || px > 2.12) { clearInterval(iv); g.drop(); }
    }, 5);
  }, dir);
  await page.waitForFunction(() => document.getElementById('tutFig').__dialogue?.poseInfo?.().reacting, null, { timeout: 12000 });
  await page.waitForTimeout(220);
  const rLost = await info();
  await shot('4b-react-lifelost', 0);
  ok('lost life triggers facepalm reaction without restarting typing', rLost.pose?.reacting && rLost.pose?.clip === 'facepalm' && rLost.line === lineBefore && !rLost.typing, `${rLost.pose?.clip}`);
}

// Now land a perfect block to advance to step 5 (combo) and capture the celebratory reaction
await page.waitForFunction(() => !document.getElementById('tutFig').__dialogue?.poseInfo?.().reacting && window.__game.block?.state === 'hang', null, { timeout: 10000 });
await botOn(0.06); await waitStep(5); i = await info();
ok('a perfect landing moves to the combo step', i.prog.startsWith('5 /') || i.prog.startsWith('6 /'), i.prog);
await botOff();
if (i.pose?.reacting) {
  const reactClip = i.pose.clip;
  await shot('4c-react-perfect', 180);
  ok('perfect landing triggers thumbsup/cheer reaction', ['thumbsup', 'cheer'].includes(reactClip), `${reactClip}`);
}
if (i.prog.startsWith('5 /')) {
  await page.waitForFunction(() => window.__game.block?.state === 'hang');
  await measurePoint('combo');
  await shot('5-combo', 100);
  await botOn(0.06); await waitStep(6); i = await info();
}
await botOff();
ok('a combo moves to the wind step, which holds the game', i.prog.startsWith('6 /') && i.hold && i.paused && i.ring, i.prog);
await measurePoint('wind');
await shot('6-wind', 100);

// typing: the line grows letter by letter; a tap in the box shows the whole line; blips are played per voiced letter
{
  await nextTap(); await waitStep(7); await page.waitForTimeout(150);
  const a1 = await info(); await page.waitForTimeout(250); const a2 = await info();
  ok('the line types in letter by letter', a1.typing && a2.line.length > a1.line.length && a2.line.length < 120, `${a1.line.length} -> ${a2.line.length} chars`);
  await shot('7-stability-typing', 0);
  if (phone) await page.touchscreen.tap(250, 760); else await page.click('#tutBox');
  await page.waitForFunction(() => {
    const p = document.getElementById('tutFig').__dialogue?.poseInfo?.();
    return !document.getElementById('tutBox').classList.contains('typing') && p?.stage === 'ready' && !!p?.figRect;
  }, null, { timeout: 5000 });
  const a3 = await info();
  ok('a tap while typing shows the whole line and stays on the step', !a3.typing && a3.line.length > a2.line.length && a3.prog.startsWith('7 /'), a3.line.slice(-30));
  const bl = await page.evaluate(() => { const r = document.querySelector('.hud.bl').getBoundingClientRect(); return { right: r.right, top: r.top }; });
  ok('Fero stands beside or above the wind panel, not in front of it', !!a3.fig && (a3.fig.left >= bl.right - 10 || a3.fig.bottomY <= bl.top + 8), JSON.stringify({ bl, fig: a3.fig }));
  ok('Fero is large at the lower left (at least 30 % of the screen height)', !!a3.fig && a3.fig.h >= innerHeightOf() * 0.3 && a3.fig.left >= 0 && a3.fig.left <= 420 && a3.fig.bottom <= 135, JSON.stringify(a3.fig));
}
i = await info(); ok('stability step rings the bar', i.hold && i.ring && i.prog.startsWith('7 /'));
await measurePoint('stability'); await shot('7-stability', 100);
await nextTap(); await waitStep(8); await measurePoint('slowmo'); await shot('8-slowmo', 100);
await nextTap(); await waitStep(9); await measurePoint('anchor'); await shot('9-anchor', 100);
await nextTap(); await waitStep(10); await page.waitForFunction(() => !document.getElementById('tutNext').hidden, null, { timeout: 20000 }); i = await info();
ok('steady step holds, rings #steadyBtn, and explains charge/key/duration', i.hold && i.ring && i.prog.startsWith('10 /') && /5 perfects/i.test(i.line) && /\bS\b/.test(i.line) && /8 seconds/i.test(i.line), i.line);
await measurePoint('steady'); await shot('10-steady', 100);
await nextTap(); await waitStep(11); await page.waitForFunction(() => !document.getElementById('tutNext').hidden, null, { timeout: 20000 }); i = await info(); ok('next-block step names the kinds', /Heavy/.test(i.line) && /Golden/.test(i.line), i.line.slice(-60));
await measurePoint('next'); await shot('11-nextblock', 100);
await nextTap(); await waitStep(12); i = await info();
ok('population step holds and highlights', i.hold && i.ring && i.prog.startsWith('12 /'));
await measurePoint('residents'); await shot('12-population', 100);
await nextTap(); await waitStep(13); await measurePoint('lives'); await shot('13-lives', 100);
await nextTap(); await waitStep(14); await page.waitForFunction(() => !document.getElementById('tutNext').hidden, null, { timeout: 20000 }); i = await info();
ok('last step has the go button', i.nextLabel.length > 0 && i.prog.startsWith('14 /'), i.nextLabel); await shot('14-done', 100);

// Normal exit walk-out: panel fades first, game resumes immediately, Fero waves then walks out left
await nextTap();
await page.waitForTimeout(100);
const ex0 = await info();
ok('normal exit fades panel and unpauses game immediately while Fero exits', !ex0.paused && ex0.panelHidden && ex0.pose?.stage === 'exiting', `stage=${ex0.pose?.stage}`);
await shot('14a-exit-wave', 40);
await shot('14b-exit-walk', 450);
await page.waitForFunction(() => document.getElementById('tut').hidden && !document.getElementById('tutFig').__dialogue?.isOpen?.(), null, { timeout: 3000 });
i = await info();
ok('tutorial ends and the game runs on after walk-out', !i.shown && !i.paused);
const seen = await page.evaluate(() => localStorage.getItem('skyline_tutorial_v1')); ok('seen flag stored', seen === '{"v":1,"done":true}', seen ?? '');
await page.waitForTimeout(800); await page.screenshot({ path: join(out, `${tag}-10-after.png`) });

// a reload and a second Terasa run show no tutorial
await boot(); await startTerasa(); await page.waitForTimeout(800); i = await info(); ok('no tutorial on the second run', !i.shown && !i.paused);

// Replay in settings: tap during entrance skips to arrived; Skip does fast exit
await page.evaluate(() => { window.__game.ui.toMenu(); }); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click()); await page.waitForTimeout(300); await shot('11-settings', 0);
await page.evaluate(() => document.getElementById('btnTutorial').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.waitForFunction(() => document.getElementById('tutFig').__dialogue?.entering?.(), null, { timeout: 5000 });
await poke();
await page.waitForTimeout(120);
i = await info();
ok('Replay brings the tutorial back and tap during entrance skips to arrived', i.shown && i.prog.startsWith('1 /') && i.pose?.stage === 'ready' && !i.panelHidden);
await tap('#tutSkip');
await page.waitForTimeout(100);
const sk0 = await info();
ok('Skip resumes game immediately and stores flag', !sk0.paused && sk0.panelHidden && (await page.evaluate(() => localStorage.getItem('skyline_tutorial_v1'))) === '{"v":1,"done":true}');
await page.waitForFunction(() => document.getElementById('tut').hidden, null, { timeout: 1200 });
ok('Skip fast exit finishes cleanly', !(await info()).shown);

// automation default: without ?tutorial=1 the tutorial is off
await page.evaluate(() => localStorage.setItem('skyline_tutorial_v1', '{"v":1,"done":false}')); await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 }); await page.waitForTimeout(500);
await startTerasa(); await page.waitForTimeout(600); i = await info(); ok('off for browser automation without ?tutorial=1', !i.shown);
console.log(`ANGLES (${tag}, ${quality}):`, JSON.stringify(angles));
if (errors.length) { fails.push('console'); console.log('console errors', errors.slice(0, 5)); }
console.log(fails.length ? `RESULT FAIL (${fails.join(', ')})` : 'RESULT PASS'); await browser.close(); process.exit(fails.length ? 1 : 0);
