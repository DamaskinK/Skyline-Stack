// The tutorial with the foreman (S0006 07): draws the steps of js/core/tutorial.ts. A speech bubble with his portrait, a pulse ring on the HUD element or the world
// object the step is about, and Majster Fero himself (assets/models/foreman.glb) standing on the site. A step that waits for a tap holds the game still; a step that waits
// for the player's action lets it run. The rules of the tutorial are in the core; nothing here changes the simulation.
import * as THREE from 'three';
import { CFG, TUTORIAL, camOffset } from './config.js';
import { scene } from './world.js';
import { loadGltf } from './assets.js';
import { Sfx } from './audio.js';
import { S } from './strings.js';
import { loadTutorialSeen, saveTutorialSeen } from './settings.js';
import { STEPS, begin, next, skip, onEvent, holds, canContinue, stepOf, isRunning, stored, shouldRun, type TutState, type TutEvent, type Target } from './core/tutorial.js';
import type { Game } from './game.js';
import type { RunEvent } from './types.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const HUD_TARGETS: Partial<Record<Target, () => Element | null>> = {
  combo: () => $('hCombo'), wind: () => document.querySelector('.hud.bl'), residents: () => $('hPop').parentElement, lives: () => $('hLives'),
};

/** The tutorial is off for browser automation (Playwright and friends set navigator.webdriver) unless the page is opened with ?tutorial=1; ?tutorial=0 turns it off for anyone. */
export function tutorialAllowed(): boolean {
  const q = new URLSearchParams(location.search).get('tutorial');
  if (q === '0') return false;
  if (q === '1') return true;
  return !navigator.webdriver;
}

