// S0006 08: Story between plots and the sunset finale.
// Tests: automation default (?story=1 vs none/?story=0), flight subtitles (#introSub switching at first reveal),
// start dialogue (#story live 3D Fero walk-in, hold, typing, tap finish, dismiss walk-out), end-of-plot reaction
// (#plotStory on lost & won + perfect note), Settings Replay (#btnStory), and the Cathedral sunset finale
// (rooftop crew with foreman.glb + STORY.crew makePerson with hard hats, sunset light, clear weather,
// district towers visible, scrolling credits, 3 finale lines, Music.finale(true/false), Skip/Close -> #sPlot).
// Usage: node tests/browser/s6-08-story.mjs [--app URL] [--quality high|low] [--phone 1] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8016'), quality = opt('quality', 'high'), phone = opt('phone', '0') === '1';
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/08');
const tag = phone ? 'phone' : 'desktop';
mkdirSync(out, { recursive: true });

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
const ctx = await browser.newContext(
  phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } },
);
const page = await ctx.newPage(), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!cond) fails.push(name); };
const shot = async (name, waitMs = 300) => { if (waitMs > 0) await page.waitForTimeout(waitMs); await page.screenshot({ path: join(out, `${tag}-${name}.png`) }); };
const poke = async () => { if (phone) await page.touchscreen.tap(187, 500); else await page.keyboard.press('Space'); };
const tap = async (sel) => { if (phone) await page.tap(sel); else await page.click(sel); };
// S0009 03: a dialogue of 2-5 lines: tap Next (the first tap of a line only finishes the typing) until the story box is gone; returns how many lines it showed
const walkStory = async () => {
  let n = 0;
  for (let k = 0; k < 10; k++) {
    await page.waitForFunction(() => document.getElementById('story').hidden || (!document.getElementById('storyNext').hidden && !document.getElementById('storyBox').classList.contains('dlg-hide')), null, { timeout: 15000 });
    if (await page.evaluate(() => document.getElementById('storyBox').classList.contains('dlg-hide'))) break;
    if (await page.evaluate(() => document.getElementById('story').hidden)) break;
    n++; await tap('#storyNext');
    await page.waitForTimeout(120);
  }
  return n;
};

await page.addInitScript((q) => {
  if (!sessionStorage.getItem('s608')) {
    sessionStorage.setItem('s608', '1');
    localStorage.removeItem('skyline_story_v1');
    localStorage.removeItem('skyline_tutorial_v1');
    localStorage.removeItem('skyline_progress_v3');
    const done = (h) => ({ stars: 2, bestHeight: h, residents: h * 8, counted: true });
    localStorage.setItem('skyline_district_v1', JSON.stringify({
      v: 2,
      cities: {
        kosice: {
          opened: true,
          goalReached: false,
          plots: { terasa: done(12), 'hlavna-south': done(14), kulturpark: done(16) },   // S0009 03: the order is Terasa, Business centre, Kulturpark, Juzna trieda, Cathedral
        },
      },
    }));
  }
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'normal', music: 0.35, sfx: 0.35, muted: false }));
}, quality);

const boot = async (url) => {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
  await page.waitForTimeout(600);
  // Click once so WebAudio unlocks for Music.finale checks
  await page.mouse.click(10, 10).catch(() => {});
};

const openMapAndPlay = async (plotId) => {
  await page.evaluate(() => {
    document.querySelector('[data-go="sNew"]').click();
    setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80);
  });
  await page.waitForTimeout(500);
  await page.evaluate((p) => document.querySelector(`[data-play="${p}"]`).click(), plotId);
};

// 1. Automation default: without ?story=1, story is off under navigator.webdriver
await boot(app);
await openMapAndPlay('juzna');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.waitForTimeout(200);
const autoSub = await page.evaluate(() => !document.getElementById('introSub').hidden);
ok('flight subtitle off by default under webdriver without ?story=1', !autoSub);
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.waitForTimeout(600);
const autoStart = await page.evaluate(() => !document.getElementById('story').hidden || window.__game.paused);
ok('start dialogue off by default under webdriver without ?story=1', !autoStart);

