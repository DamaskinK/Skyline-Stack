// S0023: every Kosice landmark as the player sees it, through the real frame (post, fog, shadows): a still camera is set as the pose of a flight that never ends
// (by day, as in the flights), or with --hour of a finale (the only scene whose hour can be set).
// Poses in the city frame (x east, z south, metres from the Kosice site): like the reference photos, and as the flights and the plots show the building.
// node tests/browser/s23-landmarks.mjs [--app http://localhost:8062] [--out dir] [--tag now] [--only bck,aupark] [--quality high|low] [--xmas 0|1] [--hour 23] [--extra json]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8062'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'now'), only = opt('only', null)?.split(','), hour = opt('hour', null);
const out = opt('out', 'work/tasks/S0023-landmark-review/shots'); mkdirSync(out, { recursive: true });
// name: [plot, camera, look-at]; the part before the first dash is the model
const P = {
  'bck-photo': ['hlavna-south', [-478, 3, 512], [-524, 24, 432]], 'bck-flight': ['hlavna-south', [-560, 62, 640], [-528, 18, 430]], 'bck-nw': ['hlavna-south', [-640, 30, 330], [-535, 20, 415]],
  'bck3-corner': ['hlavna-south', [-478, 3, 482], [-560, 17, 560]], 'bck3-west': ['hlavna-south', [-700, 45, 520], [-590, 15, 575]], 'bck3-flight': ['hlavna-south', [-650, 62, 640], [-560, 14, 540]], 'bck3-south': ['hlavna-south', [-500, 40, 700], [-580, 14, 580]],
  'court-photo': ['hlavna-south', [-690, 3, 530], [-625, 13, 440]], 'court-air': ['hlavna-south', [-780, 60, 560], [-655, 10, 430]],
  'arena-photo': ['hlavna-south', [-655, 5, 760], [-672, 13, 650]], 'arena-flight': ['hlavna-south', [-720, 60, 750], [-660, 8, 640]], 'arena-north': ['hlavna-south', [-690, 5, 505], [-695, 12, 600]],
  'aupark-photo': ['juzna', [232, 1.8, 470], [310, 10, 428]], 'aupark-south': ['juzna', [285, 4, 520], [400, 9, 380]], 'aupark-tower': ['juzna', [440, 4, 395], [520, 20, 312]], 'aupark-flight': ['juzna', [255, 60, 590], [390, 6, 380]], 'aupark-north': ['juzna', [430, 40, 230], [440, 8, 340]],
  'casinohotel-photo': ['juzna', [230, 2.5, 500], [212, 20, 385]], 'casinohotel-flight': ['juzna', [120, 58, 510], [212, 16, 385]], 'casinohotel-hlavna': ['juzna', [150, 2, 320], [205, 18, 372]],
  'dargov-photo': ['juzna', [150, 3, 520], [100, 9, 440]], 'dargov-flight': ['juzna', [30, 60, 520], [95, 8, 440]],
  'theatre-photo': ['cathedral', [18, 2.5, -20], [-14, 14, -75]], 'theatre-side': ['cathedral', [55, 4, -70], [-14, 11, -84]], 'theatre-rear': ['cathedral', [-50, 8, -160], [-18, 12, -90]], 'theatre-flight': ['cathedral', [-68, 60, -190], [-16, 10, -84]],
  'cathedral-photo': ['cathedral', [-14, 3, 40], [42, 24, 81]], 'cathedral-north': ['cathedral', [55, 3, 10], [50, 18, 75]], 'cathedral-game': ['cathedral', [-45, 40, 30], [45, 22, 80]], 'cathedral-south': ['cathedral', [110, 14, 165], [48, 20, 85]],
  'urban-photo': ['cathedral', [10, 3, 8], [43, 14, 37.7]], 'chapel-photo': ['cathedral', [98, 3, 150], [63, 9, 120]],
  'immaculata-photo': ['cathedral', [-44, 3, -180], [-55, 8, -199]], 'fountain-photo': ['cathedral', [-16, 5, 6], [5, 1, -19]],
  'magistrat-photo': ['terasa', [-1712, 3, 760], [-1770, 12, 700]], 'magistrat-flight': ['terasa', [-1600, 60, 860], [-1770, 6, 710]], 'magistrat-back': ['terasa', [-1850, 20, 640], [-1780, 10, 710]], 'magistrat-finale': ['terasa', [-1560, 90, 700], [-1780, 5, 710]],
  'galeria-photo': ['terasa', [-1560, 4, 770], [-1450, 9, 700]], 'galeria-flight': ['terasa', [-1350, 58, 800], [-1500, 5, 720]], 'galeria-pylon': ['terasa', [-1610, 3, 830], [-1579, 12, 800]], 'galeria-corner': ['terasa', [-1300, 4, 780], [-1370, 10, 710]],
  'tradecenter-air': ['terasa', [-1500, 50, 740], [-1565, 12, 680]], 'police-air': ['terasa', [-1620, 50, 780], [-1577, 8, 715]],
  'kulturpark-photo': ['kulturpark', [-100, 2, 730], [-150, 9, 790]], 'kulturpark-air': ['kulturpark', [20, 50, 700], [-100, 4, 780]], 'kulturpark-litpark': ['kulturpark', [-70, 20, 860], [-130, 7, 895]],
  'osloboditelov-photo': ['juzna', [214, 2, 440], [229, 6, 464]], 'urbanmall-photo': ['cathedral', [-40, 3, -440], [-95, 10, -495]],
  ...JSON.parse(opt('extra', '{}')),
};
const list = Object.entries(P).filter(([k]) => !only || only.some((o) => k === o || k.startsWith(o + '-')));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(([q, x]) => { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, tutorial: false, sfx: 0, music: 0, xmas: x ? 'on' : 'off' })); localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] })); }, [quality, xmas]);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
await page.addStyleTag({ content: 'body > *:not(canvas):not(:has(canvas)) { visibility: hidden !important } .screen, #hud { display: none !important }' });
for (const plot of [...new Set(list.map(([, p]) => p[0]))]) {
  await page.evaluate(async (id) => { window.__game.finale = window.__game.intro = null; const n = (await import('/js/levels.js')).LEVELS[0].district.plots.findIndex((p) => p.id === id); await window.__debug.loadPlot(n, 'kosice'); }, plot); await page.waitForTimeout(3500);
  const off = await page.evaluate(() => { const g = window.__debug.scene.getObjectByName('kosice-landmarks'); g.updateWorldMatrix(true, false); const e = g.matrixWorld.elements; return [e[12], e[13], e[14]]; });
  for (const [name, [pl, pos, look]] of list) {
    if (pl !== plot) continue;
    await page.evaluate(async ({ pos, look, hour }) => {
      const g = window.__game, pose = () => ({ p: pos, l: look });
      if (hour !== null) { const c = await import('/js/config.js'); c.STORY.sunsetHour = c.CHRISTMAS.fireworks.hour = hour; window.__debug.setHour(hour); g.finale = { t: 0, dur: 1e9, path: { dur: 1e9, pose }, done() {} }; }
      else g.intro = { t: 0, dur: 1e9, shot: 0, flight: { pose, shots: [{ kind: 'route', id: 'x', t0: 0, t1: 1e9 }] }, done() {} };
    }, { pos: pos.map((v, i) => v + off[i]), look: look.map((v, i) => v + off[i]), hour: hour === null ? null : +hour });
    await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${tag}-${name}.jpg`), type: 'jpeg', quality: 88 });
  }
}
console.log('shots', list.length, 'page errors:', errs.length ? errs : 'none'); await browser.close();
