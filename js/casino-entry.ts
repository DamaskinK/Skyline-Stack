// The way into the casino (S0014 02). In the free camera on Juzna trieda, near the casino door, the word `zeus` hands the camera to a script: it glides to the
// door on Hlavna (over the roofs when a building is in the way), the glass doors slide open, it walks into a warm-lit hall and the slot opens; going back
// runs the same timeline backwards to the pose the flight had. The maths is in js/core/casino-trip.ts; the doorway is cut out of the model by clipping planes
// (DOOR_CLIP, set on its materials when it is built), and a matching door pair and the hall stand behind the cut. Everything here is drawn in the game, no assets.
import * as THREE from 'three';
import { scene } from './world.js';
import { FreeCam } from './freecam.js';
import { DOOR, DOOR_CLIP, ORIGIN } from './landmarks/casinohotel.js';
import { APPROACH, EYE, WALK_S, bezier, bezierLength, canEnterCasino, doorOpen, glideSeconds, planGlide, smooth, smoother, walkDepth, type V3 } from './core/casino-trip.js';
import { en } from './lang/en.js';
import type { Game } from './game.js';

export type TripState = 'off' | 'in' | 'inside' | 'out';
interface Hooks { onFade?: () => void; onInside?: () => void; onOut?: () => void; sound?: (name: 'glide' | 'doorOpen' | 'doorClose') => void }

const HALL = { w: 14, d: 12, h: 3.4, back: 0.6 };   // the hall behind the door: width, depth, height; its front wall stands this far behind the shop wall
const FADE_AT = 0.5;                                  // seconds before the end of the walk at which the slot starts to fade in

let group: THREE.Group | null = null, leaves: THREE.Object3D[] = [], enterBtn: HTMLButtonElement | null = null;
let state: TripState = 'off', t = 0, total = 0, glideT = 1, hooks: Hooks = {}, faded = false, lastOpen = 0;
let ctrl: V3[] = [];
const q0 = new THREE.Quaternion(), p0 = new THREE.Vector3(), pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
const D = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), mtx = new THREE.Matrix4(), lookQ = new THREE.Quaternion(), insideQ = new THREE.Quaternion(), tmp = new THREE.Vector3(), eye = new THREE.Vector3();

function casino(): THREE.Object3D | null { return scene.getObjectByName('casinohotel') ?? null; }

/** The door in the world: the middle of the opening on the shop wall at ground level, the outward normal and the tangent along the wall (to the right seen from outside... and to the left of N). */
function doorFrame(): boolean {
  const g = casino(); if (!g) return false;
  g.updateWorldMatrix(true, false);
  D.set(DOOR.x - ORIGIN.x, 0, DOOR.z - ORIGIN.z).applyMatrix4(g.matrixWorld);
  N.set(DOOR.nx, 0, DOOR.nz).transformDirection(g.matrixWorld); N.y = 0; N.normalize();
  T.set(-N.z, 0, N.x);   // local +x of the door group (rotation.y = atan2(nx, nz))
  return true;
}

// ── the door pair and the hall, built on first use ──
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rep: [number, number] = [1, 1]): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d') as CanvasRenderingContext2D);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rep[0], rep[1]); tx.anisotropy = 4;
  return tx;
}
const basic = (map: THREE.Texture | null, color = 0xffffff): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map, color, fog: false });

