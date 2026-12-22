/*
 * File:    js/story-ui.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Dialogues with the foreman, the finale and the credits.
 */
// The story with the foreman (S0006 08): start-of-plot dialogue (#story), flight subtitles (#introSub), end-of-plot card (#plotStory),
// and the sunset finale over Kosice (#finale, rooftop crew, scrolling credits, Music.finale). Pure rules live in js/core/story.ts and js/core/finale-path.ts.
import { dressFero, xmasOn } from './christmas.js';
import { inXmasCampaign } from './campaign.js';
import { Fireworks } from './fireworks.js';
import * as THREE from 'three';
import { CFG, DIALOGUE, STORY, TUTORIAL } from './config.js';
import { createDialogue, type Mood } from './dialogue-ui.js';
import { Sfx } from './audio.js';
import { Music } from './music.js';
import { S, onLanguage } from './strings.js';
import { loadStorySeen, saveStorySeen, loadDistrictProgress, settings } from './settings.js';
import { loadFreshGltf } from './assets.js';
import { makePerson } from './fx.js';
import { dressWorker } from './site-life.js';
import { scene } from './world.js';
import { terrainY } from './far-ring.js';
import { plotOffset } from './level-scene.js';
import { cityById } from './levels.js';
import { cityProgress } from './core/district-progress.js';
import {
  PLOT_ORDER, FINALE_KEY, PROLOGUE_KEY, EPILOGUE_KEY, endKey, flightKey, startKey,
  startLine, prologueDue, epilogueDue, endLine, flightLine, flightLineIndex, finaleDue, markSeen, replayed,
  type StoryPlot,
} from './core/story.js';
import { buildFinale, type Waypoint } from './core/finale-path.js';
import { CityTiles } from './city-tiles.js';
import { showDistrictTowers } from './district-towers.js';
import { schedule, shownCount, blips, blipPitch } from './core/typewriter.js';
import type { ShotInfo } from './core/flight-path.js';
import type { Game, PlotGameResult } from './game.js';
import type { Level, Plot } from './types.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: unknown): string => String(s).replace(/[<>&"]/g, '');

const START_MOODS: Record<StoryPlot, Mood> = {
  terasa: 'happy',
  juzna: 'proud',
  kulturpark: 'proud',
  'hlavna-south': 'focused',
  cathedral: 'proud',
};
const CREW_HAT_COLORS = [0xf2c200, 0xff8a1f, 0xe8e8e8];

/** Story UI is off for browser automation (navigator.webdriver) unless opened with ?story=1; ?story=0 turns it off for anyone. */
export function storyAllowed(): boolean {
  const q = new URLSearchParams(location.search).get('story');
  if (q === '0') return false;
  if (q === '1') return true;
  return !navigator.webdriver;
}

