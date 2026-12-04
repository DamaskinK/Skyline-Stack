// The construction site round the tower (S0005 11): the Blender kit assets/levels/kosice/sitekit.glb (scripts/blender/sitekit.py) placed on the plaza
// of the plot. A hoarding ring just outside the paved square (|x|, |z| = 15, inside the 16 m pad no street enters) with the gate toward the nearest street,
// cabins, toilets, machines and materials inside, the tall things (silo, light tower) away from the three gameplay cameras (CAM_OFFSETS) and nothing
// within 6 m of the tower, where the crane hook works. Fence panels are instanced; machines are single meshes (Low takes LOD1).
// Workers are not placed here: `group.userData.spots` lists where they stand and walk (world metres, origin = tower), for the people code.
import * as THREE from 'three';
import { glowMats, GROUND_Y } from './world.js';
import { settings } from './settings.js';
import { SiteLife } from './site-life.js';

type Kit = Record<string, unknown>;
interface Road { k: string; p: number[] }
const F = 15;                                   // fence line (half size of the square)
const GATE_W = 6;                               // two leaves of 2.95 m on posts at the ends

/** Finds the node `<name>_LOD<n>` of the kit (Low preset: LOD1). */
function part(src: THREE.Object3D, name: string): THREE.Object3D | null {
  const lod = settings.quality === 'low' ? 1 : 0;
  return src.getObjectByName(`${name}_LOD${lod}`) ?? src.getObjectByName(`${name}_LOD0`) ?? null;
}
const rigOf = (o: THREE.Object3D): { at?: number[]; rest?: number[]; pins?: Record<string, number[]> } => {
  try { return JSON.parse((o.userData.rig as string) || '{}'); } catch { return {}; }
};

/** Side (+x, -x, +z, -z as [nx, nz]) whose street lies nearest to the tower. */
function gateSide(roads: Road[] | undefined): [number, number] {
  let best = 1e9, side: [number, number] = [0, 1];
  for (const r of roads || []) {
    if (!/main|street|lane|service|residential/.test(r.k)) continue;
    for (let i = 0; i < r.p.length; i += 2) {
      const x = r.p[i], z = r.p[i + 1], d = Math.hypot(x, z);
      if (d < best && d > F) { best = d; side = Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)]; }
    }
  }
  return side;
}