// 1b. S0009 03: first Terasa run with the tutorial on: prologue (3 lines) and the Terasa briefing (2 lines) first, the tutorial after them
await boot(`${app}/?story=1&tutorial=1`);
await openMapAndPlay('terasa');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.waitForFunction(() => { const p = document.getElementById('storyFig').__dialogue?.poseInfo?.(); return p && p.stage === 'ready' && !document.getElementById('storyBox').classList.contains('dlg-hide'); }, null, { timeout: 8000 });
await page.waitForFunction(() => document.getElementById('storyLine').textContent.length > 20, null, { timeout: 5000 });
const pro1 = await page.evaluate(() => ({ line: document.getElementById('storyLine').textContent, tutHidden: document.getElementById('tut').hidden, skip: document.getElementById('storySkip').textContent }));
ok('first Terasa run opens with the prologue, the tutorial waits', /Morning! I'm Fero/.test(pro1.line) && pro1.tutHidden && pro1.skip === 'Skip story', pro1.line.slice(0, 50));
await shot('1b-prologue', 400);
const proLines = await walkStory();
ok('prologue (3 lines) and Terasa briefing (2 lines) run in one dialogue', proLines === 5, `lines=${proLines}`);
await page.waitForFunction(() => !document.getElementById('tut').hidden, null, { timeout: 5000 });
await page.waitForFunction(() => document.getElementById('tutLine').textContent.length > 70, null, { timeout: 8000 });
const tut1 = await page.evaluate(() => ({ line: document.getElementById('tutLine').textContent, seen: JSON.parse(localStorage.getItem('skyline_story_v1') || '{}').seen || [] }));
ok('tutorial follows the story with the short welcome; prologue and Terasa briefing are stored', /^Now the controls/.test(tut1.line) && tut1.seen.includes('prologue') && tut1.seen.includes('start:terasa'), tut1.line.slice(0, 40));
await shot('1c-tutorial-after-story', 200);

// 2. With ?story=1: flight subtitles (#introSub) switch from shot 0 to shot 1 at the first reveal
await boot(`${app}/?story=1`);
await openMapAndPlay('juzna');
await page.waitForFunction(() => window.__game.intro && !document.getElementById('introSub').hidden, null, { timeout: 90000 });
const sub0 = await page.evaluate(() => ({
  text: document.getElementById('introSubText').textContent,
  who: document.getElementById('introSubName').textContent,
  hasSub: document.getElementById('sIntro').classList.contains('has-sub'),
  shot: window.__game.intro.shot,
}));
ok('flight subtitle 0 visible during initial route shots', sub0.text.length > 0 && sub0.hasSub && sub0.who.length > 0, sub0.text);
await shot('0a-flight-sub0', 900);

// Wait for first reveal shot (or advance flight t to first reveal so test stays crisp and deterministic)
await page.evaluate(() => {
  const it = window.__game.intro;
  if (it) {
    const rev = it.flight.shots.find((s) => s.kind === 'reveal');
    if (rev && it.t < rev.t0) it.t = rev.t0 + 0.05;
  }
});
await page.waitForFunction((prev) => {
  const t = document.getElementById('introSubText').textContent;
  return t && t !== prev;
}, sub0.text, { timeout: 10000 });
const sub1 = await page.evaluate(() => ({
  text: document.getElementById('introSubText').textContent,
  poi: document.getElementById('introPoi').textContent,
  poiOn: document.getElementById('introPoi').classList.contains('on'),
}));
ok('flight subtitle switches to line 1 at first reveal shot', sub1.text.length > 0 && sub1.text !== sub0.text, sub1.text);
await shot('0b-flight-sub1', 250);

// Finish flight and verify #introSub hides cleanly
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
const subAfter = await page.evaluate(() => document.getElementById('introSub').hidden);
ok('flight subtitle hides after intro ends', subAfter);

// 3. Start dialogue (#story): live 3D Fero walk-in, holds game, typing, tap finish, dismiss walk-out
await page.waitForFunction(() => {
  const p = document.getElementById('storyFig').__dialogue?.poseInfo?.();
  return p && p.ready;
}, null, { timeout: 15000 });
const stEnter = await page.evaluate(() => {
  const s = document.getElementById('story'), b = document.getElementById('storyBox');
  const p = document.getElementById('storyFig').__dialogue.poseInfo();
  return { shown: !s.hidden, hold: s.classList.contains('hold'), paused: window.__game.paused, panelHidden: b.classList.contains('dlg-hide'), stage: p.stage, figX: p.figX };
});
ok('start dialogue enters with walk-in and panel hidden', stEnter.shown && stEnter.hold && stEnter.paused && stEnter.panelHidden && stEnter.stage === 'entering', `stage=${stEnter.stage}`);

await page.waitForFunction(() => {
  const p = document.getElementById('storyFig').__dialogue?.poseInfo?.();
  return p && p.stage === 'ready' && !document.getElementById('storyBox').classList.contains('dlg-hide');
}, null, { timeout: 6000 });
await page.waitForTimeout(160);
const stType1 = await page.evaluate(() => ({
  line: document.getElementById('storyLine').textContent,
  typing: document.getElementById('storyBox').classList.contains('typing'),
  t: window.__game.run?.t ?? 0,
  fig: document.getElementById('storyFig').__dialogue.poseInfo().figRect,
}));
await page.waitForTimeout(260);
const stType2 = await page.evaluate(() => ({
  line: document.getElementById('storyLine').textContent,
  t: window.__game.run?.t ?? 0,
}));
ok('start line types letter by letter while holding game time', stType1.typing && stType2.line.length > stType1.line.length && stType1.t === stType2.t, `${stType1.line.length} -> ${stType2.line.length}`);

// First tap while typing completes line without dismissing
await poke();
await page.waitForFunction(() => !document.getElementById('storyBox').classList.contains('typing') && !document.getElementById('storyNext').hidden, null, { timeout: 5000 });
const stFull = await page.evaluate(() => ({
  shown: !document.getElementById('story').hidden,
  line: document.getElementById('storyLine').textContent,
  btn: document.getElementById('storyNext').textContent,
  fig: document.getElementById('storyFig').__dialogue.poseInfo().figRect,
}));
ok('first tap completes typing and reveals the Next button (3 lines, the last one says To work)', stFull.shown && stFull.line.length > 20 && stFull.btn === 'Next', stFull.line.slice(0, 50));
await shot('1-start', 120);

// Second tap / click dismisses, resumes game, walks Fero out, stores seen key
await tap('#storyNext');   // line 2
await page.waitForFunction(() => document.getElementById('storyLine').textContent.startsWith('Now Juzna') && !document.getElementById('storyNext').hidden, null, { timeout: 8000 });
await shot('1-start-line2', 100);
await tap('#storyNext');   // line 3
await page.waitForFunction(() => document.getElementById('storyLine').textContent.startsWith('20 floors') && !document.getElementById('storyNext').hidden && document.getElementById('storyNext').textContent === 'To work', null, { timeout: 8000 });
await shot('1-start-line3', 100);
await tap('#storyNext');
await page.waitForTimeout(100);
const stExit = await page.evaluate(() => ({
  paused: window.__game.paused,
  panelHidden: document.getElementById('storyBox').classList.contains('dlg-hide'),
  stage: document.getElementById('storyFig').__dialogue?.poseInfo?.().stage,
}));
ok('dismiss unpauses game immediately and walks Fero out', !stExit.paused && stExit.panelHidden && stExit.stage === 'exiting', `stage=${stExit.stage}`);
await page.waitForFunction(() => document.getElementById('story').hidden, null, { timeout: 3000 });
const seenAfterStart = await page.evaluate(() => JSON.parse(localStorage.getItem('skyline_story_v1') || '{}').seen || []);
ok('start and flight keys stored in skyline_story_v1', seenAfterStart.includes('start:juzna') && seenAfterStart.includes('fly:juzna'), JSON.stringify(seenAfterStart));

// 4. End line card (#plotStory): win juzna with >= STORY.perfectNote perfects to test end line + perfect note
await page.evaluate(async () => {
  const m = await import('/js/levels.js');
  const juzna = m.cityById('kosice').district.plots.find((p) => p.id === 'juzna');
  if (juzna) juzna.target = 10;
  // Also make current running level target 10 so bot finishes quickly with >= 8 perfects
  if (window.__game.run?.level) window.__game.run.level.target = 10;
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, h = g.hook, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    const px = b.x + 0.17 * (h?.vx ?? 0), pz = b.z + 0.17 * (h?.vz ?? 0);
    if (Math.abs(px - top.x) < 0.22 && (T.n < 15 || Math.abs(pz - top.z) < 0.22)) g.drop();
  }, 5);
});
await page.waitForFunction(() => !document.getElementById('sPlot').hidden, null, { timeout: 60000 });
await page.evaluate(() => clearInterval(window.__bot));
const endWin = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#sPlot .actions button')].filter((b) => !b.hidden);
  return {
    shown: !document.getElementById('plotStory').hidden,
    name: document.getElementById('plotStoryName').textContent,
    line: document.getElementById('plotStoryLine').textContent,
    buttonsInView: btns.every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }),
  };
});
ok('won plot result shows #plotStory with end line and perfect note', endWin.shown && /Steel Arena|Juzna/i.test(endWin.line) && /perfect drops!/.test(endWin.line), endWin.line.slice(0, 75));
ok('won plot result action buttons fit in viewport', endWin.buttonsInView);
await shot('2-end-win', 200);

