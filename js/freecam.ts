// Free camera (S0006 30): a button / key F pauses the game (the ordinary `paused` path, so the run resumes exactly where it stopped) and lets the player fly
// over the city: mouse drag to look, WASD + Q/E to move (Shift faster, wheel forward / back) on a desktop; one-finger drag looks, two-finger drag moves and a pinch
// flies forward / back on a phone. Limits and collisions are the pure maths of js/core/freecam.ts. F, Esc or the button flies back to the game camera in
// FREECAM.easeOut seconds. The game's own frame loop (js/main.ts) calls `update` and `apply` once per frame.
import * as THREE from 'three';
import { FREECAM as F } from './config.js';
import { clampFree, FREE_LIMITS, moveFree, lookDir, yawPitchOf, clampPitch, freeObstacles, type FreeObstacle, type V3 } from './core/freecam.js';
import type { Game } from './game.js';
import type { Plan } from './core/placement.js';

type Phase = 'off' | 'on' | 'out';
const body = document.body;
const keys = { fwd: 0, back: 0, left: 0, right: 0, up: 0, down: 0, fast: false };
const KEYMAP: Record<string, keyof typeof keys> = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyE: 'up', Space: 'up', KeyQ: 'down', KeyC: 'down' };
const pos = new THREE.Vector3(), vel = new THREE.Vector3(), gamePos = new THREE.Vector3(), gameQuat = new THREE.Quaternion(), freeQuat = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
const dirV = new THREE.Vector3();
let phase: Phase = 'off', yaw = 0, pitch = 0, outT = 0, obstacles: FreeObstacle[] = [], game: Game | null = null, wheel = 0;
/** The ground point the camera looks at (or 120 m ahead): the sun's shadow box and the weather follow it, as in a flight. */
const focus = new THREE.Vector3();
const touches = new Map<number, { x: number; y: number }>();
let lastMid: { x: number; y: number } | null = null, lastSpread = 0, touchMove = { fwd: 0, right: 0 };
let mouseLook = false, lastX = 0, lastY = 0;
/** A scripted camera (S0014 02, the way into the casino): while set it gives the pose every frame and the keys, mouse and touch do nothing; null hands back. */
export type FreeDriver = (dt: number) => { pos: THREE.Vector3; quat: THREE.Quaternion } | null;
let driver: FreeDriver | null = null;
const fwdV = new THREE.Vector3();
function resetInput(): void {
  for (const k of Object.keys(keys) as (keyof typeof keys)[]) (keys as Record<string, number | boolean>)[k] = k === 'fast' ? false : 0;
  touches.clear(); lastMid = null; touchMove = { fwd: 0, right: 0 }; mouseLook = false; wheel = 0; vel.set(0, 0, 0);
}

function obstaclesOfScene(scene: THREE.Object3D): FreeObstacle[] {
  const plan = scene.getObjectByName('near-ring')?.userData.plan as (Plan & { osm?: { buildings: { h?: number; lv?: number }[] } }) | undefined;
  if (!plan?.osm) return [];
  return freeObstacles(plan.site.buildings, plan.osm.buildings, plan.site.landmarks);
}

function keyVector(): { fwd: number; right: number; up: number } {
  return { fwd: keys.fwd - keys.back + touchMove.fwd + wheel, right: keys.right - keys.left + touchMove.right, up: keys.up - keys.down };
}

