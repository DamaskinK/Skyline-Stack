// S0021: the crane behind the main menu never stands in the tower the player built. Every Kosice plot with a low, a tall crooked, a leaning and a very tall tower, normal
// and Christmas: the real meshes of the crane (mast, slewing top, trolley, hook, cables) against the floors and the crown of the tower, over a whole idle swing, and shots.
// node tests/browser/s21-menu-crane.mjs [--app URL] [--quality high] [--xmas 0|1] [--cases low,tall50,lean,endless140] [--plots 0,1,2,3,4] [--out dir] [--tag after] [--strict 1]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8059'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', 'run'), out = opt('out', 'work/tasks/S0021-menu-crane-and-finale/shots');
mkdirSync(out, { recursive: true });
const shape = (n, f) => { const s = { k: [], x: [], z: [], crown: true }; for (let i = 0; i < n; i++) { const [x, z] = f(i); s.k.push('normal'); s.x.push(+x.toFixed(2)); s.z.push(+z.toFixed(2)); } return s; };
const CASES = { low: shape(6, () => [0, 0]), tall50: shape(50, (i) => [Math.sin(i * 1.3) * 0.5, Math.cos(i * 0.9) * 0.4]), lean: shape(26, (i) => [-i * 0.12, -i * 0.05]), endless140: shape(140, (i) => [Math.sin(i * 0.2) * 1.2, Math.cos(i * 0.13)]) };
const only = opt('cases', Object.keys(CASES).join()).split(','), plots = opt('plots', '0,1,2,3,4').split(',').map(Number);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const [name, tower] of Object.entries(CASES).filter(([n]) => only.includes(n))) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([q, tower]) => {
    const plots = {}; for (const id of ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral']) plots[id] = { stars: 3, bestHeight: tower.k.length, residents: 20, counted: true, tower };
    const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
    localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
    localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, music: 0, sfx: 0, tutorial: false }));
  }, [quality, tower]);
  await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas ? 1 : 0}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__menu?.ready && document.getElementById('boot')?.hidden, null, { timeout: 120000 });
  for (const i of plots) {
    await page.evaluate((i) => window.__menu.preview(i, 0, 0.5), i); await page.waitForTimeout(900);
    const r = await page.evaluate(async () => {
      const s = window.__scene, V = s.position.constructor, plot = window.__game.loadedPlotId, tw = s.getObjectByName(`district-tower-${plot}`), rig = s.getObjectByName('tower-crane');
      if (!tw || !rig) return { plot, gap: NaN };
      tw.updateMatrixWorld(true);
      // the tower as the box of every 2.8 m slice of its vertices
      const slices = new Map(); let top = -1e9;
      tw.traverse((o) => { const p = o.geometry?.attributes.position; if (!p) return; const v = new V(); for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld); const y = Math.floor(v.y / 2.8), b = slices.get(y) ?? [1e9, -1e9, 1e9, -1e9]; b[0] = Math.min(b[0], v.x); b[1] = Math.max(b[1], v.x); b[2] = Math.min(b[2], v.z); b[3] = Math.max(b[3], v.z); slices.set(y, b); top = Math.max(top, v.y); } });
      const gapAt = (v) => { const b = slices.get(Math.floor(v.y / 2.8)) ?? slices.get(Math.floor(top / 2.8)); return Math.max(b[0] - v.x, v.x - b[1], b[2] - v.z, v.z - b[3], v.y - top); };
      let gap = 1e9, part = '', foot = 1e9; const v = new V(), m = tw.matrixWorld.clone(), im = tw.matrixWorld.clone();
      for (let f = 0; f < 330; f++) {       // 5.3 s and more: one whole idle swing
        await new Promise((r) => requestAnimationFrame(r)); if (f % 6) continue;
        rig.updateMatrixWorld(true);
        const test = (o, mat) => { const p = o.geometry.attributes.position, step = f ? Math.max(1, Math.floor(p.count / 400)) : 1; for (let k = 0; k < p.count; k += step) { v.fromBufferAttribute(p, k).applyMatrix4(mat); const g = gapAt(v); if (g < gap) { gap = g; part = o.name; } if (o.name === 'crane_mast') foot = Math.min(foot, v.y); } };
        rig.traverse((o) => { if (!o.geometry || !o.visible) return; if (o.isInstancedMesh) { if (f) return; for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, im); m.multiplyMatrices(o.matrixWorld, im); test(o, m); } } else test(o, o.matrixWorld); });
      }
      return { plot, gap: +gap.toFixed(2), part, top: +top.toFixed(1), jib: +rig.getObjectByName('crane_top').position.y.toFixed(1), foot: +foot.toFixed(1) };
    });
    const ok = r.gap >= 1.5 && r.foot <= 0.5; if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${xmas ? 'xmas' : 'normal'} ${name} ${JSON.stringify(r)}${errors.length ? ' ' + errors[0] : ''}`);
    const png = join(out, `${tag}-menu-${xmas ? 'xmas' : 'normal'}-${name}-${r.plot}.png`);
    await page.screenshot({ path: png }); execFileSync('sips', ['-Z', '1200', '-s', 'format', 'jpeg', png, '--out', png.replace(/png$/, 'jpg')], { stdio: 'ignore' }); unlinkSync(png);
  }
  await page.close();
}
await browser.close();
console.log(bad ? `RESULT FAIL ${bad}` : 'RESULT PASS');
process.exit(bad && opt('strict', '1') === '1' ? 1 : 0);
