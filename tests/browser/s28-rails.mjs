// S0028 01: the tram rails from the three play cameras. The menu state poses the camera exactly where the play camera stands over a tower of N floors.
// node tests/browser/s28-rails.mjs [--app URL] [--out dir] [--tag x] [--plots 0,1] [--floors 0,12,30,50] [--modes 0,1,2] [--quality high] [--xmas 0|1]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8066'), out = opt('out', 'tests/browser/out/s28'), tag = opt('tag', 'run'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1';
const list = (k, d) => opt(k, d).split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript((q) => {
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, music: 0, sfx: 0, tutorial: false }));
}, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
await page.addStyleTag({ content: 'body > *:not(canvas) { opacity: 0 !important }' });
for (const plot of list('plots', '0,1,2,3,4')) {
  await page.evaluate(async (p) => { await window.__debug.loadPlot(p); }, plot);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(async (p) => {
    const d = (await import('/js/levels.js')).DISTRICT_CITIES.find((c) => c.id === 'kosice').district.plots[p];
    const plan = window.__scene.getObjectByName('near-ring')?.userData.plan;
    return { lines: plan?.tramLines.length ?? 0, old: plan?.oldTracks.length ?? 0, yaw: d.camYaw ?? 0, scale: d.camScale ?? 1 };
  }, plot);
  console.log(`plot ${plot}: ${JSON.stringify(info)}`);
  if (!info.lines) continue;
  for (const n of list('floors', '0,12,30,50')) for (const mode of list('modes', '0,1,2')) {
    await page.evaluate(async ([n, mode, yaw, scale]) => {
      const { camOffset, CFG } = await import('/js/config.js');
      const y = CFG.FOUND_H + n * CFG.H + 4.5, o = camOffset(mode, yaw, scale);
      window.__menu.update = () => {}; window.__menu.pose = () => ({ p: [o[0], y + o[1], o[2]], l: [0, y - 0.5, 0] });
    }, [n, mode, info.yaw, info.scale]);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${tag}-p${plot}-f${n}-m${mode}.png`) });
  }
  console.log(`  draw calls ${await page.evaluate(() => window.__debug.info().calls)}`);
}
console.log(errors.length ? `errors: ${errors.slice(0, 3).join(' | ')}` : 'console errors: none');
await browser.close();
