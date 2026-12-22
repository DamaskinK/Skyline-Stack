// The construction site round the tower (S0005 11): the Blender kit assets/levels/kosice/sitekit.glb (scripts/blender/sitekit.py) placed on the plaza
// of the plot. A hoarding ring just outside the paved square (|x|, |z| = 15, inside the 16 m pad no street enters) with the gate toward the nearest street,
// cabins, toilets, machines and materials inside, the tall things (silo, light tower) away from the three gameplay cameras (CAM_OFFSETS) and nothing
// within 6 m of the tower, where the crane hook works. Fence panels are instanced; machines are single meshes (Low takes LOD1).
// Workers are not placed here: `group.userData.spots` lists where they stand and walk (world metres, origin = tower), for the people code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { camOffset } from './config.js';
import { glowMats, GROUND_Y } from './world.js';
import { settings } from './settings.js';
import { drawTogether } from './low-batch.js';
import { SiteLife } from './site-life.js';
import { fitSiteOutline, type SiteOutline } from './core/site-outline.js';
import { boxRing, ringRing } from './core/geometry2d.js';
import type { Plan } from './core/placement.js';

type Kit = Record<string, unknown>;
const F = 15;                                   // half size of the first, fixed square: the fallback when a scene has no plan
const GATE_W = 6;                               // two leaves of 2.95 m on posts at the ends

/** Finds the node `<name>_LOD<n>` of the kit (Low preset: LOD1). */
function part(src: THREE.Object3D, name: string): THREE.Object3D | null {
  const lod = settings.quality === 'low' ? 1 : 0;
  return src.getObjectByName(`${name}_LOD${lod}`) ?? src.getObjectByName(`${name}_LOD0`) ?? null;
}
const rigOf = (o: THREE.Object3D): { at?: number[]; rest?: number[]; pins?: Record<string, number[]> } => {
  try { return JSON.parse((o.userData.rig as string) || '{}'); } catch { return {}; }
};