// 5. Test a lost run on the cathedral (shows lost end line) and Settings Replay (#btnStory)
await tap('#btnPlotNext');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
// Dismiss the cathedral briefing (3 lines)
await page.waitForFunction(() => {
  const p = document.getElementById('storyFig').__dialogue?.poseInfo?.();
  return p && p.stage === 'ready' && !document.getElementById('storyBox').classList.contains('dlg-hide');
}, null, { timeout: 6000 });
ok('cathedral briefing has 3 lines', (await walkStory()) === 3);
await page.waitForFunction(() => document.getElementById('story').hidden && !window.__game.paused, null, { timeout: 4000 });
// Drop blocks off-side so the run fails cleanly
await page.evaluate(() => {
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, h = g.hook, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    const px = b.x + 0.17 * (h?.vx ?? 0);
    if (Math.abs(px - top.x) > 2.05) g.drop();
  }, 5);
});
await page.waitForFunction(() => !document.getElementById('sPlot').hidden, null, { timeout: 60000 });
await page.evaluate(() => clearInterval(window.__bot));
const endLost = await page.evaluate(() => ({
  shown: !document.getElementById('plotStory').hidden,
  line: document.getElementById('plotStoryLine').textContent,
  seen: JSON.parse(localStorage.getItem('skyline_story_v1') || '{}').seen || [],
}));
ok('lost plot result shows #plotStory with lost variant and records end:lost key', endLost.shown && /Breathe/i.test(endLost.line) && endLost.seen.includes('end:lost:cathedral'), endLost.line.slice(0, 70));

