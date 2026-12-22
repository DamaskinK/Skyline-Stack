// S0040: the places at Terasa the developer reported, from the same spots: the crossings by Galeria, the plaza of Galeria far and near, the square of the Magistrat; and pairs of
// views of the same ground from near, middle and far. Usage:
//   node tests/browser/s40-terasa-places.mjs [--app URL] [--quality high] [--xmas 0|1] [--views 8,9,10,11,...] [--out dir] [--tag x] [--size 1600x900]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8000'), quality = opt('quality', 'high'), xmas = opt('xmas', '0'), out = opt('out', 'tests/browser/out/s40'), tag = opt('tag', 'run'), [W, H] = opt('size', '1600x900').split('x').map(Number);
// a view: the camera and the point it looks at, in the frame of the plot (metres, x east, z south); the plot is Terasa unless it says so
export const VIEWS = {
  8: { from: [197, 46, -52], at: [204, 0, -96] },
  9: { from: [178, 62, -22], at: [236, 0, -135] },
  10: { from: [205, 9, -95], at: [238, 6, -160] },
  11: { from: [35, 38, -55], at: [-70, 6, -125] },
  'gal-near': { from: [212, 14, -112], at: [228, 0, -145] }, 'gal-mid': { from: [185, 62, -60], at: [228, 0, -145] }, 'gal-far': { from: [60, 190, 140], at: [228, 0, -145] },
  'mag-near': { from: [-30, 14, -125], at: [-55, 0, -140] }, 'mag-mid': { from: [20, 50, -90], at: [-55, 0, -140] }, 'mag-far': { from: [190, 160, 40], at: [-55, 0, -140] },
};
if (args.includes('--eye')) Object.assign(VIEWS, JSON.parse(opt('eye')));      // more views by hand: '{"name":{"plot":"juzna","from":[x,y,z],"at":[x,y,z]}}'
const hide = opt('hide', '');       // names of groups to hide (comma), to see what lies under them
const list = opt('views', Object.keys(VIEWS).join(',')).split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const page = await browser.newPage({ viewport: { width: W, height: H } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.addInitScript((q) => { localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false })); localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] })); }, quality);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 120000 });
let plot = '';
async function open(id) {
  if (plot === id) return; plot = id;
  await page.evaluate((id) => window.__debug.loadPlot(['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'].indexOf(id)), id);
  await page.evaluate((id) => { window.__game.startCustom({ location: id, weather: 'clear', target: 50 }); document.querySelectorAll('.screen').forEach((e) => { e.hidden = true; }); }, id);
  await page.waitForTimeout(1500);
  await page.evaluate(async () => { const [{ camera, scene }, { FreeCam }] = await Promise.all([import('/js/world.js'), import('/js/freecam.js')]); FreeCam.enter(window.__game, camera, scene); document.querySelectorAll('#freeBar, #hud').forEach((e) => { e.style.visibility = 'hidden'; }); });
}
for (const k of list) {
  const v = VIEWS[k]; await open(v.plot ?? 'terasa');
  // the camera is driven, so it may also hang over a roof; the place is the one the free camera would have
  await page.evaluate(async ({ from, at }) => {
    const THREE = await import('three'), cam = new THREE.PerspectiveCamera(); cam.position.set(...from); cam.lookAt(...at); const pose = { pos: cam.position, quat: cam.quaternion };
    if (window.__s40) Object.assign(window.__s40, pose); else { window.__s40 = pose; window.__freecam.drive(() => window.__s40); }
  }, v);
  if (hide) await page.evaluate((h) => { for (const n of h.split(',')) window.__scene.traverse((o) => { if (o.name === n) o.visible = false; }); }, hide);
  await page.waitForTimeout(1800);
  const file = join(out, `${k}-${quality}${xmas === '1' ? '-xmas' : ''}-${tag}.png`); await page.screenshot({ path: file });
  console.log(k, JSON.stringify(await page.evaluate(() => ({ calls: window.__debug.info().calls, pos: window.__freecam.info().pos.map((e) => +e.toFixed(1)) }))), file);
}
// one owner of the ground: on the courts of the landmarks no mesh of a model lies on the ground, and one of the game does
if (!args.includes('--eye')) {
  await open('terasa');
  const two = await page.evaluate(async () => {
    const [T, { KOSICE_COURTS }] = await Promise.all([import('three'), import('/js/core/landmark-sites.js')]), ray = new T.Raycaster(), off = { x: -1669.3078, z: 880.5412 }, bad = []; let n = 0;
    const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
    const seen = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }, model = (o) => { for (let q = o; q; q = q.parent) if (q.name === 'kosice-landmarks') return true; return false; };
    const flat = []; window.__scene.updateMatrixWorld(true); window.__scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && seen(o) && o.geometry?.attributes?.position && !/props|shoppers/.test(o.name) && !o.name.startsWith('ct-')) flat.push(o); });
    for (const c of KOSICE_COURTS) {
      const r = c.r.map((v, i) => v - (i % 2 ? off.z : off.x)), xs = r.filter((_, i) => i % 2 === 0), zs = r.filter((_, i) => i % 2);
      for (let x = Math.min(...xs) + 2; x < Math.max(...xs); x += 6) for (let z = Math.min(...zs) + 2; z < Math.max(...zs); z += 6) {
        if (!inside(r, x, z) || Math.abs(x) > 236 || Math.abs(z) > 236) continue; n++;
        ray.set(new T.Vector3(x, 0.2, z), new T.Vector3(0, -1, 0)); ray.far = 0.25; let own = 0, theirs = '';
        for (const o of flat) { const h = ray.intersectObject(o, false)[0]; if (h) { if (model(o)) theirs = `${o.name || o.parent?.name} at ${h.point.y.toFixed(3)}`; else own++; } }
        if (theirs || !own) bad.push(`${c.hull} ${x.toFixed(0)},${z.toFixed(0)}: ${theirs || 'nothing'}`);
      }
    }
    return { n, bad };
  });
  console.log(`one owner of the ground: ${two.n} places, ${two.bad.length} bad`, two.bad.slice(0, 6)); if (two.bad.length || two.n < 50) process.exitCode = 1;
}
if (errors.length) { console.log('ERRORS', errors.slice(0, 5)); process.exitCode = 1; }
await browser.close();
