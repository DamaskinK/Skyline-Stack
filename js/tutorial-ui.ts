// The tutorial with the foreman (S0006 07): draws the steps of js/core/tutorial.ts. A speech bubble with his portrait, a pulse ring on the HUD element or the world
// object the step is about, and Majster Fero himself (assets/models/foreman.glb) standing on the site. A step that waits for a tap holds the game still; a step that waits
// for the player's action lets it run. The rules of the tutorial are in the core; nothing here changes the simulation.
import { xmasOn } from './christmas.js';
import { inXmasCampaign } from './campaign.js';
import * as THREE from 'three';
import { CFG, TUTORIAL, BTYPES } from './config.js';
import { createDialogue, type Mood } from './dialogue-ui.js';
import { Sfx } from './audio.js';
import { S, onLanguage } from './strings.js';
import { loadTutorialSeen, saveTutorialSeen, loadStorySeen, saveStorySeen } from './settings.js';
import { PROLOGUE_KEY, startKey, markSeen } from './core/story.js';
import { STEPS, begin, next, skip, onEvent, holds, canContinue, stepOf, isRunning, stored, shouldRun, type TutState, type TutEvent, type Target } from './core/tutorial.js';
import type { Game } from './game.js';
import type { RunEvent } from './types.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const HUD_TARGETS: Partial<Record<Target, () => Element | null>> = {
  combo: () => $('hCombo'), wind: () => document.querySelector('.hud.bl'), residents: () => $('hPop').parentElement, lives: () => $('hLives'),
  stability: () => $('stabBar').parentElement, slowmo: () => $('focusBar').parentElement, anchor: () => $('anchorBtn'), steady: () => $('steadyBtn'), next: () => $('hNext').parentElement,   // the right-hand panel
};

/** Steps about the right-hand HUD panel: on a phone the text box moves to the top so it does not cover what it points at. */
const PANEL_TARGETS: Target[] = ['stability', 'slowmo', 'anchor', 'steady', 'next'];

/** The tutorial is off for browser automation (Playwright and friends set navigator.webdriver) unless the page is opened with ?tutorial=1; ?tutorial=0 turns it off for anyone. */
export function tutorialAllowed(): boolean {
  const q = new URLSearchParams(location.search).get('tutorial');
  if (q === '0') return false;
  if (q === '1') return true;
  return !navigator.webdriver;
}

export interface StoryIntro { keys: string[]; lines: string[]; mood: Mood }

