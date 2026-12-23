// S0018 01: screenshots for the semester-project documentation (docs/dokumentacia/img/), taken from the running game.
// Each scene starts a fresh page with its own saved state, so the scenes can be run one at a time.
//   node tests/browser/s18-doc-shots.mjs [menus|languages|xmas|story|play|result|weather|custom|finale|errors|quality|all] [--app URL] [--out dir]
// Needs the game served (node scripts/serve.mjs . 8056). Uses the system Chrome with the Metal ANGLE backend (real GPU), High quality, 1280x720.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const scene = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
const app = opt('app', 'http://localhost:8056'), out = opt('out', 'docs/dokumentacia/img');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const fails = [];
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };

const plotsDone = (ids) => Object.fromEntries(ids.map((id, i) => [id, { stars: 2 + (i % 2), bestHeight: [12, 14, 16, 20, 22][i], residents: [60, 90, 110, 150, 180][i], counted: true }]));
const SCORES = { v: 1, levels: {}, opened: [], endless: { kosice: [
  { name: 'Anna', score: 4120, floors: 31, diff: 'hard' }, { name: 'Marek', score: 2860, floors: 24, diff: 'normal' },
  { name: 'Kostia', score: 1975, floors: 19, diff: 'normal' }, { name: 'Zuzka', score: 1210, floors: 15, diff: 'easy' } ] } };

async function open(seed, query = '', { wait = true, vp = { width: 1280, height: 720 } } = {}) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('s18')) return; sessionStorage.setItem('s18', '1');
    localStorage.clear();
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high', hints: true, difficulty: 'normal', music: 0.35, sfx: 0.7, xmas: 'off', ...(s.settings || {}) }));
    for (const [k, v] of Object.entries(s.store || {})) localStorage.setItem(k, JSON.stringify(v));
  }, seed);
  if (seed.abort) await page.route(seed.abort, (r) => r.abort());   // files that fail on purpose (error messages)
  await page.goto(`${app}/${query}`, { waitUntil: 'load' });
  if (wait) await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 180000 });
  return { ctx, page, errors };
}
const shot = async (page, name, ms = 500, clip) => { if (ms) await page.waitForTimeout(ms); await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88, ...(clip ? { clip } : {}) }); console.log(`shot ${name}`); };
const frames = (page, n = 3) => page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
// a bot that drops the block when it hangs over the tower top (tol in metres); bad = drops so far off that the block slides down and costs a life
const botOn = (page, tol = 0.15, bad = false) => page.evaluate(([tol, bad]) => {
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play' || g.paused || g.intro) return;
    const now = performance.now(), last = window.__botLast; if (last && last.b === b && last.x === b.x && last.z === b.z) return;   // the block moves once per frame
    window.__botLast = { b, x: b.x, z: b.z, t: now }; if (!last || last.b !== b) return;
    const dt = (now - last.t) / 1000, vx = (b.x - last.x) / dt, vz = (b.z - last.z) / dt;
    const top = T.n ? T.top() : { x: T.bx, z: T.bz }, lead = bad ? 0 : 0.35 * 0.48;
    const d = Math.max(Math.abs(b.x + vx * lead - top.x), Math.abs(b.z + vz * lead - top.z));
    if (bad ? d > 2.3 : d < tol) g.drop();   // over half a block off slides down (2 m)
  }, 8);
}, [tol, bad]);
const botOff = (page) => page.evaluate(() => clearInterval(window.__bot));
const toMap = async (page) => {
  await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])');
  await page.click('[data-district="kosice"]'); await page.waitForSelector('#sMap:not([hidden])');
};
const finishFlight = async (page) => {
  await page.waitForFunction(() => window.__game.intro || (window.__game.state === 'play' && window.__game.tower), null, { timeout: 240000 });
  if (await page.evaluate(() => !!window.__game.intro)) await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 60000 });
};
// Fero's dialogue shows in #story, or in #tut on the first Terasa run (S0013 08: one Fero); `lineOf` reads the line on show, `nextLine` taps Next
const lineOf = (page) => page.evaluate(() => { for (const [w, l] of [['story', 'storyLine'], ['tut', 'tutLine']]) if (!document.getElementById(w).hidden) return document.getElementById(l).textContent; return null; });
const waitLine = (page, re) => page.waitForFunction((src) => { const r = new RegExp(src); for (const [w, l] of [['story', 'storyLine'], ['tut', 'tutLine']]) if (!document.getElementById(w).hidden && r.test(document.getElementById(l).textContent)) return true; return false; }, re.source, { timeout: 30000 });
const nextLine = async (page) => { const id = await page.evaluate(() => (!document.getElementById('story').hidden ? '#storyNext' : '#tutNext')); for (let i = 0; i < 2; i++) { await page.click(id, { timeout: 1500 }).catch(() => {}); await page.waitForTimeout(350); } };
const done = async (o, name) => { ok(o.errors.length === 0, `${name}: no page errors ${o.errors.slice(0, 2).join(' | ')}`); await o.ctx.close(); };