// Settings Replay (#btnStory): resets skyline_story_v1
await tap('#btnPlotMap');
await page.waitForFunction(() => !document.getElementById('sMap').hidden, null, { timeout: 5000 });
await page.evaluate(() => { document.querySelector('#mapBack').click(); });
await page.waitForTimeout(200);
await page.evaluate(() => { document.querySelector('[data-back]').click(); });
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('[data-go="sSettings"]').click());
await page.waitForFunction(() => !document.getElementById('sSettings').hidden, null, { timeout: 5000 });
await tap('#btnStory');
await page.waitForTimeout(150);
const replayState = await page.evaluate(() => ({
  seen: JSON.parse(localStorage.getItem('skyline_story_v1') || '{}').seen,
  btnText: document.getElementById('btnStory').textContent,
}));
ok('Settings Replay story resets skyline_story_v1 seen list', Array.isArray(replayState.seen) && replayState.seen.length === 0, JSON.stringify(replayState));

// 6. Seed all 4 earlier plots counted and play Cathedral -> trigger sunset Finale!
await page.evaluate(() => {
  const done = (h) => ({ stars: 3, bestHeight: h, residents: h * 10, counted: true });
  localStorage.setItem('skyline_district_v1', JSON.stringify({
    v: 2,
    cities: {
      kosice: {
        opened: true,
        goalReached: false,
        plots: { terasa: done(12), 'hlavna-south': done(14), kulturpark: done(16), juzna: done(20) },
      },
    },
  }));
  localStorage.removeItem('skyline_story_v1');
});
await boot(`${app}/?story=1`);
await openMapAndPlay('cathedral');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
// Dismiss the cathedral briefing
await page.waitForFunction(() => {
  const p = document.getElementById('storyFig').__dialogue?.poseInfo?.();
  return p && p.stage === 'ready' && !document.getElementById('storyBox').classList.contains('dlg-hide');
}, null, { timeout: 6000 });
await shot('3-cathedral-briefing', 600);
await walkStory();
await page.waitForFunction(() => document.getElementById('story').hidden && !window.__game.paused, null, { timeout: 4000 });

