// S0006 45: shots of the centre plots: shop fronts, signs, cafe terraces, alleys, people. Views are { plotIndex: [[tag, [px,py,pz], [lx,ly,lz]], ...] }.
// Usage: node tests/browser/s6-45-shots.mjs --out work/tasks/S0006-living-kosice-and-story/shots/45 --views '{"4":[["a",[0,2,0],[10,2,0]]]}' [--quality high] [--life 5] [--wait 2500]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = [1280, 720], out = opt('out', 'work/tasks/S0006-living-kosice-and-story/shots/45');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript((q) => { try { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false })); } catch { /* ignore */ } }, opt('quality', 'high'));
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shot = async (tag, pos, look) => {
  const url = await page.evaluate(({ pos, look, w, h }) => {
    const px = window.__debug.snap(pos, look, w, h), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }, { pos, look, w: W, h: H });
  writeFileSync(join(out, `${tag}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
const views = JSON.parse(opt('views', '{}'));
// --auto plot:kind:i,... makes views from the plan: unit (a shop front), terr (a terrace), alley (an alley mouth); distance --dist (default 6 m), height --h
const auto = opt('auto', '').split(',').filter(Boolean).map((q) => q.split(':'));
for (const [pl] of auto) if (!views[pl]) views[pl] = [];
for (const n of Object.keys(views).map(Number)) {
  await page.evaluate((k) => window.__debug.loadPlot(k, 'kosice'), n); await page.waitForTimeout(3500);
  await page.evaluate((l) => window.__debug.walkSoak(+l.t, 2, +l.life), { t: opt('soak', '20'), life: opt('life', '5') });   // lets the people walk and sets the finished plots
  for (const [pl, kind, idx, d0] of auto) {
    if (+pl !== n) continue;
    const v = await page.evaluate(({ kind, idx, d0, h }) => {
      const p = window.__debug.scene.getObjectByName('near-ring').userData.plan, d = +d0 || 6;
      if (kind === 'unit') { const s = p.shops[+idx]; return s && { kind: s.kind, pos: [s.x + s.nx * d + s.tx * 2, +h, s.z + s.nz * d + s.tz * 2], look: [s.x, 1.8, s.z] }; }
      if (kind === 'terr') { const s = p.terraces[+idx]; return s && { kind: 'terr', pos: [s.x + Math.sin(s.rot) * d, +h, s.z + Math.cos(s.rot) * d], look: [s.x, 1.2, s.z] }; }
      if (kind === 'alley') { const a = p.alleys[+idx]; if (!a) return null; const q = a.arch ? [a.arch.x - a.arch.ux * d, a.arch.z - a.arch.uz * d] : [a.p[0], a.p[1]]; return { kind: 'alley', pos: [q[0], +h, q[1]], look: [a.arch ? a.arch.x + a.arch.ux * 6 : a.p[2], 1.6, a.arch ? a.arch.z + a.arch.uz * 6 : a.p[3]], arch: !!a.arch }; }
      return null;
    }, { kind, idx, d0, h: opt('h', '1.7') });
    if (v) { console.log(pl, kind, idx, JSON.stringify(v)); await shot(`p${n}-${kind}${idx}`, v.pos, v.look); }
  }
  for (const [tag, pos, look] of views[n]) await shot(`p${n}-${tag}`, pos, look);
}
await browser.close();
