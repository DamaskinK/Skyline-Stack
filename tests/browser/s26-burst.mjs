// S0026: flicker as the player sees it. Drives the real game loop at 60 frames a second (a manual clock, so a burst is the same however slow the machine is) through the whole
// picture chain (render scale, TAA / FXAA, bloom, grade) with the real camera, and reads every frame of short bursts. A pixel flickers when its brightness turns
// round at least twice within a burst with swings of `--amp` levels or more: an edge that slides past turns at most once, a surface that fights or a texture that crawls
// turns every frame or two. For a sample of those pixels a ray names the object and its distance. Prints the share per burst and the objects; writes heat pictures.
// node tests/browser/s26-burst.mjs --scene play:1 | flight:juzna | hop:terasa:kulturpark | finale | menu:0  [--quality high|low] [--xmas 0|1] [--amp 14] [--frames 12]
//      [--fight 1 [--near 4] (which surfaces fight for depth)]
//      [--ghost 1 (trails and blur at full speed against a picture without history, High only)] [--eval 'js'] [--sample 70 (rays per burst; 0: no objects)]
//      [--slow 20 (the burst runs in slow motion: the picture moves by a fraction of a pixel a frame, so no detail of a texture can pass a pixel twice and what still turns is shimmer; 1: full speed)]
//      [--times 1,3,5] [--top 20] [--app URL] [--out dir] [--tag now] [--still 1 (hold the camera of each burst still)]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const app = opt('app', 'http://localhost:8064'), quality = opt('quality', 'high'), out = opt('out', 'tests/browser/out/s26'), tag = opt('tag', 'now'), xmas = opt('xmas', '0');
const amp = +opt('amp', 14), frames = +opt('frames', 12), top = +opt('top', 20), still = opt('still', '0') === '1', slow = +opt('slow', 20), [kind, a1, a2] = opt('scene', 'play:1').split(':');
const IDS = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(([q, ids]) => {
  const plots = {}; for (const id of ids) plots[id] = { stars: 3, bestHeight: 14, residents: 20, counted: true };
  const p = JSON.stringify({ v: 2, cities: { kosice: { plots, opened: true, goalReached: true } } });
  localStorage.setItem('skyline_district_v1', p); localStorage.setItem('skyline_district_xmas_v1', p);
  localStorage.setItem('skyline_settings_v2', JSON.stringify({ quality: q, hints: false, difficulty: 'easy', music: 0, sfx: 0, tutorial: false, shake: false }));
  localStorage.setItem('skyline_story_v1', JSON.stringify({ seen: ['prologue', 'finale'] }));
  let s = 1; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };      // the same cars and people in every run
  const raf = window.requestAnimationFrame.bind(window); let q0 = [], manual = false, t = 0;
  window.requestAnimationFrame = (f) => (manual ? (q0.push(f), 0) : raf((n) => { if (manual) q0.push(f); else f(n); }));
  window.__hold = (on) => { manual = on; if (on) t = performance.now(); else { const l = q0; q0 = []; for (const f of l) raf(f); } };
  window.__slow = 1;
  window.__step = () => { const l = q0; q0 = []; t += 1000 / 60 / window.__slow; for (const f of l) f(t); };
  window.__queued = () => q0.length;
}, [quality, IDS]);
await page.goto(`${app}/?tutorial=0&story=0&xmas=${xmas}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug && document.getElementById('boot')?.hidden && window.__menu?.ready, null, { timeout: 0 });
const toFlight = async (id, hop) => {
  await page.evaluate(() => { document.querySelector('[data-go="sNew"]').click(); setTimeout(() => document.querySelector('[data-district="kosice"]').click(), 80); });
  await page.waitForSelector(`[data-play="${id}"]`, { timeout: 20000 }); await page.waitForTimeout(400);
  await page.evaluate(([pid, h]) => { if (h) window.__game.state = 'over'; document.querySelector(`[data-play="${pid}"]`).click(); }, [id, hop]);
  await page.waitForFunction(() => window.__game.intro, null, { timeout: 0 });
};
let times;
if (kind === 'play') {
  await page.evaluate(async ([n, id]) => { await window.__debug.loadPlot(n); window.__game.startPlot('kosice', id); }, [+a1, IDS[+a1]]);
  await page.evaluate(() => { window.__bot = () => { const g = window.__game, b = g.block, T = g.tower; if (!b || b.state !== 'hang' || g.state !== 'play') return; const p = T.n ? T.top() : { x: T.bx, z: T.bz }; if (Math.abs(b.x - p.x) < 0.25 && Math.abs(b.z - p.z) < 0.25) g.drop(); }; });
  times = [1, 2, 4, 8, 14, 20, 26, 32];
} else if (kind === 'flight') { await toFlight(a1, false); }
else if (kind === 'hop') { await page.evaluate(async ([n, id]) => { await window.__debug.loadPlot(n); window.__game.startPlot('kosice', id); window.__game.state = 'over'; }, [IDS.indexOf(a1), a1]); await page.waitForTimeout(1500); await toFlight(a2, true); }
else if (kind === 'finale') { await page.evaluate(async () => { await window.__debug.loadPlot(4); const m = await import('/js/story-ui.js'); m.createStory(window.__game).runFinale('kosice', 'cathedral', () => {}); }); await page.waitForFunction(() => window.__game.finale, null, { timeout: 0 }); }
else if (kind === 'menu') { await page.evaluate(async (k) => { await window.__menu.preview(k, 0, 0.3); }, +a1); times = [1, 3, 5, 7, 9]; }
await page.evaluate(() => window.__hold(true)); await page.waitForTimeout(100);
await page.evaluate(async () => {
  const THREE = await import('three'), { renderer } = await import('/js/world.js'), D = window.__debug, gl = renderer.getContext();
  const nameOf = (o) => { const n = []; for (let p = o; p && p.parent; p = p.parent) if (p.name && n.length < 3) n.push(p.name); const m = Array.isArray(o.material) ? o.material[0] : o.material; return `${n.reverse().join('/') || o.type}[${m?.name || m?.type}]`; };
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const gone = (h) => {   // see tests/browser/s26-attribute.mjs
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
  // --fight 1: surfaces that fight for depth. One pose drawn twice without post-processing, near plane 0.5 m and `--near` m: edges and textures are the same in both, only
  // surfaces closer together than the depth buffer can tell apart (or exactly coplanar) change sides. The two nearest surfaces of a sample of the pixels are named.
  window.__fight = (near) => {
    const W = 960, H = 540, c = D.camera, p = c.position.toArray(), v = c.getWorldDirection(new THREE.Vector3()), l = p.map((q, i) => q + v.toArray()[i] * 100), n0 = c.near;
    const A = D.snap(p, l, W, H).slice(); c.near = near; const B = D.snap(p, l, W, H).slice(); c.near = n0;
    const hit = []; for (let j = 0; j < A.length; j += 4) if (Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2])) > 24) hit.push(j / 4);
    const cam = new THREE.PerspectiveCamera(c.fov, W / H, n0, c.far); cam.position.set(...p); cam.lookAt(...l); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const meshes = [], rc = new THREE.Raycaster(), nd = new THREE.Vector2(), tab = {}, step = Math.max(1, Math.floor(hit.length / 90));
    D.scene.traverse((o) => { if (o.isMesh && shown(o)) meshes.push(o); });
    for (let k = 0; k < hit.length; k += step) {
      const i = hit[k]; nd.set(((i % W) + 0.5) / W * 2 - 1, (Math.floor(i / W) + 0.5) / H * 2 - 1); rc.setFromCamera(nd, cam);
      const hs = rc.intersectObjects(meshes, false).filter((h) => h.face && !gone(h)), f = hs[0], g = hs[1], d = f?.distance ?? Infinity;
      const key = `${d < 60 ? '<60' : d < 150 ? '60-150' : d < 400 ? '150-400' : d < 1000 ? '400-1000' : '>1000'}|${f ? nameOf(f.object) : 'sky'} + ${g ? `${nameOf(g.object)} ${((g.distance - d) * 1000).toFixed(0)}mm behind` : '-'}`;
      tab[key] = (tab[key] || 0) + step;
    }
    return { share: hit.length / (W * H), tab };
  };
  // --ghost 1: trails and blur of the temporal anti-aliasing at full speed. The picture of a moment without any history (32 jittered frames of the frozen moment, each on
  // its own, averaged) is the reference; `moving` are the pixels whose reference changed over the last 8 frames (what moves, and the ground it has just left).
  const W0 = gl.drawingBufferWidth, H0 = gl.drawingBufferHeight, lum = (b, j) => 0.3 * b[j] + 0.59 * b[j + 1] + 0.11 * b[j + 2];
  const grab = () => { const b = new Uint8Array(W0 * H0 * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W0, H0, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
  const url = (b) => { const c = document.createElement('canvas'); c.width = W0; c.height = H0; const x = c.getContext('2d'), im = x.createImageData(W0, H0); for (let y = 0; y < H0; y++) for (let q = 0; q < W0 * 4; q++) im.data[y * W0 * 4 + q] = q % 4 === 3 ? 255 : b[(H0 - 1 - y) * W0 * 4 + q]; x.putImageData(im, 0, 0); return c.toDataURL('image/png'); };
  const reference = () => {
    const taa = window.__post.taa, g = window.__game, c = g.intro ?? g.finale, t0 = c?.t, keep = { historyRead: taa.historyRead, historyWrite: taa.historyWrite, frameIndex: taa.frameIndex };
    taa.historyRead = keep.historyRead.clone(); taa.historyWrite = keep.historyWrite.clone();
    const sum = new Float32Array(W0 * H0 * 4), n = 32;
    window.__slow = 1e9; for (let k = 0; k < n; k++) { taa.first = true; taa.hasPrev = false; if (c) c.t = t0; window.__step(); const b = grab(); for (let i = 0; i < b.length; i++) sum[i] += b[i] / n; } window.__slow = 1;
    taa.historyRead.dispose(); taa.historyWrite.dispose(); Object.assign(taa, keep, { first: false, hasPrev: true }); return sum;
  };
  window.__ghost = () => {
    for (let i = 0; i < 40; i++) { window.__bot?.(); window.__step(); }
    const R0 = reference(); for (let i = 0; i < 8; i++) { window.__bot?.(); window.__step(); }
    const A = grab(), R = reference(), e = [[], []]; let da = 0, dr = 0;
    for (let y = 1; y < H0 - 1; y++) for (let x = 1; x < W0 - 1; x++) { const j = (y * W0 + x) * 4, a = lum(A, j), q = lum(R, j), mv = Math.abs(q - lum(R0, j)) > 12 ? 1 : 0; e[mv].push(Math.abs(a - q)); if (!mv) { da += Math.abs(a - lum(A, j + 4)); dr += Math.abs(q - lum(R, j + 4)); } }
    const st = (v) => { const s = Float32Array.from(v).sort(), k = (p) => +(s[Math.floor(s.length * p)] ?? 0).toFixed(1); return `${v.length} px mean ${(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(2)} p95 ${k(0.95)} p99 ${k(0.99)}`; };
    return { still: st(e[0]), moving: st(e[1]), detail: +(da / dr).toFixed(3), a: url(A), r: url(R) };
  };
  window.__burst = (n, amp, sample, still, slow) => {
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, N = W * H, px = new Uint8Array(N * 4), prev = new Float32Array(N), ext = new Float32Array(N), dir = new Int8Array(N), turns = new Uint8Array(N), g = window.__game;
    const cam = g.intro ?? g.finale, t0 = cam?.t; let first = null;
    if (still) for (let k = 0; k < 20; k++) { if (cam) cam.t = t0; window.__step(); }        // a still camera: let the temporal anti-aliasing settle
    for (let f = 0; f < n; f++) {
      if (still && cam) cam.t = t0;
      window.__slow = slow;
      window.__bot?.(); window.__step(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (!f) first = px.slice();
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        const l = 0.3 * px[j] + 0.59 * px[j + 1] + 0.11 * px[j + 2];
        if (!f) { ext[i] = l; continue; }
        // ext: the last extreme; a turn counts once the brightness has come back from it by amp
        if (dir[i] === 0) { if (Math.abs(l - ext[i]) >= amp) { dir[i] = l > ext[i] ? 1 : -1; ext[i] = l; } }
        else if (dir[i] > 0 ? l > ext[i] : l < ext[i]) ext[i] = l;
        else if (Math.abs(l - ext[i]) >= amp) { turns[i]++; dir[i] = -dir[i]; ext[i] = l; }
      }
    }
    window.__slow = 1;
    const hit = []; for (let i = 0; i < N; i++) if (turns[i] >= 2) hit.push(i);
    const cam3 = D.camera, meshes = [], rc = new THREE.Raycaster(), nd = new THREE.Vector2(), tab = {}, step = Math.max(1, Math.floor(hit.length / sample));
    D.scene.traverse((o) => { if (o.isMesh && shown(o)) meshes.push(o); });
    if (sample) for (let k = 0; k < hit.length; k += step) {
      const i = hit[k]; nd.set(((i % W) + 0.5) / W * 2 - 1, (Math.floor(i / W) + 0.5) / H * 2 - 1); rc.setFromCamera(nd, cam3);
      const hs = rc.intersectObjects(meshes, false).filter((h) => h.face && !gone(h)), f = hs[0], d = f?.distance ?? Infinity;
      const nor = (h) => h.face.normal.clone().transformDirection(h.object.matrixWorld), s = f && hs.find((h, z) => z && h.distance > f.distance && Math.abs(nor(h).dot(rc.ray.direction)) * (h.distance - f.distance) < 0.05 && Math.abs(nor(h).dot(nor(f))) > 0.99);
      const band = d < 60 ? '<60' : d < 150 ? '60-150' : d < 400 ? '150-400' : d < 1000 ? '400-1000' : '>1000', key = `${band}|${f ? nameOf(f.object) : 'sky'}${s ? ` = ${nameOf(s.object)} ${(Math.abs(nor(s).dot(rc.ray.direction)) * (s.distance - f.distance) * 1000).toFixed(0)}mm` : ''}`;
      tab[key] = (tab[key] || 0) + step;
    }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) { const s = (H - 1 - y) * W + q, d = (y * W + q) * 4; for (let k = 0; k < 3; k++) im.data[d + k] = first[s * 4 + k] * 0.75; im.data[d + 3] = 255; if (turns[s] >= 2) { im.data[d] = 255; im.data[d + 1] = turns[s] > 3 ? 255 : 0; im.data[d + 2] = 0; } }
    x.putImageData(im, 0, 0);
    return { share: hit.length / N, n: hit.length, tab, img: c.toDataURL('image/jpeg', 0.85), W, H, floors: g.tower?.n ?? 0, cam: cam3.position.toArray().map((v) => +v.toFixed(1)) };
  };
});
if (opt('eval', null)) await page.evaluate(opt('eval'));       // an experiment on the running game (a shader variant, a hidden mesh) before the bursts
const dur = await page.evaluate(() => (window.__game.intro ?? window.__game.finale)?.dur ?? 0);
if (opt('times', null)) times = opt('times').split(',').map(Number); else times ??= Array.from({ length: 10 }, (_, i) => +(dur * (i + 0.5) / 10).toFixed(1));
const all = {}; let sum = 0, at = 0;
for (const t of times) {
  if (kind === 'flight' || kind === 'hop' || kind === 'finale') await page.evaluate((t) => { const g = window.__game, c = g.intro ?? g.finale; c.t = Math.max(0, t - 0.6); for (let i = 0; i < 36; i++) window.__step(); }, t);
  else while (at < t) { await page.evaluate(() => { for (let i = 0; i < 30; i++) { window.__bot?.(); window.__step(); } }); at += 0.5; }
  if (at === 0 && t === times[0]) await page.waitForTimeout(300);
  if (opt('fight', '0') === '1') {
    const f = await page.evaluate((n) => window.__fight(n), +opt('near', 4));
    console.log(` t ${t}: ${(f.share * 100).toFixed(3)} % of the pixels change with the near plane at ${opt('near', 4)} m`); at += 1 / 60;
    for (const [k, v] of Object.entries(f.tab).sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`   ${String(v).padStart(5)} px  ${k}`);
    continue;
  }
  if (opt('ghost', '0') === '1') {
    const g = await page.evaluate(() => window.__ghost()), f = join(out, `${tag}-${opt('scene', 'play:1').replaceAll(':', '-')}-ghost-${t}`); at += 48 / 60;
    writeFileSync(`${f}.png`, Buffer.from(g.a.split(',')[1], 'base64')); writeFileSync(`${f}-ref.png`, Buffer.from(g.r.split(',')[1], 'base64'));
    console.log(` t ${t}: ghost: moving ${g.moving} | still ${g.still} | detail against the reference ${g.detail}`); continue;
  }
  const r = await page.evaluate(([n, a, s, st, sl]) => window.__burst(n, a, s, st, sl), [frames, amp, +opt('sample', 70), still, slow]); at += frames / 60 / slow; sum += r.share;
  writeFileSync(join(out, `${tag}-${opt('scene', 'play:1').replaceAll(':', '-')}-${quality}-${t}.jpg`), Buffer.from(r.img.split(',')[1], 'base64'));
  console.log(` t ${t}: ${(r.share * 100).toFixed(3)} % (${r.n} px of ${r.W}x${r.H}) floors ${r.floors} cam ${r.cam}`);
  for (const [k, v] of Object.entries(r.tab)) all[k] = (all[k] || 0) + v;
}
const tot = Object.values(all).reduce((a, b) => a + b, 0) || 1;
console.log(`== ${opt('scene', 'play:1')} ${quality} xmas ${xmas}${still ? ' still' : ` slow ${slow}`}: mean ${(sum / times.length * 100).toFixed(3)} %; page errors ${errors.length ? errors.slice(0, 2) : 'none'}`);
for (const [k, v] of Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`   ${(v / tot * 100).toFixed(1).padStart(5)} %  ${k}`);
await browser.close();