export function createStory(game: Game) {
  // ── start-of-plot dialogue (#story) ──
  const storyEl = $('story'), storyBox = $('storyBox'), storyLine = $('storyLine'), storyTap = $('storyTap');
  const storyNext = $<HTMLButtonElement>('storyNext'), storySkip = $<HTMLButtonElement>('storySkip');
  const labels = (): void => { $('storyName').textContent = S.story.name; storySkip.textContent = S.story.skip; storyNext.textContent = S.story.go; };
  labels(); onLanguage(labels);   // no line of the story can be open while the language changes

  const dlg = createDialogue({ canvas: $<HTMLCanvasElement>('storyFig'), line: storyLine, panel: storyBox, spot: $('storySpot') });
  // one dialogue: the lines are said one after another (Next / Space / tap); the keys are stored as seen when it ends. `needsPlay`: it ends when the run is left (briefings); the epilogue plays on the result screen.
  interface Seq { keys: string[]; lines: string[]; mood: Mood; i: number; needsPlay: boolean; skipAll: boolean; onEnd: (() => void) | null }
  let activeStart: Seq | null = null;
  let runRef: Game['run'] = null;
  let heldByMe = false, session = 0;

  // ── flight subtitles (#introSub) & end-of-plot card (#plotStory) ──
  const sIntro = $('sIntro'), introSub = $('introSub'), introSubName = $('introSubName'), introSubText = $('introSubText');
  const plotStory = $('plotStory'), plotStoryName = $('plotStoryName'), plotStoryLine = $('plotStoryLine'), plotStoryPic = $<HTMLImageElement>('plotStoryPic');

  // ── finale (#finale) ──
  const finEl = $('finale'), finCredits = $('finCredits'), finRoll = $('finRoll');
  const finTitle = $('finTitle'), finSub = $('finSub'), finList = $('finList');
  const finBox = $('finBox'), finName = $('finName'), finLine = $('finLine'), finPic = $<HTMLImageElement>('finPic');
  const finSkip = $<HTMLButtonElement>('finSkip');

  let finActive = false, finToken = 0, finDoneCb: (() => void) | null = null;
  let crewGroup: THREE.Group | null = null, crewMixer: THREE.AnimationMixer | null = null;
  let crewWorkers: { g: THREE.Group; phase: number; ownsGeo: boolean }[] = [];
  let crewMats: THREE.Material[] = [], crewGeos: THREE.BufferGeometry[] = [];
  let curFinIdx = -1, finLineText = '', finSch = schedule(''), finLineMs = 0, finLineShown = 0, finLineDone = true;
  let finBoxH = 400, finRollH = 900, finCloseLabel = false;
  const measureFin = (): void => {
    if (!finActive) return;
    finBoxH = finCredits.clientHeight || 400;
    finRollH = finRoll.scrollHeight || 900;
  };
  window.addEventListener('resize', measureFin);

  function holdGame(on: boolean): void {
    if (on && !game.paused) { game.paused = true; heldByMe = true; game.keys.focus = false; }
    else if (!on && heldByMe) { game.paused = false; heldByMe = false; }
  }

  /** Closes the dialogue; resolves when Fero has left the screen (at once when `immediate`). */
  function endStart(fast = false, immediate = false): Promise<void> {
    session++;
    activeStart = null; runRef = null;
    storyEl.classList.remove('hold');
    storyBox.classList.remove('typing');
    holdGame(false);
    if (immediate) { storyEl.hidden = true; dlg.close(); return Promise.resolve(); }
    const g = session;
    return dlg.exit(fast).then(() => { if (!activeStart && session === g) storyEl.hidden = true; });
  }
  /** What follows a dialogue (the tutorial has a Fero of its own): it starts only after this Fero has walked off, so two never stand on screen together. */
  const thenAfter = (left: Promise<void>, a: Seq | null): void => { void left.then(() => a?.onEnd?.()); };

  function markKeys(keys: readonly string[]): void {
    let st = loadStorySeen();
    for (const k of keys) st = markSeen(st, k);
    saveStorySeen(st);
  }
  function sayLine(): void {
    const a = activeStart; if (!a) return;
    const g = ++session, last = a.i >= a.lines.length - 1;
    storyNext.hidden = true;
    storyTap.textContent = '';
    storyNext.textContent = last ? (a.skipAll ? S.story.go : S.story.next2) : S.story.next;
    storyBox.classList.add('typing');
    dlg.say(a.lines[a.i], {
      clip: 'talk', mood: a.mood,
      onDone: () => {
        if (!activeStart || session !== g) return;
        storyBox.classList.remove('typing');
        storyNext.hidden = false;
        storyTap.textContent = S.tutorial.tapHint;
        storyNext.focus({ preventScroll: true });
      },
    });
  }
  /** Next line, or the end of the dialogue: the keys are stored and the follow-up (the tutorial, the finale) starts. */
  function dismissStart(): void {
    const a = activeStart;
    if (!a) return;
    Sfx.ui();
    if (a.i < a.lines.length - 1) { a.i++; sayLine(); return; }
    markKeys(a.keys);
    thenAfter(endStart(false), a);
  }

  function skipAllStory(): void {
    let st = loadStorySeen();
    st = markSeen(st, PROLOGUE_KEY);
    for (const p of PLOT_ORDER) {
      st = markSeen(st, startKey(p));
      st = markSeen(st, flightKey(p));
      st = markSeen(st, endKey(p, 'lost'));
      st = markSeen(st, endKey(p, 'one'));
    }
    st = markSeen(st, FINALE_KEY);
    saveStorySeen(st);
    Sfx.uiBack();
    const a = activeStart;
    thenAfter(endStart(true), a);
  }
  /** "Skip" on the epilogue skips only the epilogue: the finale still runs. */
  function skipEpilogue(): void {
    const a = activeStart; if (!a) return;
    markKeys(a.keys);
    Sfx.uiBack();
    thenAfter(endStart(true), a);
  }
  const skipHit = (): void => { if (activeStart?.skipAll) skipAllStory(); else skipEpilogue(); };
  function begin(seq: Seq): void {
    activeStart = seq; runRef = game.run;
    storyEl.hidden = false;
    storyEl.classList.add('hold');
    if (seq.needsPlay) holdGame(true);
    storyNext.hidden = true;
    storySkip.hidden = false;
    storySkip.textContent = seq.skipAll ? S.story.skip : S.story.skipEpilogue;
    storyTap.textContent = '';
    const g = ++session;
    void dlg.enter().then(() => { if (activeStart === seq && session === g) sayLine(); });
  }

  storyEl.addEventListener('click', (e) => {
    if (!activeStart) return;
    if (dlg.entering()) { dlg.skipEnter(); return; }
    const t = e.target as Element;
    if (t.closest('#storySkip')) { skipHit(); return; }
    if (t.closest('#storyNext')) { if (!dlg.finish()) dismissStart(); return; }
    if (t.closest('#storyBack, #storyBox')) { if (!dlg.finish()) dismissStart(); }
  });

  window.addEventListener('keydown', (e) => {
    if (activeStart) {
      if (dlg.entering()) {
        if (e.code === 'Space' || e.key === 'Enter') dlg.skipEnter();
        if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (e.code === 'Space' || e.key === 'Enter') {
        if ((e.target as Element | null)?.closest?.('#storySkip')) skipHit();
        else if (!dlg.finish()) dismissStart();
      }
      if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (finActive && e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      closeFinale(true);
    }
  }, true);

  // ── finale helpers ──
  const finaleLines = (): readonly string[] => (xmasOn() ? S.xmas.finale : S.story.finale);
  function startFinLine(idx: number): void {
    curFinIdx = idx;
    finLineText = finaleLines()[idx] ?? '';
    finSch = schedule(finLineText);
    finLineMs = 0; finLineShown = 0; finLineDone = !finLineText;
    finLine.textContent = '';
  }

  function finishFinLine(): void {
    if (finLineDone) return;
    finLineShown = finLineText.length;
    finLine.textContent = finLineText;
    finLineDone = true;
  }

  function cleanupCrew(): void {
    crewMixer?.stopAllAction();
    crewMixer = null;
    if (crewGroup) { crewGroup.removeFromParent(); crewGroup = null; }
    for (const w of crewWorkers) {
      w.g.removeFromParent();
      if (w.ownsGeo) {
        const body = w.g.userData.body as THREE.Mesh | undefined;
        body?.geometry?.dispose();
        const mat = body?.material;
        if (mat && !Array.isArray(mat)) mat.dispose();
      }
    }
    crewWorkers = [];
    for (const g of crewGeos) g.dispose();
    for (const m of crewMats) m.dispose();
    crewGeos = []; crewMats = [];
  }

  function buildRoofCrew(faceYaw: number): void {
    cleanupCrew();
    const T = game.tower, topMesh = game.floorMeshes[game.floorMeshes.length - 1];
    const roofY = T ? T.topY() : CFG.FOUND_H;
    const crew = new THREE.Group();
    crew.name = 'finale-crew';
    if (topMesh) { crew.position.y = CFG.H / 2; topMesh.add(crew); }
    else { crew.position.set(T ? T.bx : 0, roofY, T ? T.bz : 0); scene.add(crew); }
    crewGroup = crew;

    // Small builders' timber observation terrace & safety rail on the north edge of the Deco crown (y = 0.43), clear of the stepped tiers
    const deckY = 0.43;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c7244, roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b3f52, roughness: 0.55, metalness: 0.4 });
    crewMats.push(woodMat, steelMat);
    const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): void => {
      const geo = new THREE.BoxGeometry(w, h, d);
      crewGeos.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
      crew.add(m);
    };
    addBox(3.9, 0.08, 1.38, woodMat, 0, deckY - 0.04, -2.33);
    addBox(0.14, 0.72, 1.1, steelMat, -1.4, deckY - 0.36, -2.30);
    addBox(0.14, 0.72, 1.1, steelMat, 1.4, deckY - 0.36, -2.30);
    for (const px of [-1.90, -0.64, 0.64, 1.90]) addBox(0.06, 0.84, 0.06, steelMat, px, deckY + 0.42, -2.98);
    for (const px of [-1.90, 1.90]) addBox(0.06, 0.84, 0.06, steelMat, px, deckY + 0.42, -2.28);
    for (const ry of [deckY + 0.42, deckY + 0.82]) {
      addBox(3.86, 0.05, 0.05, steelMat, 0, ry, -2.98);
      addBox(0.05, 0.05, 1.34, steelMat, -1.90, ry, -2.31);
      addBox(0.05, 0.05, 1.34, steelMat, 1.90, ry, -2.31);
    }

    const gear = scene.getObjectByName('construction-site')?.userData.gear as { hardhat: THREE.Object3D | null; vest: THREE.Object3D | null } | undefined;
    const spots = [-1.25, 0.48, 1.25];
    for (let i = 0; i < STORY.crew; i++) {
      let g = makePerson(false, { noRobe: true });
      for (let k = 0; k < 8 && (g.userData.body as THREE.Mesh).scale.x < 0.95; k++) {
        g.removeFromParent();
        const body = g.userData.body as THREE.Mesh;
        body.geometry.dispose();
        if (!Array.isArray(body.material)) body.material.dispose();
        g = makePerson(false, { noRobe: true });
      }
      const hatCol = CREW_HAT_COLORS[i % CREW_HAT_COLORS.length];
      if (gear?.hardhat) {
        dressWorker(g, gear, hatCol);
      } else {
        const capGeo = new THREE.SphereGeometry(0.15, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
        const capMat = new THREE.MeshStandardMaterial({ color: hatCol, roughness: 0.5 });
        crewGeos.push(capGeo); crewMats.push(capMat);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.y = 1.21;
        g.add(cap);
      }
      g.position.set(spots[i] ?? (i - 1) * 0.8, deckY, -2.28);
      g.rotation.y = faceYaw + (i - 1) * 0.14;
      const u = g.userData.u;
      u.uAmp.value = 0.03; u.uRaise.value = 1; u.uPhase.value = i * 1.4;
      crew.add(g);
      crewWorkers.push({ g, phase: i * 1.4, ownsGeo: true });
    }

    const token = finToken;
    void loadFreshGltf('assets/models/foreman.glb').then((gltf) => {
      if (!finActive || token !== finToken || !crewGroup) return;
      const fig = gltf.scene;
      const lod1 = fig.getObjectByName('foreman_LOD1');
      if (lod1) lod1.visible = false;
      fig.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false; });
      dressFero(fig);                                  // S0006 14: Santa hat in the Christmas version
      fig.position.set(-0.42, deckY, -2.28);
      fig.rotation.y = faceYaw;
      crewGroup.add(fig);
      crewMixer = new THREE.AnimationMixer(fig);
      const clip = gltf.animations.find((a) => a.name === 'cheer') ?? gltf.animations.find((a) => a.name === 'wave') ?? gltf.animations[0];
      if (clip) crewMixer.clipAction(clip).play();
    }).catch(() => { /* foreman fallback: crew workers still appear on roof */ });
  }

  function buildFinalePath(cityId: string, plotId: string) {
    const city = cityById(cityId) as Level;
    const plots = city.district?.plots ?? [];
    const catPlot = plots.find((p) => p.id === plotId) as Plot;
    const catOff = plotOffset(cityId, catPlot);
    const saved = cityProgress(loadDistrictProgress(), cityId).plots;
    const T = game.tower;
    const topPose = T ? T.top() : { x: 0, z: 0 };
    const roofY = T ? T.topY() : CFG.FOUND_H;
    const ground = (x: number, z: number): number => terrainY(x + catOff.x, z + catOff.z);

    // Crew stands at (topPose.x, roofY + 0.43, topPose.z - 2.28)
    const crewX = topPose.x, crewY = roofY + 0.43, crewZ = topPose.z - 2.28;
    const roofLook: [number, number, number] = [crewX, crewY + 1.15, crewZ];
    const roofPos: [number, number, number] = [
      crewX - STORY.roofBack * 0.58,
      roofY + STORY.roofUp,
      crewZ - STORY.roofBack * 0.815,
    ];
    const faceYaw = Math.atan2(roofPos[0] - crewX, roofPos[2] - crewZ);

    // Other counted towers in story order
    const others: { x: number; z: number; gy: number; h: number }[] = [];
    for (const pid of PLOT_ORDER) {
      if (pid === plotId) continue;
      const st = saved[pid];
      if (!st?.counted || st.bestHeight <= 0) continue;
      const pd = plots.find((q) => q.id === pid);
      if (!pd) continue;
      const o = plotOffset(cityId, pd);
      const tx = o.x - catOff.x, tz = o.z - catOff.z, d = Math.hypot(tx, tz);
      const gy = d < 300 ? 0 : terrainY(o.x, o.z);
      const h = CFG.FOUND_H + CFG.H * (st.tower ? st.tower.k.length : st.bestHeight);   // S0017 01: the tower as built
      others.push({ x: tx, z: tz, gy, h });
    }

    const pts: [number, number][] = [[topPose.x, topPose.z], ...others.map((t) => [t.x, t.z] as [number, number])];
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let maxSpan = 0;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        maxSpan = Math.max(maxSpan, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
      }
    }
    const halfSpan = Math.max(400, maxSpan * 0.5);
    const dx = topPose.x - cx, dz = topPose.z - cz, dl = Math.hypot(dx, dz);
    const ux = dl > 1 ? dx / dl : 0.686;
    const uz = dl > 1 ? dz / dl : -0.728;
    const ovX = topPose.x + ux * halfSpan * STORY.overviewBack;
    const ovZ = topPose.z + uz * halfSpan * STORY.overviewBack;
    const ovY = ground(ovX, ovZ) + halfSpan * STORY.overviewUp;

    const raw: Waypoint[] = [
      { p: roofPos, l: roofLook, w: 0 },
      { p: [ovX, ovY, ovZ], l: [cx, 35, cz], w: 0 },
    ];
    for (const t of others) {
      const vx = topPose.x - t.x, vz = topPose.z - t.z, vl = Math.hypot(vx, vz) || 1;
      const px = t.x + (vx / vl) * STORY.towerBack;
      const pz = t.z + (vz / vl) * STORY.towerBack;
      raw.push({ p: [px, t.gy + STORY.towerUp, pz], l: [t.x, t.gy + t.h * 0.65, t.z], w: 0 });
    }
    raw.push({ p: [...roofPos], l: [...roofLook], w: 0 });
    const wps = raw.map((w, i) => ({
      ...w,
      w: i === 0 ? 0 : Math.hypot(w.p[0] - raw[i - 1].p[0], w.p[1] - raw[i - 1].p[1], w.p[2] - raw[i - 1].p[2]),
      // S0032 02: a long leg from one tower to the next is flown low and fast, looking at the ground: at Christmas the camera looks up to the fireworks there
      lift: xmasOn() && i >= 3 && i <= others.length + 1 && Math.hypot(w.p[0] - raw[i - 1].p[0], w.p[2] - raw[i - 1].p[2]) > STORY.longLeg ? STORY.skyLift : 0,
    }));
    const minAbove = Math.min(STORY.minAbove, Math.max(12, roofY + STORY.roofUp));
    return { path: buildFinale(wps, STORY.finaleSec, ground, minAbove), faceYaw };
  }

  let fireworks: Fireworks | null = null;      // S0006 14: the New Year fireworks of the Christmas finale
  let finTowers: { cityId: string; plotId: string } | null = null;   // S0017 01: the finale shows every finished tower real
  function updateFinale(rdt: number, t: number): void {
    if (!finActive) return;
    fireworks?.update(t, game.finale?.dur, game.camera?.position);
    crewMixer?.update(rdt);
    for (const w of crewWorkers) {
      w.phase += rdt * 5.2;
      w.g.userData.u.uPhase.value = w.phase;
    }
    // Fero's finale lines (each line stays STORY.lineSec)
    const lineIdx = Math.floor(t / STORY.lineSec);
    if (lineIdx < finaleLines().length) {
      finBox.classList.remove('dlg-hide');
      if (lineIdx !== curFinIdx) startFinLine(lineIdx);
      if (!finLineDone) {
        finLineMs += rdt * 1000;
        const n = shownCount(finSch, finLineMs);
        if (n !== finLineShown) {
          for (let i = finLineShown; i < n; i++) {
            if (blips(finLineText, i, DIALOGUE.blipEvery)) {
              Sfx.blip(blipPitch(finLineText[i]), DIALOGUE.voice.base, DIALOGUE.voice.dur, DIALOGUE.voice.vol);
            }
          }
          finLineShown = n;
          finLine.textContent = finLineText.slice(0, n);
        }
        if (n >= finLineText.length) finLineDone = true;
      }
    } else {
      finBox.classList.add('dlg-hide');
    }

    // Scrolling credits (uses cached heights to avoid per-frame layout reflow)
    const u = Math.min(1, Math.max(0, t / STORY.creditsSec));
    const y = finBoxH * 0.72 + (-finRollH - finBoxH * 0.72) * u;
    finRoll.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    if ((u >= 1) !== finCloseLabel) {
      finCloseLabel = u >= 1;
      finSkip.textContent = finCloseLabel ? S.story.close : S.story.skipFinale;
    }
  }

  function closeFinale(notifyDone = false): void {
    const cb = finDoneCb;
    finDoneCb = null;
    if (!finActive && !game.finale) return;
    finActive = false;
    finToken++;
    game.finale = null;
    finEl.hidden = true;
    finBox.classList.remove('dlg-hide');
    cleanupCrew();
    fireworks?.dispose(); fireworks = null;
    if (finTowers) { showDistrictTowers(finTowers.cityId, finTowers.plotId, cityProgress(loadDistrictProgress(), finTowers.cityId).plots); finTowers = null; }
    Music.finale(false);
    if (notifyDone) cb?.();
  }

  finBox.addEventListener('click', () => { if (finActive) finishFinLine(); });
  finSkip.addEventListener('click', () => { if (finActive) { Sfx.ui(); closeFinale(true); } });

  function buildIntro(): { keys: string[]; lines: string[]; mood: Mood } | null {
    if (game.mode !== 'plot' || !storyAllowed()) return null;
    const st = loadStorySeen(), sl = startLine(st, game.cityId, game.plotId);
    const pro = prologueDue(st, game.cityId, game.plotId);
    if (!sl && !pro) return null;
    const keys: string[] = [], lines: string[] = [];
    if (pro) { keys.push(PROLOGUE_KEY); lines.push(...(inXmasCampaign() ? S.xmas.prologue : xmasOn() ? S.xmas.normalPrologue : S.story.prologue)); }
    if (sl) { keys.push(sl.key); lines.push(...(inXmasCampaign() ? S.xmas.campaignStart[sl.plot] ?? S.story.start[sl.plot] : xmasOn() ? S.xmas.start[sl.plot] ?? S.story.start[sl.plot] : S.story.start[sl.plot])); }
    return { keys, lines, mood: pro ? 'happy' : START_MOODS[sl!.plot] ?? 'happy' };
  }

  return {
    /** Story intro lines/keys due for this plot start (prologue + briefing), without opening #story — so the tutorial can deliver both in one seamless Fero visit. */
    introDue: buildIntro,

    /** Called at showHud: the prologue (first Terasa run) and the briefing of the plot, if unseen. Returns true when a dialogue started: `after` runs when it ends (the tutorial follows it on Terasa). */
    maybeStart(after: (storyPlayed: boolean) => void, tutorialWillRun = false): boolean {
      if (activeStart) endStart(true, true);
      if (game.mode !== 'plot' || !storyAllowed()) return false;
      // One Fero on the first Terasa run (S0012 02 Christmas, and unified normal Story + Tutorial): let the tutorial deliver both without walking Fero out and back in.
      if (!inXmasCampaign() && tutorialWillRun && game.cityId === TUTORIAL.cityId && game.plotId === TUTORIAL.plotId) return false;
      const intro = buildIntro();
      if (!intro) return false;
      begin({ keys: intro.keys, lines: intro.lines, mood: intro.mood, i: 0, needsPlay: true, skipAll: true, onEnd: () => after(true) });
      return true;
    },

    /** The epilogue before the finale (result screen of a won cathedral run): `after` starts the finale. False when nothing is due. */
    maybeEpilogue(cityId: string, plotId: string, counts: boolean, after: () => void): boolean {
      if (!storyAllowed() || !epilogueDue(loadStorySeen(), cityId, plotId, counts)) return false;
      if (activeStart) endStart(true, true);
      begin({ keys: [EPILOGUE_KEY], lines: [...(inXmasCampaign() ? S.xmas.epilogue : S.story.epilogue)], mood: 'proud', i: 0, needsPlay: false, skipAll: false, onEnd: after });
      return true;
    },

    /** Returns an onShot callback for flight subtitles, or null when nothing should show. */
    beginFlight(cityId: string, plotId: string, shots: readonly ShotInfo[]): ((shot: ShotInfo, index: number) => void) | null {
      this.endFlight();
      if (!storyAllowed()) return null;
      const fl = flightLine(loadStorySeen(), cityId, plotId);
      if (!fl) return null;
      const lines = S.story.fly[fl.plot];
      if (!lines?.length) return null;
      let marked = false;
      return (_shot: ShotInfo, index: number): void => {
        if (!marked) { marked = true; saveStorySeen(markSeen(loadStorySeen(), fl.key)); }
        const text = lines[flightLineIndex(shots, index)] ?? lines[0] ?? '';
        introSubName.textContent = S.story.name;
        introSubText.textContent = text;
        introSub.hidden = !text;
        sIntro.classList.toggle('has-sub', !!text);
      };
    },

    endFlight(): void {
      introSub.hidden = true;
      introSubText.textContent = '';
      sIntro.classList.remove('has-sub');
    },

    /** Fills or hides #plotStory inside #sPlot for a finished Kosice run. */
    showPlotEnd(r: PlotGameResult, cityId: string, plotId: string): void {
      plotStory.hidden = true;
      if (!storyAllowed()) return;
      const el = endLine(loadStorySeen(), cityId, plotId, { counts: r.counts, stars: r.stars, perfects: r.plot.perfects });
      if (!el) return;
      saveStorySeen(markSeen(loadStorySeen(), el.key));
      let line = S.story.end[el.plot]?.[el.variant] ?? '';
      if (el.note) line += ' ' + S.story.perfect(r.plot.perfects);
      if (xmasOn() && el.variant !== 'lost') line += S.xmas.endWon;
      if (!line) return;
      plotStoryName.textContent = S.story.name;
      plotStoryPic.alt = S.story.portraitAlt;
      plotStoryLine.textContent = line;
      plotStory.hidden = false;
    },

    shouldRunFinale(cityId: string, plotId: string, counts: boolean): boolean {
      return storyAllowed() && finaleDue(loadStorySeen(), cityId, plotId, counts);
    },

    runFinale(cityId: string, plotId: string, onDone: () => void): void {
      closeFinale(false);
      saveStorySeen(markSeen(loadStorySeen(), FINALE_KEY));
      finActive = true;
      finToken++;
      finDoneCb = onDone;

      finTitle.textContent = S.story.finaleTitle;
      finSub.textContent = S.story.finaleSub;
      finCredits.setAttribute('aria-label', S.story.creditsLabel);
      finList.innerHTML = S.story.credits.map((sec) =>
        `<div class="fin-sec"><h3>${esc(sec.h)}</h3>${sec.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`,
      ).join('');
      finName.textContent = S.story.name;
      finPic.alt = S.story.portraitAlt;
      finCloseLabel = false;
      finSkip.textContent = S.story.skipFinale;
      curFinIdx = -1;
      startFinLine(0);

      const { path, faceYaw } = buildFinalePath(cityId, plotId);
      // S0017 01: the flyover passes every finished tower close, so each one is the tower the player built (not the far silhouette of a box,
      // a lit block and a mast that stands in beyond REAL_M); back to the usual set when the finale closes
      showDistrictTowers(cityId, plotId, cityProgress(loadDistrictProgress(), cityId).plots, { allReal: true });
      finTowers = { cityId, plotId };
      buildRoofCrew(faceYaw);
      // S0017 02: the New Year show along the whole flyover, planned on its camera path, with a crescendo at the end
      if (xmasOn()) { const off = plotOffset(cityId, (cityById(cityId)?.district?.plots ?? []).find((p) => p.id === plotId) as Plot); fireworks = new Fireworks(scene, path, (x, z) => terrainY(x + off.x, z + off.z), settings.quality); }
      Music.finale(true);
      finEl.hidden = false;
      measureFin();
      updateFinale(0, 0);
      finSkip.focus({ preventScroll: true });
      // S0016: the flyover starts when the whole city corridor is built (it builds in the background during the run; here only what is left, behind the title)
      const token = finToken, fly = (): void => { if (finActive && token === finToken) game.finale = { t: 0, dur: STORY.finaleSec, path, done: () => closeFinale(true), update: updateFinale }; };
      if (CityTiles.ready(CityTiles.all())) fly(); else void CityTiles.ensure(CityTiles.all()).then(fly);
    },

    update(rdt: number): void {
      if (activeStart?.needsPlay && (game.state !== 'play' || game.run !== runRef)) { endStart(true, true); return; }
      if (!activeStart && dlg.isOpen() && game.state !== 'play') { storyEl.hidden = true; dlg.close(); return; }
      dlg.update(rdt);
    },

    closeAll(): void {
      if (activeStart) endStart(true, true);
      else if (dlg.isOpen()) { storyEl.hidden = true; dlg.close(); }
      this.endFlight();
      closeFinale(false);
    },

    replay(): void { saveStorySeen(replayed()); },
    active: (): boolean => !!activeStart,
    inFinale: (): boolean => finActive,
  };
}
