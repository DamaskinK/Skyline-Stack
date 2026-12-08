// S0006 02: the planned construction site. Per plot: the outline and gate, the props that stood, what each builder does, a 2 min soak (simulated, steps of 1/30 s)
// that counts walkers, dog walkers, cyclists and bystanders seen inside the outline (must be 0), 15 s of real time on top, and screenshots of the site at floor 0 and
// floor 10 from the three gameplay cameras plus above, and close-ups of every builder at its job.
// Usage: node tests/browser/s6-02-site.mjs [--app http://localhost:8005] [--plots 0,1,2,3,4] [--quality high|low] [--secs 120] [--out dir] [--close 1]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quality = opt('quality', 'high'), out = opt('out', '/private/tmp/claude-501/s/956536711998/scratchpad/s6-02'), [W, H] = [1280, 720], secs = +opt('secs', 120);
const plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/land\.bin|404/.test(m.text()) && errs.push(m.text()));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8005')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
const shoot = async (name, p) => {
  const url = await page.evaluate(({ p, w, h }) => {
    const px = window.__debug.snap(p.pos, p.look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { p, w: W, h: H });
  writeFileSync(join(out, `${quality}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
};
const CAMS = [[-22, 8, -19], [24, 5, 10], [0, 21, 10]];
let bad = 0;
for (const n of plots) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(3500);
  const a = await page.evaluate(() => window.__debug.siteInfo());
  const o = a.outline;
  console.log(`plot ${n}: outline x ${o?.x0}..${o?.x1} z ${o?.z0}..${o?.z1} (${o?.area?.toFixed(0)} m2) gate ${JSON.stringify(a.gate)}; props ${JSON.stringify(a.props)}`);
  console.log(`  builders ${a.jobs.map((j) => j.kind).join(',')}; skipped ${JSON.stringify(a.skipped)}`);
  const soak = await page.evaluate((s) => window.__debug.siteSoak(s), secs);
  console.log(`  soak ${secs} s: frames ${soak.stats.frames}, frames with a non-builder inside ${soak.stats.frames_with}, worst ${soak.stats.worst}; walkers ${soak.walkers}, folk ${soak.folk}, cyclists ${soak.cyclists}`);
  if (soak.stats.frames_with > 0) bad++;
  if (!a.jobs.length) { console.log('  no builders'); bad++; }
  await page.waitForTimeout(15000);
  const live = await page.evaluate(() => window.__debug.siteInfo().stats);
  console.log(`  live 15 s: frames ${live.frames}, with intruder ${live.frames_with}`);
  if (live.frames_with > 0) bad++;
  if (opt('shots', '1') === '1') {
    await page.evaluate(() => { const l = window.__scene.getObjectByName('construction-site').userData.life; l.clock = 0; for (let i = 0; i < 4 * 20; i++) l.update(0.05, i % 2 === 0, [2, 2]); });
    const yaw = await page.evaluate(async (k) => (await import('/js/levels.js')).LEVELS[0].district.plots[k].camYaw ?? 0, n) * Math.PI / 180;   // the plot turns the three cameras about the tower (camYaw in js/levels.ts)
    const turn = (c) => [c[0] * Math.cos(yaw) - c[2] * Math.sin(yaw), c[1], c[0] * Math.sin(yaw) + c[2] * Math.cos(yaw)];
    for (const f of [0, 10]) {
      const camY = 2.4 + 4.5 + f * 2.8;
      for (let i = 0; i < 3; i++) { const c = turn(CAMS[i]); await shoot(`p${n}-f${f}-cam${i}`, { pos: [c[0], camY + c[1], c[2]], look: [0, camY - 0.5 + (i < 2 ? 5 : 0), 0] }); }
    }
    await shoot(`p${n}-above`, { pos: [0, 46, 14], look: [0, 0, 0] });
    if (opt('close', '1') === '1') {
      const ws = await page.evaluate(() => window.__scene.getObjectByName('construction-site').userData.life.jobs());
      const seen = {};
      for (const j of ws) { seen[j.kind] = (seen[j.kind] || 0) + 1; await shoot(`p${n}-${j.kind}${seen[j.kind]}-${j.tag}`, { pos: [j.x + 3.2, 2.6, j.z + 3.6], look: [j.x, 0.9, j.z] }); }
    }
  }
}
console.log(errs.length ? `errors:\n${errs.slice(0, 8).join('\n')}` : 'no errors'); if (errs.length) bad++;
console.log(bad ? `FAIL (${bad})` : 'OK');
await browser.close(); process.exit(bad ? 1 : 0);
