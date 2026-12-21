// S0019 02: heavy, light and bouncy floors are the plot's own floor with their own trim, like the golden one. For each plot: a column of
// normal, heavy, light, bouncy, golden and normal floors on the site, built with the game's makeBlockMesh; checks that every floor is made of the
// plot kit's parts (no plain box) and that the special floors carry their trim material; shots of the column by day (and at dusk), and of the legend.
// node tests/browser/s19-blocks.mjs [--app URL] [--quality high|low] [--xmas 0|1] [--plots 0,3] [--out dir] [--tag after]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run');
const out = opt('out', 'tests/browser/out/s19'), plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [], fails = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); });
await page.addInitScript((q) => {
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
}, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
const KINDS = ['normal', 'heavy', 'light', 'bouncy', 'golden', 'normal'];
const ids = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
for (const n of plots) {
  await page.evaluate(async (n) => { await window.__debug.loadPlot(n); }, n);
  await page.waitForTimeout(1200);
  const r = await page.evaluate(async ([kinds, id]) => {
    const E = await import('/js/entities.js'), C = await import('/js/config.js'), S = await import('/js/core/tower-shape.js'), B = await import('/js/building-types.js'), L = await import('/js/levels.js');
    const plot = L.cityById('kosice').district.plots.find((p) => p.id === id), bt = B.BUILDING_TYPES[plot.buildingType];
    for (const o of window.__s19col ?? []) o.removeFromParent();
    window.__s19col = [];
    const res = [];
    // the column stands 14 m east of the site, clear of the crane and the foundation, on a lobby of its own
    const X = 14, Z = 0, f = E.makeFoundation(X, Z, plot.buildingType, 'Kosice', id); window.__s19col.push(f);
    kinds.forEach((k, i) => {
      const look = S.floorLook(k, i, bt.facade), m = E.makeBlockMesh(look.color, look.golden, i % 3, look.style, undefined, look.themed ? id : null);
      m.position.set(X, C.CFG.FOUND_H + C.CFG.H * (i + 0.5), Z); window.__s19col.push(m);
      const mats = []; m.traverse((o) => { if (o.isMesh) mats.push(o.material.customProgramCacheKey?.() ?? ''); });
      res.push({ k, parts: mats.length, box: m.children.some((o) => o.isMesh && o.geometry.type === 'BoxGeometry'), trim: mats.some((s) => s === `kit-trim-${k}`) });
    });
    return res;
  }, [KINDS, ids[n]]);
  for (const f of r) {
    const okKit = !f.box && f.parts >= 2, okTrim = !['heavy', 'light', 'bouncy'].includes(f.k) || f.trim;
    if (!okKit || !okTrim) fails.push(`${ids[n]} ${f.k}: ${okKit ? '' : 'not the kit floor '}${okTrim ? '' : 'no trim'}`);
  }
  console.log(`${ids[n]}: ${r.map((f) => `${f.k}${f.box ? '(box)' : ''}${f.trim ? '*' : ''}`).join(' ')}`);
  const H = 2.8, mid = 1.4 + H * 3;
  for (const [name, hour] of [['day', 13], ['dusk', 19.5]]) {
    const bytes = await page.evaluate(([mid, hour]) => {
      const W = 960, Hh = 720, d = window.__debug; d.setHour(hour);
      const px = d.snap([14 + 18, mid + 4, -13], [14, mid + 0.6, 0], W, Hh);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const x = cv.getContext('2d'), im = x.createImageData(W, Hh);
      for (let y = 0; y < Hh; y++) im.data.set(px.subarray((Hh - 1 - y) * W * 4, (Hh - y) * W * 4), y * W * 4);
      x.putImageData(im, 0, 0); return cv.toDataURL('image/png').split(',')[1];
    }, [mid, hour]);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(join(out, `${tag}-${quality}${xmas ? '-xmas' : ''}-${ids[n]}-${name}.png`), Buffer.from(bytes, 'base64'));
  }
}
// the How to play legend
await page.evaluate(() => { document.querySelector('[data-go="sHelp"]')?.click(); });
await page.waitForTimeout(500);
const help = await page.$('#helpBlocks');
if (help) await help.screenshot({ path: join(out, `${tag}-legend.png`) }); else fails.push('no #helpBlocks');
await browser.close();
if (errors.length) fails.push(`page errors: ${errors.slice(0, 2).join(' | ')}`);
console.log(fails.length ? `RESULT FAIL\n  ${fails.join('\n  ')}` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