function carpet(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#4a0c12'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#a8752c'; g.lineWidth = 3;
  for (let i = -256; i <= 512; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i + 256, 0); g.lineTo(i, 256); g.stroke(); }
  g.fillStyle = '#d9a648'; for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { g.beginPath(); g.arc(x + 32, y, 4, 0, 7); g.fill(); g.beginPath(); g.arc(x, y + 32, 2.5, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(20,0,0,.25)'; for (let i = 0; i < 900; i++) g.fillRect((i * 97) % 256, (i * 57) % 256, 2, 2);
}
function wall(g: CanvasRenderingContext2D, w: number, h: number): void {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a0a0c'); gr.addColorStop(0.55, '#5c1717'); gr.addColorStop(1, '#2d0b0b');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 128) {
    const pg = g.createLinearGradient(x, 0, x + 14, 0); pg.addColorStop(0, '#6b4118'); pg.addColorStop(0.5, '#f0c780'); pg.addColorStop(1, '#6b4118');
    g.fillStyle = pg; g.fillRect(x, 0, 14, h);
    const glow = g.createRadialGradient(x + 71, h * 0.42, 2, x + 71, h * 0.42, 46); glow.addColorStop(0, 'rgba(255,236,190,1)'); glow.addColorStop(0.25, 'rgba(255,196,110,.7)'); glow.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = glow; g.fillRect(x + 20, h * 0.42 - 50, 102, 100);
  }
  g.fillStyle = '#b87a35'; g.fillRect(0, h * 0.8, w, 5); g.fillRect(0, 6, w, 4);
}
function ceiling(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#1c0e09'; g.fillRect(0, 0, 256, 256);
  const gl = g.createRadialGradient(128, 128, 10, 128, 128, 120); gl.addColorStop(0, 'rgba(255,214,150,.55)'); gl.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = gl; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffe6b8'; g.fillRect(78, 78, 100, 100); g.strokeStyle = '#b87a35'; g.lineWidth = 6; g.strokeRect(70, 70, 116, 116);
}
function backWall(g: CanvasRenderingContext2D): void {
  wall(g, 1024, 256);
  const cx = 512, gl = g.createRadialGradient(cx, 150, 20, cx, 150, 260); gl.addColorStop(0, 'rgba(160,220,255,.85)'); gl.addColorStop(0.4, 'rgba(70,140,210,.5)'); gl.addColorStop(1, 'rgba(20,40,90,0)');
  g.fillStyle = gl; g.fillRect(cx - 280, 0, 560, 256);
  g.strokeStyle = '#f0c780'; g.lineWidth = 10; g.beginPath(); g.moveTo(cx - 150, 256); g.lineTo(cx - 150, 120); g.arc(cx, 120, 150, Math.PI, 0); g.lineTo(cx + 150, 256); g.stroke();
  g.fillStyle = '#ffe27a'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(cx + 8, 40); g.lineTo(cx - 26, 140); g.lineTo(cx - 4, 140); g.lineTo(cx - 16, 220); g.lineTo(cx + 30, 110); g.lineTo(cx + 8, 110); g.lineTo(cx + 22, 40); g.closePath(); g.fill(); g.stroke();
  g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center'; g.fillStyle = '#fbeec6'; g.shadowColor = '#ffb04a'; g.shadowBlur = 14;
  g.fillText(en.UI['zeus.title'].toUpperCase(), cx, 250 - 14);
}
function screen(g: CanvasRenderingContext2D, k: number): void {
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#2f74b0'); gr.addColorStop(1, '#0b1f3a'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const cols = ['#2aa9c4', '#2fae67', '#eba22c', '#e2523a', '#ffe27a'];
  for (let i = 0; i < 9; i++) { g.fillStyle = cols[(i * 3 + k) % cols.length]; g.beginPath(); g.arc(22 + (i % 3) * 42, 26 + Math.floor(i / 3) * 38, 13, 0, 7); g.fill(); }
  g.strokeStyle = '#e2b061'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
}

