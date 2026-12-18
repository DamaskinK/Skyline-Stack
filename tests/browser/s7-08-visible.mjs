// S0007 08: how busy the streets look. Per plot and car count, the traffic runs --secs of game time (1/30 s steps, seeded) with the game camera of floor 0, and every --every seconds each car and bus is put in a class:
//   seen     on a street, in the camera's frame and within the fog, with nothing solid between (trees do not count)
//   near     seen within 130 m of the camera (farther off a car is a few dark pixels)
//   frame    seen without the line of sight
//   street / court / park    on a street, on a courtyard or service road, in a car park (or bay), inside the plot; out: on the run-on outside it
// Prints the averages. Usage: node tests/browser/s7-08-visible.mjs [--app http://localhost:8000] [--plots 1,3] [--counts 90,120] [--secs 300] [--every 10] [--seeds 1,2,3] [--floor 0]
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const list = (k, d) => opt(k, d).split(',').map(Number), NAMES = ['terasa', 'hlavna-south', 'kulturpark', 'juzna', 'cathedral'];
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => { try { const k = 'skyline_settings_v2'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), quality: 'high', hints: false })); } catch { /* ignore */ } });
await page.goto(`${opt('app', 'http://localhost:8000')}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__debug, null, { timeout: 30000 }); await page.waitForTimeout(800);
// the scene has loaded: the start-up city builds on after __debug is there, and would replace a plot loaded too early; scenery that streams in hides cars
const settled = async () => { for (let was = -99, k = 0; k < 12; k++) { await page.waitForTimeout(2000); const now = await page.evaluate(() => { let n = 0; window.__debug.scene.traverse((o) => { if (o.isMesh) n++; }); return n; }); if (Math.abs(now - was) < 8 && k > 2) return; was = now; } };
await settled();
for (const n of list('plots', '1,3')) {
  await page.evaluate((n) => window.__debug.loadPlot(n, 'kosice'), n); await page.waitForTimeout(2500);
  await settled();
  for (const count of list('counts', '90,120')) for (const seed of list('seeds', '1,2,3')) {
    const r = await page.evaluate(async ({ n, count, secs, every, seed, floor }) => {
      const THREE = await import('three'), { camOffset } = await import('/js/config.js'), { LEVELS } = await import('/js/levels.js'), W = await import('/js/world.js');
      const def = LEVELS[0].district.plots[n], { level } = await import('/js/level-scene.js'); if (level.plotId !== def.id) throw new Error(`plot ${level.plotId} is loaded, not ${def.id}`);
      const y = 2.4 + floor * 2.8 + 4.5, low = Math.max(0, 1 - floor / 10), off = camOffset(window.__game.camMode, def.camYaw ?? 0, def.camScale ?? 1), pos = [off[0], y + off[1], off[2]], look = [0, y - 0.5 + 5 * low, 0];       // (js/main.ts: the game camera, higher and wider on a low tower)
      const cam = new THREE.PerspectiveCamera(50 + 4 * low, 1280 / 720, 0.1, 320); const ray = new THREE.Raycaster(), scene = window.__debug.scene, fr = new THREE.Frustum(), v = new THREE.Vector3(), d = new THREE.Vector3();
      cam.position.set(...pos); cam.lookAt(...look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); ray.camera = cam;
      const solid = []; scene.traverse((o) => { if (o.isMesh && o.visible && !/car|bus|tram|tree|leaf|crown|bush|signal|people|fog|sky|cloud|rain/i.test(o.name + (o.parent?.name ?? ''))) solid.push(o); });
      W.traffic.scale = 1; const sum = { seen: 0, near: 0, frame: 0, street: 0, court: 0, park: 0, out: 0 }; let k = 0, next = 0;
      const ring = scene.getObjectByName('near-ring')?.position ?? { x: 0, z: 0 }, half = scene.getObjectByName('near-ring')?.userData.plan?.osm.half ?? 1e9, cws = scene.getObjectByName('near-ring')?.userData.plan?.roads?.carriageways ?? [];
      window.__auditTrace = (t) => {
        if (t < next) return; next += every; k++;
        const R = W.roadTraffic(), segs = R.net.segs;
        for (const c of R.cars) if (c.active && c.kind !== 'tram') {
          const S = segs[c.seg], L = S.move ? segs[S.from] : S, inn = Math.max(Math.abs(c.x), Math.abs(c.z)) < half;
          const kind = !inn ? 'out' : S.bay || S.hub || L.bay || L.hub || c.parked ? 'park' : ['main', 'street'].includes(cws[L.cw]?.k) ? 'street' : 'court'; sum[kind]++;
          if (kind !== 'street') continue; v.set(c.x + ring.x, 1, c.z + ring.z); const far = v.distanceTo(cam.position); if (far > 320 || !fr.containsPoint(v)) continue;
          sum.frame++; d.copy(v).sub(cam.position).normalize(); ray.set(cam.position, d); ray.near = 1; ray.far = far - 4; if (!ray.intersectObjects(solid, false).length) { sum.seen++; if (far < 130) sum.near++; }
        }
      };
      window.__debug.trafficAudit(secs, pos, look, count, seed); window.__auditTrace = undefined;
      return { mean: Object.fromEntries(Object.entries(sum).map(([a, b]) => [a, +(b / k).toFixed(1)])), k, solid: solid.length, fov: cam.fov };
    }, { n, count, secs: +opt('secs', 300), every: +opt('every', 10), seed, floor: +opt('floor', 0) });
    console.log(`${NAMES[n]} ${count} cars seed ${seed}: ${Object.entries(r.mean).map(([a, b]) => `${a} ${b}`).join(', ')} (${r.k} samples, ${r.solid} solid meshes, fov ${r.fov})`);
  }
}
await browser.close();