// Shorten cathedral run to 6 floors with high perfect ratio (>= 30%) so it wins cleanly
await page.evaluate(async () => {
  const m = await import('/js/levels.js');
  const cat = m.cityById('kosice').district.plots.find((p) => p.id === 'cathedral');
  if (cat) cat.target = 6;
  if (window.__game.run?.level) window.__game.run.level.target = 6;
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, h = g.hook, T = g.tower;
    if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused) return;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz };
    const px = b.x + 0.17 * (h?.vx ?? 0), pz = b.z + 0.17 * (h?.vz ?? 0);
    if (Math.abs(px - top.x) < 0.22 && (T.n < 15 || Math.abs(pz - top.z) < 0.22)) g.drop();
  }, 5);
});

// S0009 03: the epilogue (2 lines) comes first, on the result screen, before the finale
await page.waitForFunction(() => !document.getElementById('story').hidden && /^Five towers/.test(document.getElementById('storyLine').textContent), null, { timeout: 60000 });
await page.evaluate(() => clearInterval(window.__bot));
const epi = await page.evaluate(() => ({ skip: document.getElementById('storySkip').textContent, sPlotHidden: document.getElementById('sPlot').hidden, finaleHidden: document.getElementById('finale').hidden }));
ok('epilogue plays before the finale, with a Skip that keeps the finale', epi.skip === 'Skip' && epi.sPlotHidden && epi.finaleHidden);
await shot('3-epilogue', 600);
ok('epilogue is 2 lines', (await walkStory()) === 2);
// Wait for Finale to start (and #sPlot stays hidden!)
await page.waitForFunction(() => window.__game.finale && !document.getElementById('finale').hidden, null, { timeout: 60000 });
await page.waitForFunction(() => {
  const crew = window.__scene.getObjectByName('finale-crew');
  return crew && crew.children.some((c) => c.name === 'foreman' || c.getObjectByName?.('foreman_LOD0'));
}, null, { timeout: 15000 });
await page.waitForTimeout(500);

const fin0 = await page.evaluate(() => {
  const fn = window.__game.finale;
  const crew = window.__scene.getObjectByName('finale-crew');
  const grp = window.__scene.getObjectByName('district-towers');
  const roll = document.getElementById('finRoll');
  return {
    sPlotHidden: document.getElementById('sPlot').hidden,
    finShown: !document.getElementById('finale').hidden,
    t: fn?.t ?? 0,
    dur: fn?.dur ?? 0,
    line0: document.getElementById('finLine').textContent,
    rollTransform: roll.style.transform,
    skipText: document.getElementById('finSkip').textContent,
    musicForced: window.__music.forced,
    musicTrack: window.__music.trackId,
    towersVisible: grp ? grp.visible : false,
    towerKids: grp ? grp.children.length : 0,
    crewPresent: !!crew,
    crewPeopleCount: crew ? crew.children.filter((c) => c.userData?.u || c.name === 'foreman' || c.getObjectByName?.('foreman_LOD0')).length : 0,
    creditsText: document.getElementById('finList').textContent || '',
  };
});
ok('finale runs before #sPlot with Music.finale(true), towers visible, rooftop crew, credits and Fero line',
  fin0.sPlotHidden && fin0.finShown && fin0.t > 0.2 && fin0.dur === 80 && fin0.line0.length > 5
  && fin0.musicForced === 'finale' && fin0.towersVisible && fin0.crewPresent && fin0.crewPeopleCount >= 4
  && fin0.skipText === 'Skip',
  JSON.stringify({ ...fin0, creditsText: fin0.creditsText.length }));
ok('credits include all three required CC-BY lines',
  fin0.creditsText.includes('Dvorak Polka') && fin0.creditsText.includes('Neon Laser Horizon') && fin0.creditsText.includes('City Ambiance (New York)'));
await shot('3a-finale-roof', 0);

