// The live 3D menu (S0005 01): the Kosice plots take turns behind the menu screens, each with one camera path.
// A location is swapped like this: its files and extract are already in the cache, the screen fades to black (0.6 s),
// the scene is built and its shaders compiled while it is black, two frames are drawn, then the screen fades back in.
// So a half-built frame is never shown and nothing pops in. (Building in slices into a second group was not done: the level
// scene also sets the global traffic, tram, people and environment state, which cannot live twice.)
import * as THREE from 'three';
import { renderer, scene, camera } from './world.js';
import { loadPlotExtract } from './assets.js';
import { menuPose, frameRight, menuShot, menuShots, MENU_ORDER, MENU_PATH_SECONDS } from './core/menu-path.js';
import { plotBoxes, lifted } from './core/menu-clear.js';
import type { Box } from './core/menu-clear.js';
import { KOSICE_LANDMARKS } from './core/landmark-sites.js';
import { plotOffset, hasCachedPlot } from './level-scene.js';
import { cityById } from './levels.js';
import { Christmas } from './christmas.js';
import type { OsmExtract, Plot } from './types.js';
import type { Pose } from './core/intro-path.js';
import type { Game } from './game.js';
import { Stills } from './plot-stills.js';
import { showDistrictTowers } from './district-towers.js';
import { loadDistrictProgress } from './settings.js';
import { cityProgress } from './core/district-progress.js';

const CITY = 'kosice', FADE_MS = 600;
const GL_CHECK = typeof location !== 'undefined' && /[?&]glcheck\b/.test(location.search);
// Skip synchronous gl.getProgramInfoLog/getShaderInfoLog stalls on first draw of valid shaders (~500-880 ms on boot). Pass ?glcheck to re-enable.
if (!GL_CHECK) renderer.debug.checkShaderErrors = false;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frames = (n: number): Promise<void> => new Promise((r) => { const f = (): void => { if (--n <= 0) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });

let game: Game, $veil: HTMLElement;
let ready = false, failed = false, held = false, wasMenu = false, owns = false;
let idx = 0, showing = 0, pt = 0, swapping: Promise<void> | null = null, booting: Promise<void> | null = null;
const counts = { swaps: 0, lastBuildMs: 0, lastCompileMs: 0, boot: {} as Record<string, number> };

const shot = () => menuShot(MENU_ORDER[idx], showing);
const boxesByPlot = new Map<string, Box[]>();
let boxes: Box[] = [], forced: { shot: number; u: number } | null = null;
// obstacles of the plot on show: the extract's footprints, the landmark hulls (city frame minus the plot's offset) and the crane
async function loadBoxes(plotId: string): Promise<Box[]> {
  const hit = boxesByPlot.get(plotId);
  if (hit) { boxes = hit; return hit; }
  try {
    const ex = (await loadPlotExtract(CITY, plotId)) as OsmExtract & { buildings: { p: number[]; h?: number; lv?: number }[] };
    const plot = cityById(CITY)?.district?.plots.find((q) => q.id === plotId) as Plot, off = plotOffset(CITY, plot);
    const out = plotBoxes(ex.buildings, Object.values(KOSICE_LANDMARKS).map((r) => r.map((v, i) => v - (i % 2 ? off.z : off.x))));
    boxesByPlot.set(plotId, out);
    boxes = out;
    return out;
  } catch { boxes = []; return []; }
}
const XMAS_RESUME_KEY = 'skyline_xmas_resume';
function resumeTarget(): { idx: number; resuming: boolean } {
  try {
    const raw = sessionStorage.getItem(XMAS_RESUME_KEY);
    if (!raw) return { idx: 0, resuming: false };
    const r = JSON.parse(raw) as { city?: unknown; plot?: unknown } | null;
    const i = r?.city === CITY && typeof r.plot === 'string' ? MENU_ORDER.indexOf(r.plot) : -1;
    return { idx: i >= 0 ? i : 0, resuming: true };
  } catch { return { idx: 0, resuming: false }; }
}
const veil = (on: boolean): void => { $veil.classList.toggle('slow', true); $veil.classList.toggle('on', on); };
const prefetch = (i: number): void => { loadPlotExtract(CITY, MENU_ORDER[i % MENU_ORDER.length]).catch(() => {}); };
const prefetchRest = (skipIdx: number): void => {
  for (let k = 0; k < MENU_ORDER.length; k++) if (k !== skipIdx) prefetch(k);
};

// Everything a scene needs on the GPU before the camera may fly through it. Three.js uploads a mesh's buffers and textures and links its
// shader at the first frame the mesh is inside the view, not before: `compile` only links programs. A flight over a city then
// stalled for 50-80 ms each time a new block of houses, roofs or trees came into view for the first time (96 texture uploads and 7 new
// programs in one flight), and what was drawn in those frames was stale. So the scene is drawn once with culling off, under the black veil.
// Three's own `compileAsync` polls the programs from a timer and throws there when a material lost its program meanwhile (a disposed material of the scene
// that was just replaced): the throw is outside its promise, so the promise never settles and a plot start hung behind the black veil forever (S0006 19).
// So the programs are polled here: a material without a program counts as done, and the wait is capped.
const PROGRAM_WAIT_MS = 8000;
interface Linked { isReady(): boolean }
// Compile against a HalfFloat render target matching post.ts's EffectComposer target (LinearSRGBColorSpace, NoToneMapping).
// Compiling with renderTarget === null builds srgb + ACESFilmic variants that post.ts never draws, compiling every city shader twice.
let compileRT: THREE.WebGLRenderTarget | null = null;
async function linkPrograms(): Promise<void> {
  compileRT ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const prevRT = renderer.getRenderTarget();
  renderer.setRenderTarget(compileRT);
  let mats: Set<THREE.Material>;
  try { mats = (renderer as unknown as { compile(s: THREE.Scene, c: THREE.Camera): Set<THREE.Material> }).compile(scene, camera); }
  finally { renderer.setRenderTarget(prevRT); }
  const props = (renderer as unknown as { properties: { get(o: unknown): { currentProgram?: Linked } } }).properties, t0 = performance.now();
  while (mats.size && performance.now() - t0 < PROGRAM_WAIT_MS) {
    for (const m of mats) { const prog = props.get(m).currentProgram; if (!prog || prog.isReady()) mats.delete(m); }
    if (mats.size) await wait(10);
  }
}
async function compile(warmFrames = 3): Promise<void> {
  const t0 = performance.now();
  try { await linkPrograms(); } catch { /* the first frames compile what is left */ }
  const culled: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o.frustumCulled && ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine)) { culled.push(o); o.frustumCulled = false; } });
  await frames(warmFrames);
  for (const o of culled) o.frustumCulled = true;
  counts.lastCompileMs = performance.now() - t0;
}