function build(): THREE.Group {
  const root = new THREE.Group(); root.name = 'casino-door'; root.visible = false;
  root.position.set(DOOR.x - ORIGIN.x, 0, DOOR.z - ORIGIN.z); root.rotation.y = Math.atan2(DOOR.nx, DOOR.nz);   // local +z: out of the door, +x: along the wall
  const hw = DOOR.half, y0 = DOOR.y0, y1 = DOOR.y1, zf = DOOR.front, zb = -HALL.back;
  const plane = (w: number, h: number, mat: THREE.Material, x: number, y: number, z: number, rx: number, ry: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.castShadow = m.receiveShadow = false; root.add(m); return m;
  };
  const wallTex = canvasTex(512, 256, (g) => wall(g, 512, 256), [HALL.d / 6, 1]), wallM = basic(wallTex);
  const floorM = basic(canvasTex(256, 256, carpet, [HALL.w / 2.5, HALL.d / 2.5])), ceilM = basic(canvasTex(256, 256, ceiling, [HALL.w / 3.5, HALL.d / 3.5]));
  const goldM = new THREE.MeshBasicMaterial({ color: 0xc89a52, fog: false }), darkM = new THREE.MeshBasicMaterial({ color: 0x2a1510, fog: false });
  // the doorway: a short passage through the cut, gold sides, a lit soffit
  const pd = zf - zb, pz = (zf + zb) / 2;
  plane(pd, y1 - y0, darkM, -hw, (y0 + y1) / 2, pz, 0, Math.PI / 2); plane(pd, y1 - y0, darkM, hw, (y0 + y1) / 2, pz, 0, -Math.PI / 2);
  plane(2 * hw, pd, floorM, 0, y0, pz, -Math.PI / 2, 0); plane(2 * hw, pd, goldM, 0, y1, pz, Math.PI / 2, 0);
  // the hall
  const W = HALL.w, Dp = HALL.d, H = HALL.h, zc = zb - Dp / 2;
  plane(W, Dp, floorM, 0, y0, zc, -Math.PI / 2, 0);
  plane(W, Dp, ceilM, 0, y0 + H, zc, Math.PI / 2, 0);
  plane(Dp, H, wallM, -W / 2, y0 + H / 2, zc, 0, Math.PI / 2); plane(Dp, H, wallM, W / 2, y0 + H / 2, zc, 0, -Math.PI / 2);
  plane(W, H, basic(canvasTex(1024, 256, backWall)), 0, y0 + H / 2, zb - Dp, 0, 0);
  // its front wall, round the doorway, seen from inside
  const sideW = (W - 2 * hw) / 2, fm = basic(canvasTex(512, 256, (g) => wall(g, 512, 256), [sideW / 6, 1]));
  plane(sideW, H, fm, -hw - sideW / 2, y0 + H / 2, zb, 0, Math.PI); plane(sideW, H, fm, hw + sideW / 2, y0 + H / 2, zb, 0, Math.PI);
  plane(2 * hw, H - (y1 - y0), wallM, 0, (y1 + y0 + H) / 2, zb, 0, Math.PI);
  // slot cabinets along both side walls, facing in
  const body = new THREE.MeshBasicMaterial({ color: 0x1a1420, fog: false }), boxG = new THREE.BoxGeometry(0.9, 1.75, 0.7), topG = new THREE.BoxGeometry(0.92, 0.12, 0.72);
  for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 5; i++) {
    const z = zb - 2.2 - i * 2.1, x = side * (W / 2 - 0.5);
    const cab = new THREE.Mesh(boxG, body); cab.position.set(x, y0 + 0.875, z); root.add(cab);
    const top = new THREE.Mesh(topG, goldM); top.position.set(x, y0 + 1.81, z); root.add(top);
    plane(0.7, 0.7, basic(canvasTex(128, 128, (g) => screen(g, i + side))), x - side * 0.455, y0 + 1.25, z, 0, -side * Math.PI / 2);
  }
  // the door pair: gold frames round warm glass, sliding into the wall
  const glass = new THREE.MeshStandardMaterial({ color: 0x5a3a18, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
  const frame = new THREE.MeshStandardMaterial({ color: 0xd2a45a, roughness: 0.3, metalness: 0.85 });
  const lw = hw, lh = y1 - y0 - 0.02;
  for (let side = -1; side <= 1; side += 2) {
    const leaf = new THREE.Group(); leaf.userData.side = side; leaf.position.set(side * lw / 2, y0 + 0.01 + lh / 2, -0.1);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(lw - 0.1, lh - 0.1), glass); pane.renderOrder = 2; leaf.add(pane);
    for (const [w, h, x, y] of [[lw, 0.06, 0, (lh - 0.06) / 2], [lw, 0.1, 0, -(lh - 0.1) / 2], [0.06, lh, -(lw - 0.06) / 2, 0], [0.06, lh, (lw - 0.06) / 2, 0], [0.04, 1.1, -side * (lw / 2 - 0.22), 0]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), frame); b.position.set(x, y, 0.01); leaf.add(b);
    }
    root.add(leaf); leaves.push(leaf);
  }
  root.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  return root;
}

