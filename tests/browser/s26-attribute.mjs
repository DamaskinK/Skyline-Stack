// S0026: names what the flicker check counts. Runs the poses of `check.mjs flicker` (kind depth: two renders, the camera 4 mm apart), takes the pixels that
// change, and for each finds with a ray what lies there: the object, its distance, and the gap to the next surface behind it. Classes:
//   zfight  another surface lies less than `gap` behind the first one along the ray's own normal direction (coplanar faces)
//   edge    the two frames show two different surfaces: an outline, a thin bar, a ledge (ordinary sub-pixel aliasing: the check renders 320x180 without anti-aliasing)
//   inner   the same surface in both frames: texture, normal map or a shading step
// node tests/browser/s26-attribute.mjs [--app URL] [--quality high|low] [--plot 0-4] [--pose low,game] [--top 25] [--worst 2] [--out dir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8064'), quality = opt('quality', 'high'), plot = opt('plot', null), out = opt('out', 'tests/browser/out/s26'), top = +opt('top', 25), worst = +opt('worst', 2);
const POSES = { menu: { radius: 44, height: 24, look: [0, 2, 0] }, game: { radius: 23, height: 12, look: [0, 8, 0] }, low: { radius: 20, height: 6, look: [0, 1, 0] }, ground: { radius: 34, height: 3.5, look: [0, 0.5, 0] } };
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.addInitScript((q) => localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false })), quality);
await page.goto(app, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 15000 }); await page.waitForTimeout(800);
if (plot !== null) { await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), +plot); await page.waitForTimeout(500); }
await page.evaluate(async () => {
  const THREE = await import('three'), { windClock } = await import('/js/vegetation.js'), { renderer } = await import('/js/world.js'), D = window.__debug, W = 320, H = 180;
  const nameOf = (o) => { const n = []; for (let p = o; p && p.parent; p = p.parent) if (p.name && n.length < 3) n.push(p.name); const m = Array.isArray(o.material) ? o.material[0] : o.material; return `${n.reverse().join('/') || o.type}[${m?.name || m?.type}${m?.color ? '#' + m.color.getHexString() : ''}]`; };
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  // what the corridor's shaders fold away or discard (js/city-tiles.ts) is no hit: houses the near ring draws, corridor ground inside the plot square, far houses and terrain under a shown chunk
  const gone = (h) => {
    const m = h.object, u = renderer.properties.get(m.material).uniforms, a = m.geometry.attributes, i = h.face.a; if (!u?.uCtFlat) return false;
    const F = u.uCtFlat.value, half = u.uCtHalf.value, off = D.scene.getObjectByName('city-tiles')?.position ?? { x: 0, z: 0 };
    if (a.aCtPlot && u.uCtBit.value > 0.5 && Math.floor(a.aCtPlot.getX(i) / u.uCtBit.value) % 2 > 0.5) return true;
    if (a.aCtGrp && a.aCtGrp.getX(i) > 0.5 && u.uCtShown.value[Math.floor(a.aCtGrp.getX(i) - 0.5)] < 0.5) return true;
    if (a.aCtChunk) return a.aCtChunk.getX(i) > 0.5 && u.uCtShown.value[Math.floor(a.aCtChunk.getX(i) - 0.5)] > 0.5;
    const cx = h.point.x - off.x, cz = h.point.z - off.z, inSq = Math.abs(cx - F.x) < half && Math.abs(cz - F.y) < half;
    if (/^ct-/.test(m.name)) return !a.aCtPlot && inSq;
    if (m.material.userData.ctHide) { const G = u.uCtGrid.value, tx = Math.floor((cx - G.x) / G.z), tz = Math.floor((cz - G.y) / G.z), t = u.uCtMask.value?.image; return !inSq && !!t && tx >= 0 && tz >= 0 && tx < G.w && tz < u.uCtGridN.value && t.data[(tz * t.width + tx) * (t.data.length / t.width / t.height)] > 0; }
    return false;
  };
  window.__s26 = (pose, i, gap) => {
    const a = i / 12 * Math.PI * 2, p = [Math.cos(a) * pose.radius, pose.height, Math.sin(a) * pose.radius], q = [p[0] + 0.004, p[1] + 0.002, p[2] - 0.004];
    windClock.frozen = 100;
    const A = D.snap(p, pose.look, W, H, pose.look).slice(), B = D.snap(q, pose.look, W, H, pose.look).slice(); windClock.frozen = null;
    const px = []; for (let j = 0; j < A.length; j += 4) if (Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2])) > 40) px.push(j / 4);
    const mk = (pos) => { const c = new THREE.PerspectiveCamera(D.camera.fov, W / H, D.camera.near, D.camera.far); c.position.set(...pos); c.lookAt(...pose.look); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; };
    const cA = mk(p), cB = mk(q), meshes = []; D.scene.updateMatrixWorld();
    D.scene.traverse((o) => { if (o.isLOD) o.update(cA); }); D.scene.traverse((o) => { if (o.isMesh && shown(o) && !(o.material.transparent && o.material.opacity < 0.05)) meshes.push(o); });
    const rc = new THREE.Raycaster(), nd = new THREE.Vector2(), tab = {}, vis = [], step = Math.max(1, Math.floor(px.length / 220));
    const cast = (c, k) => { nd.set(((k % W) + 0.5) / W * 2 - 1, (Math.floor(k / W) + 0.5) / H * 2 - 1); rc.setFromCamera(nd, c); return rc.intersectObjects(meshes, false).filter((h) => h.face && !gone(h)); };
    const nor = (h) => h.face.normal.clone().transformDirection(h.object.matrixWorld);
    for (let n = 0; n < px.length; n += step) {
      const hA = cast(cA, px[n]), hB = cast(cB, px[n]), f = hA[0], g = hB[0]; let cls = 'edge', key;
      if (!f || !g) { key = `sky|${nameOf((f || g)?.object || { type: 'none' })}`; } else {
        const s = hA.find((h, z) => z && h.distance - f.distance < 5 && Math.abs(nor(h).dot(rc.ray.direction)) * (h.distance - f.distance) < gap && Math.abs(nor(h).dot(nor(f))) > 0.99 && (h.object !== f.object || h.faceIndex !== f.faceIndex) && h.distance - f.distance > -1);
        const same = f.object === g.object && Math.abs(f.distance - g.distance) < 0.05 + f.distance * 0.01 && nor(f).dot(nor(g)) > 0.99;
        if (s && same) { cls = 'zfight'; key = `${nameOf(f.object)} + ${nameOf(s.object)} gap ${(Math.abs(nor(f).dot(rc.ray.direction)) * (s.distance - f.distance) * 1000).toFixed(0)}mm`; }
        else if (same) { cls = 'inner'; key = nameOf(f.object); }
        else { const near = f.distance < g.distance ? f : g, far = near === f ? g : f; key = near.object === far.object ? `${nameOf(near.object)} (self)` : `${nameOf(near.object)} > ${nameOf(far.object)}`; }
      }
      const d = Math.min(f?.distance ?? 1e9, g?.distance ?? 1e9), band = d < 20 ? '<20' : d < 60 ? '20-60' : d < 150 ? '60-150' : d < 400 ? '150-400' : '>400', k2 = `${cls}|${band}|${key}`;
      tab[k2] = (tab[k2] || 0) + step; vis.push([px[n], cls]);
    }
    return { share: px.length / (W * H), tab, vis, px, A: Array.from(A) };
  };
  // the changed pixels in red over the frame, 4x
  window.__s26img = (r) => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), im = g.createImageData(320, 180); for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) { const s = ((179 - y) * 320 + x), d = (y * 320 + x) * 4; for (let k = 0; k < 3; k++) im.data[d + k] = r.A[s * 4 + k] * 0.6; im.data[d + 3] = 255; } for (const s of r.px) { const d = ((179 - Math.floor(s / 320)) * 320 + s % 320) * 4; im.data[d] = 255; im.data[d + 1] = im.data[d + 2] = 0; } g.putImageData(im, 0, 0); const b = document.createElement('canvas'); b.width = 1280; b.height = 720; const h = b.getContext('2d'); h.imageSmoothingEnabled = false; h.drawImage(c, 0, 0, 1280, 720); return b.toDataURL('image/jpeg', 0.85); };
});
for (const name of opt('pose', Object.keys(POSES).join()).split(',')) {
  const m = await page.evaluate((p) => window.__debug.flicker({ ...p, kind: 'depth' }), POSES[name]);
  const all = {}; let shares;
  if (args.includes('--all12')) { shares = m.perPose.map((v, i) => [v, i]); } else shares = m.perPose.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, worst);
  console.log(`\n== plot ${plot ?? 'default'} ${quality} ${name}: max ${(m.max * 100).toFixed(2)} % per pose ${m.perPose.map((v) => (v * 100).toFixed(2)).join(' ')} (skipped ${m.skipped})`);
  for (const [, i] of shares) {
    const r = await page.evaluate(async ([p, i]) => { const r = window.__s26(p, i, 0.03); return { share: r.share, tab: r.tab, img: window.__s26img(r) }; }, [POSES[name], i]);
    writeFileSync(join(out, `${plot ?? 'd'}-${quality}-${name}-${i}.jpg`), Buffer.from(r.img.split(',')[1], 'base64'));
    const tot = Object.values(r.tab).reduce((a, b) => a + b, 0), by = {}; for (const [k, v] of Object.entries(r.tab)) { const c = k.split('|')[0]; by[c] = (by[c] || 0) + v; all[k] = (all[k] || 0) + v; }
    console.log(` pose ${i}: ${(r.share * 100).toFixed(2)} % ${Object.entries(by).map(([k, v]) => `${k} ${(v / tot * 100).toFixed(0)}%`).join(' ')}`);
  }
  const tot = Object.values(all).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`   ${(v / tot * 100).toFixed(1).padStart(5)} %  ${k}`);
}
await browser.close();
