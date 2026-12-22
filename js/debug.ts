// Hooks for the browser check scripts (tests/browser). Nothing here runs unless a script calls it.
import { ParkedCars, setLodViewer } from './cars.js';
import * as THREE from 'three';
import { aimSun, renderCsm, csmInfo, auditProcedural, updateWorld, traffic, roadTraffic, busSpots, carFleetInfo } from './world.js';
import { syncInvView } from './weather-look.js';
import { PHASES } from './config.js';
import { windClock } from './vegetation.js';
import { auditScene, auditMiddle, auditGround, auditStreets, geometryAudit, countGeo } from './placement-audit.js';
import { LAYER, BIAS } from './near-ring.js';
import type { Plan } from './core/placement.js';
import { pointInRing, pointLine as pointLineD } from './core/geometry2d.js';
import { onBikeLane } from './core/hlavna.js';
import { asphaltTester } from './core/path-clip.js';
import { BODY_W, crossPoint, onZebra, walkerOn, walkerWants, carVsZebra as carVsZebraD } from './core/crossings.js';
import { StopLife } from './stop-life.js';
import { Trams } from './trams.js';
import { Christmas, xmasOn, setSleighAngle, sleighInfo } from './christmas.js';
const JAM_S = 120;       // seconds standing (any reason but a halt or a bay) that make a jam: four signal cycles, a queue that does not clear (S0007 06, as tests/core/road-transit.test.ts)
const STALL_S = 20;      // seconds standing for no reason that make a stall: not at a red light, a zebra, a halt or in a bay, and not behind or giving way to one that moves or waits for one of those
import { People } from './fx.js';
import { SiteLife } from './site-life.js';
import { lightState } from './core/street-detail.js';
import type { Light } from './core/street-detail.js';
import { litLamp } from './core/signal-heads.js';
import { walkFlash } from './core/signals.js';
import type { Head } from './core/signal-heads.js';
import type { Crossing } from './core/crossings.js';
import { rectsOverlap } from './core/boxes.js';
import type { Rect } from './core/boxes.js';

type V3 = [number, number, number];
export interface DebugHost { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; loadPlot?: ((n: number, city?: string) => unknown) | null }
declare global { interface Window { __debug: unknown } }