export const FreeCam = {
  get active(): boolean { return phase !== 'off'; },
  get flying(): boolean { return phase === 'on'; },
  get phase(): Phase { return phase; },
  /** True while a scripted camera drives the view. */
  get driven(): boolean { return driver !== null; },
  /** Hand the flying camera to a script (only while flying); it gives the pose until it returns null. */
  drive(fn: FreeDriver): boolean { if (phase !== 'on' || driver) return false; resetInput(); body.classList.remove('looking'); driver = fn; return true; },
  /** The flying pose (position and orientation) the script starts from and comes back to. */
  view(): { pos: THREE.Vector3; quat: THREE.Quaternion } { euler.set(pitch, -yaw, 0); return { pos: pos.clone(), quat: new THREE.Quaternion().setFromEuler(euler) }; },
  focus,
  /** Free-flying state for the browser checks. */
  info() { return { phase, pos: pos.toArray(), yaw, pitch, obstacles: obstacles.length, driven: driver !== null }; },
  /** Whether a point is inside a building or landmark hull (the limits of the free camera, with a floor of 0.5 m): for scripted ways. */
  blocked(p: V3): boolean { const q = clampFree(p, obstacles, { ...FREE_LIMITS, minH: 0.5 }); return Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.05; },
  /** Whether the free camera can be entered now: only in a running game, not during a flight or a loader, not behind a menu screen. */
  can(g: Game, screenOpen: boolean): boolean { const loader = document.getElementById('plotLoader'); return g.state === 'play' && !g.paused && !g.intro && !screenOpen && !(loader && !loader.hidden); },
  enter(g: Game, camera: THREE.PerspectiveCamera, scene: THREE.Object3D): void {
    if (phase === 'on') return;
    game = g; g.paused = true; g.keys.focus = false;
    obstacles = obstaclesOfScene(scene);
    const d = camera.getWorldDirection(dirV), yp = yawPitchOf([d.x, d.y, d.z]); yaw = yp.yaw; pitch = clampPitch(yp.pitch);
    pos.copy(camera.position); vel.set(0, 0, 0); wheel = 0; outT = 0; phase = 'on';
    body.classList.add('freecam');
  },
  /** Put the flying camera at a place (clamped by the limits) looking along yaw / pitch: for the browser checks and for fly-to shortcuts. */
  place(x: number, y: number, z: number, yw = yaw, pt = pitch): V3 {
    const p = clampFree([x, y, z], obstacles); pos.set(p[0], p[1], p[2]); vel.set(0, 0, 0); yaw = yw; pitch = clampPitch(pt); return p;
  },
  /** Start the way back to the game camera; the game resumes when it has arrived. */
  exit(): void {
    if (phase !== 'on' || driver) return;
    phase = 'out'; outT = 0; for (const k of Object.keys(keys) as (keyof typeof keys)[]) (keys as Record<string, number | boolean>)[k] = k === 'fast' ? false : 0;
    touches.clear(); lastMid = null; touchMove = { fwd: 0, right: 0 }; mouseLook = false;
    body.classList.remove('freecam');
  },
  /** The game left its run (menu, restart, a flight): drop out of the free camera at once. */
  guard(g: Game): void {
    if (phase !== 'off' && (g.state !== 'play' || g.intro)) { phase = 'off'; driver = null; body.classList.remove('freecam'); g.paused = false; }
  },
  update(dt: number): void {
    if (phase !== 'on' || driver) return;
    const k = keyVector(), v = moveFree(yaw, pitch, { fwd: Math.max(-1, Math.min(1, k.fwd)), right: Math.max(-1, Math.min(1, k.right)), up: k.up, fast: keys.fast });
    // the speed follows the keys smoothly (no jerk), same for the same frame times
    const a = 1 - Math.exp(-F.accel * dt); vel.x += (v[0] - vel.x) * a; vel.y += (v[1] - vel.y) * a; vel.z += (v[2] - vel.z) * a;
    wheel = 0;
    const p: V3 = clampFree([pos.x + vel.x * dt, pos.y + vel.y * dt, pos.z + vel.z * dt], obstacles);
    pos.set(p[0], p[1], p[2]);
  },
  /** Called after the game camera is set for the frame: turns it into the free pose, or a blend of both on the way back. */
  apply(camera: THREE.PerspectiveCamera, dt: number, gameFocus: THREE.Vector3): void {
    if (phase === 'off') return;
    gamePos.copy(camera.position); gameQuat.copy(camera.quaternion);
    if (phase === 'on' && driver) {
      const p = driver(dt);
      if (p) {
        camera.position.copy(p.pos); camera.quaternion.copy(p.quat); camera.updateMatrixWorld();
        const d = fwdV.set(0, 0, -1).applyQuaternion(p.quat), t = d.y < -0.02 ? Math.min(140, Math.max(25, -p.pos.y / d.y)) : 140;
        focus.set(p.pos.x + d.x * t, Math.max(0, p.pos.y + d.y * t), p.pos.z + d.z * t);
        return;
      }
      driver = null;   // the script is over: the flight goes on from the pose it started at
    }
    euler.set(pitch, -yaw, 0); freeQuat.setFromEuler(euler);
    const d = lookDir(yaw, pitch);
    // ground point in view: where the ray meets y = 0, at most 140 m ahead, at least 25 m
    const t = d[1] < -0.02 ? Math.min(140, Math.max(25, -pos.y / d[1])) : 140;
    focus.set(pos.x + d[0] * t, Math.max(0, pos.y + d[1] * t), pos.z + d[2] * t);
    if (phase === 'on') { camera.position.copy(pos); camera.quaternion.copy(freeQuat); camera.updateMatrixWorld(); return; }
    outT += dt; const u = Math.min(1, outT / F.easeOut), s = u * u * (3 - 2 * u);
    camera.position.copy(pos).lerp(gamePos, s); camera.quaternion.copy(freeQuat).slerp(gameQuat, s);
    focus.lerp(gameFocus, s);
    camera.updateMatrixWorld();
    if (u >= 1) { phase = 'off'; if (game) game.paused = false; }   // arrived: the run goes on exactly where it stopped
  },
};

