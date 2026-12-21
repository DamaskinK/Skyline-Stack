// S0020: DUETT I, DUETT II and the CSOB Leasing building in the game: from the street like the reference photos, from the Juzna trieda site and from above,
// by day and night, optionally in Christmas Kosice. Also: the model group is there, its triangles, and the OSM buildings left under its footprints.
// node tests/browser/s20-offices-shots.mjs [--app http://localhost:8058] [--quality high|low] [--xmas 0|1] [--hours 13,23] [--only a,b] [--out dir] [--tag x]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8058'), quality = opt('quality', 'high'), xmas = opt('xmas', '0') === '1', tag = opt('tag', xmas ? 'xmas' : 'run');
const out = opt('out', 'work/tasks/S0020-juzna-offices/shots/game'), only = opt('only', null)?.split(','), hours = opt('hours', '13,23').split(',').map(Number), [W, H] = [1280, 720];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } }), errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(([q, x]) => { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, tutorial: false, sfx: 0, music: 0, xmas: x ? 'on' : 'off' })); }, [quality, xmas]);
await page.goto(`${app}/?tutorial=0&story=0${xmas ? '&xmas=1' : ''}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 60000 }); await page.waitForTimeout(800);
const plot = await page.evaluate(async () => (await import('/js/levels.js')).LEVELS[0].district.plots.findIndex((p) => p.id === 'juzna'));
await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), plot); await page.waitForTimeout(5000);
const info = await page.evaluate(async () => {
  const { camOffset } = await import('/js/config.js'), p = (await import('/js/levels.js')).LEVELS[0].district.plots.find((q) => q.id === 'juzna');
  const g = window.__debug.scene.getObjectByName('duettcsob'); if (!g) return { off: camOffset(0, p.camYaw ?? 0, p.camScale ?? 1), at: null };
  g.updateWorldMatrix(true, true); let tris = 0, meshes = 0; g.traverse((o) => { if (o.isMesh && o.visible) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  return { off: camOffset(0, p.camYaw ?? 0, p.camScale ?? 1), at: [g.matrixWorld.elements[12], g.matrixWorld.elements[13], g.matrixWorld.elements[14]], tris: g.userData.tris, meshes };
});
console.log('duettcsob group', JSON.stringify(info));
if (!info.at) { console.log('MODEL MISSING'); await browser.close(); process.exit(1); }
const A = info.at, o = info.off, camY = 6.9, C = (x, y, z) => [x - 495 + A[0], y + A[1], z - 430 + A[2]];
const POSES = {
  'site': [[o[0], camY + o[1], o[2]], [0, camY + 4.5, 0]],                              // the start view of the plot
  'site-offices': [C(300, 24, 530), C(470, 14, 430)],                                    // from the crane height over the site toward the three buildings
  'duett-street': [C(525, 1.8, 356), C(541, 17, 390)],                                   // like ref 29
  'duett-jantar': [C(487, 2.2, 371), C(521, 17, 401)],                                   // like ref 28: DUETT I with its short side, DUETT II behind
  'csob-street': [C(372, 5, 418), C(404, 8.5, 449)],                                     // like ref 31
  'csob-left': [C(433, 5, 411), C(410, 8, 446)],                                       // like ref 30
  'aupark-air': [C(430, 45, 320), C(490, 12, 430)],
  'above': [C(480, 190, 470), C(480, 0, 428)],
};
for (const hour of hours) for (const [name, [pos, look]] of Object.entries(POSES)) {
  if (only && !only.includes(name)) continue;
  const url = await page.evaluate(({ pos, look, w, h, hour }) => {
    window.__debug.setHour(hour);
    const px = window.__debug.snap(pos, look, w, h), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }, { pos, look, w: W, h: H, hour });
  writeFileSync(join(out, `${tag}-${name}-${hour >= 20 || hour < 5 ? 'night' : 'day'}.png`), Buffer.from(url.split(',')[1], 'base64'));
}
console.log('page errors:', errs.length ? errs : 'none');
await browser.close();