export function buildConstructionSite(kit: Kit, near: THREE.Object3D | null, camYawDeg = 0): THREE.Group | null {
  const src = kit.sitekit as THREE.Object3D | undefined;
  const g = new THREE.Group(); g.name = 'construction-site';
  if (!src || new URLSearchParams(location.search).get('site') === 'off') return null;      // ?site=off: the bare plaza, as before
  const mats = new Map<THREE.Material, THREE.Material>();
  const own = (m: THREE.Material): THREE.Material => {                 // one clone per kit material: the night glow must not touch the cached GLTF
    let c = mats.get(m);
    if (!c) {
      c = m.clone(); mats.set(m, c);
      const s = c as THREE.MeshStandardMaterial;
      if (s.emissiveMap) { s.emissive.set(0xffffff); s.emissiveIntensity = 0; glowMats.push(s); }
      for (const t of [s.map, s.roughnessMap, s.aoMap]) if (t) { t.anisotropy = 8; t.needsUpdate = true; }   // grazing views of the banners and walls
      if (s.transparent) { s.depthWrite = false; s.side = THREE.DoubleSide; }
    }
    return c;
  };
  const meshesOf = (o: THREE.Object3D): THREE.Mesh[] => { const out: THREE.Mesh[] = []; o.traverse((m) => { if ((m as THREE.Mesh).isMesh) out.push(m as THREE.Mesh); }); return out; };

  // single pieces: a fresh object at its place (own transform), meshes share geometry with the kit
  const put = (name: string, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = g, shadow = true): THREE.Object3D | null => {
    const s = part(src, name); if (!s) return null;
    const o = new THREE.Group(); o.name = name;
    for (const m of meshesOf(s)) {
      const c = new THREE.Mesh(m.geometry, own(m.material as THREE.Material));
      c.castShadow = shadow && !(c.material as THREE.Material).transparent; c.receiveShadow = true; o.add(c);
    }
    o.userData = { ...s.userData }; o.position.set(x, y, z); o.rotation.y = ry; parent.add(o); return o;
  };
  // repeated pieces: one InstancedMesh per kit mesh
  const inst = new Map<string, THREE.Matrix4[]>();
  const LEN: Record<string, number> = { mesh_panel: 3.5 };

  // ── the outline: fitted to the free ground of the plot (js/core/site-outline.ts), the hoarding stands on it ──
  const plan = near?.userData.plan as Plan | undefined;
  const o: SiteOutline = plan ? fitSiteOutline(plan) : { x0: -F, z0: -F, x1: F, z1: F, gate: { nx: 0, nz: 1, s: 0, at: [0, F] }, area: 4 * F * F };
  g.userData.outline = o;
  // obstacles of the near ring inside the outline (buildings, basins, river, landmark footprints such as the Singing Fountain's rim): boxes [x0, z0, x1, z1]
  const obst: number[][] = [], rings: { r: number[]; box: number[] }[] = [];
  // rings, not boxes (S0006 03): the box of an L-shaped landmark (the Magistrat) reaches into the plot's corner and took the hoarding panels away over 10 m of the west side
  for (const k of ['buildings', 'basins', 'river', 'landmarks']) for (const q of ((plan?.site as unknown as Record<string, { box?: number[]; r?: number[] }[]> | undefined)?.[k] || [])) { if (q.r && q.box) rings.push({ r: q.r, box: q.box }); else if (q.box) obst.push(q.box); }
  obst.push([-15.6, -4.6, -12.4, -1.4]);                                   // the crane mast at (-14, -3) and its base
  const MAST_FENCE = [-14.8, -3.8, -13.2, -2.2];                          // the mast itself (1.4 m square): the hoarding leaves a gap only as wide as that, not as wide as its footing
  const blocked = (x0: number, z0: number, x1: number, z1: number, gap = 0.3, fence = false): boolean => (fence ? obst.filter((b) => b[0] !== -15.6).concat([MAST_FENCE]) : obst).some((b) => x1 > b[0] - gap && x0 < b[2] + gap && z1 > b[1] - gap && z0 < b[3] + gap)
    || rings.some((o) => x1 > o.box[0] - gap && x0 < o.box[2] + gap && z1 > o.box[1] - gap && z0 < o.box[3] + gap && ringRing(boxRing((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0), o.r) < gap);
  let gateWorld: [number, number] = [0, 0];
  const gate = o.gate, gx = gate.nx, gz = gate.nz, y0 = 0.0, W = GROUND_Y.walk;
  // side frame: local +x runs along the side, local +z faces outward (the print toward the street); s = metres along the side from its start corner
  const frame = (nx: number, nz: number) => {
    const ry = Math.atan2(nx, nz), ux = Math.cos(ry), uz = -Math.sin(ry);
    const st = nx > 0 ? [o.x1, o.z1] : nx < 0 ? [o.x0, o.z0] : nz > 0 ? [o.x0, o.z1] : [o.x1, o.z0], L = nx ? o.z1 - o.z0 : o.x1 - o.x0;
    return { ry, L, at: (s: number, inset = 0): [number, number] => [st[0] + ux * s - nx * inset, st[1] + uz * s - nz * inset] };
  };
  const gateS = gx > 0 ? o.z1 - gate.s : gx < 0 ? gate.s - o.z0 : gz > 0 ? gate.s - o.x0 : o.x1 - gate.s;     // gate centre, metres from the start corner of its side
  const many = (name: string, x: number, y: number, z: number, ry: number, sx = 1): void => {
    const L = (LEN[name] ?? 2) * sx, ex = x + Math.cos(ry) * L, ez = z - Math.sin(ry) * L;
    if (blocked(Math.min(x, ex) - 0.35, Math.min(z, ez) - 0.35, Math.max(x, ex) + 0.35, Math.max(z, ez) + 0.35, 0.1, name.startsWith('hoard'))) return;
    const list = inst.get(name) ?? []; inst.set(name, list);
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, 1, 1)));
  };
  // a run of hoarding from a to b metres along a side, panels stretched evenly to fill it
  const run = (fr: ReturnType<typeof frame>, a: number, b: number, names: string[], pat: (k: number) => number): void => {
    const n = Math.max(1, Math.round((b - a) / 2)), pw = (b - a) / n;
    for (let k = 0; k < n; k++) { const [x, z] = fr.at(a + k * pw); many(names[pat(k) % names.length], x, y0, z, fr.ry, pw / 2); }
  };
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const fr = frame(nx, nz), isGate = nx === gx && nz === gz, banner = isGate || (nx === -gx && nz === -gz);
    const names = banner ? (isGate ? ['hoard_a', 'hoard_b', 'hoard_c'] : ['hoard_a', 'hoard_b', 'hoard_c', 'hoard_d']) : ['hoard_a', 'hoard_d'], pat = banner ? (k: number) => k : (k: number) => (k % 5 === 2 ? 0 : 1);
    if (isGate) { run(fr, 0, gateS - GATE_W / 2, names, pat); run(fr, gateS + GATE_W / 2, fr.L, names, (k) => pat(k + 1)); } else run(fr, 0, fr.L, names, pat);
    if (isGate) {
      const { ry, at } = fr, lim = (d: number): boolean => gateS + d > 0.8 && gateS + d < fr.L - 0.8;
      const [lx, lz] = at(gateS - 3), [rx, rz] = at(gateS + 3);
      put('gate_post', lx, y0, lz, ry); put('gate_leaf', lx, y0, lz, ry);
      put('gate_post', rx, y0, rz, ry + Math.PI); put('gate_leaf2', rx, y0, rz, ry + Math.PI);
      const bd = lim(6) ? 6 : -6; if (lim(bd)) { const [bx, bz] = at(gateS + bd, -0.03); put('site_board', bx, y0 + 1.0, bz, ry + (bd < 0 ? 0 : 0)); }
      gateWorld = at(gateS, 2);
      for (const d of [-5.2, 5.2]) if (lim(d)) { const [x, z] = at(gateS + d, 1.2); put('barrier', x, GROUND_Y.walk, z, ry); }
      for (const d of [-3.8, 3.8]) if (lim(d)) { const [x, z] = at(gateS + d, 0.9); put('cone', x, GROUND_Y.walk, z); }
    }
  }
  // the driveway from the gate to the tower stays free: anything placed below that touches it is dropped
  const drive = new THREE.Box2();
  { const { at } = frame(gx, gz), a = at(gateS - 3.6, 0), depth = (gx ? Math.abs(gx > 0 ? o.x1 : o.x0) : Math.abs(gz > 0 ? o.z1 : o.z0)) - 5.5, b = at(gateS + 3.6, Math.max(2, depth)); drive.set(new THREE.Vector2(Math.min(a[0], b[0]), Math.min(a[1], b[1])), new THREE.Vector2(Math.max(a[0], b[0]), Math.max(a[1], b[1]))); }
  // ── inside: nothing within 6 m of the tower (the crane hook's work ring), tall things away from the three gameplay cameras. A prop that does not fit
  //    where it was drawn is tried mirrored through the tower, then dropped; nothing stands outside the outline, on the driveway or on another prop ──
  const taken: number[][] = [], props: Record<string, { x: number; z: number; ry: number; box: number[] }[]> = {};
  g.userData.props = props;
  // the two benches of the level scene (js/level-scene.ts) stand on the site, at (+-5.6, 5.2): they are props too
  for (const sx of [-1, 1]) { const bx = [sx * 5.6 - 1.3, 5.2 - 0.7, sx * 5.6 + 1.3, 5.2 + 0.7]; taken.push(bx); (props.bench ??= []).push({ x: sx * 5.6, z: 5.2, ry: 0, box: bx }); }
  const fits = (b: THREE.Box3): boolean => {
    if (b.min.x < o.x0 + 0.5 || b.max.x > o.x1 - 0.5 || b.min.z < o.z0 + 0.5 || b.max.z > o.z1 - 0.5) return false;
    if (drive.intersectsBox(new THREE.Box2(new THREE.Vector2(b.min.x, b.min.z), new THREE.Vector2(b.max.x, b.max.z)))) return false;
    const nx = Math.max(b.min.x, Math.min(0, b.max.x)), nz = Math.max(b.min.z, Math.min(0, b.max.z));
    if (Math.hypot(nx, nz) < 5.8 || blocked(b.min.x, b.min.z, b.max.x, b.max.z)) return false;
    return !taken.some((t) => b.max.x > t[0] - 0.25 && b.min.x < t[2] + 0.25 && b.max.z > t[1] - 0.25 && b.min.z < t[3] + 0.25);
  };
  // Camera-0 sightline exclusion wedge so tall props (silo, light tower, stacked cabin) never block the tower or hanging block on any plot.
  const [cam0X, , cam0Z] = camOffset(0, camYawDeg);
  const cam0L = Math.hypot(cam0X, cam0Z) || 1, cux = cam0X / cam0L, cuz = cam0Z / cam0L;
  const blocksCam0 = (b: THREE.Box3, pad = 4.5): boolean => {
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const r = Math.hypot((b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2);
    const along = cx * cux + cz * cuz, perp = Math.abs(cx * -cuz + cz * cux);
    return along > 0 && perp < pad + r;
  };
  const inside = (name: string, x: number, z: number, ry = 0, parent?: THREE.Object3D, y = W, ok?: (x: number, z: number, ry: number, bb: THREE.Box3) => boolean, extras: [number, number, number][] = []): THREE.Object3D | null => {
    if (parent) return put(name, x, y, z, ry, parent);
    const tries: [number, number, number][] = [[x, z, ry], [-x, z, -ry], [x, -z, Math.PI - ry], [-x, -z, Math.PI + ry], ...extras];
    for (const [vx, vz, vr] of tries) {
      for (let k = 0; k <= 8; k++) {                                              // not there: half a metre toward the tower at a time, up to 4 m
        const px = vx - Math.sign(vx) * Math.min(Math.abs(vx), k * 0.5), pz = vz - Math.sign(vz) * Math.min(Math.abs(vz), k * 0.5);
        const q = put(name, px, y, pz, vr, g); if (!q) return null;
        const bb = new THREE.Box3().setFromObject(q);
        if (!fits(bb) || (ok && !ok(px, pz, vr, bb))) { g.remove(q); continue; }
        taken.push([bb.min.x, bb.min.z, bb.max.x, bb.max.z]); (props[name] ??= []).push({ x: px, z: pz, ry: vr, box: [bb.min.x, bb.min.z, bb.max.x, bb.max.z] });
        return q;
      }
    }
    return null;
  };
  g.updateMatrixWorld(true);
  // cabins in a corner: an office with a second one on top and its stair, a changing room behind, toilets, the light tower by the fence
  // the workers walk along the stair side of the office (local +z, 3 m out): that strip must lie inside the outline
  const strip = (px: number, pz: number, r: number, bb: THREE.Box3): boolean => !blocksCam0(bb, 4.0) && [[0.2, 3.1], [-3.1, 3.1], [-3.4, 1.6]].every(([dx, dz]) => { const x = px + dx * Math.cos(r) + dz * Math.sin(r), z = pz - dx * Math.sin(r) + dz * Math.cos(r); return x > o.x0 + 1.2 && x < o.x1 - 1.2 && z > o.z0 + 1.2 && z < o.z1 - 1.2; });
  const cab = inside('cabin_a', -10.6, 9.2, 0, undefined, W, strip);
  if (cab) { put('cabin_a', cab.position.x, W + 2.61, cab.position.z, cab.rotation.y); put('cabin_stair', cab.position.x, W, cab.position.z, cab.rotation.y); }
  // excavator in a quarter, its bucket toward the pit by the tower; mixer truck along a fence, rebar and cages next to it; lorry with bricks, pallets beside it
  const exc = inside('exc_base', 10.0, -10.0, -Math.PI / 4);
  if (exc) {
    // upper, boom, stick, bucket at their pins in the rest pose (rig extras of the kit); cylinders between their pins (barrel looks at the rod's pin)
    const chain: THREE.Object3D[] = []; let parent: THREE.Object3D = exc;
    for (const n of ['exc_upper', 'exc_boom', 'exc_stick', 'exc_bucket']) {
      const q = put(n, 0, 0, 0, 0, parent); if (!q) break;
      const r = rigOf(q); if (r.at) q.position.fromArray(r.at); if (r.rest) q.rotation.set(r.rest[0], r.rest[1], r.rest[2]);
      chain.push(q); parent = q;
    }
    g.updateMatrixWorld(true);
    const pin = (q: THREE.Object3D | undefined, k: string): { o: THREE.Object3D; q: THREE.Vector3 } | null => { const v = q ? rigOf(q).pins?.[k] : undefined; return v && q ? { o: q, q: new THREE.Vector3().fromArray(v) } : null; };
    const [up, boom, stick, bucket] = chain;
    const cyls: [ReturnType<typeof pin>, ReturnType<typeof pin>, number][] = [[pin(up, 'boomCyl'), pin(boom, 'boomCyl'), 1], [pin(boom, 'stickCyl'), pin(stick, 'stickCyl'), 1], [pin(stick, 'bucketCyl'), pin(bucket, 'bucketCyl'), 0.8]];
    const links: { bar: THREE.Object3D; rod: THREE.Object3D; a: NonNullable<ReturnType<typeof pin>>; b: NonNullable<ReturnType<typeof pin>> }[] = [];
    for (const [a, b, sc] of cyls) {
      if (!a || !b) continue;
      const bar = put('exc_cyl', 0, 0, 0, 0, g), rod = put('exc_rod', 0, 0, 0, 0, g); if (!bar || !rod) continue;
      bar.scale.setScalar(sc); rod.scale.setScalar(sc); links.push({ bar, rod, a, b });
    }
    g.userData.excavator = { base: exc, upper: up, boom, stick, bucket, links };
    SiteLife.aimCylinders(g, links);                                             // the first pose: the same code that moves them later
    // the arm reaches far: the whole machine with its arm is one prop box for everything placed after it
    const bb = new THREE.Box3().setFromObject(exc), box = [bb.min.x - 0.4, bb.min.z - 0.4, bb.max.x + 0.4, bb.max.z + 0.4];
    taken.push(box); const pe = props.exc_base?.[props.exc_base.length - 1]; if (pe) pe.box = box;
  }

  const mix = inside('mixer', -10.0, -11.6, Math.PI / 2);
  if (mix) { const d = put('mixer_drum', 0, 0, 0, 0, mix); const r = d ? rigOf(d) : null; if (d && r?.at) { d.position.fromArray(r.at); d.rotation.set(r.rest?.[0] ?? 0.2, 0, 0); g.userData.drum = d; } }
  const lor = inside('lorry', 9.5, 11.7, -Math.PI / 2);
  if (lor) put('pallet_bricks', 0.0, 1.15, -1.8, 0.0, lor);
  inside('cabin_b', -10.6, 6.6);
  inside('rebar', -9.0, -7.6, Math.PI / 2); inside('rebar_cage', -9.0, -5.5, Math.PI / 2 + 0.03); inside('rebar_cage', -9.2, -4.35, Math.PI / 2 - 0.02);
  inside('pallet_bricks', 7.0, 7.5, 0.1); inside('pallet_bricks', 8.4, 7.6, -0.05); inside('pallet_blocks', 7.1, 9.0); inside('pallet_bags', 8.5, 9.1, 0.05);
  inside('toilet', -4.4, 13.6, Math.PI / 2); inside('toilet', -4.4, 12.35, Math.PI / 2);
  inside('light_tower', -8.0, 13.2, Math.PI, undefined, W, (_x, _z, _r, bb) => !blocksCam0(bb, 3.5));
  inside('silo', 12.5, -5.2, 0, undefined, W, (_x, _z, _r, bb) => !blocksCam0(bb, 5.0), [[-12.5, -11.5, 0], [-12.5, 11.5, 0], [12.5, 11.5, 0], [12.5, -11.5, 0], [-6.5, -12.5, 0], [6.5, 12.5, 0]]);
  inside('skip', 5.6, -13.4);
  inside('pallet_stack', 12.8, 7.6, 0.3); inside('barrow', 6.3, 6.3, 2.2);
  inside('cone', 6.3, -6.4); inside('cone', -6.4, 6.5); inside('cone', 6.6, 6.9);
  for (const [name, list] of inst) {
    const s = part(src, name); if (!s) continue;
    for (const m of meshesOf(s)) {
      const mat = own(m.material as THREE.Material), im = new THREE.InstancedMesh(m.geometry, mat, list.length);
      list.forEach((mx, i) => im.setMatrixAt(i, mx)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.castShadow = !mat.transparent; im.receiveShadow = true; im.name = `site-${name}`; g.add(im);
    }
  }
  // where workers go is derived from the props above (g.userData.props, g.userData.outline, g.userData.gate): js/site-life.ts plans the jobs
  g.userData.gateAt = gateWorld;
  g.userData.gate = [gx, gz];
  g.userData.gear = { hardhat: src.getObjectByName('hardhat') ?? null, vest: src.getObjectByName('vest') ?? null };
  if (settings.quality === 'low') mergeStatic(g);
  SiteLife.use(g);                                                                // S0005 11: workers, excavator, drum (js/site-life.ts)
  return g;
}

/** S0015 05 (Low draw calls): the props that never move (cabins, toilets, pallets, lorry, silo, gate, the hoarding panels) are drawn as one mesh per material. Their own meshes stay
 *  in place, hidden, so every prop keeps its object and box (js/site-life.ts plans the workers' paths round them). The excavator, its cylinders and the mixer drum move. */
function mergeStatic(g: THREE.Group): void {
  const moving = new Set<THREE.Object3D>();
  const exc = g.userData.excavator as { base: THREE.Object3D; links: { bar: THREE.Object3D; rod: THREE.Object3D }[] } | undefined;
  if (exc) { moving.add(exc.base); for (const l of exc.links) { moving.add(l.bar); moving.add(l.rod); } }
  if (g.userData.drum) moving.add(g.userData.drum as THREE.Object3D);
  for (const o of moving) o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) drawTogether(m); });      // S0033: and what moves, in a second one
  g.updateMatrixWorld(true);
  const toSite = new THREE.Matrix4().copy(g.matrixWorld).invert(), groups = new Map<string, { mat: THREE.Material; parts: THREE.Mesh[] }>();
  const walk = (o: THREE.Object3D): void => {
    if (moving.has(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material)) {
      const key = `${m.material.uuid}|${Object.keys(m.geometry.attributes).sort().join()}|${m.geometry.index ? 1 : 0}`;
      const e = groups.get(key) ?? { mat: m.material, parts: [] }; groups.set(key, e); e.parts.push(m);
    }
    for (const c of o.children) walk(c);
  };
  for (const c of g.children) walk(c);
  const inst = new THREE.Matrix4(), each = new THREE.Matrix4();
  for (const { mat, parts } of groups.values()) {
    if (parts.length < 2) continue;
    const geos = parts.flatMap((m) => {
      const im = m as unknown as THREE.InstancedMesh, at = new THREE.Matrix4().multiplyMatrices(toSite, m.matrixWorld);
      if (!im.isInstancedMesh) return [m.geometry.clone().applyMatrix4(at)];
      return Array.from({ length: im.count }, (_, i) => { im.getMatrixAt(i, inst); return m.geometry.clone().applyMatrix4(each.multiplyMatrices(at, inst)); });
    });
    const merged = mergeGeometries(geos); for (const q of geos) q.dispose();
    if (!merged) continue;
    const one = new THREE.Mesh(merged, mat); one.name = 'site-static'; one.userData.merged = true; one.castShadow = parts[0].castShadow; one.receiveShadow = true;
    for (const m of parts) m.visible = false;
    g.add(one);
  }
}