// Fade out, activate pre-built plot `i` (or build & compile on a cache miss), fade in. Resolves when the new location is on screen.
// S0017 04: the menu flies over the district as the player built it: every finished plot shows its real tower, also the plot on show
const ownTowers = (pid: string): void => { showDistrictTowers(CITY, pid, cityProgress(loadDistrictProgress(), CITY).plots, { withCurrent: true }); };
function swapTo(i: number): Promise<void> {
  if (swapping) return swapping;
  swapping = (async () => {
    const pid = MENU_ORDER[i], cached = hasCachedPlot(CITY, pid) && !Christmas.stale();
    veil(true); await wait(FADE_MS);
    const t0 = performance.now();
    idx = i; owns = false;
    await game.loadPlot(CITY, pid); ownTowers(pid);
    counts.lastBuildMs = performance.now() - t0;
    await loadBoxes(pid);
    if (!cached) await compile(1);
    else counts.lastCompileMs = 0;
    pt = 0; owns = true; counts.swaps++;
    await frames(cached ? 1 : 2);           // drawn under the black, so the first visible frame is already warm
    Stills.request(pid); await frames(cached ? 1 : 2);   // the picture of this plot for the loader between plots
    veil(false); await wait(FADE_MS);
    if (!cached) prefetch(i + 1);
  })().finally(() => { swapping = null; });
  return swapping;
}

// The scene on screen may have been built by someone else (a plot was played, the debug loader): take it over where it stands.
function adopt(): void {
  const at = game.levelId === CITY ? MENU_ORDER.indexOf(game.loadedPlotId ?? '') : -1;
  if (at < 0) { void swapTo(0); return; }
  idx = at; pt = 0; owns = true; prefetch(idx + 1); void loadBoxes(MENU_ORDER[at]);
}

