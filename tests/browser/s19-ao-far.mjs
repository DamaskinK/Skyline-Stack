// S0019 01: no AO smears or ghost boxes on far geometry. High only (Low has no AO). For each pose the camera is frozen, a shot is taken with GTAO on and
// one before and one after with GTAO off; on the far part of the frame (the band above the near city, where everything is several hundred metres away or more) the share of
// pixels that the AO darkens by more than 10 levels must stay under 0.5 %. Before js/core/gtao-shader.ts the depth-only GTAO shaded far
// facades, hillsides and flat roofs in bands. Poses: the menu flight frozen, and the menu location from 150 m up looking north to the hills.
// 3: the finale at dusk (30 s in): the light moves between shots there, so the AO buffer itself is read: under 2 % of it may be darker than 0.9. The
// uncorrected vendor shader runs as a control and must exceed that, so the check cannot pass by measuring nothing.
// node tests/browser/s19-ao-far.mjs [--app URL] [--out dir] [--tag after]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), out = opt('out', 'tests/browser/out/s19'), tag = opt('tag', 'run');
mkdirSync(out, { recursive: true });
const LIMIT = 0.005, DARK = 10;

// a minimal PNG reader (8-bit RGB or RGBA, non-interlaced: what Chrome writes)
function png(buf) {
  let o = 8, w = 0, h = 0, ch = 4; const idat = [];
  while (o < buf.length) {
    const n = buf.readUInt32BE(o), t = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; } else if (t === 'IDAT') idat.push(d); else if (t === 'IEND') break;
    o += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(idat)), px = new Uint8Array(w * h * ch), s = w * ch;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)], src = raw.subarray(y * (s + 1) + 1, (y + 1) * (s + 1)), row = y * s;
    for (let x = 0; x < s; x++) {
      const a = x >= ch ? px[row + x - ch] : 0, b = y ? px[row - s + x] : 0, c = x >= ch && y ? px[row - s + x - ch] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  return { w, h, ch, px };
}
// share of pixels in rows y0..y1 (fractions of the height) that are darker with AO (a) than in both shots without it (b before, c after) by more than
// DARK levels of luma; pixels where b and c differ (drifting clouds, a passing plane) do not count
const luma = (s, i) => 0.3 * s.px[i] + 0.59 * s.px[i + 1] + 0.11 * s.px[i + 2];
function darkened(a, b, c, y0, y1, x0 = 0, x1 = 1) {
  let n = 0, bad = 0;
  for (let y = Math.floor(a.h * y0); y < Math.floor(a.h * y1); y++) for (let x = Math.floor(a.w * x0); x < Math.floor(a.w * x1); x++) {
    const i = (y * a.w + x) * a.ch, la = luma(a, i), lb = luma(b, i), lc = luma(c, i);
    if (Math.abs(lb - lc) > 4) continue;
    n++; if (Math.min(lb, lc) - la > DARK) bad++;
  }
  return bad / Math.max(1, n);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  const story = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'], plots = {};
  for (const id of story) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  localStorage.setItem('skyline_district_v1', JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } }));
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: 'high', hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
});
await page.goto(`${app}/?tutorial=0&story=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
await page.addStyleTag({ content: 'body > *:not(canvas) { opacity: 0 !important }' });
await page.evaluate(async () => { window.__s19post = (await import('/js/post.js')).post; });
const fails = [], res = [];
async function measure(name, bands) {
  const shots = [];
  for (const [k, on] of [['noao', false], ['ao', true], ['noao2', false]]) {
    await page.evaluate((on) => { window.__s19post.gtao.enabled = on; }, on);
    await page.waitForTimeout(1500);                                                   // TAA settles on the still camera
    shots.push(png(await page.screenshot({ path: join(out, `${tag}-${name}-${k}.png`) })));
  }
  await page.evaluate(() => { window.__s19post.gtao.enabled = true; });
  for (const [band, y0, y1, x0, x1] of bands) {
    const share = darkened(shots[1], shots[0], shots[2], y0, y1, x0, x1);
    res.push({ name: band, share: +share.toFixed(4) });
    console.log(`${share < LIMIT ? 'PASS' : 'FAIL'} ${band}: ${(share * 100).toFixed(2)} % darkened by AO`);
    if (share >= LIMIT) fails.push(band);
  }
}
// 1. the menu flight, frozen after 9 s
await page.waitForTimeout(9000);
await page.evaluate(() => { window.__menu.update = () => {}; });
await measure('menu', [['menu far city', 0.06, 0.15], ['menu flat roofs', 0.33, 0.42, 0.15, 0.25]]);
// 2. the same location from 150 m up, looking north over the city to the hills
await page.evaluate(() => { window.__menu.pose = () => ({ p: [0, 150, 220], l: [0, 30, -1500] }); });
await measure('north-hills', [['north hills', 0.4, 0.62]]);
// 3. the finale at dusk
await page.evaluate(async () => { await window.__debug.loadPlot(4); });
await page.waitForTimeout(500);
await page.evaluate(async () => { const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); });
await page.waitForFunction(() => window.__game.finale, null, { timeout: 120000 });
await page.evaluate(() => { const f = () => { if (window.__game.finale) window.__game.finale.t = 30; requestAnimationFrame(f); }; f(); });
for (const [name, vendor] of [['finale', false], ['finale control', true]]) {
  await page.evaluate(async (vendor) => {
    const m = window.__s19post.gtao.gtaoMaterial;
    if (vendor) { m.fragmentShader = (await import('/vendor/addons/shaders/GTAOShader.js')).GTAOShader.fragmentShader; m.needsUpdate = true; }
  }, vendor);
  await page.waitForTimeout(2500);
  const share = await page.evaluate(async () => {
    const T = await import('three'), p = window.__s19post, rt = p.gtao.pdRenderTarget, w = rt.width, h = rt.height, half = rt.texture.type === T.HalfFloatType;
    const px = half ? new Uint16Array(w * h * 4) : new Uint8Array(w * h * 4);
    p.composer.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    let bad = 0; for (let i = 0; i < px.length; i += 4) if ((half ? T.DataUtils.fromHalfFloat(px[i]) : px[i] / 255) < 0.9) bad++;
    return bad / (w * h);
  });
  await page.screenshot({ path: join(out, `${tag}-${name.replace(' ', '-')}.png`) });
  const good = vendor ? share > 0.02 : share < 0.02;
  res.push({ name, share: +share.toFixed(4) }); if (!good) fails.push(name);
  console.log(`${good ? 'PASS' : 'FAIL'} ${name}: ${(share * 100).toFixed(2)} % of the AO buffer darker than 0.9`);
}
writeFileSync(join(out, `${tag}.json`), JSON.stringify({ res, errors: errors.slice(0, 3) }, null, 1));
await browser.close();
if (errors.length) fails.push('page errors');
console.log(fails.length ? `RESULT FAIL ${fails.join(', ')}` : 'RESULT PASS');
process.exit(fails.length ? 1 : 0);
