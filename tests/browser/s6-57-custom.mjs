// S0006 57: Custom mode replacing Endless on #sNew (desktop 1280x720 and phone 375x812).
// Verifies location/weather/target controls, persistence across reload, Kulturpark + Snow + 12 floors (Snow HUD, Target 0 / 12,
// themed brick block, no countdown, no tutorial/story, no district mutation), Infinite mode, layout without clipping, and 0 errors.
// Usage: node tests/browser/s6-57-custom.mjs [--app URL] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8025');
const out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/57');
mkdirSync(out, { recursive: true });

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined),
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});

const fails = [];
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };

async function openAndWaitBoot(page) {
  await page.goto(app, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });
  await page.waitForTimeout(700);
}

const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  try {
    const k = 'skyline_settings_v2';
    const s = JSON.parse(localStorage.getItem(k) || '{}');
    localStorage.setItem(k, JSON.stringify({ ...s, quality: 'low', hints: false }));
  } catch { /* ignore */ }
});

await openAndWaitBoot(page);
await page.evaluate(() => { localStorage.removeItem('skyline_custom_v1'); localStorage.removeItem('skyline_district_v1'); });
await openAndWaitBoot(page);

// Open #sNew on desktop
await page.click('[data-go="sNew"]');
await page.waitForSelector('#sNew:not([hidden])');
await page.waitForTimeout(300);

const domCheck = await page.evaluate(() => ({
  noModeCards: !document.getElementById('modeCards'),
  locs: [...document.querySelectorAll('#customLocs [data-custom-loc]')].map((b) => b.dataset.customLoc),
  weathers: [...document.querySelectorAll('#customWeather [data-custom-weather]')].map((b) => b.dataset.customWeather),
  targets: [...document.querySelectorAll('#customTarget [data-custom-target]')].map((b) => b.dataset.customTarget),
  hasDistricts: document.querySelectorAll('#districtCards [data-district]').length >= 2,
  hasDiffs: document.querySelectorAll('#diffCards [data-diff]').length === 3,
  noHorizOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  panelFitsWidth: document.querySelector('#sNew .panel').scrollWidth <= document.querySelector('#sNew .panel').clientWidth + 1,
}));
ok(domCheck.noModeCards, 'desktop: old #modeCards removed');
ok(domCheck.locs.join(',') === 'terasa,juzna,kulturpark,hlavna-south,cathedral,newtown', `desktop: 6 locations (${domCheck.locs.join(',')})`);
ok(domCheck.weathers.join(',') === 'auto,clear,partly,overcast,fog,drizzle,rain,snow,storm', `desktop: Auto + 8 weathers (${domCheck.weathers.join(',')})`);
ok(domCheck.targets.join(',') === '12,16,20,30,50,infinite', `desktop: 6 floor targets (${domCheck.targets.join(',')})`);
ok(domCheck.hasDistricts && domCheck.hasDiffs, 'desktop: Districts and Difficulty cards kept intact');
ok(domCheck.noHorizOverflow && domCheck.panelFitsWidth, 'desktop: #sNew fits horizontally without overflow');

// Select Kulturpark + Snow + 12 floors
await page.click('[data-custom-loc="kulturpark"]');
await page.click('[data-custom-weather="snow"]');
await page.click('[data-custom-target="12"]');
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, 'desktop-menu.png') });

// Verify persistence across reload
await openAndWaitBoot(page);
await page.click('[data-go="sNew"]');
await page.waitForSelector('#sNew:not([hidden])');
await page.waitForTimeout(200);
const persisted = await page.evaluate(() => ({
  loc: document.querySelector('#customLocs [aria-pressed="true"]')?.dataset.customLoc,
  wx: document.querySelector('#customWeather [aria-pressed="true"]')?.dataset.customWeather,
  tgt: document.querySelector('#customTarget [aria-pressed="true"]')?.dataset.customTarget,
  stored: JSON.parse(localStorage.getItem('skyline_custom_v1') || 'null'),
}));
ok(persisted.loc === 'kulturpark' && persisted.wx === 'snow' && persisted.tgt === '12', `persistence across reload: ${JSON.stringify(persisted)}`);

// Start Kulturpark + Snow + 12 run
await page.click('#btnStart');
await page.waitForFunction(() => window.__game.state === 'play' && window.__game.blockView, null, { timeout: 60000 });
await page.waitForTimeout(1000);

