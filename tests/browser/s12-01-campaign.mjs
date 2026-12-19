// S0012 01: the Christmas Kosice campaign. Locked on a fresh profile; unlocks with the epilogue seen (an old save too); entering reloads into the campaign
// (theme on whatever the setting, targets 18/20/24/28/32, own progress); leaving restores the normal campaign untouched.
// Usage: node tests/browser/s12-01-campaign.mjs [--app URL] [--out dir] [--quality high|low]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out'), quality = opt('quality', 'high'); mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const fails = []; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i ? ' ' + i : ''}`); if (!c) fails.push(n); };
await page.addInitScript((q) => { if (sessionStorage.getItem('s12seed')) return; sessionStorage.setItem('s12seed', '1'); if (!location.search.includes('keep')) { localStorage.clear(); } localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, xmas: 'off', difficulty: 'easy', hints: false })); }, quality);
const booted = () => page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
await page.goto(app, { waitUntil: 'load' }); await booted();
const openNew = async () => { await page.evaluate(() => document.querySelector('[data-go="sNew"]').click()); await page.waitForTimeout(400); };
const card = () => page.evaluate(() => { const b = document.querySelector('[data-enter-xmas]'); return b ? { disabled: b.disabled, text: b.textContent } : null; });

// 1. fresh profile: locked with a hint
await openNew(); let c = await card();
ok('fresh profile: the Christmas Kosice card shows locked with a hint', !!c && c.disabled && /Finish the story/.test(c.text), JSON.stringify(c));
await page.screenshot({ path: join(out, 's12-01-locked.png') });
const before = await page.evaluate(() => ({ camp: sessionStorage.getItem('skyline_campaign'), unlock: localStorage.getItem('skyline_xmas_unlock_v1'), dist: localStorage.getItem('skyline_district_v1') }));
ok('nothing stored for the campaign yet', !before.camp && !before.unlock);

// 2. an old save that saw the epilogue is unlocked; the normal progress is seeded to see it stays untouched
await page.evaluate(() => { localStorage.setItem('skyline_story_v1', JSON.stringify({ v: 1, seen: ['prologue', 'epilogue', 'finale'] })); localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: { terasa: { stars: 3, bestHeight: 12, residents: 168, counted: true } } } } })); });
await page.reload({ waitUntil: 'load' }); await booted(); await openNew(); c = await card();
ok('epilogue seen (old save): the card is open', !!c && !c.disabled, JSON.stringify(c));
await page.screenshot({ path: join(out, 's12-01-open.png') });
const normalTarget = await page.evaluate(() => window.__game.plotDef?.target ?? null);
const normalDistrict = await page.evaluate(() => localStorage.getItem('skyline_district_v1'));

// 3. enter: reload into the campaign, the plot map opens
await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), page.evaluate(() => document.querySelector('[data-enter-xmas]').click())]);
await booted(); await page.waitForTimeout(800);
const e = await page.evaluate(() => ({ camp: sessionStorage.getItem('skyline_campaign'), on: window.__debug.christmasOn(), map: !document.getElementById('sMap').hidden, title: document.getElementById('mapTitle').textContent, setting: JSON.parse(localStorage.getItem('skyline_settings_v2')).xmas, unlock: localStorage.getItem('skyline_xmas_unlock_v1') }));
ok('entering the campaign opens the plot map', e.map && e.camp === 'xmas', JSON.stringify(e));
ok('the theme is on whatever the setting (setting stays Off)', e.on === true && e.setting === 'off');
ok('the unlock is stored', e.unlock === 'true');
const mp = await page.evaluate(() => ({ playable: [...document.querySelectorAll('#plotCards [data-play]')].map((b) => b.dataset.play), res: document.getElementById('mapRes').textContent.replace(/\s+/g, ' ').slice(0, 80) }));
ok('own empty progress: only the first plot is open', mp.playable.join() === 'terasa', JSON.stringify(mp));
await page.screenshot({ path: join(out, 's12-01-map.png') });
const targets = await page.evaluate(async () => { const m = await import('/js/levels.js'); return m.levelById('kosice').district.plots.map((p) => p.target); });
ok('targets 18/20/24/28/32', JSON.stringify(targets) === '[18,20,24,28,32]', JSON.stringify(targets));
ok('the normal progress was not touched', await page.evaluate(() => localStorage.getItem('skyline_district_v1')) === normalDistrict);

// 4. play the first plot, back to the menu
await page.evaluate(() => document.querySelector('[data-play="terasa"]').click());
await page.waitForFunction(() => window.__game.intro, null, { timeout: 120000 }); await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 30000 }); await page.waitForTimeout(1500);
const g = await page.evaluate(() => ({ target: window.__game.plotDef.target, on: window.__debug.christmasOn(), hud: document.getElementById('hTarget').textContent, chr: window.__debug.christmas() ? true : false, stars: window.__game.plotDef.stars }));
ok('Terasa runs with target 18, the theme on and the stricter stars', g.target === 18 && g.on && g.stars?.twoMaxLivesLost === 0, JSON.stringify(g));
await page.screenshot({ path: join(out, 's12-01-terasa.png') });
await page.evaluate(() => window.__game.ui.toMenu()); await page.waitForTimeout(800);
const m = await page.evaluate(() => ({ state: window.__game.state, title: !document.getElementById('sTitle').hidden }));
ok('back to the menu', m.title || m.state === 'menu', JSON.stringify(m));

// 5. leave: the normal campaign again, setting restored
await openNew();
const leave = await page.evaluate(() => !!document.querySelector('[data-leave-xmas]'));
ok('a card leads back to Kosice', leave);
await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), page.evaluate(() => document.querySelector('[data-leave-xmas]').click())]);
await booted(); await page.waitForTimeout(500);
const l = await page.evaluate(async () => { const m = await import('/js/levels.js'); return { camp: sessionStorage.getItem('skyline_campaign'), on: window.__debug.christmasOn(), targets: m.levelById('kosice').district.plots.map((p) => p.target), dist: localStorage.getItem('skyline_district_v1'), title: !document.getElementById('sTitle').hidden }; });
ok('left: normal targets 12/14/16/20/22, the theme follows the setting (off)', JSON.stringify(l.targets) === '[12,14,16,20,22]' && !l.on && !l.camp, JSON.stringify({ ...l, dist: undefined }));
ok('the normal progress is the same as before', l.dist === normalDistrict);
await openNew(); c = await card(); ok('and the card is still open', !!c && !c.disabled);
ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close(); console.log(fails.length ? 'FAILED' : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