// ── input ──
window.addEventListener('keydown', (e) => {
  if (phase !== 'on' || driver) return;
  if (e.key === 'Shift') { keys.fast = true; return; }
  const k = KEYMAP[e.code]; if (!k || e.ctrlKey || e.metaKey) return;
  if (k !== 'fast') (keys as Record<string, number | boolean>)[k] = 1;
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') { keys.fast = false; return; }
  const k = KEYMAP[e.code]; if (k && k !== 'fast') (keys as Record<string, number | boolean>)[k] = 0;
});
window.addEventListener('blur', () => { for (const k of Object.keys(keys) as (keyof typeof keys)[]) (keys as Record<string, number | boolean>)[k] = k === 'fast' ? false : 0; });
const canvas = document.getElementById('c') as HTMLElement;
const look = (dx: number, dy: number, k: number): void => { yaw += dx * k; pitch = clampPitch(pitch - dy * k); };
canvas.addEventListener('pointerdown', (e) => {
  if (phase !== 'on' || driver) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'mouse') { mouseLook = true; lastX = e.clientX; lastY = e.clientY; body.classList.add('looking'); return; }
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); lastMid = null;
});
canvas.addEventListener('pointermove', (e) => {
  if (phase !== 'on' || driver) return;
  if (e.pointerType === 'mouse') { if (mouseLook) { look(e.clientX - lastX, e.clientY - lastY, F.lookMouse); lastX = e.clientX; lastY = e.clientY; } return; }
  const t = touches.get(e.pointerId); if (!t) return;
  const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
  if (touches.size === 1) { look(dx, dy, F.lookTouch); return; }
  // two fingers: the middle point's drag moves (up = forward), the spread of the fingers flies forward / back
  const [a, b] = [...touches.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread = Math.hypot(a.x - b.x, a.y - b.y);
  if (lastMid) {
    const mx = mid.x - lastMid.x, my = mid.y - lastMid.y, ds = spread - lastSpread, dir = lookDir(yaw, pitch), right = [Math.cos(yaw), 0, Math.sin(yaw)];
    const step = (f: number, r: number, u: number): void => { const p = clampFree([pos.x + dir[0] * f + right[0] * r, pos.y + dir[1] * f + u, pos.z + dir[2] * f + right[2] * r], obstacles); pos.set(p[0], p[1], p[2]); };
    step(ds * F.pinch, -mx * F.moveTouch, my * F.moveTouch * 0.6);
  }
  lastMid = mid; lastSpread = spread;
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, (e) => {
  const pe = e as PointerEvent; mouseLook = false; body.classList.remove('looking'); touches.delete(pe.pointerId); lastMid = null;
});
canvas.addEventListener('wheel', (e) => { if (phase !== 'on' || driver) return; e.preventDefault(); const dir = lookDir(yaw, pitch), m = -Math.sign(e.deltaY) * F.wheel; const p = clampFree([pos.x + dir[0] * m, pos.y + dir[1] * m, pos.z + dir[2] * m], obstacles); pos.set(p[0], p[1], p[2]); }, { passive: false });