export function createTutorial(game: Game) {
  let st: TutState | null = null;          // null: no tutorial is running
  let run: unknown = null;                 // the run it belongs to: a new run (restart, menu) ends it without marking it seen
  let shown = '', heldByMe = false;
  const tut = $('tut'), ring = $('tutRing'), line = $('tutLine'), nextBtn = $<HTMLButtonElement>('tutNext'), skipBtn = $('tutSkip');
  $('tutName').textContent = S.tutorial.name; skipBtn.textContent = S.tutorial.skip; $<HTMLImageElement>('tutFace').alt = S.tutorial.portraitAlt;

  // ── the 3D foreman ──
  let fig: THREE.Object3D | null = null, mixer: THREE.AnimationMixer | null = null, lod0: THREE.Object3D | null = null, lod1: THREE.Object3D | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let clip = '', loading: Promise<void> | null = null;
  function loadFigure(): Promise<void> {
    return loading ??= loadGltf('assets/models/foreman.glb').then((g) => {
      fig = g.scene; mixer = new THREE.AnimationMixer(fig);
      lod0 = fig.getObjectByName('foreman_LOD0') ?? null; lod1 = fig.getObjectByName('foreman_LOD1') ?? null;
      fig.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; } });
      for (const a of g.animations) actions.set(a.name, mixer.clipAction(a));
      fig.scale.setScalar(TUTORIAL.foremanScale); fig.visible = false; scene.add(fig);
    }).catch(() => { loading = null; /* no figure: the bubble and its portrait carry the tutorial */ });
  }
  function play(name: string): void {
    const a = actions.get(name); if (!a || name === clip) return;
    const prev = actions.get(clip);
    a.reset().play(); if (prev) prev.crossFadeTo(a, TUTORIAL.fade, false); clip = name;
  }
  const off = new THREE.Vector3();
  function place(): void {
    const T = game.tower; if (!fig || !T) return;
    const o = camOffset(game.camMode, game.plotDef?.camYaw ?? 0, game.plotDef?.camScale ?? 1);
    const a = ((game.camera && game.camera.aspect < 1 ? TUTORIAL.foremanTurnTall : TUTORIAL.foremanTurn) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), len = Math.hypot(o[0], o[2]) || 1;
    const dx = (o[0] * c - o[2] * s) / len, dz = (o[0] * s + o[2] * c) / len;
    fig.position.set(T.bx + dx * TUTORIAL.foremanDist, 0, T.bz + dz * TUTORIAL.foremanDist);
    // he faces the camera, turned a little toward the tower so he seems to talk to the player and to point at the work
    const toCam = Math.atan2(o[0], o[2]), toTower = Math.atan2(-dx, -dz);
    let d = toTower - toCam; d = Math.atan2(Math.sin(d), Math.cos(d));
    fig.rotation.y = toCam + d * TUTORIAL.foremanFace;
  }

  // ── world to screen ──
  const v3 = new THREE.Vector3();
  function ringAtWorld(x: number, y: number, z: number, width: number): boolean {
    const cam = game.camera; if (!cam) return false;
    v3.set(x, y, z); const dist = cam.position.distanceTo(v3); v3.project(cam);
    if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) return false;
    const px = width * innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    setRing((v3.x + 1) / 2 * innerWidth, (1 - v3.y) / 2 * innerHeight, Math.max(TUTORIAL.ringMin, px), Math.max(TUTORIAL.ringMin, px), false);
    return true;
  }
  let rx = -1, ry = -1, rw = -1, rh = -1;
  function setRing(x: number, y: number, w: number, h: number, rect: boolean): void {
    if (Math.abs(x - rx) > 0.4 || Math.abs(y - ry) > 0.4 || Math.abs(w - rw) > 0.4 || Math.abs(h - rh) > 0.4) {
      rx = x; ry = y; rw = w; rh = h;
      ring.style.width = `${w}px`; ring.style.height = `${h}px`; ring.style.margin = `${-h / 2}px 0 0 ${-w / 2}px`; ring.style.transform = `translate(${x}px, ${y}px)`;
    }
    ring.classList.toggle('rect', rect); ring.classList.add('on');
  }
  function drawRing(target: Target): void {
    let on = false;
    const T = game.tower, b = game.blockView;
    if (target === 'foreman' && fig && fig.visible) on = ringAtWorld(fig.position.x, fig.position.y + 1.4 * TUTORIAL.foremanScale, fig.position.z, 3.2 * TUTORIAL.foremanScale);
    else if (target === 'block' && b && game.block) on = ringAtWorld(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, CFG.W * TUTORIAL.blockRing);
    else if (target === 'marker' && T) { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; on = ringAtWorld(top.x, T.topY(), top.z, CFG.W * TUTORIAL.blockRing); }
    else { const el = HUD_TARGETS[target]?.(); if (el) { const r = el.getBoundingClientRect(); if (r.width) { const w = Math.max(TUTORIAL.ringMin, r.width + TUTORIAL.ringPad * 2), h = Math.max(TUTORIAL.ringMin, r.height + TUTORIAL.ringPad * 2); setRing(r.left + r.width / 2, r.top + r.height / 2, w, h, true); on = true; } } }
    if (!on) ring.classList.remove('on');
  }

  // ── steps ──
  function holdGame(on: boolean): void {
    if (on && !game.paused) { game.paused = true; heldByMe = true; game.keys.focus = false; }
    else if (!on && heldByMe) { game.paused = false; heldByMe = false; }
  }
  function render(): void {
    const s = st, d = s && stepOf(s);
    if (!s || !d) return;
    const total = STEPS.length, last = s.step === total - 1;
    const text = d.id === 'done' ? S.tutorial.done(game.plotDef?.target ?? 12) : S.tutorial.steps[d.id];
    const stuck = !holds(s) && canContinue(s);
    line.textContent = stuck ? `${text} ${S.tutorial.stuck}` : text;
    $('tutProg').textContent = S.tutorial.progress(s.step + 1, total);
    nextBtn.hidden = !canContinue(s); nextBtn.textContent = last ? S.tutorial.go : holds(s) ? S.tutorial.next : S.tutorial.cont;
    tut.classList.toggle('hold', holds(s)); skipBtn.hidden = last;
    holdGame(holds(s)); play(d.clip);
    shown = `${s.step}|${stuck}`;
    if (!nextBtn.hidden && holds(s)) nextBtn.focus({ preventScroll: true });
  }
  function end(): void {
    if (st) saveTutorialSeen(stored(st));
    st = null; run = null; shown = ''; tut.hidden = true; ring.classList.remove('on'); holdGame(false);
    if (fig) { fig.visible = false; clip = ''; }
  }
  function advance(): void { if (!st) return; const was = st.step; st = next(st); Sfx.ui(); if (!isRunning(st)) { end(); return; } if (st.step !== was) render(); }
  function doSkip(): void { if (!st) return; st = skip(st); Sfx.uiBack(); end(); }

  tut.addEventListener('click', (e) => {
    if (!st) return;
    const t = e.target as Element;
    if (t.closest('#tutSkip')) { doSkip(); return; }
    if (t.closest('#tutNext') || (holds(st) && t.closest('#tutBack, #tutBox'))) advance();
  });
  // while a tap step holds the game: Space and Enter go on, every other key is kept from the game (no pause, no free camera, no drop)
  window.addEventListener('keydown', (e) => {
    if (!st || !holds(st)) return;
    if (e.code === 'Space' || e.key === 'Enter') { if ((e.target as Element | null)?.closest?.('#tutSkip')) doSkip(); else advance(); }
    if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }
  }, true);

  return {
    /** Called when a run starts (the HUD shows): begins the tutorial on a first Terasa run. */
    maybeStart(): void {
      if (st) end();
      if (!tutorialAllowed() || !shouldRun(loadTutorialSeen(), { mode: game.mode, cityId: game.cityId, plotId: game.plotId })) return;
      st = begin(); run = game.run; tut.hidden = false;
      void loadFigure().then(() => { if (st && fig) { place(); fig.visible = true; play(stepOf(st)?.clip ?? 'idle'); } });
      render();
    },
    /** Every run event, from Game.handle. */
    event(ev: RunEvent): void {
      if (!st) return;
      let e: TutEvent | null = null;
      if (ev.type === 'drop') e = { type: 'drop' };
      else if (ev.type === 'land') e = { type: 'land', kind: ev.kind, combo: ev.combo };
      else if (ev.type === 'lifeLost') e = { type: 'lifeLost' };
      if (!e) return;
      const was = st.step; st = onEvent(st, e);
      if (!isRunning(st)) { end(); return; }
      if (st.step !== was || `${st.step}|${!holds(st) && canContinue(st)}` !== shown) render();
    },
    /** Every frame, also while the game holds still. */
    update(rdt: number): void {
      if (!st) return;
      if (game.state !== 'play' || game.run !== run) { end(); return; }   // the run was left or restarted: the tutorial starts again next time
      if (mixer) mixer.update(rdt);
      if (fig && fig.visible) {
        place();
        const near = game.camera ? game.camera.position.distanceTo(fig.position) < TUTORIAL.lodNear : true;
        if (lod0) lod0.visible = near; if (lod1) lod1.visible = !near;
      }
      const d = stepOf(st); if (d) drawRing(d.target);
    },
    /** Settings: play it again; the next first-run check finds it unseen. */
    replay(): void { saveTutorialSeen({ v: 1, done: false }); },
    active: (): boolean => !!st,
  };
}