export const menuWorld = {
  get failed(): boolean { return failed; },
  get ready(): boolean { return ready; },
  get stats() { return { ...counts, boot: counts.boot, plot: MENU_ORDER[idx], shot: shot().name, busy: !!swapping, t: pt }; },
  // Builds and warms only the opening Kosice plot (or the resumed plot after a Christmas reload) behind #boot so startup
  // stays fast; the remaining extracts prefetch in the background and other plots build on first swap under the black veil.
  // `setP(0..1)` drives the bar. If it cannot be built the pixel panorama (#menuBg) is the fallback.
  async boot(g: Game, setP: (p: number) => void): Promise<void> {
    game = g; $veil = document.getElementById('veil') as HTMLElement;
    const run = (async () => {
      try {
        const { idx: startIdx, resuming } = resumeTarget();
        idx = startIdx; const pid = MENU_ORDER[idx]; setP(0.04);
        const t0 = performance.now(); let tApply = 0;
        const firstExtract = loadPlotExtract(CITY, pid).catch(() => null);
        if (held) return;
        await game.loadPlot(
          CITY,
          pid,
          (p) => setP(0.04 + p * 0.62),
          async () => { await firstExtract; tApply = performance.now(); counts.boot.fetchMs = tApply - t0; },
        );
        counts.boot.applyMs = performance.now() - tApply; ownTowers(pid);
        if (held) return;
        await loadBoxes(pid);
        setP(0.76); await compile(1); counts.boot.compileMs = counts.lastCompileMs;
        counts.boot.preloadMs = 0;
        if (held) return;
        setP(0.95); Stills.request(pid); await frames(1);
        if (held) return;
        setP(1); counts.boot.totalMs = performance.now() - t0;
        console.info('menu boot', JSON.stringify(counts.boot));
        owns = true; ready = true; wasMenu = true;
        if (!resuming) setTimeout(() => { if (!held) prefetchRest(idx); }, 0);
      } catch (e) {
        failed = true; console.warn('menu scene failed, using the picture', e);
        document.body.classList.add('menu-bg');
      }
    })().finally(() => { booting = null; });
    booting = run;
    return run;
  },
  // Compile the shaders of the scene on screen now (a plot that was built for a run, not by the menu).
  warm: compile,
  // A run starts from the menu: stop cycling. Resolves when a running boot preload or swap is over, so the scene can be reused or replaced safely.
  async hold(on: boolean): Promise<void> { held = on; if (on) { if (booting) await booting; if (swapping) await swapping; } },
  // True when the loaded scene is the one the menu built for this plot and nothing has changed it since.
  takeScene(city: string, plotId: string): boolean { return ready && owns && !swapping && !Christmas.stale() && city === CITY && game.levelId === CITY && game.loadedPlotId === plotId; },
  update(rdt: number): void {
    if (!ready || failed) return;
    const menu = game.state === 'menu' && !held && !game.intro;
    if (!menu) { if (game.state !== 'menu') { wasMenu = false; owns = false; } return; }
    if (!wasMenu) { wasMenu = true; adopt(); return; }
    if (swapping) { pt += rdt; return; }
    if (game.loadedPlotId !== MENU_ORDER[idx] || game.levelId !== CITY) { adopt(); return; }
    pt += rdt;
    if (pt >= MENU_PATH_SECONDS) { const next = (idx + 1) % MENU_ORDER.length; if (next === 0) showing++; void swapTo(next); }
  },
  // For the browser checks: end the current path now, so the next swap starts.
  skip(): void { pt = MENU_PATH_SECONDS; },
  // For the shot review: show plot `i`, shot `n`, `u` (0..1) into it, and stop cycling.
  async preview(i: number, n: number, u: number): Promise<void> { held = true; if (idx !== i || game.loadedPlotId !== MENU_ORDER[i]) await swapTo(i); forced = { shot: n, u }; },
  // Camera pose for this frame, or null when the live menu is not running.
  pose(aspect: number): Pose | null {
    if (!ready || failed) return null;
    const sh = forced ? menuShots(MENU_ORDER[idx])[forced.shot] : shot(), q = frameRight(menuPose(sh, forced ? forced.u * MENU_PATH_SECONDS : pt, MENU_PATH_SECONDS), aspect);
    return { p: lifted(q.p, boxes), l: q.l };   // safety net: the shots are tested to stay clear, this keeps a surprise out of the picture
  },
};
