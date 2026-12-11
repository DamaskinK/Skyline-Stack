// The foreman dialogue (S0006 52): Fero as a live 3D figure (assets/models/foreman.glb with his clips) in a small overlay canvas of his own, and a line of text that types in
// letter by letter with an original procedural voice (Sfx.blip, WebAudio, nothing downloaded). Used by the tutorial now and by the story (ticket 08) later.
// The overlay renders only while a dialogue is open, so a game without a dialogue pays nothing. Timing and blip rules are pure: js/core/typewriter.ts.
import * as THREE from 'three';
import { DIALOGUE, TUTORIAL } from './config.js';
import { loadGltf } from './assets.js';
import { Sfx } from './audio.js';
import { settings } from './settings.js';
import { schedule, shownCount, blips, blipPitch, type TypeTiming } from './core/typewriter.js';

export interface DialogueEls { canvas: HTMLCanvasElement; line: HTMLElement }

export function createDialogue(els: DialogueEls, timing?: TypeTiming) {
  let open = false, text = '', sch = schedule(''), elapsed = 0, shown = 0, done = true, onDone: (() => void) | null = null;
  // ── the figure ──
  let renderer: THREE.WebGLRenderer | null = null, scene: THREE.Scene | null = null, cam: THREE.PerspectiveCamera | null = null;
  let fig: THREE.Object3D | null = null, mixer: THREE.AnimationMixer | null = null, loading: Promise<void> | null = null, lastW = 0, lastH = 0, lastQ = '';
  const actions = new Map<string, THREE.AnimationAction>();
  let clip = '', wanted = 'idle';
  function ensureRenderer(): boolean {
    if (renderer) return true;
    try { renderer = new THREE.WebGLRenderer({ canvas: els.canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); } catch { return false; }
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(DIALOGUE.figure.fov, 1, 0.1, 50);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x6a5a48, 1.5));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.position.set(2, 3, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc0ff, 1.2); rim.position.set(-3, 2, -2); scene.add(rim);
    return true;
  }
  function loadFigure(): Promise<void> {
    if (!ensureRenderer()) return Promise.resolve();
    return loading ??= loadGltf('assets/models/foreman.glb').then((g) => {
      fig = g.scene; mixer = new THREE.AnimationMixer(fig);
      const lod1 = fig.getObjectByName('foreman_LOD1'); if (lod1) lod1.visible = false;
      fig.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false; });
      for (const a of g.animations) actions.set(a.name, mixer.clipAction(a));
      const box = new THREE.Box3().setFromObject(fig), h = Math.max(0.5, box.max.y - box.min.y), cx = (box.max.x + box.min.x) / 2, cz = (box.max.z + box.min.z) / 2;
      fig.position.set(-cx, -box.min.y, -cz); fig.rotation.y = -DIALOGUE.figure.turn;   // turned toward the text panel on his right
      scene!.add(fig);
      const d = (h * DIALOGUE.figure.fill) / (2 * Math.tan(THREE.MathUtils.degToRad(DIALOGUE.figure.fov / 2)));
      cam!.position.set(0, h * 0.5, d); cam!.lookAt(0, h * 0.5, 0);
      play(wanted);
    }).catch(() => { loading = null; /* no figure: the text panel carries the dialogue */ });
  }
  function play(name: string): void {
    wanted = name; const a = actions.get(name); if (!a || name === clip) return;
    const prev = actions.get(clip); a.reset().play(); if (prev) prev.crossFadeTo(a, TUTORIAL.fade, false); clip = name;
  }
  function fit(): void {
    if (!renderer || !cam) return;
    const w = els.canvas.clientWidth, h = els.canvas.clientHeight; if (!w || !h) return;
    const q = settings.quality, pr = Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : 2);
    if (w === lastW && h === lastH && q === lastQ) return;
    lastW = w; lastH = h; lastQ = q; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  /** The line is complete: he settles to rest and the caller is told. */
  function settle(): void { done = true; play(DIALOGUE.restClip); const f = onDone; onDone = null; f?.(); }

  return {
    /** Shows the dialogue (the canvas and the loading of the figure); `clip` is the clip he plays while the line types. */
    open(): void { open = true; void loadFigure(); },
    /** Hides it and stops rendering the overlay. */
    close(): void { open = false; text = ''; els.line.textContent = ''; done = true; onDone = null; clip = ''; },
    /** Starts typing a new line. `talk` plays while it types, then he settles to idle. */
    say(line: string, talk: string, whenDone?: () => void): void {
      text = line; sch = schedule(line, timing); elapsed = 0; shown = 0; done = !line; onDone = whenDone ?? null; els.line.textContent = ''; play(talk);
    },
    /** Shows a line at once, without typing (a line that only grew). */
    show(line: string): void { text = line; sch = schedule(line, timing); shown = line.length; els.line.textContent = line; done = true; onDone = null; },
    /** The line is typing right now. */
    typing: (): boolean => open && !done,
    /** A tap while typing: the whole line at once. Returns true when it did something. */
    finish(): boolean {
      if (done) return false;
      shown = text.length; els.line.textContent = text; settle(); return true;
    },
    /** Every frame while a dialogue may be open (also while the game holds still); rdt = real seconds. */
    update(rdt: number): void {
      if (!open) return;
      if (!done) {
        elapsed += rdt * 1000;
        const n = shownCount(sch, elapsed);
        if (n !== shown) {
          for (let i = shown; i < n; i++) if (blips(text, i, DIALOGUE.blipEvery)) Sfx.blip(blipPitch(text[i]), DIALOGUE.voice.base, DIALOGUE.voice.dur, DIALOGUE.voice.vol);
          shown = n; els.line.textContent = text.slice(0, n);
        }
        if (n >= text.length) settle();
      }
      if (mixer) mixer.update(rdt);
      if (renderer && scene && cam && fig) { fit(); renderer.render(scene, cam); }
    },
    isOpen: (): boolean => open,
  };
}
export type Dialogue = ReturnType<typeof createDialogue>;