const runInfo = await page.evaluate(() => {
  const g = window.__game;
  const mats = [];
  g.blockView?.mesh?.traverse((o) => {
    if (o.isMesh) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) mats.push({ vertexColors: !!m?.vertexColors, hasMap: !!m?.map, roughness: m?.roughness });
    }
  });
  return {
    mode: g.mode,
    cityId: g.cityId,
    plotId: g.plotId,
    themedPlotId: g.customSpec?.themedPlotId ?? null,
    wxKind: g.weather.kind,
    nextWx: g.run?.nextWeather(),
    hWeather: document.getElementById('hWeather')?.textContent,
    hNextWeather: document.getElementById('hNextWeather')?.textContent,
    hTarget: document.getElementById('hTarget')?.textContent,
    hReq: document.getElementById('hReq')?.textContent,
    tutHidden: document.getElementById('tut')?.hidden,
    storyHidden: document.getElementById('story')?.hidden,
    mats,
  };
});
ok(runInfo.mode === 'custom' && runInfo.cityId === 'kosice' && runInfo.plotId === 'kulturpark', `Kulturpark run started: ${runInfo.mode} ${runInfo.cityId}:${runInfo.plotId}`);
ok(runInfo.wxKind === 'snow' && runInfo.nextWx === null, `Snow weather locked with nextWeather() === null`);
ok(runInfo.hWeather === 'Snow' && runInfo.hNextWeather === '', `HUD shows Snow with no countdown`);
ok(runInfo.hTarget === 'Target 0 / 12' && runInfo.hReq === '', `HUD target "${runInfo.hTarget}" and no district req`);
ok(runInfo.tutHidden && runInfo.storyHidden, 'Tutorial and Story overlays do not run in custom mode');
const hasThemedKit = runInfo.themedPlotId === 'kulturpark'
  && runInfo.mats.some((m) => m.vertexColors && !m.hasMap)
  && runInfo.mats.some((m) => Math.abs((m.roughness ?? 0) - 0.3) < 1e-3);
ok(hasThemedKit, `Kulturpark themed kit block loaded (${JSON.stringify(runInfo.mats)})`);

await page.screenshot({ path: join(out, 'desktop-run.png') });

// Test Infinite mode on Newtown + Auto weather
await page.evaluate(() => { window.__game.ui.toMenu(); });
await page.waitForSelector('#sTitle:not([hidden])');
await page.click('[data-go="sNew"]');
await page.waitForSelector('#sNew:not([hidden])');
await page.click('[data-custom-loc="newtown"]');
await page.click('[data-custom-weather="auto"]');
await page.click('[data-custom-target="infinite"]');
await page.click('#btnStart');
await page.waitForFunction(() => window.__game.state === 'play' && window.__game.blockView, null, { timeout: 60000 });
await page.waitForTimeout(500);

const infInfo = await page.evaluate(() => {
  const g = window.__game;
  return {
    mode: g.mode,
    cityId: g.cityId,
    plotId: g.plotId,
    endless: g.run?.endless,
    levelDefNull: g.levelDef === null,
    hTarget: document.getElementById('hTarget')?.textContent,
    nextWx: g.run?.nextWeather(),
    districtRaw: localStorage.getItem('skyline_district_v1'),
  };
});
ok(infInfo.mode === 'custom' && infInfo.cityId === 'newtown' && infInfo.endless === true && infInfo.levelDefNull, `Infinite Newtown run started cleanly`);
ok(infInfo.hTarget === '' && infInfo.nextWx !== null, `Infinite HUD hides Target and Auto weather schedules next change`);
ok(infInfo.districtRaw === null, 'Custom runs never mutate district progress');

// Phone 375x812 check
const phone = await browser.newPage({ viewport: { width: 375, height: 812 } });
phone.on('console', (m) => { if (m.type() === 'error') errors.push(`phone: ${m.text()}`); });
phone.on('pageerror', (e) => errors.push(`phone: ${e.message}`));
await phone.addInitScript(() => {
  try {
    const k = 'skyline_settings_v2';
    const s = JSON.parse(localStorage.getItem(k) || '{}');
    localStorage.setItem(k, JSON.stringify({ ...s, quality: 'low', hints: false }));
  } catch { /* ignore */ }
});
await openAndWaitBoot(phone);
await phone.click('[data-go="sNew"]');
await phone.waitForSelector('#newStepMode:not([hidden])');
await phone.click('[data-new-mode="custom"]');
await phone.waitForSelector('#newCustomWrap:not([hidden])');
await phone.waitForTimeout(300);

await phone.click('[data-custom-loc="kulturpark"]');
await phone.click('[data-custom-weather="snow"]');
await phone.click('[data-custom-target="12"]');
await phone.waitForTimeout(200);

const phoneLayout = await phone.evaluate(() => {
  const p = document.querySelector('#sNew .panel');
  const start = document.getElementById('btnStart');
  const r = start.getBoundingClientRect();
  return {
    noHorizOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    panelFitsWidth: p.scrollWidth <= p.clientWidth + 1,
    startBtnVisibleWidth: r.width > 0 && r.height > 0,
  };
});
ok(phoneLayout.noHorizOverflow && phoneLayout.panelFitsWidth && phoneLayout.startBtnVisibleWidth, `phone: #sNew fits 375px width (${JSON.stringify(phoneLayout)})`);
await phone.screenshot({ path: join(out, 'phone-menu.png') });

await phone.locator('#btnStart').scrollIntoViewIfNeeded();
await phone.click('#btnStart');
await phone.waitForFunction(() => window.__game.state === 'play' && window.__game.blockView, null, { timeout: 60000 });
await phone.waitForTimeout(900);
const phoneRun = await phone.evaluate(() => ({
  hWeather: document.getElementById('hWeather')?.textContent,
  hTarget: document.getElementById('hTarget')?.textContent,
  noHorizOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
}));
ok(phoneRun.hWeather === 'Snow' && phoneRun.hTarget === 'Target 0 / 12' && phoneRun.noHorizOverflow, `phone run HUD: ${JSON.stringify(phoneRun)}`);
await phone.screenshot({ path: join(out, 'phone-run.png') });

ok(errors.length === 0, `console/page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
await browser.close();
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