export function installDebug({ renderer, scene, camera, loadPlot = null }: DebugHost) {
  const targets = new Map<string, THREE.WebGLRenderTarget>();
  const cam = new THREE.PerspectiveCamera();
  const target = (w: number, h: number): THREE.WebGLRenderTarget => {
    const k = `${w}x${h}`;
    if (!targets.has(k)) targets.set(k, new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace }));
    return targets.get(k) as THREE.WebGLRenderTarget;
  };

  // Render the scene from one camera pose into an offscreen target and return its RGBA bytes.
  // The sun is aimed at `sunFocus` the same way the game aims it at the camera's look point.
  const focus = new THREE.Vector3();
  let lastLod1 = { moving: 1e9, parked: 1e9 };
  function snap(pos: V3, look: V3, w = 320, h = 180, sunFocus: V3 = look) {
    cam.fov = camera.fov; cam.near = camera.near; cam.far = camera.far; cam.aspect = w / h; cam.updateProjectionMatrix();
    cam.position.set(...pos); cam.lookAt(...look); cam.updateMatrixWorld();
    aimSun(focus.set(...sunFocus));
    setLodViewer(cam.position); ParkedCars.latest?.refresh(cam.position, true); traffic.update(0);       // the cars choose their LOD for this pose, not for the game camera
    renderCsm(cam, true);
    syncInvView(cam);
    const rt = target(w, h), px = new Uint8Array(w * h * 4);
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
    syncInvView(camera);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    lastLod1 = { moving: carFleetInfo()?.nearestLod1 ?? 1e9, parked: Math.sqrt(ParkedCars.latest?.fleet.nearestLod1 ?? 1e18) };
    setLodViewer(null); ParkedCars.latest?.refresh(camera.position, true);
    return px;
  }

  // Share of pixels that change between two renders where nothing in the scene moves. Two kinds:
  //  'depth':  the camera moves 4 mm (sun fixed). A clean scene changes only along edges; z-fighting flips surfaces.
  //  'shadow': the camera stays, the sun's aim point moves 4 cm, as it does every frame while the camera follows the
  //            tower. Stable shadows do not change at all; a swimming shadow map shimmers along every shadow edge.
  function flicker({ kind = 'depth', radius = 44, height = 24, look = [0, 2, 0] as V3, arc = Math.PI * 2, pairs = 12, w = 320, h = 180, tol = 40 } = {}) {
    const out = [], m4 = new THREE.Matrix4(), tp = new THREE.Vector3(), ts = new THREE.Vector3();
    // a pose whose camera sits inside a tree crown shows the crown cut by the near plane, which says nothing about the ground: skip it
    const inTree = (p: V3) => {
      let hit = false;
      scene.traverse((o) => {
        if (hit || !o.userData.tree || !(o instanceof THREE.InstancedMesh)) return;   // trees are instanced meshes
        for (let i = 0; i < o.count && !hit; i++) { o.getMatrixAt(i, m4); m4.decompose(tp, new THREE.Quaternion(), ts); if (Math.hypot(tp.x - p[0], tp.z - p[2]) < 2.6 * ts.x && p[1] < tp.y + 6 * ts.y) hit = true; }
      });
      return hit;
    };
    windClock.frozen = performance.now() / 1000;
    for (let i = 0; i < pairs; i++) {
      const a = (i / pairs) * arc, p: V3 = [Math.cos(a) * radius, height, Math.sin(a) * radius];
      if (inTree(p)) continue;
      let A: Uint8Array, B: Uint8Array;
      if (kind === 'shadow') {
        A = snap(p, look, w, h, look);
        B = snap(p, look, w, h, [look[0] + 0.04, look[1] + 0.03, look[2] - 0.02]);
      } else {
        const d = [0.004, 0.002, -0.004];
        A = snap(p, look, w, h, look);
        B = snap([p[0] + d[0], p[1] + d[1], p[2] + d[2]], look, w, h, look);
      }
      let changed = 0;
      for (let j = 0; j < A.length; j += 4) {
        if (Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2])) > tol) changed++;
      }
      out.push(changed / (w * h));
    }
    aimSun(focus.set(0, 0, 0)); windClock.frozen = null;
    return { skipped: pairs - out.length, max: Math.max(...out, 0), mean: out.reduce((s, v) => s + v, 0) / out.length, perPose: out };
  }

  function info() {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      near: camera.near, far: camera.far,
    };
  }

  // placement audit of the built scene (S0004 00): the near ring's trees, furniture, shops ... against the real size of everything else; counts per category
  function placementAudit() {
    const near = scene.getObjectByName('near-ring');
    if (!near) { const p = auditProcedural(); return { procedural: true, middle: {}, counts: p.counts, byCategory: p.byCategory, planByCategory: {}, mismatches: [], sample: [] }; }
    const a = auditScene(near);
    const mid = scene.getObjectByName('middle-far-ring'), middle = mid ? auditMiddle(mid) : {};
    // the geometry sweep (S0006 03): the plan's kerbs, road overlaps, footprints over the drawn ground, and the built scene's layers, base heights and landmark ground faces
    const plan = near.userData.plan as Plan, layers: Record<string, { y: number; bias: number }> = {};
    for (const k of Object.keys(LAYER) as (keyof typeof LAYER)[]) if (k in BIAS) layers[k] = { y: LAYER[k], bias: BIAS[k as keyof typeof BIAS] };
    const geo = geometryAudit(plan, plan.site.landmarks.map((l) => l.r), layers), ground = auditGround(scene, near), all = [...geo, ...ground.findings];
    return { middle, counts: a.counts, byCategory: a.byCategory, planByCategory: a.planFindings, mismatches: a.mismatches, sample: a.findings.slice(0, 8), geometry: countGeo(all), geometrySample: all.slice(0, 12), heights: ground.heights, layers: ground.layers, streets: auditStreets(near) };
  }

  // footprint of every landmark model of the scene (convex hull of its first LOD in the frame of the scene, x east, z south), to freeze them as data in js/core/landmark-sites.ts
  function landmarkHulls() {
    const root = scene.getObjectByName('kosice-landmarks'), out: Record<string, number[]> = {}; if (!root) return out;
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const g of root.children) {
      const pts = new Map<string, [number, number]>();
      const lod = g.children[0] instanceof THREE.LOD ? (g.children[0] as THREE.LOD).levels[0]?.object : g;
      lod?.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const a = m.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pts.set(`${Math.round(v.x * 4)},${Math.round(v.z * 4)}`, [v.x, v.z]); }
      });
      const P = [...pts.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]), cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const p of list) { while (h.length >= 2 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
      const hull = [...half(P), ...half([...P].reverse())];
      out[g.name] = hull.flatMap((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
    }
    return out;
  }
  const trafficStats = () => ({ ...traffic.stats, cars: traffic.count });   // cars that stand at a red light, the smallest centre distance between two cars on one route and direction
  // the signals of the scene (S0006 01): every light with the state of its arms now, the vehicles standing in front of each red arm, walkers waiting, trams
  const signalInfo = () => {
    const h = scene.getObjectByName('near-ring')?.userData.streetLights as { lights: { x: number; z: number; offset: number; arms: { x: number; z: number; tx: number; tz: number; stop: number; group: 0 | 1; bare?: boolean; tram?: boolean }[] }[]; time(): number } | undefined;
    if (!h) return { lights: [], walkersWaiting: 0, trams: 0 };
    const t = h.time(), cars = traffic.spots(), off = scene.getObjectByName('near-ring')?.position;
    const lights = h.lights.map((l) => ({
      x: l.x + (off?.x ?? 0), z: l.z + (off?.z ?? 0), arms: l.arms.map((a) => {
        const st = lightState(l as never, a.group, t);
        const queue = cars.filter((c) => { const rx = c.x - (off?.x ?? 0) - l.x, rz = c.z - (off?.z ?? 0) - l.z, along = rx * a.tx + rz * a.tz - a.stop, side = rx * -a.tz + rz * a.tx; return a.tx * c.hx + a.tz * c.hz < -0.85 && Math.abs(side) < 4.5 && along > -1 && along < 40 && c.v < 0.5; }).length;
        return { state: st, queue, tram: !!a.tram, bare: !!a.bare, group: a.group, stop: a.stop, sx: l.x + (off?.x ?? 0) + a.tx * a.stop, sz: l.z + (off?.z ?? 0) + a.tz * a.stop, tx: a.tx, tz: a.tz };
      }),
    }));
    return { lights, walkersWaiting: People.waiting, trams: Trams.line?.trams ?? 0, time: t };
  };
  const houseSpots = () => scene.getObjectByName('near-ring')?.userData.houseSpots ?? {};   // nearest old-town / panel / in-between house (S0004 02 screenshot poses)
  // instanced house modules of the near ring: meshes (draw calls, without the shadow pass), instances and triangles per module type
  function houseStats() {
    const near = scene.getObjectByName('near-ring'), per: Record<string, { n: number; tris: number }> = {}; let meshes = 0, tris = 0;
    near?.traverse((o) => {
      const im = o as THREE.InstancedMesh; if (!im.isInstancedMesh || !im.name.includes(':')) return;
      const t = (im.geometry.index ? im.geometry.index.count : im.geometry.attributes.position.count) / 3 * im.count, k = im.name.split(':')[0];
      meshes++; tris += t; (per[k] ??= { n: im.count, tris: 0 }).tris += t;
    });
    return { meshes, tris, per };
  }
  // hide the house module meshes whose name matches `re` (for example 'far:glass'); an empty pattern shows all again
  const hideModules = (re: string) => { const r = re ? new RegExp(re) : null; scene.getObjectByName('near-ring')?.traverse((o) => { if (o.name.includes(':') && (o as THREE.InstancedMesh).isInstancedMesh) o.visible = !(r && r.test(o.name)); }); };
  // S0004 03: where the street detail stands (traffic lights, crossings, bikes, plates, trams) for the screenshot poses, and the hour of the day
  const detailSpots = () => { const n = scene.getObjectByName('near-ring'); const d = n?.userData.plan?.detail; return d ? { lights: d.lights.map((l: { x: number; z: number; arms: unknown[] }) => ({ x: l.x, z: l.z, n: l.arms.length })), zebras: d.zebras.slice(0, 40), signs: n?.userData.plan.items.sign.slice(0, 4), racks: n?.userData.plan.items.rack.slice(0, 4), counts: n?.userData.detailCounts } : null; };
  const setHour = (hour: number) => { for (let i = 0; i < 60; i++) updateWorld(0.5, PHASES[0], { x: 0, z: 0 }, focus, 0, { hour, grade: null }); };
  const farCity = () => { const m = scene.getObjectByName('middle-far-ring'); const c = m?.userData.city; return c ? { ...c, objects: m.children.map((o) => `${o.name}:${((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.attributes?.position?.count ?? 0}`) } : null; };   // S0005 05: counts of the real far city
  // S0005 09: the stops of the scene: kind, place, how many people wait / walk, the buses standing at stops, and the bus routes with stops (browser checks)
function stopInfo() {
  const sc = StopLife.scene;
  return { stops: (sc?.sites ?? []).map((s) => ({ kind: s.kind, id: s.id, x: s.x, z: s.z, rot: s.rot, waiting: s.people.filter((p) => p.mode === 'idle').length, moving: s.people.filter((p) => p.mode !== 'idle').length, sitting: s.people.filter((p) => p.mode === 'idle' && p.pose === 'sit').length })),
    dwelling: traffic.dwelling(), tramStopped: Trams.line?.stopped() ?? [], served: new Set((roadTraffic()?.lines ?? []).filter((l) => l.kind === 'bus').flatMap((l) => l.halts.flatMap((h) => [h.stop, ...(h.also ?? [])])).filter((k) => k >= 0)).size, busLines: (roadTraffic()?.lines ?? []).filter((l) => l.kind === 'bus').length };
}
// S0006 02: the construction site: outline, gate, props, what each builder does, and a soak run that counts everybody else seen inside the outline.
  // `siteSoak(seconds)` steps the people and the builders by 1/30 s (the traffic is not needed) and returns the tally; the ticket's 2 min run is siteSoak(120).
  const siteInfo = () => { const s = SiteLife.scene; return { outline: s?.site.userData.outline ?? null, gate: s?.site.userData.gate ?? null, props: Object.fromEntries(Object.entries(s?.site.userData.props ?? {}).map(([k, v]) => [k, (v as unknown[]).length])), jobs: s?.jobs() ?? [], skipped: s?.skipped ?? [], stats: { ...People.siteStats }, walkers: People.walkers.length, folk: People.folk.length, cyclists: People.cyclists.length }; };
  const siteSoak = (seconds = 120) => { People.setSite(People.site); for (let t = 0; t < seconds; t += 1 / 30) { People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false); SiteLife.update(1 / 30, t % 20 < 10, [3, 3]); } return siteInfo(); };
// S0006 21: everybody on foot or on a bike for `seconds` of simulated time (steps of 1/30 s): the number of frames in which somebody jumped more than `jump` metres (a teleport), the
  // number of samples (once per second, every agent within 90 m of the tower) where the feet are more than 5 cm under the surface (the ground layers, lawn relief and the landmark models,
  // found by a ray from 1.6 m above the feet), and who and where. Needs the near ring (loadPlot) and People.setRoutes to have run.
  const walkSoak = (seconds = 120, jump = 2, life = -1, plant = 0) => {      // plant: metres to pull every agent into the ground when measuring (shows that the counters fire)
    if (life >= 0) People.setDistrictLife(life);       // finished plots of the district (0-5): more people
    const near = scene.getObjectByName('near-ring'), lm = scene.getObjectByName('kosice-landmarks'), ground: THREE.Object3D[] = [];
    const take = (root: THREE.Object3D | undefined | null): void => root?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh && m.visible) ground.push(m); });
    take(near); if (lm) for (const g of lm.children) take(g.children[0] instanceof THREE.LOD ? (g.children[0] as THREE.LOD).levels[0]?.object : g);
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
    const agents = (): { id: string; o: THREE.Object3D }[] => [
      ...People.walkers.map((w, i) => ({ id: `walker${i}`, o: w.p as THREE.Object3D })), ...People.walkers.flatMap((w, i) => (w.dog?.visible ? [{ id: `dog${i}`, o: w.dog as THREE.Object3D }] : [])),
      ...People.cyclists.map((c, i) => ({ id: `cyclist${i}`, o: c.g as THREE.Object3D })), ...People.folk.map((f, i) => ({ id: `folk${i}`, o: f.p as THREE.Object3D })),      // folk: sitting and standing people
    ];
    const plan = near?.userData.plan as Plan | undefined, hulls = plan ? [...plan.site.landmarks.map((o) => ({ ...o, what: 'landmark' })), ...plan.site.buildings.map((o) => ({ r: o.r, box: o.box, what: 'house' }))] : [];
    const last = new Map<string, THREE.Vector3>(), out = { seconds, frames: 0, jumpFrames: 0, jumps: [] as { id: string; at: number[]; d: number }[], samples: 0, below: 0, inside: 0, insideAt: [] as { id: string; x: number; z: number; what: string }[], belowAt: [] as { id: string; x: number; z: number; feet: number; ground: number; what: string }[], agents: agents().length, onBike: 0, folkOnBike: 0, onBikeAt: [] as { id: string; x: number; z: number }[] };
    const lanes = plan?.bikeLanes ?? [], ox = near?.position.x ?? 0, oz = near?.position.z ?? 0;       // S0006 40: walkers and their dogs never stand on a bike lane
    People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false);
    for (let f = 0, n = Math.round(seconds * 30); f < n; f++) {
      People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false); out.frames++;
      let jumped = false;
      for (const { id, o } of agents()) {
        const p = o.position, q = last.get(id);
        if (q && Math.hypot(p.x - q.x, p.z - q.z) > jump) { jumped = true; if (out.jumps.length < 12) out.jumps.push({ id, at: [Math.round(q.x * 10) / 10, Math.round(q.z * 10) / 10, Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10], d: Math.hypot(p.x - q.x, p.z - q.z) }); }
        last.set(id, (q ?? new THREE.Vector3()).copy(p));
        if (id.startsWith('folk') && f % 30 === 0 && onBikeLane(lanes, p.x - ox, p.z - oz, 0.3) >= 0) out.folkOnBike++;
        if (!id.startsWith('cyclist') && !id.startsWith('folk') && onBikeLane(lanes, p.x - ox, p.z - oz, 0.3) >= 0) { out.onBike++; if (out.onBikeAt.length < 12) out.onBikeAt.push({ id, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }); }
        for (const h of hulls) if (p.x > h.box[0] && p.x < h.box[2] && p.z > h.box[1] && p.z < h.box[3] && pointInRing(h.r, p.x, p.z)) { out.inside++; if (out.insideAt.length < 12) out.insideAt.push({ id, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, what: h.what }); break; }      // inside a wall: out of sight
        if (f % 30 === 0 && !id.startsWith("folk") && Math.hypot(p.x, p.z) < 90 && o.scale.x > 0.5) {      // sitting people have their origin at the hip: not measured
          from.set(p.x, p.y + 1.6, p.z); ray.set(from, down); ray.far = 4;
          const hit = ray.intersectObjects(ground, false).find((h) => h.face && h.face.normal.y > 0.3), g = hit ? hit.point.y : 0;
          out.samples++;
          if (g - (p.y - plant) > 0.05) { out.below++; if (out.belowAt.length < 12) out.belowAt.push({ id, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, feet: Math.round(p.y * 100) / 100, ground: Math.round(g * 100) / 100, what: hit ? `${hit.object.name || '-'}<${hit.object.parent?.name || '-'}#${hit.object.parent?.children.indexOf(hit.object)}` : '' }); }
        }
      }
      if (jumped) out.jumpFrames++;
    }
    return out;
  };
  // S0006 24: the traffic of the scene for `seconds` of simulated time (steps of 1/30 s) with the real camera posed at (pos, look), the trams running. Counts per frame: a vehicle that jumped more than
  // `jump` m, one that turned round (heading dot < 0 in one frame) in view or out, one inside a house or landmark hull, one near a tram body (centre distance < 1.3 + its half width + 0.2), one standing
  // > 20 s in view, one that appeared or went away in view, and the roads of the carriageway in view without a vehicle on them (`emptyRoutes`: sampled every 5 s).
  const trafficSoak = (seconds = 120, pos: V3 | null = null, look: V3 | null = null, jump = 1.2, count = 0) => {
    if (count) traffic.setCount(count);
    const near = scene.getObjectByName('near-ring'), lm = scene.getObjectByName('kosice-landmarks'), plan = near?.userData.plan as Plan | undefined, off = near?.position;
    const hulls = plan ? [...plan.site.landmarks.map((o) => ({ ...o, what: 'landmark' })), ...plan.site.buildings.map((o) => ({ r: o.r, box: o.box, what: 'house' }))] : [];
    void lm;
    const saveP = camera.position.clone(), saveQ = camera.quaternion.clone();
    if (pos && look) { camera.position.set(...pos); camera.lookAt(...look); }
    camera.updateMatrixWorld(); const fr = new THREE.Frustum(), vp = new THREE.Matrix4(), sp = new THREE.Sphere();
    const seen = (x: number, z: number): boolean => { if (Math.hypot(x - camera.position.x, z - camera.position.z) > 320 + 2) return false; vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(vp); sp.center.set(x, 1, z); sp.radius = 2; return fr.intersectsSphere(sp); };
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const out = { seconds, frames: 0, jumps: 0, uturnsSeen: 0, uturnsHidden: 0, inHull: 0, nearTram: 0, tramHits: 0, standingSeen: 0, appearSeen: 0, goneSeen: 0, peak: 0, sum: 0, emptySeen: 0,
      samples: [] as { what: string; id: number; x: number; z: number; r: number; s: number; bus: boolean; t: number; extra?: number }[], buses: new Set<number>() as unknown as number[] };
    const note = (what: string, c: { id: number; x: number; z: number; r: number; s: number; bus: boolean }, t: number, extra?: number) => { if (out.samples.filter((q) => q.what === what).length < 6) out.samples.push({ what, id: c.id, x: r1(c.x), z: r1(c.z), r: c.r, s: r1(c.s), bus: c.bus, t: r1(t), extra }); };
    let last = new Map<number, { x: number; z: number; hx: number; hz: number; vis: boolean }>(); const flagged = new Set<string>(), buses = new Set<number>(), jumpAt: Record<string, number> = {};
    traffic.update(0);
    for (const c of traffic.spots()) last.set(c.id, { x: c.x, z: c.z, hx: c.hx, hz: c.hz, vis: seen(c.x, c.z) });       // the first frame is the baseline: nothing 'appears' in it
    for (let f = 0, n = Math.round(seconds * 30); f < n; f++) {
      Trams.update(1 / 30); traffic.update(1 / 30); out.frames++;
      const cars = traffic.spots(), tram = Trams.line?.bodies() ?? [], now = new Map<number, { x: number; z: number; hx: number; hz: number; vis: boolean }>(), t = f / 30;
      out.peak = Math.max(out.peak, cars.length); out.sum += cars.length;
      for (const c of cars) {
        const vis = seen(c.x, c.z); now.set(c.id, { x: c.x, z: c.z, hx: c.hx, hz: c.hz, vis }); if (c.bus) buses.add(c.id);
        const q = last.get(c.id);
        if (q) {
          const d = Math.hypot(c.x - q.x, c.z - q.z);
          if (d > jump) { if (q.vis || vis) { out.jumps++; note('jump', c, t, d); const k = `${c.bus ? 'bus' : 'car'} r${c.r} s${Math.round(Math.abs(c.s))}/${Math.round(c.len)}`; jumpAt[k] = (jumpAt[k] || 0) + 1; } }
          else if (c.hx * q.hx + c.hz * q.hz < 0.2) { if (vis) { out.uturnsSeen++; note('uturn', c, t); } else out.uturnsHidden++; }
        } else if (vis) { out.appearSeen++; note('appear', c, t); }
        const lx = c.x - (off?.x ?? 0), lz = c.z - (off?.z ?? 0);
        for (const h of hulls) if (lx > h.box[0] && lx < h.box[2] && lz > h.box[1] && lz < h.box[3] && pointInRing(h.r, lx, lz)) { out.inHull++; const key = `h${c.id}`; if (!flagged.has(key)) { flagged.add(key); note('hull-' + h.what, c, t); } break; }
        if (vis && c.stuck > 20) { const key = `s${c.id}`; if (!flagged.has(key)) { flagged.add(key); out.standingSeen++; note('standing', c, t, c.stuck); } }
        for (const b of tram) { if (b.zone) continue; const dd = Math.hypot(lx - b.x, lz - b.z); if (dd < b.r + (c.bus ? 1.3 : 1.0) + 0.2) { out.nearTram++; const key = `t${c.id}`; if (!flagged.has(key)) { flagged.add(key); out.tramHits++; note('tram', c, t, dd); } break; } }
      }
      for (const [id, q] of last) if (!now.has(id) && q.vis) { out.goneSeen++; const k = `g${id}`; void k; note('gone', { id, x: q.x, z: q.z, r: -1, s: 0, bus: false }, t); }
      last = now;
    }
    camera.position.copy(saveP); camera.quaternion.copy(saveQ); camera.updateMatrixWorld();
    return { ...out, mean: r1(out.sum / out.frames), buses: buses.size, emptySeen: undefined, jumpAt, stuck: traffic.spots().filter((c) => c.stuck > 15).map((c) => ({ id: c.id, x: r1(c.x), z: r1(c.z), r: c.r, s: r1(c.s), by: c.by, bus: c.bus, st: r1(c.stuck) })) };
  };

  // S0006 34: the soak of the vehicle agents. `seconds` of simulated time in steps of 1/30 s with the camera posed at (pos, look) and the trams running; EVERY vehicle counts, seen or not. Counts:
  //  uturns: heading turned by more than 150 degrees within 3 s while moving (a respawn of the same index is not a turn: its age starts again);
  //  redRuns: a vehicle front (a tram's nose) crossed the stop line of a signal arm that showed red;
  //  overlaps: pairs of vehicle boxes (or a tram section and a vehicle) that intersect, each pair once per meeting;
  //  jams: vehicles that stood for more than JAM_S (120 s, four signal cycles) for any reason, not at a halt with the doors open or in a bay of a car park;
  //  stalls (S0007 06): vehicles that stood for more than STALL_S (20 s) not at a red light, a zebra, a halt or in a bay, nor behind / giving way to one that moves or stands for one of those.
  //  S0006 36, walkers and cars together (`life` finished plots set the crowd, People steps too): walkerOff: frames a walker or dog stood on asphalt (deeper than 0.3 m) outside every zebra;
  //  conflicts: meetings of a car box with a walker on the carriageway closer than 1.5 m, the car's lane or move running across the walker's zebra (S0007 06: not one that passes beside it); crossed: walkers that went from one kerb to the other; waited: frames a walker stood at a kerb waiting;
  //  walkerClose (S0013 02): meetings of two walkers of a zebra closer than a body width at the kerb or on the carriageway.
  const trafficAudit = (seconds = 300, pos: V3 | null = null, look: V3 | null = null, count = 0, seed = 20260524, life = 5) => {
    People.setDistrictLife(life); if (count) traffic.setCount(count);
    traffic.resetSim(seed); Trams.reset(); People.reseedCross(seed);       // S0006 46: the run starts from the seeded state of a fresh plot, whatever frames ran before it
    const saveP = camera.position.clone(), saveQ = camera.quaternion.clone();
    if (pos && look) { camera.position.set(...pos); camera.lookAt(...look); }
    camera.updateMatrixWorld();
    const near = scene.getObjectByName('near-ring'), off = near?.position, ox = off?.x ?? 0, oz = off?.z ?? 0;
    const sig = near?.userData.streetLights as { lights: { x: number; z: number; offset: number; arms: { x: number; z: number; tx: number; tz: number; stop: number; group: 0 | 1; tram?: boolean }[] }[]; time(): number } | undefined;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), _fs = new THREE.Vector3(), near150 = new Set<number>(), inView = new Set<number>();
    let tramView = 0;
    const tramTrackInView = (Trams.line?.activeRails ?? []).some((p) => {
      for (let i = 0; i < p.length - 2; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 4));
        for (let k = 0; k <= steps; k++) {
          const u = k / steps, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
          if (Math.hypot(x, z) <= 210 && frustum.containsPoint(_fs.set(x + ox, 2, z + oz))) return true;
        }
      }
      return false;
    });
    // the carriageways near the tower with a lane of the road simulation that the road plan joins up at both ends (a junction or the plot edge: not a dead end), and those of them
    // with a lane a car can drive (S0007 06)
    const lanesNear = (roadTraffic()?.net.segs ?? []).filter((q) => !q.move && !q.bay && !q.hub && q.only !== 2 && (q.from >= 0 || q.src) && (q.to >= 0 || q.sink) && q.p.some((v, k) => k % 2 === 0 && Math.hypot(v, q.p[k + 1]) < 150));
    const streetsNear = new Set(lanesNear.map((q) => q.cw)), liveNear = new Set(lanesNear.filter((q) => q.live).map((q) => q.cw)).size;
    const plan = near?.userData.plan as Plan | undefined, asph = plan ? asphaltTester(plan.osm.roads, plan.fills, plan.tramBeds) : null, zebras = plan?.crossings ?? [];
    const out = { seconds, frames: 0, uturns: 0, redRuns: 0, overlaps: 0, jams: 0, stalls: 0, peak: 0, sum: 0, buses: 0, trams: 0, tramUturns: 0, tramRedRuns: 0, jumps: 0, walkerOff: 0, conflicts: 0, walkerClose: 0, redStarts: 0, starts: 0, crossers: 0, crossed: 0, waited: 0, onZebraFrames: 0, samples: [] as { what: string; id: number; x: number; z: number; t: number; extra?: number }[] };
    const note = (what: string, id: number, x: number, z: number, t: number, extra?: number, more?: Record<string, unknown>) => { if (out.samples.filter((q) => q.what === what).length < 5) out.samples.push({ what, id, x: r1(x), z: r1(z), t: r1(t), extra, ...more }); };
    type Hist = { age: number; hx: number; hz: number; t: number; v: number }[];
    const hist = new Map<number, { age: number; h: Hist; fx: number; fz: number; still: number; flagged: boolean; jam: boolean; x: number; z: number; idle: number; stall: boolean }>();
    const thist: Hist[] = [], tprev: { fx: number; fz: number }[] = [], overlapNow = new Set<string>(), uFlag = new Set<number>(), buses = new Set<number>();
    const arms = sig ? sig.lights.flatMap((l) => l.arms.filter((a) => !a.tram).map((a) => ({ l, a }))) : [];
    const crossed = (f0x: number, f0z: number, f1x: number, f1z: number, hx: number, hz: number, t: number): boolean => {
      for (const { l, a } of arms) {
        if (a.tx * hx + a.tz * hz > -0.85) continue;
        const ax = f0x - ox - l.x, az = f0z - oz - l.z, bx = f1x - ox - l.x, bz = f1z - oz - l.z;
        const along0 = ax * a.tx + az * a.tz - a.stop, along1 = bx * a.tx + bz * a.tz - a.stop, side = bx * -a.tz + bz * a.tx;
        if (along0 > 0 && along1 <= 0 && Math.abs(side) < 4.5 && lightState(l as never, a.group, sig!.time()) === 2) return true;
      }
      return false;
    };
    traffic.update(0); People.update(0, { x: 0, z: 0, speed: 0 }, false);
    // S0007 06: a car that meets a walker drives across the walker's zebra: the line of its lane or move crosses the walking line of the zebra (a car that passes the mouth of a side street
    // on the main road, beside the zebra, does not cross it)
    const segCross = (p: number[], ax: number, az: number, bx: number, bz: number): boolean => { for (let i = 0; i + 3 < p.length; i += 2) { const cx = p[i], cz = p[i + 1], dx = p[i + 2], dz = p[i + 3], d1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), d2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax), d3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), d4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx); if (d1 * d2 <= 0 && d3 * d4 <= 0) return true; } return false; };
    const crossesZebra = (seg: number, c: (typeof zebras)[number]): boolean => { const S = roadTraffic()?.net.segs[seg]; if (!S) return true; const a = crossPoint(c, 0), b = crossPoint(c, c.lead0 + 2 * c.half + c.lead1); return segCross(S.p, a[0], a[1], b[0], b[1]); };
    let meet = new Set<string>(); const nearBox = (r: Rect, x: number, z: number): number => { const dx = x - r.x, dz = z - r.z, a = Math.abs(dx * r.ux + dz * r.uz) - r.a, b = Math.abs(-dx * r.uz + dz * r.ux) - r.b; return Math.hypot(Math.max(a, 0), Math.max(b, 0)); };
    out.crossers = People.walkers.filter((w) => w.cw).length;
    // S0013 01: walkers that leave the kerb while a walk lamp of their crossing shows red: the lamps as drawn (the pedestrian heads of the plot whose zebra lies on the crossing, litLamp
    // at the clock of the heads), checked in the road step the walker steps out, whatever rule the walker obeyed
    const lamps = near?.userData.streetLights as { lights: Light[]; heads: Head[]; time(): number } | undefined, pedsAt = new Map<Crossing, { l: Light; a: Light['arms'][number] }[]>();
    const pedsOf = (c: Crossing) => { let v = pedsAt.get(c); if (!v) { v = (lamps?.heads ?? []).filter((h) => { const a = lamps!.lights[h.light].arms[h.arm]; return h.kind === 'ped' && a.zx !== undefined && a.zz !== undefined && onZebra(c, a.zx, a.zz, 0.3); }).map((h) => ({ l: lamps!.lights[h.light], a: lamps!.lights[h.light].arms[h.arm] })); pedsAt.set(c, v); } return v; };
    People.onKerbLeft = (w) => { out.starts++; const t = lamps?.time() ?? 0; if (pedsOf(w.c).some(({ l, a }) => litLamp('ped', l, a, t) !== 1 || walkFlash(l, a, t))) { out.redStarts++; note('walker-start-at-red', 0, w.c.x, w.c.z, t); } };
    for (let f = 0, n = Math.round(seconds * 30); f < n; f++) {
      Trams.update(1 / 30); traffic.update(1 / 30); People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false); out.frames++;
      const t = f / 30, cars = traffic.spots(), boxes = traffic.boxes(), seen = new Set<number>();
      (window as unknown as { __auditTrace?: (t: number) => void }).__auditTrace?.(t);       // a hook for scratch diagnostics
      const meetNow = new Set<string>();
      for (const w of People.walkers) {
        const pts = [w.p.position, ...(w.dog?.visible ? [w.dog.position] : [])];
        for (const p of pts) {
          const x = p.x - ox, z = p.z - oz, onZ = zebras.some((c) => onZebra(c, x, z, 0.3));
          if (asph && f % 3 === 0 && !onZ && asph(x, z, 0.3)) { out.walkerOff++; note('walker-off-crossing', 0, x, z, t, undefined, { who: w.cw ? 'cross' : w.kind, rt: w.rt, road: plan ? plan.osm.roads.findIndex((q) => (q.k === 'main' || q.k === 'street' || q.k === 'lane') && pointLineD(x, z, q.p) < q.w / 2 - 0.3) : -1 }); }
          if (onZ && asph && asph(x, z, w.cw ? 0.1 : 0.6)) {
            out.onZebraFrames++;
            for (const [id, bs] of boxes) for (const r of bs) if (nearBox(r, p.x, p.z) < 1.5 && (w.cw ? walkerOn(w.cw) && crossesZebra(cars.find((q) => q.id === id)?.r ?? -1, w.cw.c) : false)) { const k = `${w.rt}-${id}`; meetNow.add(k); if (!meet.has(k)) { out.conflicts++; { const cq = cars.find((q) => q.id === id); note('car-walker-conflict', id, x, z, t, w.rt, { d: r1(nearBox(r, p.x, p.z)), v: r1(cq?.v ?? 0), h: [r1(cq?.hx ?? 0), r1(cq?.hz ?? 0)], st: cq?.st, cw: w.cw ? { state: w.cw.state, s: r1(w.cw.s), d: w.cw.d, z: [r1(w.cw.c.x), r1(w.cw.c.z)], sig: !!People.zebras.find((zq) => zq.c === w.cw!.c)?.sig, t: [r1(w.cw.c.tx), r1(w.cw.c.tz)], rel: (() => { const cc = { fx: (cq?.x ?? 0) + (cq?.hx ?? 0) * (cq?.fwd ?? 0), fz: (cq?.z ?? 0) + (cq?.hz ?? 0) * (cq?.fwd ?? 0), mx: r.x, mz: r.z, hx: cq?.hx ?? 0, hz: cq?.hz ?? 0, v: cq?.v ?? 0 }; return { ...carVsZebraD(w.cw!.c, cc), f: [r1(cc.fx), r1(cc.fz)], m: [r1(cc.mx), r1(cc.mz)] }; })() } : null, dog: p !== w.p.position }); } } }
          }
        }
        if (w.cw) { if (w.cw.state === 'wait') out.waited++; const m = w.cw as { crossedMark?: number }; if (m.crossedMark !== undefined && w.cw.crossed > m.crossedMark) out.crossed += w.cw.crossed - m.crossedMark; m.crossedMark = w.cw.crossed; }
      }
      // S0013 02: two walkers of a zebra closer than a body width at the kerb or on the carriageway (as drawn; once per meeting)
      const atKerb = People.walkers.filter((w) => w.cw && w.p.visible && (w.cw.state === 'wait' || walkerOn(w.cw) || walkerWants(w.cw)));
      for (let i = 0; i < atKerb.length; i++) for (let j = i + 1; j < atKerb.length; j++) {
        const a = atKerb[i], b = atKerb[j]; if (a.cw!.c !== b.cw!.c || Math.hypot(a.p.position.x - b.p.position.x, a.p.position.z - b.p.position.z) >= BODY_W - 1e-3) continue;
        const k = `w${a.rt}-${b.rt}`; meetNow.add(k); if (!meet.has(k)) { out.walkerClose++; note('walkers-too-close', 0, a.p.position.x - ox, a.p.position.z - oz, t, b.rt, { d: r1(Math.hypot(a.p.position.x - b.p.position.x, a.p.position.z - b.p.position.z)) }); }
      }
      meet = meetNow;
      if (f % 6 === 0) for (const c of cars) { const x = c.x - ox, z = c.z - oz; if (Math.hypot(x, z) < 150) near150.add(c.id); _fs.set(c.x, 1, c.z); if (frustum.containsPoint(_fs)) inView.add(c.id); }
      out.peak = Math.max(out.peak, cars.length); out.sum += cars.length;
      const byId = new Map(cars.map((c) => [c.id, c]));
      const excused = (id: number, depth = 0): boolean => {       // (a tram is not in the list: one that waits for a tram is excused)
        const o = byId.get(id); if (!o || o.v > 0.1) return true;
        if (o.st === 'red' || o.st === 'zebra' || o.parked || (o.st === 'stop' && o.dwell)) return true;
        return (o.st === 'follow' || o.st === 'room' || o.st === 'yield' || o.st === 'obstacle') && o.hb >= 0 && depth < 40 && excused(o.hb, depth + 1);
      };
      for (const c of cars) {
        seen.add(c.id); if (c.bus) buses.add(c.id);
        const fx = c.x + c.hx * c.fwd, fz = c.z + c.hz * c.fwd;
        let h = hist.get(c.id);
        if (!h || c.age < h.age - 1e-6) { h = { age: c.age, h: [], fx, fz, still: 0, flagged: false, jam: false, x: c.x, z: c.z, idle: 0, stall: false }; hist.set(c.id, h); }
        h.age = c.age;
        if (Math.hypot(c.x - h.x, c.z - h.z) > 3) { out.jumps++; note('jump', c.id, c.x, c.z, t, Math.hypot(c.x - h.x, c.z - h.z)); }
        h.x = c.x; h.z = c.z;
        if (c.v > 0.5) {
          h.h.push({ age: c.age, hx: c.hx, hz: c.hz, t, v: c.v }); while (h.h.length && t - h.h[0].t > 3) h.h.shift();
          if (h.h.some((q) => q.hx * c.hx + q.hz * c.hz < -0.866) && !uFlag.has(c.id * 1e6 + Math.floor(t / 3))) { uFlag.add(c.id * 1e6 + Math.floor(t / 3)); out.uturns++; note('uturn', c.id, c.x, c.z, t); }
        } else h.h.length = 0;
        if (c.v < 0.1 && !c.dwell && !c.parked) { h.still += 1 / 30; if (h.still > JAM_S && !h.jam) { h.jam = true; out.jams++; note('jam', c.id, c.x, c.z, t, h.still, { seg: c.r, s: r1(c.s), len: r1(c.len), bus: c.bus, st: c.st, by: c.hb }); } } else { h.still = 0; h.jam = false; }
        if (c.v < 0.1 && !excused(c.id)) { h.idle += 1 / 30; if (h.idle > STALL_S && !h.stall) { h.stall = true; out.stalls++; note('stall', c.id, c.x, c.z, t, h.idle, { seg: c.r, s: r1(c.s), len: r1(c.len), bus: c.bus, st: c.st, by: c.hb }); } } else { h.idle = 0; h.stall = false; }
        const onArrow = (): boolean => { const R = roadTraffic(), q = R?.cars.find((o) => o.id === c.id); return !!R && !!q && q.res >= 0 && R.arrowOn(q.res, sig!.time()); };       // (S0007 08: on its green turn arrow)
        if (sig && c.v > 0.3 && crossed(h.fx, h.fz, fx, fz, c.hx, c.hz, t) && !onArrow()) { out.redRuns++; note('red', c.id, c.x, c.z, t, c.v); }
        h.fx = fx; h.fz = fz;
      }
      for (const id of [...hist.keys()]) if (!seen.has(id)) hist.delete(id);
      // overlaps: every pair of boxes, plus the tram sections against the vehicles
      const ids = [...boxes.keys()], now = new Set<string>(), tr = Trams.line?.rects().map((q) => ({ ...q, x: q.x + ox, z: q.z + oz })) ?? [];
      for (let i = 0; i < ids.length; i++) {
        const A = boxes.get(ids[i]) as Rect[];
        for (let j = i + 1; j < ids.length; j++) {
          const B = boxes.get(ids[j]) as Rect[]; let hit = false;
          for (const a of A) { for (const b of B) if (rectsOverlap(a, b, 0.05)) { hit = true; break; } if (hit) break; }
          if (hit) { const k = `${ids[i]}-${ids[j]}`; now.add(k); if (!overlapNow.has(k)) { out.overlaps++; note('overlap', ids[i], A[0].x, A[0].z, t, ids[j]); } }
        }
        let hit = false; for (const a of A) { for (const b of tr) if (rectsOverlap(a, b, 0.05)) { hit = true; break; } if (hit) break; }
        if (hit) { const k = `${ids[i]}-T`; now.add(k); if (!overlapNow.has(k)) { out.overlaps++; note('tram-overlap', ids[i], A[0].x, A[0].z, t); } }
      }
      overlapNow.clear(); for (const k of now) overlapNow.add(k);
      // trams: turned round, ran a red light
      const tw = Trams.line?.where() ?? []; out.trams = Math.max(out.trams, tw.length);
      if (f % 6 === 0) tw.forEach((q) => { _fs.set(q.x + ox, 2, q.z + oz); if (frustum.containsPoint(_fs)) tramView++; });
      tw.forEach((q, i) => {
        const k = q.id ?? i, nx = q.x + ox + q.hx * 9.4, nz = q.z + oz + q.hz * 9.4, hs = (thist[k] ??= []), pv = tprev[k];       // (S0007 04: by the tram's run, trams come and go)
        if (q.moving) { hs.push({ age: 0, hx: q.hx, hz: q.hz, t, v: 1 }); while (hs.length && t - hs[0].t > 3) hs.shift(); if (hs.some((u) => u.hx * q.hx + u.hz * q.hz < -0.866)) { hs.length = 0; out.tramUturns++; out.uturns++; note('tram-uturn', i, q.x, q.z, t); } } else hs.length = 0;
        if (pv && sig && q.moving && Math.hypot(nx - pv.fx, nz - pv.fz) < 6 && crossed(pv.fx, pv.fz, nx, nz, q.hx, q.hz, t)) { out.tramRedRuns++; out.redRuns++; note('tram-red', i, q.x, q.z, t); }
        tprev[k] = { fx: nx, fz: nz };
      });
    }
    People.onKerbLeft = null;
    camera.position.copy(saveP); camera.quaternion.copy(saveQ); camera.updateMatrixWorld();
    return { ...out, liveShare: streetsNear.size ? r1(liveNear / streetsNear.size) : 1, streetsNear: streetsNear.size, near150: near150.size, inView: inView.size, tramView, tramTrackInView, mean: r1(out.sum / out.frames), buses: buses.size };
  };