/** Cut the doorway out of the model (on) or cut nothing (off): six planes round a box, in the world frame, clipping their intersection. */
function clip(on: boolean): void {
  if (!on || !group) { DOOR_CLIP[0].set(new THREE.Vector3(0, 1, 0), 1e6); for (let i = 1; i < 6; i++) DOOR_CLIP[i].set(new THREE.Vector3(0, 1, 0), 1e6); return; }
  group.updateWorldMatrix(true, false); mtx.copy(group.matrixWorld);
  const hw = DOOR.half, faces: [number, number, number, number][] = [[1, 0, 0, hw], [-1, 0, 0, hw], [0, 1, 0, DOOR.y1], [0, -1, 0, -DOOR.y0], [0, 0, 1, DOOR.front], [0, 0, -1, HALL.back + 0.1]];
  faces.forEach(([x, y, z, d], i) => {
    const n = new THREE.Vector3(x, y, z), p = n.clone().multiplyScalar(d);   // a point on the face (local), the face's outward normal (local)
    if (y !== 0) p.set(0, y > 0 ? DOOR.y1 : DOOR.y0, 0);
    DOOR_CLIP[i].setFromNormalAndCoplanarPoint(n.transformDirection(mtx), p.applyMatrix4(mtx));
  });
}

function setDoors(open: number): void {
  const k = smooth(open);
  for (const l of leaves) l.position.x = (l.userData.side as number) * (DOOR.half / 2 + DOOR.half * 0.98 * k);
}

/** Look from a point at another, as a camera quaternion. */
function lookFrom(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  mtx.lookAt(from, to, THREE.Object3D.DEFAULT_UP); return out.setFromRotationMatrix(mtx);
}

function poseAt(time: number): void {
  eye.copy(D).addScaledVector(THREE.Object3D.DEFAULT_UP, EYE);
  if (time < glideT) {
    const u = time / glideT, p = bezier(ctrl, smoother(u)); pose.pos.set(p[0], p[1], p[2]);
    lookFrom(pose.pos, eye, lookQ);
    if (pose.pos.distanceToSquared(eye) < 0.01) lookQ.copy(insideQ);
    pose.quat.copy(q0).slerp(lookQ, smooth(u / 0.7));
    if (lastOpen !== 0) { setDoors(0); lastOpen = 0; }
    return;
  }
  const tw = Math.min(WALK_S, time - glideT);
  pose.pos.copy(D).addScaledVector(N, walkDepth(tw)).addScaledVector(THREE.Object3D.DEFAULT_UP, EYE);
  pose.quat.copy(insideQ);
  const o = doorOpen(tw); setDoors(o);
  if (o > 0.02 && lastOpen <= 0.02) hooks.sound?.(state === 'out' ? 'doorClose' : 'doorOpen');
  lastOpen = o;
}

function drive(dt: number): { pos: THREE.Vector3; quat: THREE.Quaternion } | null {
  if (state === 'in') {
    t = Math.min(total, t + dt);
    if (!faded && t >= total - FADE_AT) { faded = true; hooks.onFade?.(); }
    if (t >= total) { state = 'inside'; hooks.onInside?.(); }
  } else if (state === 'out') {
    const was = doorOpen(Math.max(0, t - glideT));
    t = Math.max(0, t - dt * 1.25);
    if (was > 0.98 && doorOpen(Math.max(0, t - glideT)) <= 0.98) hooks.sound?.('doorClose');
    if (t <= 0) { finish(); return null; }
  }
  const before = lastOpen; poseAt(t); if (state === 'out') lastOpen = Math.min(before, lastOpen);
  return pose;
}

