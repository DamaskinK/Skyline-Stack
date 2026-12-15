// S0006 15: each Kosice plot loads and plays its own track; the track crossfades in during the flight to the plot.
//   node tests/browser/s6-15-soundtrack.mjs [--app URL]
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
const args = process.argv.slice(2);
const app = args.includes('--app') ? args[args.indexOf('--app') + 1] : 'http://localhost:8000';
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const fails = [], check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); };
const plots = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_PATH || (existsSync(chrome) ? chrome : undefined), args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
const musicReq = [];
page.on('request', (r) => { if (/audio\/music\//.test(r.url())) musicReq.push(r.url().split('/').pop()); });
await page.addInitScript(() => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'low', hints: false, music: 0.35, sfx: 0.7, muted: false }));
  const mk = (ids) => Object.fromEntries(ids.map((id) => [id, { stars: 1, bestHeight: 12, residents: 0, counted: true }]));   // every plot open
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { opened: true, goalReached: false, plots: mk(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) } } })); } catch { /* ignore */ } });
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__music, null, { timeout: 15000 });
await page.mouse.click(500, 300);
await page.waitForFunction(() => __sfx.menuTrack && __music.cur && !__music.cur.chip, null, { timeout: 20000 });
console.log('menu track requests before any plot:', musicReq.join(','));
check(!musicReq.some((f) => plots.includes(f.replace('.mp3', ''))), 'no plot track is downloaded before a plot starts');
for (const id of plots) {
  await page.evaluate((pid) => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); setTimeout(() => document.querySelector(`[data-play="${pid}"]`).click(), 400); }, id);
  // the flight: the plot track starts fading in while game.intro runs
  const flight = await page.waitForFunction(() => __game.intro && __music.trackId && __music.trackId !== 'menu' ? { track: __music.trackId, state: __music.state, old: __music.old.length, cur: !!__music.cur && !__music.cur.chip } : false, null, { timeout: 90000, polling: 100 }).then((h) => h.jsonValue());
  check(flight.track === id && flight.cur && flight.old >= 1, `${id}: during the flight its track is playing from file and the menu track fades out (old tracks ${flight.old})`);
  await page.waitForFunction(() => __game.state === 'play', null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  const m = await page.evaluate(() => ({ track: __music.trackId, chip: __music.usingChip, state: __music.state, rms: __music.rms(), loaded: Object.keys(__music.buf).sort().join(',') }));
  console.log(id, JSON.stringify(m));
  check(m.track === id && !m.chip && m.rms > 0.003, `${id}: plays its own track from file (rms ${m.rms.toFixed(4)})`);
  check(musicReq.includes(`${id}.mp3`), `${id}: network request for ${id}.mp3`);
  // back to the menu for the next plot: a fresh page (the plot track of the last run stays in the cache of the page, not of the next one)
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__music, null, { timeout: 15000 });
  await page.mouse.click(500, 300);
  await page.waitForFunction(() => __sfx.menuTrack && __music.cur && !__music.cur.chip, null, { timeout: 20000 });
}
// finale: forced by the story or credits screen, crossfades from the plot track
await page.evaluate(() => __music.finale(true));
const fin = await page.waitForFunction(() => __music.trackId === 'finale' && __music.cur && !__music.cur.chip, null, { timeout: 15000 }).then(() => true, () => false);
check(fin, 'finale track loads and plays when forced (Music.finale)');
// storm: the low-pass closes, then opens again
const lp = await page.evaluate(() => { __music.setStorm(0); const a = __music.lp.frequency.value; __music.setStorm(1); return new Promise((r) => setTimeout(() => r([a, __music.lp.frequency.value]), 1500)); });
console.log('lp clear/storm', lp);
check(lp[1] < lp[0] * 0.8, 'setStorm(1) closes the low-pass');
console.log('music requests:', musicReq.join(','));
await browser.close();
console.log(fails.length ? `RESULT FAIL (${fails.length})` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
