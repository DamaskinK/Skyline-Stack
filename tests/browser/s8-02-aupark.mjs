// S0008 02: Aupark from all four sides, above, close under the walls and from the game camera of its plot (Juzna trieda), by day, dusk and night, every LOD.
// Usage: node tests/browser/s8-02-aupark.mjs [--app http://localhost:8052] [--out work/tasks/S0008-buildings-and-places/shots/02] [--tag after] [--quality high] [--hours 13,23] [--only name,name] [--lods 0,1,2] [--holes]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'work/tasks/S0008-buildings-and-places/shots/02'), tag = opt('tag', 'after'), quality = opt('quality', 'high'), only = opt('only', null)?.split(',');
const hours = opt('hours', '13,23').split(',').map(Number), lods = opt('lods', '0,1,2').split(',').map(Number), PLOT = 1, [W, H] = [1280, 720];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript((q) => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: q, hints: false })); } catch { /* ignore */ } }, quality);
await page.goto(`${opt('app', 'http://localhost:8052')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), PLOT); await page.waitForTimeout(4000);
// the model's facade frame (scripts/blender/aupark.py: u along the long SE facade, w across it to the NW) -> world, through the placed group
const game = await page.evaluate(async (n) => {
  const p = (await import('/js/levels.js')).LEVELS[0].district.plots[n], { camOffset } = await import('/js/config.js');
  const g = window.__debug.scene.getObjectByName('aupark'); g.updateWorldMatrix(true, false);
  return { off: camOffset(0, p.camYaw ?? 0, p.camScale ?? 1), m: [g.matrixWorld.elements[12], g.matrixWorld.elements[13], g.matrixWorld.elements[14]] };
}, PLOT);
const G = (u, y, w) => [299.42 + u * 0.884931 - w * 0.465722 - 420 + game.m[0], y + game.m[1], 456.57 - u * 0.465722 - w * 0.884931 - 352 + game.m[2]];
const camY = 6.9, o = game.off;
const POSES = {
  game: [[o[0], camY + o[1], o[2]], [0, camY + 4.5, 0]],
  'game-f20': [[o[0], camY + 56 + o[1], o[2]], [0, camY + 55.5, 0]],
  'dev-5': [G(-105, 42, 5), G(20, 2, -10)], 'dev-12': [G(-50, 26, -48), G(60, 6, 10)],
  se: [G(60, 22, -90), G(70, 8, 10)], 'se-east': [G(190, 24, -90), G(190, 8, 10)], sw: [G(-85, 16, 25), G(10, 9, 28)], nw: [G(40, 24, 140), G(60, 10, 40)], 'nw-east': [G(190, 24, 150), G(190, 10, 50)], ne: [G(370, 30, 40), G(270, 18, 35)],
  'street-sw': [G(-30, 1.8, 20), G(10, 14, 32)], 'street-se': [G(48, 1.8, -22), G(62, 9, 2)], 'street-nw': [G(20, 2, 80), G(24, 11, 40)], 'street-tower': [G(230, 1.8, -32), G(262, 34, 30)],
  'roof-step-white': [G(50, 24, -14), G(68, 13.5, 16)], 'roof-step-box': [G(14, 22, -8), G(30, 13, 22)], 'roof-hall-dark': [G(16, 28, 30), G(42, 17, 32)], 'roof-step-main': [G(170, 30, 4), G(146, 16, 34)], 'roof-tower': [G(215, 34, 20), G(250, 16, 34)],
  above: [G(60, 130, 20), G(62, 0, 30)], 'above-east': [G(200, 150, 20), G(202, 0, 36)], 'aerial-nw': [G(-40, 90, 170), G(110, 5, 40)], 'aerial-se': [G(60, 80, -110), G(120, 5, 25)],
};
const shoot = async (file, [pos, look], lod, hour) => {
  const url = await page.evaluate(({ pos, look, w, h, lod, hour }) => {
    window.__debug.setHour(hour);                                            // in the same frame: the running game would turn the clock back
    const L = window.__debug.scene.getObjectByName('aupark').children[0], was = L.autoUpdate;
    if (lod) { L.autoUpdate = false; L.levels.forEach((l, i) => { l.object.visible = i === lod; }); }
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    L.autoUpdate = was;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, lod, hour });
  writeFileSync(join(out, file), Buffer.from(url.split(',')[1], 'base64'));
};
// --holes: no shots; count the pixels where a camera sees the back of one of the model's faces (drawn magenta, they are culled in the game): a hole.
// A hole is at least 2 x 2 magenta pixels. Single ones and rows one pixel high are rounding (Draco, rasteriser) where an edge ends on the middle of another, most of all on
// a coping seen edge-on; they are listed apart and do not fail. Slits are the job of scripts/blender/shellcheck.py.
if (args.includes('--holes')) {
  let bad = 0;
  for (const lod of lods) {
    const res = {};
    for (const [name, [pos, look]] of Object.entries(POSES)) {
      res[name] = await page.evaluate(async ({ pos, look, w, h, lod }) => {
        const T = await import('three'), L = window.__debug.scene.getObjectByName('aupark').children[0], meshes = [], backs = [];
        const mat = new T.MeshBasicMaterial({ color: 0xff00ff, side: T.BackSide, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 });      // pushed back: a back flush on a wall is no hole
        L.autoUpdate = false; L.levels.forEach((l, i) => { l.object.visible = i === lod; });
        L.levels[lod].object.traverse((m) => { if (m.isMesh && m.material !== mat) meshes.push(m); });
        for (const m of meshes) { const b = new T.Mesh(m.geometry, mat); m.add(b); backs.push(b); }
        const px = window.__debug.snap(pos, look, w, h); backs.forEach((b) => b.removeFromParent()); mat.dispose(); L.autoUpdate = true;
        const is = (x, y) => { const i = (y * w + x) * 4; return x >= 0 && y >= 0 && x < w && y < h && px[i] > 200 && px[i + 1] < 60 && px[i + 2] > 200; };
        let hole = 0, single = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (is(x, y)) {
          if ([-1, 1].some((i) => [-1, 1].some((j) => is(x + i, y) && is(x, y + j) && is(x + i, y + j)))) hole++; else single++;
        }
        return { hole, single };
      }, { pos, look, w: W, h: H, lod });
    }
    const all = Object.entries(res), sum = (k) => all.reduce((a, [, r]) => a + r[k], 0); bad += all.filter(([, r]) => r.hole).length;
    console.log(`LOD${lod}: ${sum('hole')} hole pixels, ${sum('single')} single ones in ${all.length} poses;`, all.filter(([, r]) => r.hole).map(([k, r]) => `${k} ${r.hole}`).join(', ') || 'no hole');
  }
  console.log(bad ? `RESULT FAIL (${bad} poses)` : 'RESULT PASS'); await browser.close(); process.exit(bad ? 1 : 0);
}
for (const h of hours) {
  for (const lod of lods) for (const [name, p] of Object.entries(POSES)) if (!only || only.includes(name)) await shoot(`${tag}-h${h}-lod${lod}-${name}.png`, p, lod, h);
}
console.log('shots done', out, 'page errors', errs.length, errs.slice(0, 3));
await browser.close();