export function buildConstructionSite(kit: Kit, near: THREE.Object3D | null): THREE.Group | null {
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
  const many = (name: string, x: number, y: number, z: number, ry: number): void => {
    const L = LEN[name] ?? 2, ex = x + Math.cos(ry) * L, ez = z - Math.sin(ry) * L;
    if (blocked(Math.min(x, ex) - 0.35, Math.min(z, ez) - 0.35, Math.max(x, ex) + 0.35, Math.max(z, ez) + 0.35, 0.1)) return;
    const list = inst.get(name) ?? []; inst.set(name, list);
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)));
  };

  // ── fence ring: printed hoarding (the a-b-c banner on the gate side and its opposite, plain panels on the other two), the gate in the gate side ──
  const plan = near?.userData.plan as { osm?: { roads?: Road[] }; site?: Record<string, unknown> } | undefined;
  // obstacles of the near ring inside the square (buildings, basins, river, landmark footprints such as the Singing Fountain's rim): boxes [x0, z0, x1, z1]
  const obst: number[][] = [];
  for (const k of ['buildings', 'basins', 'river', 'landmarks']) for (const o of ((plan?.site?.[k] as { box?: number[] }[] | undefined) || [])) if (o.box) obst.push(o.box);
  const blocked = (x0: number, z0: number, x1: number, z1: number, gap = 0.3): boolean => obst.some((b) => x1 > b[0] - gap && x0 < b[2] + gap && z1 > b[1] - gap && z0 < b[3] + gap);
  const [gx, gz] = gateSide(plan?.osm?.roads);
  const gateS = gx < 0 ? 4 : 0;                                                 // the crane mast stands at (-14, -3): a gate on the -x side moves to z 1..7
  const y0 = 0.0;
  // side frame: local +x runs along the side, local +z faces outward (the print toward the street); s = metres along the side from its start corner
  const frame = (nx: number, nz: number) => {
    const ry = Math.atan2(nx, nz), ux = Math.cos(ry), uz = -Math.sin(ry);
    return { ry, at: (s: number, inset = 0): [number, number] => [nx * (F - inset) + ux * s, nz * (F - inset) + uz * s] };
  };
  let gateWorld: [number, number] = [0, 0];
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const { ry, at } = frame(nx, nz), gate = nx === gx && nz === gz;
    if (gate || (nx === -gx && nz === -gz)) {
      let k = 0;
      for (let s = -F; s < F - 0.01; s += 2) {
        if (gate && s + 2 > gateS - GATE_W / 2 + 0.01 && s < gateS + GATE_W / 2 - 0.01) continue;
        const [x, z] = at(s); many(gate ? ['hoard_a', 'hoard_b', 'hoard_c'][k % 3] : ['hoard_a', 'hoard_b', 'hoard_c', 'hoard_d'][k % 4], x, y0, z, ry); k++;
      }
    } else {
      // plain hoarding on the sides (the kit's mesh_panel, thin tubes and wire, shimmers too much this close to the low camera: flicker check)
      for (let k = 0; k < 15; k++) { const [x, z] = at(-F + k * 2); many(k % 5 === 2 ? 'hoard_a' : 'hoard_d', x, y0, z, ry); }
    }
    if (gate) {
      const [lx, lz] = at(gateS - 3), [rx, rz] = at(gateS + 3);
      put('gate_post', lx, y0, lz, ry); put('gate_leaf', lx, y0, lz, ry);
      put('gate_post', rx, y0, rz, ry + Math.PI); put('gate_leaf2', rx, y0, rz, ry + Math.PI);
      const [bx, bz] = at(gateS + 6, -0.03); put('site_board', bx, y0 + 1.0, bz, ry);
      gateWorld = at(gateS, 2);
      for (const d of [-5.2, 5.2]) { const [x, z] = at(gateS + d, 1.2); put('barrier', x, GROUND_Y.walk, z, ry); }
      for (const d of [-3.8, 3.8]) { const [x, z] = at(gateS + d, 0.9); put('cone', x, GROUND_Y.walk, z); }
    }
  }
  // the driveway from the gate to the tower stays free: anything placed below that touches it is dropped
  const drive = new THREE.Box2();
  { const { at } = frame(gx, gz), a = at(gateS - 3.6, 0), b = at(gateS + 3.6, F - 5.5); drive.set(new THREE.Vector2(Math.min(a[0], b[0]), Math.min(a[1], b[1])), new THREE.Vector2(Math.max(a[0], b[0]), Math.max(a[1], b[1]))); }
  const inside = (name: string, x: number, z: number, ry = 0, parent?: THREE.Object3D, y = GROUND_Y.walk): THREE.Object3D | null => {
    const o = put(name, x, y, z, ry, parent ?? g); if (!o || parent) return o;
    const bb = new THREE.Box3().setFromObject(o);
    if (drive.intersectsBox(new THREE.Box2(new THREE.Vector2(bb.min.x, bb.min.z), new THREE.Vector2(bb.max.x, bb.max.z))) || blocked(bb.min.x, bb.min.z, bb.max.x, bb.max.z)) { g.remove(o); return null; }
    return o;
  };

  // ── inside: nothing within 6 m of the tower (the crane hook's work ring), tall things away from the three gameplay cameras ──
  const W = GROUND_Y.walk;
  // cabins in the -x / +z corner: an office with a second one on top and its stair, a changing room behind, toilets, the light tower by the fence
  const cab = inside('cabin_a', -10.6, 9.2);
  if (cab) { put('cabin_a', -10.6, W + 2.61, 9.2); put('cabin_stair', -10.6, W, 9.2); }
  inside('cabin_b', -10.6, 6.6);
  inside('toilet', -4.4, 13.6, Math.PI / 2); inside('toilet', -4.4, 12.35, Math.PI / 2);
  inside('light_tower', -8.0, 13.2, Math.PI);
  // excavator in the +x / -z quarter, its bucket toward the pit by the tower; silo beside it; skip behind
  const exc = inside('exc_base', 10.0, -10.0, -Math.PI / 4);
  inside('silo', 12.5, -5.2); inside('skip', 5.6, -13.4);
  // mixer truck along the -z fence (-x half), rebar and cages next to it; lorry with bricks along the +z fence (+x half), pallets beside it
  const mix = inside('mixer', -10.0, -11.6, Math.PI / 2);
  if (mix) { const d = put('mixer_drum', 0, 0, 0, 0, mix); const r = d ? rigOf(d) : null; if (d && r?.at) { d.position.fromArray(r.at); d.rotation.set(r.rest?.[0] ?? 0.2, 0, 0); g.userData.drum = d; } }
  inside('rebar', -9.0, -7.6, Math.PI / 2); inside('rebar_cage', -9.0, -5.5, Math.PI / 2 + 0.03); inside('rebar_cage', -9.2, -4.35, Math.PI / 2 - 0.02);
  const lor = inside('lorry', 9.5, 11.7, -Math.PI / 2);
  if (lor) put('pallet_bricks', 0.0, 1.15, -1.8, 0.0, lor);
  inside('pallet_bricks', 7.0, 7.5, 0.1); inside('pallet_bricks', 8.4, 7.6, -0.05); inside('pallet_blocks', 7.1, 9.0); inside('pallet_bags', 8.5, 9.1, 0.05);
  inside('pallet_stack', 12.8, 7.6, 0.3); inside('barrow', 6.3, 6.3, 2.2);
  inside('cone', 6.3, -6.4); inside('cone', -6.4, 6.5); inside('cone', 6.6, 6.9);
  if (exc) {
    // upper, boom, stick, bucket at their pins in the rest pose (rig extras of the kit); cylinders between their pins (barrel looks at the rod's pin)
    const chain: THREE.Object3D[] = []; let parent: THREE.Object3D = exc;
    for (const n of ['exc_upper', 'exc_boom', 'exc_stick', 'exc_bucket']) {
      const o = put(n, 0, 0, 0, 0, parent); if (!o) break;
      const r = rigOf(o); if (r.at) o.position.fromArray(r.at); if (r.rest) o.rotation.set(r.rest[0], r.rest[1], r.rest[2]);
      chain.push(o); parent = o;
    }
    g.updateMatrixWorld(true);
    const pin = (o: THREE.Object3D | undefined, k: string): { o: THREE.Object3D; q: THREE.Vector3 } | null => { const q = o ? rigOf(o).pins?.[k] : undefined; return q && o ? { o, q: new THREE.Vector3().fromArray(q) } : null; };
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
  }

  for (const [name, list] of inst) {
    const s = part(src, name); if (!s) continue;
    for (const m of meshesOf(s)) {
      const mat = own(m.material as THREE.Material), im = new THREE.InstancedMesh(m.geometry, mat, list.length);
      list.forEach((mx, i) => im.setMatrixAt(i, mx)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.castShadow = !mat.transparent; im.receiveShadow = true; im.name = `site-${name}`; g.add(im);
    }
  }
  // where workers go (world metres): the people code puts figures in hard hats and vests here (kit nodes `hardhat`, `vest`)
  g.userData.spots = {
    guide: [[4.2, W, 4.2], [-4.4, W, 3.8]],                                        // signalling to the crane near the tower foot
    weld: [[-6.4, W, -7.0]],                                                       // at the rebar cages
    carry: [[7.6, W, 6.6], [3.6, W, 3.6]],                                         // from the pallets to the tower
    rest: [[-14.0, W + 0.37, 10.8]],                                                // sitting on the cabin stair
    cabinDoor: [-10.6 + 0.66, W, 9.2 + 1.7], stairTop: [-10.6 + 0.66, W + 2.8, 9.2 + 1.6],
    gate: [gateWorld[0], W, gateWorld[1]],
  };
  g.userData.gate = [gx, gz];
  g.userData.gear = { hardhat: src.getObjectByName('hardhat') ?? null, vest: src.getObjectByName('vest') ?? null };
  SiteLife.use(g);                                                                // S0005 11: workers, excavator, drum (js/site-life.ts)
  return g;
}