// Measure frame time p90 during finale
const fr = await page.evaluate(() => new Promise((done) => {
  const d = []; let last = performance.now();
  const tick = (now) => { d.push(now - last); last = now; if (d.length < 150) requestAnimationFrame(tick); else done(d); };
  requestAnimationFrame(tick);
}));
const fs = fr.slice(10).sort((a, b) => a - b);
const p90 = fs[Math.floor(fs.length * 0.9)];
console.log(`INFO finale frame p50 ${fs[Math.floor(fs.length * 0.5)].toFixed(1)} ms, p90 ${p90.toFixed(1)} ms (${quality}, ${tag})`);
ok('finale frame p90 within 22 ms', p90 <= 22, `${p90.toFixed(1)} ms`);

// Advance finale t to overview (t ~ 10s, Fero line 1) and capture
await page.evaluate(() => { if (window.__game.finale) window.__game.finale.t = 10.5; });
await page.waitForTimeout(500);
const fin1 = await page.evaluate(() => ({
  line1: document.getElementById('finLine').textContent,
  roll: document.getElementById('finRoll').style.transform,
}));
ok('finale advances to second Fero line and rolls credits', fin1.line1.length > 10 && fin1.line1 !== fin0.line0 && fin1.roll !== fin0.rollTransform, fin1.line1.slice(0, 60));
await shot('3b-finale-overview', 0);

// Advance finale t to tower pass (t ~ 36s) and capture
await page.evaluate(() => { if (window.__game.finale) window.__game.finale.t = 36; });
await page.waitForTimeout(800);
await shot('3c-finale-towers', 0);

// On phone, also verify credits complete -> Skip button becomes Close; on desktop test Skip directly
if (phone) {
  await page.evaluate(() => { if (window.__game.finale) window.__game.finale.t = 84.5; });
  await page.waitForTimeout(300);
  const finEndBtn = await page.evaluate(() => document.getElementById('finSkip').textContent);
  ok('button text switches from Skip to Close after creditsSec', finEndBtn === 'Close', finEndBtn);
}

// Click Skip/Close -> Music.finale(false) -> #sPlot shows with cathedral end line!
await tap('#finSkip');
await page.waitForFunction(() => !document.getElementById('sPlot').hidden && document.getElementById('finale').hidden, null, { timeout: 6000 });
const afterFin = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#sPlot .actions button')].filter((b) => !b.hidden);
  return {
    finaleNull: window.__game.finale === null,
    musicForced: window.__music.forced,
    crewGone: !window.__scene.getObjectByName('finale-crew'),
    plotStoryShown: !document.getElementById('plotStory').hidden,
    plotStoryLine: document.getElementById('plotStoryLine').textContent,
    buttonsInView: btns.every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }),
  };
});
ok('Skip/Close ends finale, calls Music.finale(false), removes crew, and reveals #sPlot',
  afterFin.finaleNull && afterFin.musicForced === null && afterFin.crewGone && afterFin.plotStoryShown && afterFin.plotStoryLine.length > 10,
  afterFin.plotStoryLine.slice(0, 70));
ok('cathedral plot result action buttons fit in viewport', afterFin.buttonsInView);
await shot('4-end-cathedral', 200);

// Verify second cathedral win does NOT replay finale (until Replay in settings)
await tap('#btnPlotRetry');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.waitForTimeout(350);
const secondCat = await page.evaluate(() => ({ startHidden: document.getElementById('story').hidden }));
ok('second cathedral run does not replay start line', secondCat.startHidden);

// Verify ?story=0 suppresses story even when unseen
await boot(`${app}/?story=0`);
await openMapAndPlay('terasa');
await page.waitForFunction(() => window.__game.intro, null, { timeout: 90000 });
await page.waitForTimeout(200);
ok('?story=0 suppresses flight subtitle', await page.evaluate(() => document.getElementById('introSub').hidden));
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 30000 });
await page.waitForTimeout(450);
ok('?story=0 suppresses start dialogue', await page.evaluate(() => document.getElementById('story').hidden && !window.__game.paused));

if (errors.length) { fails.push('console'); console.log('console errors:', errors.slice(0, 5)); }
console.log(fails.length ? `RESULT FAIL (${fails.join(', ')})` : 'RESULT PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