export function createTutorial(game: Game) {
  let st: TutState | null = null;          // null: no tutorial is running
  let run: Game['run'] = null;                 // the run it belongs to: a new run (restart, menu) ends it without marking it seen
  let afterStory = false;                    // the story just introduced Fero: the welcome step skips the introduction
  let intro: StoryIntro | null = null, introIdx = 0, introKeys: string[] = [];   // story prologue + Terasa briefing folded into the same Fero visit
  let shown = '', shownStep = '', heldByMe = false, session = 0;
  const tut = $('tut'), ring = $('tutRing'), line = $('tutLine'), box = $('tutBox'), progEl = $('tutProg'), tapEl = $('tutTap'), nextBtn = $<HTMLButtonElement>('tutNext'), skipBtn = $('tutSkip');
  const labels = (): void => { $('tutName').textContent = S.tutorial.name; skipBtn.textContent = S.tutorial.skip; };
  labels();

  // ── the dialogue: the live foreman and the typing text (js/dialogue-ui.ts) ──
  const dlg = createDialogue({ canvas: $<HTMLCanvasElement>('tutFig'), line, panel: box, spot: $('tutSpot') });

  // ── world to screen ──
  const v3 = new THREE.Vector3();
  function projectWorld(x: number, y: number, z: number): { x: number; y: number; dist: number; inView: boolean } | null {
    const cam = game.camera; if (!cam) return null;
    v3.set(x, y, z); const dist = cam.position.distanceTo(v3); v3.project(cam);
    if (v3.z > 1) return null;
    return { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight, dist, inView: Math.abs(v3.x) <= 1.1 && Math.abs(v3.y) <= 1.1 };
  }
  function ringAtWorld(x: number, y: number, z: number, width: number): boolean {
    const p = projectWorld(x, y, z); if (!p || !p.inView || !game.camera) return false;
    const px = width * innerHeight / (2 * p.dist * Math.tan(THREE.MathUtils.degToRad(game.camera.fov / 2)));
    setRing(p.x, p.y, Math.max(TUTORIAL.ringMin, px), Math.max(TUTORIAL.ringMin, px), false);
    return true;
  }
  function targetScreenPoint(target: Target): { x: number; y: number } | null {
    const T = game.tower, b = game.blockView;
    if (target === 'block' && b && game.block) { const p = projectWorld(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z); return p ? { x: p.x, y: p.y } : null; }
    if (target === 'marker' && T) { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; const p = projectWorld(top.x, T.topY(), top.z); return p ? { x: p.x, y: p.y } : null; }
    const el = HUD_TARGETS[target]?.();
    if (el) { const r = el.getBoundingClientRect(); if (r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    return null;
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
    if (target === 'block' && b && game.block) on = ringAtWorld(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, CFG.W * TUTORIAL.blockRing);
    else if (target === 'marker' && T) { const top = T.n ? T.top() : { x: T.bx, z: T.bz }; on = ringAtWorld(top.x, T.topY(), top.z, CFG.W * TUTORIAL.blockRing); }
    else { const el = HUD_TARGETS[target]?.(); if (el) { const r = el.getBoundingClientRect(); if (r.width) { const w = Math.max(TUTORIAL.ringMin, r.width + TUTORIAL.ringPad * 2), h = Math.max(TUTORIAL.ringMin, r.height + TUTORIAL.ringPad * 2); setRing(r.left + r.width / 2, r.top + r.height / 2, w, h, true); on = true; } } }
    if (!on) ring.classList.remove('on');
  }

  // ── steps ──
  // S0037: the language can change in the pause of a step that waits for the player: the line is shown again, whole
  onLanguage(() => { labels(); if (st && !intro && !dlg.entering()) { if (dlg.typing()) dlg.finish(); render(true); } });
  function holdGame(on: boolean): void {
    if (on && !game.paused) { game.paused = true; heldByMe = true; game.keys.focus = false; }
    else if (!on && heldByMe) { game.paused = false; heldByMe = false; }
  }
  function markIntroSeen(): void {
    if (!introKeys.length) return;
    saveStorySeen(introKeys.reduce((acc, k) => markSeen(acc, k), loadStorySeen()));
    introKeys = [];
  }
  function renderIntro(): void {
    if (!st || !intro) return;
    progEl.hidden = true; progEl.textContent = '';
    nextBtn.hidden = true; nextBtn.textContent = S.story.next;
    skipBtn.hidden = false; skipBtn.textContent = S.story.skipEpilogue;
    tapEl.textContent = '';
    tut.classList.toggle('hold', true);
    holdGame(true); box.classList.remove('up'); ring.classList.remove('on');
    dlg.say(intro.lines[introIdx], { clip: 'talk', mood: intro.mood, point: null, onDone: () => lineDone() });
    box.classList.toggle('typing', dlg.typing());
  }
  function render(relabel = false): void {
    const s = st, d = s && stepOf(s);
    if (!s || !d) return;
    const total = STEPS.length, last = s.step === total - 1;
    let text = d.id === 'done' ? S.tutorial.done(game.plotDef?.target ?? 12) : (d.id === 'welcome' && afterStory ? S.tutorial.steps.welcomeAfterStory : d.id === 'welcome' && xmasOn() ? S.xmas.tutorialWelcome : S.tutorial.steps[d.id]);
    if (d.id === 'nextblock') text += ' ' + S.tutorial.kinds(Object.values(S.names.block).map((t) => t.label));
    const stuck = !holds(s) && canContinue(s);
    if (stuck) text += ' ' + S.tutorial.stuck;
    progEl.hidden = false; progEl.textContent = S.tutorial.progress(s.step + 1, total);
    nextBtn.hidden = !canContinue(s); nextBtn.textContent = last ? S.tutorial.go : holds(s) ? S.tutorial.next : S.tutorial.cont;
    tut.classList.toggle('hold', holds(s)); skipBtn.hidden = last; skipBtn.textContent = S.tutorial.skip;
    holdGame(holds(s)); box.classList.toggle('up', PANEL_TARGETS.includes(d.target));
    // the same step re-rendered because "Continue" appeared: keep what is typed, only the text grows; a new step starts a fresh line
    const key = `${s.step}`;
    if (key !== shownStep) {
      shownStep = key; nextBtn.hidden = true; tapEl.textContent = '';
      const target = d.target;
      const point = target === 'none' || target === 'foreman' ? null : () => targetScreenPoint(target);
      dlg.say(text, { clip: d.clip, mood: d.mood, point, onDone: () => lineDone() });
      if (d.id === 'perfect') dlg.react('surprised', 0.55);
      else if (d.clip === 'thumbsup') dlg.react('thumbsup', 0.65);
      else if (d.clip === 'facepalm') dlg.react('facepalm', 0.75);
    }
    else if ((stuck || relabel) && !dlg.typing()) dlg.show(text);
    shown = `${s.step}|${stuck}`;
    box.classList.toggle('typing', dlg.typing());
  }
  /** The line is typed: the buttons and the "tap" cue appear. */
  function lineDone(): void {
    if (!st) return;
    box.classList.remove('typing');
    nextBtn.hidden = !canContinue(st);
    tapEl.textContent = holds(st) ? S.tutorial.tapHint : '';
    if (!nextBtn.hidden && holds(st)) nextBtn.focus({ preventScroll: true });
  }
  function end(fast = false, immediate = false): void {
    if (st) {
      saveTutorialSeen(stored(st));
      if (stored(st).done) {
        markIntroSeen();
        // S0012 02: when Christmas greeting merged into the tutorial, mark prologue + Terasa briefing seen so Fero does not greet again.
        if (!inXmasCampaign() && xmasOn() && !afterStory && game.plotId === TUTORIAL.plotId) {
          saveStorySeen(markSeen(markSeen(loadStorySeen(), PROLOGUE_KEY), startKey(TUTORIAL.plotId)));
        }
      }
    }
    run?.setTutorialEase(false);
    session++;
    st = null; run = null; intro = null; introIdx = 0; introKeys = []; shown = ''; shownStep = ''; progEl.hidden = false; skipBtn.textContent = S.tutorial.skip; ring.classList.remove('on'); tut.classList.remove('hold'); holdGame(false);
    if (immediate) { tut.hidden = true; dlg.close(); return; }
    const g = session;
    void dlg.exit(fast).then(() => { if (!st && session === g) tut.hidden = true; });
  }
  function advance(): void {
    if (!st) return;
    if (intro) {
      Sfx.ui();
      introIdx++;
      if (introIdx < intro.lines.length) { renderIntro(); return; }
      markIntroSeen();
      intro = null; introIdx = 0; afterStory = true;
      render();
      return;
    }
    const was = st.step; st = next(st); Sfx.ui(); if (!isRunning(st)) { end(false); return; } if (st.step !== was) render();
  }
  function doSkip(): void { if (!st) return; st = skip(st); Sfx.uiBack(); end(true); }

  tut.addEventListener('click', (e) => {
    if (!st) return;
    if (dlg.entering()) { dlg.skipEnter(); return; }
    const t = e.target as Element;
    if (t.closest('#tutSkip')) { doSkip(); return; }
    if (t.closest('#tutNext')) { if (!dlg.finish()) advance(); return; }
    if (t.closest('#tutBack, #tutBox') && (holds(st) || dlg.typing())) { if (!dlg.finish()) advance(); }   // a tap while typing shows the whole line; the next one goes on
  });
  // while a tap step holds the game: Space and Enter go on, every other key is kept from the game (no pause, no free camera, no drop)
  window.addEventListener('keydown', (e) => {
    if (!st || !holds(st)) return;
    if (dlg.entering()) {
      if (e.code === 'Space' || e.key === 'Enter') dlg.skipEnter();
      if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.code === 'Space' || e.key === 'Enter') { if ((e.target as Element | null)?.closest?.('#tutSkip')) doSkip(); else if (!dlg.finish()) advance(); }
    if (e.key !== 'Tab') { e.preventDefault(); e.stopPropagation(); }
  }, true);

  return {
    /** True when the tutorial is about to run on the current plot (never inside the post-epilogue Christmas campaign). */
    willRun: (): boolean => !inXmasCampaign() && tutorialAllowed() && shouldRun(loadTutorialSeen(), { mode: game.mode, cityId: game.cityId, plotId: game.plotId }),
    /** Called when a run starts (the HUD shows): begins the tutorial on a first Terasa run, optionally leading with the unseen story intro in the same Fero visit. */
    maybeStart(afterStoryPlayed = false, storyIntro: StoryIntro | null = null): void {
      afterStory = afterStoryPlayed;
      if (st) end(true, true);
      if (inXmasCampaign() || !tutorialAllowed() || !shouldRun(loadTutorialSeen(), { mode: game.mode, cityId: game.cityId, plotId: game.plotId })) return;
      const useIntro = !afterStoryPlayed && !xmasOn() && !!storyIntro && storyIntro.lines.length > 0;
      intro = useIntro ? storyIntro : null; introIdx = 0; introKeys = useIntro ? [...storyIntro!.keys] : [];
      st = begin(); run = game.run; tut.hidden = false;
      run?.setTutorialEase(true);
      const g = ++session;
      tut.classList.toggle('hold', holds(st)); holdGame(holds(st));
      void dlg.enter().then(() => { if (st && session === g) { if (intro) renderIntro(); else render(); } });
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
      if (!isRunning(st)) { end(false); return; }
      if (st.step !== was || `${st.step}|${!holds(st) && canContinue(st)}` !== shown) render();
      if (ev.type === 'land') {
        if (ev.kind === 'perfect') dlg.react(ev.combo >= 2 ? 'cheer' : 'thumbsup', 1.0);
        else if (ev.kind === 'risky') dlg.react('worried', 1.15);
      } else if (ev.type === 'lifeLost') {
        dlg.react('facepalm', 1.25);
      }
    },
    /** Every frame, also while the game holds still. */
    update(rdt: number): void {
      if (st && (game.state !== 'play' || game.run !== run)) { end(true, true); return; }   // the run was left or restarted: close immediately
      if (!st && dlg.isOpen() && game.state !== 'play') { tut.hidden = true; dlg.close(); return; }
      dlg.update(rdt);
      const d = st && stepOf(st); if (d && !intro && !dlg.entering()) drawRing(d.target);
    },
    /** Settings: play it again; the next first-run check finds it unseen. */
    replay(): void { saveTutorialSeen({ v: 1, done: false }); },
    active: (): boolean => !!st,
  };
}