const stepOnce = () => { Trams.update(1 / 30); traffic.update(1 / 30); };
// S0007 06: the same seed gives the same traffic at any frame rate. Runs `seconds` of game time from the seeded state in frames of the lengths `frames` (repeated), the walkers
// of the zebras included (count vehicles, life finished plots), and returns every vehicle of the road simulation (id, segment, metres along it to the cm, speed to the cm/s) and the state of every zebra walker.
const trafficRun = (seconds = 60, frames: number[] = [1 / 30], seed = 20260524, count = 90, life = 5) => {
  People.setDistrictLife(life); traffic.setCount(count); traffic.resetSim(seed); Trams.reset(); People.reseedCross(seed); traffic.update(0); People.update(0, { x: 0, z: 0, speed: 0 }, false);
  let t = 0, k = 0;
  while (t < seconds - 1e-9) { const dt = Math.min(frames[k++ % frames.length], seconds - t); t += dt; Trams.update(dt); traffic.update(dt); People.update(dt, { x: 0, z: 0, speed: 0 }, false); }
  const cars = (roadTraffic()?.cars ?? []).filter((c) => c.active).map((c) => `${c.id}:${c.seg}:${c.s.toFixed(2)}:${c.v.toFixed(2)}`);
  const walkers = People.walkers.filter((w) => w.cw).map((w) => `${w.cw!.state}:${w.cw!.d}:${w.cw!.s.toFixed(2)}`);
  return { steps: roadTraffic()?.time ?? 0, cars, walkers };
};
const poseCam = (pos: V3, look: V3) => { camera.position.set(...pos); camera.lookAt(...look); camera.updateMatrixWorld(); };
// S0006 43: stop cyclist i on the spot (v = 0) and return where it stands and where it looks, so a shot can be framed round the bike
const cyclistStop = (i = 0) => { People.setDistrictLife(5); const c = People.cyclists[i]; if (!c) return null; for (const o of People.cyclists) o.v = 0; People.update(1 / 30, { x: 0, z: 0, speed: 0 }, false); return { x: c.g.position.x, y: c.g.position.y, z: c.g.position.z, yaw: c.g.rotation.y, n: People.cyclists.length }; };
window.__debug = { scene, camera, csm: csmInfo, renderCsm, christmas: Christmas.info, christmasOn: xmasOn, christmasClear: Christmas.audit, setSleighAngle, sleighInfo, cyclistStop, poseCam, stepOnce, trafficRun, trafficAudit, trafficSoak, siteInfo, siteSoak, walkSoak, farCity, detailSpots, setHour, snap, flicker, info, loadPlot, placementAudit, landmarkHulls, trafficStats, signalInfo, vehicleSpots: () => traffic.spots(), houseSpots, houseStats, hideModules, busSpots, stopInfo, carInfo: () => ({ lastLod1, fleet: carFleetInfo(), parked: ParkedCars.latest?.spots() ?? [] }) };   // loadPlot(n): build the scene of Kosice plot n (0-4) around the tower
}