const SCENES = {
  // the boot loader, the main menu and every menu screen
  async menus() {
    const o = await open({ store: { skyline_district_v1: { v: 2, cities: { kosice: { plots: plotsDone(['terasa', 'hlavna-south']), opened: true, goalReached: false } } }, skyline_progress_v3: SCORES, skyline_story_v1: { v: 1, seen: ['prologue', 'start:terasa', 'start:hlavna-south'] } } }, '', { wait: false, vp: { width: 1440, height: 900 } });
    const { page } = o;
    await page.waitForSelector('#boot.fonts', { timeout: 10000 }).catch(() => {});
    await page.waitForFunction(() => parseFloat(document.querySelector('#boot .bar i')?.style.width || '0') >= 20, null, { timeout: 120000, polling: 'raf' }).catch(() => {});
    ok(!(await page.evaluate(() => document.getElementById('boot').classList.contains('done'))), 'the boot loader is on show'); await shot(page, 'u01-boot', 0);
    await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden, null, { timeout: 180000 });
    await shot(page, 'u02-title', 2500);
    await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])'); await shot(page, 'u03-new');
    await page.click('[data-district="kosice"]'); await page.waitForSelector('#sMap:not([hidden])'); await shot(page, 'u04-map');
    await page.click('#mapBack'); await page.waitForSelector('#sNew:not([hidden])'); await page.keyboard.press('Escape'); await page.waitForSelector('#sTitle:not([hidden])');
    for (const [go, n] of [['sSettings', 'u06-settings'], ['sScores', 'u07-scores'], ['sHelp', 'u08-help']]) {
      await page.click(`#sTitle [data-go="${go}"]`); await page.waitForSelector(`#${go}:not([hidden])`); await shot(page, n);
      if (go === 'sHelp') {
        await page.evaluate(() => { const s = document.getElementById('sHelp'); s.scrollTop = s.scrollHeight; document.querySelector('#sHelp .help-about').scrollIntoView({ block: 'center' }); });
        await shot(page, 'u09-about', 400);
        ok(/Department of Computers and Informatics/.test(await page.textContent('#sHelp .help-about')), 'About block shows the department');
      }
      if (go === 'sSettings') {
        await page.click('#btnReset'); await shot(page, 'u26-reset-confirm', 200);
        ok((await page.textContent('#btnReset')) === 'Sure? Click again', 'Reset asks for a second click');
      }
      await page.keyboard.press('Escape'); await page.waitForSelector('#sTitle:not([hidden])');
    }
    await done(o, 'menus');
  },
  // S0037: the settings in Slovak, a custom run with the HUD in Russian; every other picture is in English
  async languages() {
    const s = await open({ settings: { lang: 'sk' } });
    await s.page.click('#sTitle [data-go="sSettings"]'); await s.page.waitForSelector('#sSettings:not([hidden])');
    await s.page.evaluate(() => document.fonts.ready); await shot(s.page, 'u06b-lang-sk', 700);
    ok(await s.page.evaluate(() => document.documentElement.lang === 'sk' && document.querySelector('#sSettings h2').textContent === 'Nastavenia'), 'the settings are in Slovak');
    await done(s, 'languages sk');
    const o = await open({ settings: { lang: 'ru' }, store: { skyline_custom_v1: { location: 'terasa', weather: 'partly', target: 20 } } }, '?story=0&tutorial=0'), { page } = o;
    await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])'); await page.click('#btnStart');
    await finishFlight(page);
    await botOn(page, 0.12);
    await page.waitForFunction(() => window.__game.tower && window.__game.tower.n >= 5 && window.__game.block?.state === 'hang', null, { timeout: 120000 });
    await botOff(page);
    await page.evaluate(() => document.fonts.ready); await shot(page, 'u06c-lang-ru', 1500);
    ok(await page.evaluate(() => document.documentElement.lang === 'ru' && document.querySelector('[data-t="hud.floor"]').textContent === 'Этаж'), 'the HUD is in Russian');
    await done(o, 'languages ru');
  },
  // Christmas Kosice: the open campaign card, then the campaign's title and a plot in the snow
  async xmas() {
    const o = await open({ store: { skyline_district_v1: { v: 2, cities: { kosice: { plots: plotsDone(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']), opened: true, goalReached: true } } }, skyline_story_v1: { v: 1, seen: ['prologue', 'epilogue', 'finale'] } } });
    const { page } = o;
    await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])');
    await page.evaluate(() => document.querySelector('[data-enter-xmas]').scrollIntoView({ block: 'center' }));
    await shot(page, 'u05-xmas-card');
    ok(await page.evaluate(() => !document.querySelector('[data-enter-xmas]').disabled), 'Christmas Kosice card is open after the epilogue');
    await page.click('[data-enter-xmas]');
    await page.waitForFunction(() => window.__game && document.getElementById('boot')?.hidden && sessionStorage.getItem('skyline_campaign') === 'xmas', null, { timeout: 180000 });
    await page.waitForTimeout(1500);
    if (await page.isVisible('#sMap')) { await shot(page, 'u05b-xmas-map'); await page.click('#mapBack'); await page.keyboard.press('Escape'); }
    await page.waitForSelector('#sTitle:not([hidden])'); await shot(page, 'u05c-xmas-title', 2500);
    await toMap(page);
    await page.click('[data-play="terasa"]');
    await finishFlight(page);
    await botOn(page, 0.15);
    await page.waitForFunction(() => window.__game.tower && window.__game.tower.n >= 5, null, { timeout: 120000 });
    await botOff(page);
    await shot(page, 'u05d-xmas-play', 1500);
    await done(o, 'xmas');
  },
  // the first plot with the story and the tutorial: plot loader, flight with a subtitle, Fero's briefing, a tutorial step
  async story() {
    const o = await open({ settings: { hints: true } }, '?story=1&tutorial=1');
    const { page } = o;
    await toMap(page);
    await page.click('[data-play="terasa"]');
    await page.waitForSelector('#plotLoader.on', { timeout: 20000 });
    await shot(page, 'u10-plot-loader', 1200);
    await page.waitForFunction(() => window.__game.intro && !document.getElementById('introSub').hidden, null, { timeout: 240000 });
    await page.evaluate(() => { const it = window.__game.intro; it.t = Math.min(it.dur - 2, it.t + 4); });
    await shot(page, 'u11-flight', 1500);
    await page.evaluate(() => { const it = window.__game.intro; const rev = it.flight.shots.find((s) => s.kind === 'reveal'); if (rev) it.t = rev.t0 + 1.5; });
    await shot(page, 'u12-flight-poi', 1600);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__game.state === 'play' && !window.__game.intro, null, { timeout: 60000 });
    await waitLine(page, /Morning! I'm Fero/);
    await page.keyboard.press('Space');
    await shot(page, 'u13-briefing', 900);
    for (let k = 0; k < 8; k++) { await nextLine(page); if (/^First job: Terasa/.test((await lineOf(page)) ?? '')) break; }
    for (let was = '', now = null; was !== now;) { was = now; await page.waitForTimeout(700); now = await lineOf(page); }   // the line is typed to its end
    await shot(page, 'u13b-briefing-terasa', 0);
    for (let k = 0; k < 8; k++) { await nextLine(page); if (/^Now the controls/.test((await lineOf(page)) ?? '')) break; }
    for (let k = 0; k < 3; k++) await nextLine(page);
    await shot(page, 'u14-tutorial', 1200);
    await done(o, 'story');
  },
  // a plot played by a bot: the HUD, the powers, the free camera, pause, the plot result with Fero's line
  async play() {
    const o = await open({ store: { skyline_story_v1: { v: 1, seen: ['prologue'] } } }, '?story=1&tutorial=0');
    const { page } = o;
    await toMap(page);
    await page.click('[data-play="terasa"]');
    await finishFlight(page);
    await page.waitForTimeout(4000);
    console.log('dialogue', JSON.stringify(await lineOf(page)));
    for (let k = 0; k < 8 && (await lineOf(page)) !== null; k++) await nextLine(page);
    await page.waitForFunction(() => document.getElementById('story').hidden && document.getElementById('tut').hidden && !window.__game.paused, null, { timeout: 20000 });
    await botOn(page, 0.1);
    await page.waitForFunction(() => window.__game.tower && window.__game.tower.n >= 6 && window.__game.block?.state === 'hang', null, { timeout: 120000 });
    await botOff(page);
    await shot(page, 'u15-hud', 700);
    await page.keyboard.press('KeyA'); await shot(page, 'u16-anchor', 350);
    await page.waitForTimeout(3500);   // the anchor runs out
    await page.evaluate(() => { window.__game.run.steadyCharges = Math.max(1, window.__game.run.steadyCharges); });   // the charge 5 perfects in a row would give, for the picture
    await page.keyboard.press('KeyS'); await shot(page, 'u17-steady', 1200);
    ok(await page.evaluate(() => window.__game.run.steadyT > 0), 'Steady is running');
    await page.keyboard.press('KeyC'); await shot(page, 'u18-camera-side', 1500);
    await page.keyboard.press('KeyC'); await shot(page, 'u18b-camera-top', 1500);
    await page.keyboard.press('KeyC'); await page.waitForTimeout(800);
    await page.keyboard.press('KeyF'); await page.waitForTimeout(400);
    await page.keyboard.down('KeyS'); await page.waitForTimeout(900); await page.keyboard.up('KeyS');
    await page.keyboard.down('KeyE'); await page.waitForTimeout(700); await page.keyboard.up('KeyE');
    await shot(page, 'u19-freecam', 600);
    await page.keyboard.press('KeyF'); await page.waitForTimeout(1200);
    await page.keyboard.press('KeyP'); await page.waitForSelector('#sPause:not([hidden])'); await shot(page, 'u20-pause');
    // S0024: a run with a placed block is thrown away only after a question
    await page.click('#btnRestart'); await page.waitForSelector('#pauseAsk:not([hidden])'); await shot(page, 'u20b-pause-ask', 400);
    ok(/^Restart this level\?/.test(await page.textContent('#pauseAskText')), `Restart asks first: ${await page.textContent('#pauseAskText')}`);
    await page.click('#pauseAsk [data-ask="no"]'); await page.waitForSelector('#btnRestart:visible');
    // the Christmas setting changed during a run asks before it restarts the level
    await page.click('#sPause [data-go="sSettings"]'); await page.waitForSelector('#sSettings:not([hidden])');
    await page.click('[data-set="xmas"] [data-v="on"]'); await page.waitForSelector('#xmasWarn:not([hidden])');
    await page.evaluate(() => document.getElementById('xmasWarn').scrollIntoView({ block: 'center' }));
    await shot(page, 'u27-xmas-warn', 300);
    await page.click('#xmasCancel'); await page.keyboard.press('Escape'); await page.waitForSelector('#sPause:not([hidden])');
    await page.click('#btnResume'); await page.waitForTimeout(500);
    await botOn(page, 0, true);   // lost on purpose: the result of a plot that does not count
    await page.waitForSelector('#sPlot:not([hidden])', { timeout: 240000 });
    await botOff(page);
    await shot(page, 'u21b-plot-failed', 1500);
    ok(/not counted/i.test(await page.textContent('#plotTitle')), `plot not counted: ${await page.textContent('#plotTitle')}`);
    await done(o, 'play');
  },
  // a plot built to its target on Easy: the result screen of a counted plot
  async result() {
    const o = await open({ settings: { difficulty: 'easy' }, store: { skyline_story_v1: { v: 1, seen: ['prologue', 'start:terasa'] }, skyline_tutorial_v1: true } }, '?story=1&tutorial=0');
    const { page } = o;
    await toMap(page);
    await page.click('[data-play="terasa"]');
    await finishFlight(page);
    await page.waitForTimeout(3000);
    for (let k = 0; k < 8 && (await lineOf(page)) !== null; k++) await nextLine(page);
    await botOn(page, 0.12);
    await page.waitForSelector('#sPlot:not([hidden])', { timeout: 300000 });
    await botOff(page);
    await shot(page, 'u21-plot-result', 1500);
    ok(/Terasa/.test(await page.textContent('#plotTitle')) && !/not counted/i.test(await page.textContent('#plotTitle')), `plot counted: ${await page.textContent('#plotTitle')}`);
    await done(o, 'result');
  },
  // the weather looks on one plot (S0036): each kind is the run's own weather, so its wind blows too; wind and rain in a gust, the storm at a lightning, one rain at night
  async weather() {
    const o = await open({ settings: { difficulty: 'easy' }, store: { skyline_custom_v1: { location: 'terasa', weather: 'clear', target: null } } }, '?story=0&tutorial=0');
    const { page } = o;
    await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])');
    await page.click('#btnStart');
    await finishFlight(page);
    await botOn(page, 0.12);
    await page.waitForFunction(() => window.__game.tower && window.__game.tower.n >= 5 && window.__game.block?.state === 'hang', null, { timeout: 120000 });
    await botOff(page);
    for (const [k, hour, name] of [['partly', 14, 'u22-weather-partly'], ['overcast', 14, 'u22-weather-overcast'], ['fog', 14, 'u22-weather-fog'], ['drizzle', 14, 'u22-weather-drizzle'], ['rain', 14, 'u22-weather-rain'], ['storm', 14, 'u22-weather-storm'], ['snow', 14, 'u22-weather-snow'], ['rain', 22, 'u22b-weather-rain-night']]) {
      await page.evaluate(([k, hour]) => { const l = window.__game.run.level; l.weather = [{ fromFloor: 0, kind: k }]; l.dayArc = { start: hour, end: hour }; window.__weather.set(k); }, [k, hour]);
      await page.waitForTimeout(5000);   // the card of the new weather is gone, wet ground and snow lie
      if (k === 'snow') await page.waitForFunction(() => window.__storm.gust > 0.85 && window.__storm.storm > 0.95, null, { timeout: 60000, polling: 50 });   // S0022: the blizzard at a gust
      else if (k === 'storm') await page.waitForFunction(() => window.__wxSky.flash > 0.5, null, { timeout: 60000, polling: 'raf' });
      else if (k === 'rain') await page.waitForFunction(() => window.__air.gust > 0.85, null, { timeout: 60000, polling: 50 });
      await shot(page, name, 0);
      ok((await page.evaluate(() => window.__weather.look.kind)) === k, `${name}: ${k} is shown`);
    }
    await page.evaluate(() => window.__weather.set(null));
    await done(o, 'weather');
  },
  // a custom run lost on purpose: the game over screen with the name for the high scores
  async custom() {
    const o = await open({ store: { skyline_progress_v3: SCORES, skyline_custom_v1: { location: 'cathedral', weather: 'auto', target: null } } }, '?story=0&tutorial=0');
    const { page } = o;
    await page.click('#sTitle [data-go="sNew"]'); await page.waitForSelector('#sNew:not([hidden])');
    await page.click('#btnStart');
    await finishFlight(page);
    await botOn(page, 0.12);
    await page.waitForFunction(() => window.__game.tower && window.__game.tower.n >= 5, null, { timeout: 120000 });
    await botOn(page, 0, true);
    await page.waitForSelector('#sOver:not([hidden])', { timeout: 240000 });
    await botOff(page);
    await shot(page, 'u23-game-over', 1200);
    // S0032: leaving with an unsaved score asks first
    await page.click('#btnMenu'); await page.waitForSelector('#overAsk:not([hidden])'); await shot(page, 'u23b-over-ask', 400);
    await page.click('#overAsk [data-ask="no"]'); await page.waitForSelector('#overActions:visible');
    await done(o, 'custom');
  },
  // the finale over Kosice with the scrolling credits (normal and Christmas)
  async finale() {
    for (const xm of [false, true]) {
      const o = await open({ store: { skyline_district_v1: { v: 2, cities: { kosice: { plots: plotsDone(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']), opened: true, goalReached: true } } }, skyline_story_v1: { v: 1, seen: ['prologue'] } } }, `?story=1&tutorial=0&xmas=${xm ? 1 : 0}`);
      const { page } = o;
      await page.evaluate(async () => { await window.__debug.loadPlot(4); });
      await page.addStyleTag({ content: '.screen { display: none !important }' });
      await page.evaluate(async () => { const m = await import('/js/story-ui.js'); window.__s18 = m.createStory(window.__game); window.__s18.runFinale('kosice', 'cathedral', () => {}); });
      await page.waitForFunction(() => window.__game.finale, null, { timeout: 180000 });
      const dur = await page.evaluate(() => window.__game.finale.dur);
      const setT = async (t) => { await page.evaluate((tt) => { window.__game.finale.t = tt; }, t); await frames(page, 3); };
      if (xm) { await setT(70); await shot(page, 'u25-finale-xmas', 1500); }
      else {
        await setT(61); await shot(page, 'u24-finale', 1500);   // low over a tower the player built, long shadows
        // the credits block with the About lines
        let found = false;
        for (let t = 10; t < dur && !found; t += 2) {
          await setT(t);
          found = await page.evaluate(() => { const h = [...document.querySelectorAll('#finList *')].find((e) => /Department of Computers/.test(e.textContent) && e.children.length === 0); if (!h) return false; const r = h.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 160; });
        }
        ok(found, 'finale credits show the About lines');
        await shot(page, 'u24b-credits', 600);
      }
      await done(o, `finale ${xm ? 'xmas' : 'normal'}`);
    }
  },
  // a file that fails to load: the plot loader names it and the game goes on
  async errors() {
    const o = await open({ abort: /kosice\/(fountain|chapel)\.glb/, store: { skyline_story_v1: { v: 1, seen: ['prologue'] } } }, '?story=0&tutorial=0');
    const { page } = o;
    await toMap(page);
    await page.click('[data-play="terasa"]');
    await page.waitForFunction(() => /did not load|Could not load/.test(document.getElementById('plHint').textContent), null, { timeout: 120000 }).catch(() => {});
    await shot(page, 'u28-load-error', 0);   // at once: the next tip replaces the message
    ok(/did not load|Could not load/.test(await page.textContent('#plHint')), `load error is named: ${await page.textContent('#plHint')}`);
    o.errors.length = 0;
    await done(o, 'errors');
  },
  // the same view on Low and on High (system manual)
  async quality() {
    for (const q of ['low', 'high']) {
      const o = await open({ settings: { quality: q }, store: { skyline_story_v1: { v: 1, seen: ['prologue'] } } }, '?story=0&tutorial=0');
      const { page } = o;
      await page.evaluate(async () => { await window.__debug.loadPlot(4); });
      await page.addStyleTag({ content: '.screen { display: none !important } #hud { display: none !important }' });
      await page.evaluate(() => { const c = window.__debug.camera; window.__menu.hold?.(true); });
      await shot(page, `s-quality-${q}`, 3000);
      await done(o, `quality ${q}`);
    }
  },
};

for (const [name, fn] of Object.entries(SCENES)) {
  if (scene !== 'all' && scene !== name) continue;
  console.log(`=== ${name}`);
  try { await fn(); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
}
await browser.close();
console.log(fails.length ? `RESULT FAIL (${fails.length}): ${fails.join('; ')}` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
