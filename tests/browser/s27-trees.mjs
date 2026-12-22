// S0027: Christmas trees per plot. For each Kosice plot: the floor-0 play view by day and night, and how many decorated trees stand in that frame
// (`inFrame`) and have a clear line of sight to their crown (`seen`). Usage: node tests/browser/s27-trees.mjs [--app URL] [--quality high|low] [--tag name] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8065'), quality = opt('quality', 'high'), tag = opt('tag', 'after');
const out = opt('out', 'work/tasks/S0027-xmas-loaders-and-trees/shots');
mkdirSync(out, { recursive: true });
const PLOTS = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'], only = opt('plots', null)?.split(',');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ headless: true, executablePath: existsSync(chrome) ? chrome : undefined, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|net::/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((q) => { const k = 'skyline_settings_v2'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, quality: q, hints: false, difficulty: 'easy', xmas: 'on' })); }, quality);
await page.goto(`${app}/?xmas=1`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && (!document.getElementById('boot') || document.getElementById('boot').hidden), null, { timeout: 90000 });

for (const [n, id] of PLOTS.entries()) {
  if (only && !only.includes(id)) continue;
  await page.evaluate(async ([n, id]) => { await window.__debug.loadPlot(n, 'kosice'); window.__game.startPlot('kosice', id, 'easy'); for (const s of document.querySelectorAll('.screen')) s.hidden = true; }, [n, id]);
  await page.waitForTimeout(5000);
  const res = await page.evaluate(async () => {
    const THREE = await import('three'), { scene, camera } = window.__debug, ray = new THREE.Raycaster();
    const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const festive = [], solids = [], kinds = { festive: 0, spruce: 0, bare: 0 };
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      if (!o.isMesh || !shown(o) || /^(ct-|city-tile)/.test(o.name || o.parent?.name || "")) return;
      if (o.userData.tree) { if (o.material.emissive?.getHex() === 0xffb45a) festive.push(o); return; }
      if (o.material.visible !== false && o.material.colorWrite !== false && !o.userData.xmas && !o.material.transparent) solids.push(o);
    });
    let total = 0, inFrame = 0, seen = 0; const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Vector3(), where = [];
    for (const im of festive) for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m); p.setFromMatrixPosition(m); total++;
      p.y += 4; q.copy(p).project(camera);
      if (Math.abs(q.x) > 0.98 || Math.abs(q.y) > 0.98 || q.z > 1 || p.distanceTo(camera.position) > 250) continue;
      inFrame++;
      const d = p.clone().sub(camera.position), len = d.length(); ray.set(camera.position, d.normalize()); ray.far = len - 2;
      if (!ray.intersectObjects(solids, false).length) { seen++; where.push([Math.round((q.x + 1) * 640), Math.round((1 - q.y) * 360)]); }
    }
    const l = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(60).add(camera.position);
    return { total, inFrame, seen, where, pos: camera.position.toArray(), look: l.toArray() };
  });
  console.log(tag, id, JSON.stringify({ total: res.total, inFrame: res.inFrame, seen: res.seen, at: res.where }));
  for (const [name, hour] of [['day', 13], ['night', 21]]) {
    const url = await page.evaluate(([pos, look, hour]) => {
      window.__debug.setHour(hour);
      const w = 1280, h = 720, px = window.__debug.snap(pos, look, w, h, look);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
      for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      g.putImageData(im, 0, 0); return c.toDataURL('image/jpeg', 0.85);
    }, [res.pos, res.look, hour]);
    writeFileSync(join(out, `${tag}-${quality}-${id}-${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
}
console.log(errors.length ? `console errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'no console errors');
await browser.close();