function finish(): void {
  state = 'off'; clip(false); if (group) group.visible = false; setDoors(0); lastOpen = 0;
  document.body.classList.remove('casino-trip');
  const h = hooks; hooks = {}; h.onOut?.();
}

export const CasinoTrip = {
  get state(): TripState { return state; },
  /** The door point (world, ground level) and outward normal, or null when the casino is not in the scene. */
  door(): { pos: V3; n: V3 } | null { return doorFrame() ? { pos: [D.x, D.y, D.z], n: [N.x, N.y, N.z] } : null; },
  /** Whether the word opens the way in now. */
  can(game: Game): boolean {
    if (state !== 'off' || !FreeCam.flying || FreeCam.driven) return false;
    const d = doorFrame() ? [D.x, D.y, D.z] as V3 : null;
    return canEnterCasino({ plotId: game.plotId, flying: true, cam: FreeCam.info().pos as V3, door: d });
  },
  /** Start the glide to the door; the hooks say when to fade the slot in, when the camera is inside and when it is back out. */
  start(h: Hooks): boolean {
    if (state !== 'off' || !doorFrame()) return false;
    const g = casino() as THREE.Object3D;
    if (!group) group = build();
    if (group.parent !== g) g.add(group);   // in the same frame as the model: the city frame minus ORIGIN, inside its group
    const v = FreeCam.view(); p0.copy(v.pos); q0.copy(v.quat);
    const a = tmp.copy(D).addScaledVector(N, APPROACH).addScaledVector(THREE.Object3D.DEFAULT_UP, EYE);
    ctrl = planGlide([p0.x, p0.y, p0.z], [a.x, a.y, a.z], [N.x, N.z], (p) => FreeCam.blocked(p));
    glideT = glideSeconds(bezierLength(ctrl)); total = glideT + WALK_S; t = 0; faded = false; lastOpen = 0;
    lookFrom(a, tmp.clone().addScaledVector(N, -10), insideQ);
    hooks = h; state = 'in';
    group.visible = true; setDoors(0); clip(true);
    document.body.classList.add('casino-trip');
    if (!FreeCam.drive(drive)) { finish(); return false; }
    h.sound?.('glide');
    return true;
  },
  /** Go back out: from wherever the camera is on the way in, through the doors and back to the flight's pose. */
  back(): void { if (state === 'in' || state === 'inside') { state = 'out'; faded = false; } },
  /** Emergency reset if the run ends unexpectedly while inside the casino. */
  abort(): void { if (state !== 'off') finish(); },
  /** Wire the mobile/touch FreeCam entrance button to trigger the exact same glide + slot entry as typing `zeus`. */
  bindButton(game: Game): void {
    enterBtn = document.getElementById('btnCasinoEnter') as HTMLButtonElement | null;
    if (!enterBtn) return;
    enterBtn.onclick = () => {
      if (!CasinoTrip.can(game)) return;
      enterBtn!.hidden = true;
      for (const key of ['z', 'e', 'u', 's']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }
    };
  },
  /** Keep the FreeCam entrance button strictly hidden unless flying on Juzna within CASINO_REACH of the door. */
  syncButton(game: Game): void {
    if (!enterBtn) enterBtn = document.getElementById('btnCasinoEnter') as HTMLButtonElement | null;
    if (!enterBtn) return;
    const show = CasinoTrip.can(game);
    if (enterBtn.hidden === show) enterBtn.hidden = !show;
  },
  /** For the browser checks. */
  info() { return { state, t, total, glideT, open: lastOpen, ctrl, door: this.door() }; },
};
