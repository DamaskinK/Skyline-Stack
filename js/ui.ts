/*
 * File:    js/ui.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Menus, settings, high scores, keyboard and touch input, the in-game HUD.
 */
// Menus, settings, scores and the in-game HUD. Screens are <section class="screen"> elements shown one at a time.
import * as THREE from 'three';
import { BUILDING_TYPES } from './building-types.js';
import { CFG, DIFFICULTY, BTYPES, WEATHER, TUTORIAL, specialFor } from './config.js';
import { createTutorial } from './tutorial-ui.js';
import { createStory } from './story-ui.js';
import { NAME_KEY, settings, setSetting, gfx, pickPreset, setGfx, enterCustom, loadScores, addScore, resetScores, loadProgress, saveLastCity, loadCustomConfig, saveCustomConfig, loadStorySeen } from './settings.js';
import { CUSTOM_LOCATIONS, CUSTOM_WEATHERS, CUSTOM_TARGETS, buildCustomRunSpec, type CustomConfig, type CustomLocationId, type CustomWeatherId, type CustomTarget } from './core/custom.js';
import { levelById, cityById, nextLevel, DISTRICT_CITIES, LEVELS } from './levels.js';
import { landmarkSpots, plotOffset } from './level-scene.js';
import { CityTiles } from './city-tiles.js';
import { buildFlight, toFrame, chooseStart, settlePose, departFrom } from './core/flight-path.js';
import type { Poi, RoutePoint, ShotInfo } from './core/flight-path.js';
import { flightRoute, POIS } from './core/flight-data.js';
import type { Pose } from './core/intro-path.js';
import { plotBoxes } from './core/menu-clear.js';
import { landmarkRings } from './core/landmark-sites.js';
import { terrainY } from './far-ring.js';
import { loadPlotExtract } from './assets.js';
import { showDistrictTowers, clearDistrictTowers } from './district-towers.js';
import { Stills } from './plot-stills.js';
import { loadDistrictProgress, isXmasUnlocked } from './settings.js';
import { campaign, switchCampaign, takeGo } from './campaign.js';
import { runAtStake, scoreAtStake, customAtStake } from './core/confirm.js';
import { XMAS_GOAL } from './core/xmas-campaign.js';
import type { XmasSetting } from './core/christmas.js';
const XMAS_RESUME = 'skyline_xmas_resume';   // sessionStorage: the plot to start again after the reload for the Christmas setting
import { cityProgress, nextPlotOf } from './core/district-progress.js';
import type { PlotRef } from './core/district-progress.js';
import { requirementText } from './district-map.js';
import { createDistrictMap } from './district-map.js';
import { Sfx } from './audio.js';
import { menuWorld } from './menu-world.js';
import { S, UI, applyStrings, onLanguage, isDefaultName } from './strings.js';
import { xmasOn, xmasWouldBe } from './christmas.js';
import { FreeCam } from './freecam.js';
import { scene } from './world.js';
import { People } from './fx.js';
import { clearDemo } from './game.js';
import type { Game, GameUi, GameMode } from './game.js';
import type { AssetError } from './assets.js';
import type { Run } from './core/run.js';
import { shownWeather } from './weather-look.js';
import { pixelIcon, heartIcon, starIcon, weatherIcon, weatherIconKinds, muteIcon, compassIcon } from './pixel-icons.js';
import type { Level, DifficultyId, District, Plot, QualityId, Settings, WeatherKind, BlockKind, BuildingTypeId } from './types.js';
import type { Gfx } from './core/gfx.js';

// The page (index.html) always has the elements the code asks for, so a missing one is a bug and fails loudly later.
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector(s) as T;
const $$ = <T extends HTMLElement = HTMLElement>(s: string): T[] => [...document.querySelectorAll<T>(s)];
const esc = (s: unknown): string => String(s).replace(/[<>&"]/g, '');

export const WX_ICONS = Object.fromEntries(weatherIconKinds.map((k) => [k, weatherIcon(k)])) as Record<WeatherKind, string>;
const HEART = heartIcon;
const STAR = starIcon;
// the names of the game's data in the chosen language, by id (js/lang/); the data's own name is the fallback
const cityName = (c: Pick<Level, 'id' | 'city'>): string => S.names.city[c.id] ?? c.city;
const countryName = (c: Pick<Level, 'id' | 'country'>): string => S.names.country[c.id] ?? c.country;
const plotName = (p: Pick<Plot, 'id' | 'name'>): string => S.names.plot[p.id] ?? p.name;
const hex = (c: number): string => '#' + c.toString(16).padStart(6, '0');

export function createUI(game: Game): GameUi {
  applyStrings();
  for (const el of $$('[data-icon]')) el.innerHTML = el.dataset.icon === 'mute' ? muteIcon() : el.dataset.icon === 'compass' ? compassIcon() : pixelIcon(el.dataset.icon as string);
  // ── screen stack ──
  let stack: string[] = [];
  let xmasPending: XmasSetting | null = null;       // S0013 03: the Christmas setting waiting for the restart warning
  function xmasClose(): void { xmasPending = null; $('#xmasWarn').hidden = true; }
  // S0024: a run in progress is thrown away only after a question, in the look of the Christmas warning. One question at a time, Cancel has the focus.
  // In the pause and on the result screen the question takes the place of the buttons, so the keys and the mouse reach nothing else; in Settings it opens under its row.
  // S0032 01: the same question stands before an unsaved score, the seen story lines and the Custom graphics values.
  let ask: { row: HTMLElement; opener: HTMLElement; hide: HTMLElement[]; act: () => void } | null = null;
  function askClose(cancel = false): void {
    if (!ask) return;
    const { row, opener, hide } = ask; ask = null; row.hidden = true; for (const el of hide) el.hidden = false;
    if (cancel) { Sfx.uiBack(); opener.focus({ preventScroll: true }); }
  }
  function askFirst(row: HTMLElement, opener: HTMLElement, text: string, yes: string, act: () => void, hide: HTMLElement[] = []): void {
    askClose(); xmasClose();
    ask = { row, opener, act, hide };
    (row.querySelector('.rl') as HTMLElement).textContent = text;
    (row.querySelector('[data-ask="yes"]') as HTMLElement).textContent = yes;
    for (const el of hide) el.hidden = true; row.hidden = false;
    (row.querySelector('[data-ask="no"]') as HTMLElement).focus(); Sfx.ui();
  }
  function askLeave(what: 'Restart' | 'Quit' | 'Tutorial', row: HTMLElement, opener: HTMLElement, act: () => void): void {
    if (!runAtStake(game.state, game.run?.landings)) { askClose(); xmasClose(); act(); return; }   // no block placed yet: nothing to lose
    askFirst(row, opener, UI[`pause.ask${what}${game.levelDef ? '' : 'Endless'}`], UI[`pause.yes${what}`], act, row.id === 'pauseAsk' ? [$('#sPause .menu')] : []);
  }
  function askScore(opener: HTMLElement, what: 'Menu' | 'Again', act: () => void): void {
    if (!scoreAtStake(!game.levelDef, game.saved, game.lastResult?.score ?? 0)) { act(); return; }
    askFirst($('#overAsk'), opener, UI[`over.ask${what}`], UI[`over.yes${what}`], act, [$('#saveForm'), $('#overActions')]);
  }
  for (const b of $$('[data-ask="no"]')) b.onclick = () => askClose(true);
  for (const b of $$('[data-ask="yes"]')) b.onclick = (e) => { if (e.detail > 1) return; const act = ask?.act; askClose(); act?.(); };   // the second click of a double click on the opener is no answer
  // S0032 01: closing or reloading the tab loses a run with floors, so the browser asks with its own question. Not for the game's own reload.
  let ownReload = false;
  window.addEventListener('beforeunload', (e) => {
    if (ownReload || !runAtStake(game.state, game.run?.landings)) return;
    e.preventDefault(); e.returnValue = '';
  });
  const screens = $$('.screen');
  // The menu screens sit over one fixed pre-rendered picture (#menuBg); the 3D city loads only when a plot starts. Other screens keep what shows.
  const MENU_SCREENS = new Set(['sTitle', 'sNew', 'sMap', 'sScores', 'sSettings', 'sHelp']);
  // the picture is only the fallback when the live 3D menu could not be built (js/menu-world.ts)
  const menuBg = (on: boolean): void => { if (menuWorld.failed) document.body.classList.toggle('menu-bg', on); };
  function show(id: string, push = true): void {
    for (const s of screens) s.hidden = s.id !== id;
    if (id !== 'sLoading') menuBg(MENU_SCREENS.has(id));
    if (push) stack.push(id);
    askClose();
    const s = $('#' + id);
    s.style.animation = 'none'; void s.offsetWidth; s.style.animation = '';
    if (id === 'sScores') renderScores($('#hsTable'), 'kosice');
    if (id === 'sTitle') renderTitleBest();
    if (id === 'sNew') { if (push) newStep = 'choose'; renderModes(); renderNewStep(); }
    if (id === 'sSettings') { syncSettings(); xmasClose(); }
    setTimeout(() => {
      const target = [...s.querySelectorAll<HTMLElement>('[aria-pressed="true"].card-opt, .mi, .btn, button')].find((el) => el.offsetParent !== null);
      (target || s).focus({ preventScroll: true });
    }, 30);
  }
  function hideScreens() { askClose(); for (const s of screens) s.hidden = true; menuBg(false); }
  function back() {
    if (current()?.id === 'sNew' && isPhoneNew() && newStep !== 'choose') {
      newStep = 'choose';
      Sfx.uiBack();
      renderNewStep();
      $('#sNew').scrollTop = 0;
      setTimeout(() => ($('[data-new-mode]') as HTMLElement | null)?.focus({ preventScroll: true }), 30);
      return;
    }
    if (stack.length <= 1) return;
    stack.pop(); Sfx.uiBack();
    show(stack[stack.length - 1], false);
  }
  const current = () => screens.find((s) => !s.hidden);

  // ── logo ──
  const tileCols = ['#4f7cff', '#e86f4f', '#3fd07a', '#ffc531', '#ff5fa2'];
  // S0017 03: Christmas Kosice dresses the title: snow caps on the logo tiles (css `body.xmas`) and the holiday tagline
  const xmasTagline = (): void => { const tg = document.querySelector('#sTitle .tagline'); if (tg && xmasOn()) tg.textContent = S.xmas.tagline; };
  if (xmasOn()) document.body.classList.add('xmas');
  xmasTagline();
  for (const [top, bot] of [['#logoTop', '#logoBot']]) {   // title logo
    [...'SKYLINE'].forEach((ch, i) => { const d = document.createElement('div'); d.className = 'lt'; d.textContent = ch; d.style.background = tileCols[i % 5]; d.style.animationDelay = `${i * 0.07}s, ${i * 0.15}s`; $(top).appendChild(d); });
    [...'STACK'].forEach((ch, i) => { const d = document.createElement('div'); d.className = 'lt'; d.textContent = ch; d.style.background = tileCols[(i + 2) % 5]; d.style.animationDelay = `${0.5 + i * 0.07}s, ${0.8 + i * 0.15}s`; $(bot).appendChild(d); });
  }
  function renderTitleBest() {
    const e = loadScores('kosice')[0];
    $('#titleBest').innerHTML = e ? S.bestTower(e.score, e.floors ?? 0) : S.noRecords;
  }

  // ── navigation ──
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    const go = target.closest<HTMLElement>('[data-go]'); if (go) { Sfx.init(); Sfx.uiOk(); show(go.dataset.go as string); return; }
    if (target.closest('[data-back]')) back();
  });
  // S0024: when the pause swaps its menu and its question under a mouse that rests, the browser reports an "enter" too; that is no choice and must not take the focus
  let mx = NaN, my = NaN;
  const still = (e: PointerEvent): boolean => Math.abs(e.clientX - mx) < 1 && Math.abs(e.clientY - my) < 1;
  // S0039: hover is CSS only and moves no focus. body.ptr (a mouse in use) allows the hover styles, body.kbd (keys in use) the focus mark; after a touch neither.
  const NAV = 'button:not([disabled]), input';
  let pointed: HTMLElement | null = null;   // the control the mouse was last on, forgotten when the focus moves
  let revealed = false;                     // this arrow press only shows the mark where the player is
  const inputMode = (m: 'ptr' | 'kbd' | ''): void => { document.body.classList.toggle('ptr', m === 'ptr'); document.body.classList.toggle('kbd', m === 'kbd'); };
  inputMode('ptr');
  for (const ev of ['pointermove', 'pointerdown'] as const) window.addEventListener(ev, (e) => {
    if (e.type === 'pointermove' && still(e)) return;
    inputMode(e.pointerType === 'touch' ? '' : 'ptr');
    pointed = (e.target as Element).closest<HTMLElement>(NAV) ?? pointed;
  }, { capture: true, passive: true });
  document.addEventListener('focusin', () => { pointed = null; });
  window.addEventListener('keydown', (e) => {
    revealed = false;
    const arrow = e.key.startsWith('Arrow'), scr = current();
    if (!(arrow || ['Tab', 'Enter', 'Escape', 'Backspace', 'Home', 'End'].includes(e.key) || (e.key === ' ' && scr))) return;
    if ((e.target as HTMLInputElement).type === 'text' || document.body.classList.contains('kbd')) return;
    // from the mouse to the keys: go on from the pointed control. Enter and Space take it only while it is still under the cursor, so they press what looks highlighted.
    const p = pointed?.offsetParent && (!scr || scr.contains(pointed)) ? pointed : null;
    if (p && (arrow || p.matches(':hover'))) p.focus({ preventScroll: true });
    inputMode('kbd');
    revealed = arrow && !!scr?.contains(document.activeElement) && !!document.activeElement?.matches(NAV);
  }, true);
  // the positions are kept after the checks above have compared with them
  for (const ev of ['pointermove', 'pointerdown'] as const) window.addEventListener(ev, (e) => { mx = e.clientX; my = e.clientY; }, { capture: true, passive: true });
  for (const b of $$('.mi, .card-opt, .chip-opt, .seg button, .tabs button')) b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch' && !still(e)) Sfx.ui(); });

  // ── new game (desktop: all sections on one page; phones <= 720px: 2-step mode choice -> Story / Districts or Custom Run + difficulty) ──
  type NewStep = 'choose' | 'story' | 'custom';
  const phoneNewMq = window.matchMedia('(max-width: 720px)');
  const isPhoneNew = (): boolean => phoneNewMq.matches;
  let newStep: NewStep = 'choose';
  let pickDistrict = 'kosice';
  let pickDiff = settings.difficulty, pickCustom: CustomConfig = loadCustomConfig();
  function renderNewStep() {
    if (!isPhoneNew()) {
      $('#newStepMode').hidden = true;
      $('#newCustomWrap').hidden = false;
      $('#newDistrictWrap').hidden = false;
      $('#newDiffWrap').hidden = false;
      $('#newActions').hidden = false;
      $('#newTitle').textContent = UI['new.title'];
      return;
    }
    const choosing = newStep === 'choose', storyMode = newStep === 'story', customMode = newStep === 'custom';
    $('#newStepMode').hidden = !choosing;
    $('#newCustomWrap').hidden = !customMode;
    $('#newDistrictWrap').hidden = !storyMode;
    $('#newDiffWrap').hidden = choosing;
    $('#newActions').hidden = choosing;
    $('#newTitle').textContent = customMode ? UI['new.customTitle'] : storyMode ? UI['new.storyTitle'] : UI['new.title'];
    for (const b of $$('[data-new-mode]')) b.setAttribute('aria-pressed', String(b.dataset.newMode === newStep));
  }
  phoneNewMq.addEventListener('change', () => { if (current()?.id === 'sNew') renderNewStep(); });
  for (const b of $$('[data-new-mode]')) {
    b.onclick = () => {
      newStep = b.dataset.newMode === 'story' ? 'story' : 'custom';
      Sfx.init(); Sfx.uiOk();
      renderModes();
      renderNewStep();
      $('#sNew').scrollTop = 0;
      const focusTarget = newStep === 'story' ? $('#districtCards [data-district]') : $('#customLocs [aria-pressed="true"]');
      setTimeout(() => (focusTarget as HTMLElement | null)?.focus({ preventScroll: true }), 30);
    };
  }
  const locEl = $('#customLocs'), wxEl = $('#customWeather'), tgtEl = $('#customTarget'), dc = $('#diffCards');
  function buildNew(): void {   // again after a change of the language
    for (const el of [locEl, wxEl, tgtEl, dc]) el.replaceChildren();
  for (const loc of CUSTOM_LOCATIONS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'card-opt'; b.dataset.customLoc = loc.id;
    b.innerHTML = `<b>${esc(S.names.location[loc.id].label)}</b><span class="sub">${esc(S.names.location[loc.id].sub)}</span>`;
    b.onclick = () => { pickCustom = { ...pickCustom, location: loc.id as CustomLocationId }; saveCustomConfig(pickCustom); Sfx.ui(); syncNew(); };
    locEl.appendChild(b);
  }
  for (const w of CUSTOM_WEATHERS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip-opt'; b.dataset.customWeather = w.id;
    b.innerHTML = `${w.id !== 'auto' ? WX_ICONS[w.id] : ''}<span>${esc(w.id !== 'auto' ? S.names.weather[w.id].name : S.names.autoWeather)}</span>`;
    b.onclick = () => { pickCustom = { ...pickCustom, weather: w.id as CustomWeatherId }; saveCustomConfig(pickCustom); Sfx.ui(); syncNew(); };
    wxEl.appendChild(b);
  }
  for (const t of CUSTOM_TARGETS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip-opt';
    b.dataset.customTarget = t.value === null ? 'infinite' : String(t.value);
    b.textContent = t.value === null ? S.names.infinite : t.label;
    b.onclick = () => { pickCustom = { ...pickCustom, target: t.value as CustomTarget }; saveCustomConfig(pickCustom); Sfx.ui(); syncNew(); };
    tgtEl.appendChild(b);
  }
  for (const [k, d] of Object.entries(DIFFICULTY) as [DifficultyId, (typeof DIFFICULTY)[DifficultyId]][]) {
    const nm = S.names.difficulty[k];
    const b = document.createElement('button'); b.type = 'button'; b.className = `card-opt d-${k}`; b.dataset.diff = k;
    const m = d.meters, bar = (v: number): string => `<span class="meter"><i style="width:${v * 100}%"></i></span>`;
    b.innerHTML = `<b>${nm.label}</b><span>${nm.desc}</span><span class="meters"><span>${S.meterLbl.crane}</span>${bar(m.crane)}<span>${S.meterLbl.wind}</span>${bar(m.wind)}<span>${S.meterLbl.precision}</span>${bar(m.precision)}<span>${S.meterLbl.lives}</span><span class="hearts">${HEART(true).repeat(d.lives)}</span></span>`;
    b.onclick = () => { pickDiff = k; Sfx.ui(); syncNew(); };
    dc.appendChild(b);
  }
  }
  buildNew();
  function syncNew() {
    for (const b of $$('[data-diff]')) b.setAttribute('aria-pressed', String(b.dataset.diff === pickDiff));
    for (const b of $$('[data-custom-loc]')) b.setAttribute('aria-pressed', String(b.dataset.customLoc === pickCustom.location));
    for (const b of $$('[data-custom-weather]')) b.setAttribute('aria-pressed', String(b.dataset.customWeather === pickCustom.weather));
    const tgtKey = pickCustom.target === null ? 'infinite' : String(pickCustom.target);
    for (const b of $$('[data-custom-target]')) b.setAttribute('aria-pressed', String(b.dataset.customTarget === tgtKey));
    const loc = CUSTOM_LOCATIONS.find((l) => l.id === pickCustom.location) ?? CUSTOM_LOCATIONS[0];
    const wx = pickCustom.weather === 'auto' ? null : S.names.weather[pickCustom.weather].name;
    $('#customNote').textContent = S.customNote(S.names.location[loc.id].label, S.names.building[loc.buildingType].label, wx, pickCustom.target);
  }
  syncNew();
  // Custom run controls + Districts list.
  function renderModes() {
    pickCustom = loadCustomConfig();
    syncNew();
    const xm = campaign === 'xmas';
    $('#districtCards').innerHTML = DISTRICT_CITIES.filter((c) => c.built && (!xm || c.id === 'kosice')).map((c) =>
      `<button type="button" class="card-opt" data-district="${c.id}"><b>${xm ? S.xmasCampaign.name : cityName(c)}</b><span class="sub">${xm ? S.xmasCampaign.open((c.district as District).goal) : S.districtCard(!!c.fictional, countryName(c), (c.district as District).goal)}</span></button>`).join('');
    // S0012 01: the Christmas campaign opens after the epilogue; before that it shows locked with a hint. In the campaign a card leads back.
    if (xm) $('#districtCards').innerHTML += `<button type="button" class="card-opt" data-leave-xmas><b>${S.xmasCampaign.leave}</b><span class="sub">${S.xmasCampaign.leaveSub}</span></button>`;
    else { const open = isXmasUnlocked(); $('#districtCards').innerHTML += `<button type="button" class="card-opt xmas" data-enter-xmas${open ? '' : ' disabled'}><b>${S.xmasCampaign.name}</b><span class="sub">${open ? S.xmasCampaign.open(XMAS_GOAL) : S.xmasCampaign.locked}</span></button>`; }
    // a city that the goal of the one before opened, but that is not built yet (shown, not playable)
    const opened = loadDistrictProgress().cities;
    $('#districtCards').innerHTML += LEVELS.filter((c) => !c.built && opened[c.id]?.opened).map((c) =>
      `<button type="button" class="card-opt" disabled><b>${cityName(c)}</b><span class="sub">${S.districtClosed(countryName(c))}</span></button>`).join('');
    for (const b of $$('[data-district]')) b.onclick = () => { pickDistrict = b.dataset.district as string; Sfx.init(); Sfx.uiOk(); districtMap.render(pickDistrict); show('sMap'); };
    for (const b of $$('[data-enter-xmas]')) b.onclick = () => { Sfx.init(); Sfx.uiOk(); switchCampaign('xmas'); };
    for (const b of $$('[data-leave-xmas]')) b.onclick = () => { Sfx.uiOk(); switchCampaign('normal', false); };
  }
  renderModes();
  renderNewStep();
  // District map (S0002 05). Play loads the scene of the plot and runs it with the plot's rules.
  const districtMap = createDistrictMap({
    onPlay: (cityId, plotId) => startGame('plot', pickDiff, cityId, plotId),
    onBack: back,
  });
  // Back to the district map after a plot: the finished towers stand on their sites, the next open plot is selected.
  function toMap(cityId: string) {
    const plotId = game.plotId;
    story.closeAll();
    game.clear(); game.state = 'menu'; game.paused = false;
    $('#hud').hidden = true; $('#wxCard').hidden = true;
    const info = districtMap.render(cityId, { focusNext: true });
    const plots = cityProgress(loadDistrictProgress(), cityId).plots;
    newStep = 'story'; stack = ['sTitle', 'sNew']; show('sMap');
    return info;
  }
  $('#btnStart').onclick = () => {
    if (isPhoneNew() && newStep === 'story') {
      const openCity = DISTRICT_CITIES.some((c) => c.built && c.id === pickDistrict && (campaign !== 'xmas' || c.id === 'kosice')) ? pickDistrict : 'kosice';
      Sfx.init(); Sfx.uiOk();
      districtMap.render(openCity);
      show('sMap');
      return;
    }
    startGame('custom', pickDiff, undefined, undefined, pickCustom);
  };
  let starting = false;
  // ── menu scene and transitions ──
  // The veil is a black layer between the 3D scene and the screens: a scene swap happens while it is opaque.
  const $veil = $('#veil');
  const veilOn = (): Promise<void> => { $veil.classList.add('on'); return new Promise((r) => setTimeout(r, 300)); };
  const veilOff = (): void => { $veil.classList.remove('on'); };
  // The camera flight before a plot (S0005 02): from where the camera was (over the previous plot, or over the city on a first entry) along a high arc to
  // the start pose of this plot, then past the landmarks in view. The scene of this plot is built and compiled before it starts (nothing is added during the flight).
  // Place card over the flight; Space, Enter, Esc or a click skips it.
  interface Came { plotId: string | null; pose: Pose }
  const cameraNow = (): Came => {
    const cam = game.camera as THREE.PerspectiveCamera, d = cam.getWorldDirection(new THREE.Vector3()), p = cam.position;
    return { plotId: game.loadedPlotId, pose: { p: [p.x, p.y, p.z], l: [p.x + d.x * 100, p.y + d.y * 100, p.z + d.z * 100] } };
  };
  // The plot loader (S0006 22): between "Next plot" or the map's Play and the flight, instead of the plain dark veil. Plot name, city, plot number, goal, a blurred still of the plot
  // (js/plot-stills.ts), a progress bar and a hint, in the style of the boot loader (#plotLoader in index.html, css/style.css).
  const $pl = $('#plotLoader'), $plStill = $('#plStill'), $plFill = ($pl.querySelector('.bar i') as HTMLElement), $plBar = $pl.querySelector('.bar') as HTMLElement, $plHint = $('#plHint');
  let plTimer = 0, plShown = 0, plHideAt = 0, plTip = 0, plOpened = 0;
  const plProgress = (p: number): void => { plShown = Math.max(plShown, p); $plFill.style.width = `${(plShown * 100).toFixed(0)}%`; $plBar.setAttribute('aria-valuenow', String(Math.round(plShown * 100))); };
  const plHint = (text: string): void => { $plHint.textContent = text; };
  const plTips = (): void => { window.clearInterval(plTimer); plTimer = window.setInterval(() => { plTip = (plTip + 1) % S.bootHints.length; plHint(S.bootHints[plTip]); }, 2600); };
  // a message that has to be read (a failed file): no tip replaces it while it is shown, the tips go on afterwards
  async function plMessage(text: string, ms: number): Promise<void> { window.clearInterval(plTimer); plHint(text); await new Promise((r) => setTimeout(r, ms)); plTips(); }
  async function plotLoaderOn(cityId: string, plot: Plot): Promise<void> {
    const city = cityById(cityId) as Level, plots = (city.district as District).plots;
    const xmas = xmasWouldBe(settings.xmas), still = await Stills.picture(plot.id, xmas);   // S0027: the season of the scene about to load
    document.body.classList.toggle('xmas', xmas);
    $('#plKicker').textContent = `${cityName(city)} · ${S.introPlot(city.fictional ? S.madeUpCity : countryName(city), plots.indexOf(plot) + 1, plots.length)}`;
    $('#plName').textContent = plotName(plot); $('#plGoal').textContent = S.plotLoadGoal(plot.target);
    const show = (url: string | null, late: boolean): void => { $plStill.style.backgroundImage = url ? `url(${url})` : ''; $plStill.classList.toggle('has', !!url); $plStill.classList.toggle('late', late); };
    const opened = ++plOpened; show(still, false);
    if (!still) void Stills.shipped(plot.id, xmas).then((url) => { if (url && opened === plOpened && !$pl.hidden) show(url, true); });   // S0044: a slow network: the picture fades in when it comes
    plShown = 0; plProgress(0); plHint(S.plotLoadSteps[0]);
    plTip = Math.floor(Math.random() * S.bootHints.length); plTips();
    window.clearTimeout(plHideAt); $pl.hidden = false; $pl.classList.remove('off'); void $pl.offsetWidth; $pl.classList.add('on');
    await new Promise((r) => setTimeout(r, 380));
  }
  function plotLoaderOff(): void {
    plProgress(1); $pl.classList.remove('on'); $pl.classList.add('off');
    window.clearInterval(plTimer); window.clearTimeout(plHideAt); plHideAt = window.setTimeout(() => { $pl.hidden = true; $pl.classList.remove('off'); }, 800);
  }
  // loads the scene of a plot behind the plot loader; a failed file is named in the hint and the game goes on with what it has
  async function loadPlotBehindLoader(level: string, pid: string): Promise<void> {
    try {
      const errors = await game.loadPlot(level, pid, (p) => plProgress(0.04 + p * 0.62));
      if (errors.length) await plMessage(S.filesFailed(errors.map((e: AssetError) => e.url.split('/').pop()).join(', ')), 1800);
    } catch (e) { await plMessage(S.loadFailed(e instanceof Error ? e.message : String(e)), 2200); }
  }
  async function runIntro(cityId: string, plot: Plot, came: Came, onStart?: () => void): Promise<void> {
    const city = cityById(cityId) as Level, plots = (city.district as District).plots;
    $('#introKicker').textContent = S.introPlot(city.fictional ? S.madeUpCity : countryName(city), plots.indexOf(plot) + 1, plots.length);
    $('#introCity').textContent = cityName(city); $('#introPlot').textContent = plotName(plot);
    const off = plotOffset(cityId, plot), prev = plots.find((q) => q.id === came.plotId), shift = <T extends { x: number; z: number }>(o: T): T => ({ ...o, x: o.x - off.x, z: o.z - off.z });
    // the points of interest and the street route are level data (js/core/flight-data.ts, city frame); a city without them flies over its landmarks in view
    const pois: Poi[] = cityId === 'kosice' && POIS[plot.id] ? POIS[plot.id].map(shift) : landmarkSpots(plot.landmarksInView).map((s, i) => ({ id: `landmark-${i}`, x: s.x, z: s.z, h: 22, dist: 120, up: 46 }));
    const wayRoute: RoutePoint[] = cityId === 'kosice' ? flightRoute(prev ? prev.id : null, plot.id).map(shift) : [];
    // the camera pose belongs to the frame of the plot that was on screen; the flight is flown in the frame of this one
    const prevSite: [number, number, number] | null = prev ? [plotOffset(cityId, prev).x - off.x, 0, plotOffset(cityId, prev).z - off.z] : null;
    const toward: [number, number, number] = wayRoute.length ? [wayRoute[0].x, 0, wayRoute[0].z] : [0, 0, 0];   // where the flight goes first
    const { start, route } = chooseStart(prev && prevSite ? departFrom(toFrame(came.pose, plotOffset(cityId, prev), off), prevSite, toward) : null, off, wayRoute);
    start.p[1] = Math.max(start.p[1], 45);
    const real = !('x' in plot.site), ground = real ? (x: number, z: number): number => terrainY(x + off.x, z + off.z) : undefined;
    let boxes: ReturnType<typeof plotBoxes> = [];
    if (real) try { const ex = (await loadPlotExtract(cityId, plot.id)) as { half: number; buildings: { p: number[]; h?: number; lv?: number }[] }; boxes = plotBoxes(ex.buildings, landmarkRings(cityId, off)); } catch { /* no extract: the keys are not checked against buildings */ }
    const flight = buildFlight({ start, end: settlePose(game.camMode, plot.camYaw ?? 0, plot.camScale ?? 1), route, pois, ground, boxes });
    // S0016: every chunk of the city corridor the camera can see on the way (js/city-tiles.ts) is built and uploaded here, behind the loader; nothing is built while it flies
    if (real && flight.path.length) await CityTiles.ensure(CityTiles.need(flight.path.map((q) => ({ x: q[0], z: q[2] }))), (p) => plProgress(0.88 + 0.1 * p));
    return new Promise((resolve) => {
      const subHook = story.beginFlight(cityId, plot.id, flight.shots);
      // the last frame of the flight is the still of the plot for the next loader; a skipped flight ends somewhere over the city, so it leaves none (S0042)
      const done = (): void => { if (!game.intro) return; const whole = game.intro.t >= game.intro.dur - 0.2; game.intro = null; $('#introPoi').classList.remove('on'); story.endFlight(); if (whole) Stills.request(plot.id); resolve(); };
      const poiBar = $('#introPoi');
      // the lower bar names the street or point of interest the camera is passing (the same hook carries the story lines of ticket 08)
      const onShot = (shot: ShotInfo, index: number): void => {
        const name = shot.kind === 'reveal'
          ? S.poiNames[shot.id]
          : shot.kind === 'route'
            ? (S.poiNames[shot.id] ?? (shot.id !== 'route' ? S.streets[shot.id] ?? shot.id : ''))
            : '';
        poiBar.textContent = name ?? ''; poiBar.classList.toggle('on', !!name);
        subHook?.(shot, index);
      };
      game.intro = { t: 0, dur: flight.dur, flight, shot: -1, done, onShot };
      $('#sIntro').onclick = done;
      stack = []; show('sIntro', false); onStart?.();
    });
  }
  // plot mode: a district plot of `level` (a city id). Custom mode runs on the chosen Kosice plot or Newtown plaza.
  async function startGame(mode: GameMode, diff: DifficultyId, level = 'kosice', plotId: string | null = null, customCfg?: CustomConfig): Promise<void> {
    if (starting) return; starting = true;
    story.closeAll();
    Sfx.init(); Sfx.uiOk(); stack = [];
    const customSpec = mode === 'custom' ? buildCustomRunSpec(customCfg ?? pickCustom) : null;
    if (customSpec) { level = customSpec.cityId; plotId = customSpec.plotId; }
    const plots = (DISTRICT_CITIES.find((c) => c.id === level) || {}).district?.plots;
    const pid = plotId || (plots ? plots[plots.length - 1].id : null);
    await menuWorld.hold(true);   // the menu stops cycling; a swap in progress finishes first
    const reuse = !!pid && menuWorld.takeScene(level, pid);   // the menu already built this plot: no second load
    // when starting from the live menu / district map, play this plot's own scenic local approach (never fly from whatever random plot the menu happened to be showing)
    const came = game.state === 'menu' ? { plotId: null, pose: cameraNow().pose } : cameraNow();
    const loader = mode === 'plot' && !!pid;                   // a plot start shows the plot loader, everything else the plain veil
    if (loader) await plotLoaderOn(level, (plots as Plot[]).find((p) => p.id === pid) as Plot); else await veilOn();
    if (pid && !reuse && (game.levelId !== level || game.loadedPlotId !== pid || mode === 'plot')) { if (loader) await loadPlotBehindLoader(level, pid); else await loadPlot(level, pid); }
    else if (!pid && game.levelId !== level) await loadLevel(level);
    if (loader) plProgress(0.7);
    // the plot being played stands on its own site: the district towers around it are rebuilt without it (the map showed it too)
    if (pid) showDistrictTowers(level, pid, cityProgress(loadDistrictProgress(), level).plots); else clearDistrictTowers();
    clearDemo(); saveLastCity(level);
    if (mode === 'plot') {
      hideScreens();
      if (loader) plHint(S.plotLoadSteps[2]);
      if (!reuse) await menuWorld.warm();   // shaders and textures of the new scene are ready before the flight: nothing is built, compiled or uploaded while it flies
      if (loader) { plProgress(0.88); plHint(S.plotLoadSteps[3]); }
      await new Promise((r) => requestAnimationFrame(r)); if (!loader) veilOff();
      await runIntro(level, (plots as Plot[]).find((p) => p.id === pid) as Plot, came, loader ? plotLoaderOff : undefined);
    }
    else veilOff();
    hideScreens();
    if (mode === 'plot') game.startPlot(level, pid as string, diff);
    else if (mode === 'custom') game.startCustom(customSpec ? customSpec.config : pickCustom, diff);
    else game.start(mode, diff, level);
    void menuWorld.hold(false); starting = false;
  }
  const restart = () => {
    if (game.mode === 'plot') return startGame('plot', game.diffKey, game.cityId ?? undefined, game.plotId);
    if (game.mode === 'custom') return startGame('custom', game.diffKey, undefined, undefined, game.customSpec?.config ?? pickCustom);
    return startGame(game.mode, game.diffKey, game.cityId ?? undefined);
  };
  // Loading screen with progress. A failed asset is named on screen and the game goes on with what it has.
  const loadLevel = (level: string) => loadWith((setP) => game.loadLevel(level, setP));
  const loadPlot = (level: string, pid: string) => loadWith((setP) => game.loadPlot(level, pid, setP));
  async function loadWith(load: (setP: (p: number) => void) => Promise<AssetError[]>): Promise<void> {
    const bar = $('#loadBar'), fill = bar.querySelector('i') as HTMLElement, text = $('#loadText');
    const setP = (p: number): void => { fill.style.width = `${(p * 100).toFixed(0)}%`; bar.setAttribute('aria-valuenow', String(Math.round(p * 100))); };
    setP(0); text.classList.remove('err'); text.textContent = S.fetching;
    show('sLoading', false);
    try {
      const errors = await load(setP);
      if (errors.length) {
        text.classList.add('err');
        text.textContent = S.filesFailed(errors.map((e: AssetError) => e.url.split('/').pop()).join(', '));
        await new Promise((r) => setTimeout(r, 1800));
      }
    } catch (e) {
      text.classList.add('err');
      text.textContent = S.loadFailed(e instanceof Error ? e.message : String(e));
      await new Promise((r) => setTimeout(r, 2200));
    }
  }

  // ── settings ──
  $('#xmasCancel').onclick = () => { xmasClose(); Sfx.uiBack(); ($('[data-set="xmas"] [aria-pressed="true"]') as HTMLElement | null)?.focus(); };
  // the theme is read once, when the page loads: the switch is saved and the page reloads; a run in progress is remembered and its plot starts again after the boot
  $('#xmasRestart').onclick = () => {
    const v = xmasPending; if (!v) return; xmasClose(); setSetting('xmas', v); Sfx.uiOk();
    try { if (game.mode === 'plot' && game.cityId && game.plotId) sessionStorage.setItem(XMAS_RESUME, JSON.stringify({ city: game.cityId, plot: game.plotId, diff: game.diffKey })); } catch { /* storage blocked: the menu comes back */ }
    ownReload = true;   // the player just agreed to lose the run in the warning
    location.reload();
  };
  for (const seg of $$('.seg')) {
    const key = seg.dataset.set as keyof Settings;
    if (!key) continue;   // a segment without a setting has its own buttons
    for (const b of seg.querySelectorAll('button')) b.onclick = () => {
      let v: string | number | boolean = b.dataset.v as string; if (v === 'true') v = true; else if (v === 'false') v = false; else if (/^\d+$/.test(v)) v = +v;
      // the Christmas theme loads with the page: in a run the switch asks first (progress is lost), in the menu it is saved and the page reloads
      if (key === 'xmas' && settings.xmas === v) { xmasClose(); syncSettings(); return; }
      if (key === 'xmas' && game.state === 'play') { xmasPending = v as XmasSetting; askClose(); $('#xmasWarn').hidden = false; ($('#xmasRestart') as HTMLElement).focus(); Sfx.ui(); return; }
      if (key === 'xmas') { setSetting('xmas', v as XmasSetting); Sfx.ui(); location.reload(); return; }
      setSetting(key, v as never); Sfx.ui();   // the buttons of a segment carry valid values for its own setting
      syncSettings();
      if (key === 'difficulty') { pickDiff = v as DifficultyId; syncNew(); }
      if (key === 'camera') game.camMode = v as number;
    };
  }
  // graphics: the preset row picks Low, Medium or High (fills the detail rows) or Custom; touching a detail row switches to Custom
  for (const b of $$('[data-preset] button')) b.onclick = () => {
    const v = b.dataset.v as string;
    const use = (): void => { if (v === 'custom') enterCustom(); else pickPreset(v as QualityId); Sfx.ui(); syncSettings(); };
    if (v !== 'custom' && customAtStake(settings.custom, gfx())) { askFirst($('#graphicsAsk'), b, S.askPreset(b.textContent ?? ''), UI['set.yesPreset'], () => { use(); b.focus({ preventScroll: true }); }); return; }
    askClose(); use();
  };
  for (const seg of $$('[data-gfx]')) for (const b of seg.querySelectorAll('button')) b.onclick = () => {
    const key = seg.dataset.gfx as keyof Gfx, v = b.dataset.v as string;
    askClose(); setGfx(key, (key === 'aa' ? v : +v) as never); Sfx.ui(); syncSettings();
  };
  // S0039: the track is filled up to the middle of the thumb (16 px wide in style.css)
  const fillTrack = (el: HTMLInputElement): void => el.style.setProperty('--fill', `calc(8px + (100% - 16px) * ${Number(el.value) / 100})`);
  const bindVol = (id: string, key: 'music' | 'sfx'): void => {
    const el = $<HTMLInputElement>(id), out = $(id + 'V');
    el.oninput = () => { setSetting(key, Number(el.value) / 100); out.textContent = el.value; fillTrack(el); };
    el.onchange = () => { Sfx.init(); if (key === 'sfx') Sfx.uiOk(); };
  };
  bindVol('#volMusic', 'music'); bindVol('#volSfx', 'sfx');
  let resetArm = 0;
  $('#btnReset').onclick = () => {
    if (Date.now() - resetArm < 3000) { resetScores(); $('#btnReset').textContent = S.resetDone; resetArm = 0; return; }
    resetArm = Date.now(); $('#btnReset').textContent = S.resetConfirm;
    setTimeout(() => { $('#btnReset').textContent = UI['set.reset']; }, 3000);
  };
  function syncSettings() {
    for (const seg of $$('.seg[data-set]')) for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(String(settings[seg.dataset.set as keyof Settings]) === b.dataset.v));
    for (const b of $$('[data-preset] button')) b.setAttribute('aria-pressed', String(b.dataset.v === (settings.custom ? 'custom' : settings.quality)));
    const g = gfx();
    for (const seg of $$('[data-gfx]')) for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(String(g[seg.dataset.gfx as keyof Gfx]) === b.dataset.v));
    const volMusic = $<HTMLInputElement>('#volMusic'), volSfx = $<HTMLInputElement>('#volSfx');
    volMusic.value = String(Math.round(settings.music * 100)); $('#volMusicV').textContent = volMusic.value;
    volSfx.value = String(Math.round(settings.sfx * 100)); $('#volSfxV').textContent = volSfx.value;
    fillTrack(volMusic); fillTrack(volSfx);
    syncMute();
  }
  game.camMode = settings.camera;

  // ── scores ──
  function renderScores(el: HTMLElement, cityId: string): void {
    const list = loadScores(cityId).slice(0, 10);
    el.innerHTML = list.length
      ? list.map((s, i) => `<tr><td class="rk">${i + 1}</td><td>${esc(isDefaultName(String(s.name)) ? S.defaultName : s.name)}<span class="d ${esc(s.diff || 'normal')}">${esc(UI['diff.' + (s.diff || 'normal')] || s.diff)}</span></td><td>${S.floorsShort(s.floors ?? 0)}</td><td class="sc">${s.score}</td></tr>`).join('')
      : `<tr><td class="empty">${S.noScores}</td></tr>`;
  }

  // ── help ──
  // S0019 02: a special block's swatch is a small floor in its trim (css .swatch.blk-*), as the block is the plot's floor with that trim
  function blockSwatch(kind: string, color: number): string {
    return kind === 'normal' ? `<span class="swatch" style="background:${hex(color)}"></span>` : `<span class="swatch blk blk-${kind}"></span>`;
  }
  function fillHelp(): void {
    $('#helpBlocks').innerHTML = (Object.keys(BTYPES) as BlockKind[]).filter((k) => BTYPES[k].hint).map((k) => `<li>${blockSwatch(k, BTYPES[k].color)}<span class="blk-txt"><b>${S.names.block[k].label}</b>${S.names.block[k].hint}</span></li>`).join('');
    $('#helpTypes').innerHTML = (Object.keys(BUILDING_TYPES) as BuildingTypeId[]).map((k) => `<li><b>${S.names.building[k].label}</b>${S.names.building[k].hint}</li>`).join('');
    $('#helpWeather').innerHTML = Object.values(WEATHER).map(({ kind }) => `<li class="wx-item">${WX_ICONS[kind]}<div class="wx-txt"><b>${S.names.weather[kind].name}</b><span>${S.names.weather[kind].text}</span></div></li>`).join('') + `<li class="wx-note">${UI['help.weatherNote']}</li>`;
  }
  fillHelp();

  // ── keyboard ──
  window.addEventListener('keydown', (e) => {
    const tgt = e.target as HTMLInputElement;
    if (tgt.tagName === 'INPUT' && tgt.type === 'text') { if (e.key === 'Escape') tgt.blur(); return; }
    Sfx.init();
    if (FreeCam.flying) {   // free camera (S0006 30): F, Esc or P fly back; the other keys belong to the flight (js/freecam.ts)
      if (e.code === 'KeyF' || e.code === 'Escape') { e.preventDefault(); FreeCam.exit(); } return;
    }
    const scr = current();
    if (scr) {
      if (scr.id === 'sIntro') { if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); game.intro?.done(); } return; }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        if (ask) { askClose(true); e.preventDefault(); return; }
        if (scr.id === 'sPause' && e.repeat) { e.preventDefault(); return; }   // a held Esc that closed the question must not also resume
        if (scr.id === 'sPause') { togglePause(); e.preventDefault(); return; }
        back(); e.preventDefault(); return;
      }
      // a slider takes left and right; up and down leave it
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !(tgt.type === 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) {
        e.preventDefault();
        if (revealed) { Sfx.ui(); return; }
        const items = [...scr.querySelectorAll<HTMLElement>('button:not([disabled]), input')].filter((x) => x.offsetParent);
        const i = items.indexOf(document.activeElement as HTMLElement);
        const d = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
        const nx = items[i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length]; if (nx) { nx.focus(); Sfx.ui(); }
        return;
      }
      if (e.key === 'Enter' && scr.id === 'sPlot' && nextRef && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); $('#btnPlotNext').click(); return; }
      if (e.key === 'Enter' && scr.id === 'sTitle' && !scr.contains(document.activeElement)) { (scr.querySelector('.mi') as HTMLElement).click(); return; }
      return;
    }
    if (game.state !== 'play') return;
    if (e.code === 'Space') { e.preventDefault(); game.drop(); }
    else if (e.code === 'KeyA') game.useAnchor();
    else if (e.code === 'KeyS') game.useSteady();
    else if (e.key === 'Shift') game.keys.focus = true;
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'KeyC') cycleCam();
    else if (e.code === 'KeyF') toggleFree();
    else if (e.code === 'KeyM') toggleMute();
  });
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') game.keys.focus = false; });
  window.addEventListener('pointerdown', () => Sfx.init(), { once: true });
  $('#c').addEventListener('pointerdown', () => { if (!current()) game.drop(); });
  $('#tFocus').addEventListener('pointerdown', (e) => { e.preventDefault(); game.keys.focus = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#tFocus').addEventListener(ev, () => { game.keys.focus = false; });
  $('#anchorBtn').onclick = () => game.useAnchor();
  $('#steadyBtn').onclick = () => game.useSteady();

  // ── pause, mute, camera ──
  function togglePause() {
    if (game.state !== 'play') return;
    game.paused = !game.paused; game.keys.focus = false;
    if (game.paused) { stack = []; show('sPause'); } else { hideScreens(); stack = []; }
  }
  // Free camera (S0006 30): the game pauses through `game.paused` without the pause screen; leaving it resumes the run where it stopped.
  function toggleFree() {
    if (FreeCam.flying) { FreeCam.exit(); return; }
    if (game.camera && FreeCam.can(game, !!current())) FreeCam.enter(game, game.camera, scene);
  }
  $('#btnFree').onclick = toggleFree; $('#btnFreeBack').onclick = () => FreeCam.exit();
  $('#btnPause').onclick = togglePause; $('#btnResume').onclick = togglePause;
  $('#btnRestart').onclick = () => askLeave('Restart', $('#pauseAsk'), $('#btnRestart'), () => { game.paused = false; void restart(); });
  function syncMute() { $('#muteX').toggleAttribute('hidden', !settings.muted); $('#muteWave').toggleAttribute('hidden', settings.muted); $('#btnMute').setAttribute('aria-label', settings.muted ? S.muteOff : S.muteOn); }
  function toggleMute() { setSetting('muted', !settings.muted); syncMute(); }
  function cycleCam() { game.camMode = (game.camMode + 1) % 3; setSetting('camera', game.camMode); }
  $('#btnMute').onclick = toggleMute; $('#btnCam').onclick = cycleCam;
  syncMute();

  function toMenu() {
    story.closeAll();
    game.clear(); game.state = 'menu'; game.paused = false;
    $('#hud').hidden = true; $('#wxCard').hidden = true;
    clearDistrictTowers();
    stack = []; show('sTitle');
  }
  $('#btnQuit').onclick = () => askLeave('Quit', $('#pauseAsk'), $('#btnQuit'), () => { Sfx.uiBack(); toMenu(); });
  $('#btnMenu').onclick = () => askScore($('#btnMenu'), 'Menu', () => { Sfx.uiBack(); toMenu(); });
  $('#btnAgain').onclick = () => askScore($('#btnAgain'), 'Again', () => void restart());
  $('#btnPlotRetry').onclick = restart;
  // Next plot (S0005 03): the same flight as the map's Play button, from the plot just built to the next open one (or the next city's first).
  let nextRef: PlotRef | null = null;
  $('#btnPlotNext').onclick = () => { if (nextRef) { Sfx.uiOk(); startGame('plot', game.diffKey, nextRef.cityId, nextRef.plotId); } };
  $('#btnPlotMap').onclick = () => { Sfx.uiOk(); toMap(game.cityId as string); };

  // ── game over ──
  $('#saveForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (game.saved || !game.lastResult || game.levelDef) return;
    const r = game.lastResult;
    addScore(game.cityId as string, { name: ($<HTMLInputElement>('#name').value || S.defaultName).slice(0, 12), score: r.score, floors: r.floors, diff: r.diff, date: Date.now() });
    try { localStorage.setItem(NAME_KEY, $<HTMLInputElement>('#name').value); } catch { /* storage blocked */ }
    game.saved = true; $<HTMLButtonElement>('#btnSave').disabled = true; $('#btnSave').textContent = S.saved; Sfx.uiOk();
    renderScores($('#overHs'), game.cityId as string);
  });

  // ── HUD ──
  const hudCache: Record<string, string> = {};
  const setText = (id: string, v: string): void => { if (hudCache[id] !== v) { hudCache[id] = v; (document.getElementById(id) as HTMLElement).textContent = v; } };
  const setHTML = (id: string, v: string): void => { if (hudCache['h' + id] !== v) { hudCache['h' + id] = v; (document.getElementById(id) as HTMLElement).innerHTML = v; } };
  const stabFill = $('#stabBar i'), focusFill = $('#focusBar i');
  let wxTimer = 0, bannerText = '', bannerT = 0;

  const tutorial = createTutorial(game); game.onEvent = tutorial.event;
  const story = createStory(game);
  $('#btnTutorial').onclick = () => askLeave('Tutorial', $('#tutorialAsk'), $('#btnTutorial'), () => { Sfx.uiOk(); tutorial.replay(); void startGame('plot', settings.difficulty, TUTORIAL.cityId, TUTORIAL.plotId); });
  let storyArm: number | null = null;
  const replayStory = (): void => {
    Sfx.uiOk(); story.replay();
    $('#btnStory').textContent = S.resetDone;
    if (storyArm) clearTimeout(storyArm);
    storyArm = window.setTimeout(() => { $('#btnStory').textContent = UI['set.storyReplay']; storyArm = null; }, 2000);
  };
  $('#btnStory').onclick = () => {
    if (!loadStorySeen().seen.length) { askClose(); replayStory(); return; }   // nothing was seen yet: nothing to forget
    askFirst($('#storyAsk'), $('#btnStory'), UI['set.askStory'], UI['set.storyReplay'], () => { replayStory(); $('#btnStory').focus({ preventScroll: true }); });
  };
  const ui: GameUi = {
    show, toMenu,
    resumeAfterReload() {
      if (takeGo()) { districtMap.render('kosice'); newStep = 'story'; stack = ['sTitle', 'sNew']; show('sMap'); return; }   // S0012 01: after the switch of the campaign the plot map opens
      let r: { city: string; plot: string; diff: DifficultyId } | null = null;
      try { const raw = sessionStorage.getItem(XMAS_RESUME); sessionStorage.removeItem(XMAS_RESUME); r = raw ? JSON.parse(raw) : null; } catch { /* storage blocked: back to the menu */ }
      if (r && typeof r.city === 'string' && typeof r.plot === 'string' && r.diff in DIFFICULTY) void startGame('plot', r.diff, r.city, r.plot);
    },
    showHud() { hideScreens(); $('#hud').hidden = false; $('#hDiff').textContent = S.names.difficulty[game.diffKey].label; $('#hDiff').className = 'tag ' + game.diffKey; if (!story.maybeStart((played) => tutorial.maybeStart(played), tutorial.willRun())) tutorial.maybeStart(false, story.introDue()); /* S0009 03, S0012 02: unified single Fero visit on first Terasa run */ },
    popup(text, color, small) {
      const el = document.createElement('div'); el.className = 'pop' + (small ? ' small' : ''); el.textContent = text; el.style.color = color;
      el.style.marginTop = `${$('#popups').childElementCount * 36}px`;
      $('#popups').appendChild(el); setTimeout(() => el.remove(), 1100);
    },
    banner(text, sec) { bannerText = text; bannerT = sec; },
    // The weather card: a floor before a change (ahead) and when it starts. Sits under the floor counter, clear of the block and the landing popups.
    weather(ph, ahead = false) {
      const wn = S.names.weather[ph.kind];
      $('#wxCardIcon').innerHTML = WX_ICONS[ph.kind];
      $('#wxCardName').textContent = ahead ? S.wxAhead[ph.kind] : wn.name;
      $('#wxCardText').textContent = ahead ? S.wxAheadSub : settings.hints ? wn.text : '';
      const c = $('#wxCard'); c.hidden = true; c.classList.toggle('ahead', ahead); void c.offsetWidth; c.hidden = false; wxTimer = ahead ? 2.6 : 3.2;
    },
    bumpFloor() { const el = $('#floorBig'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); },
    // Result of a district plot: counted or not (and why), stars, residents, district progress, next city.
    plotDone(r, plot, city) {
      $('#hud').hidden = true;
      const q = plot.require || {}, p = r.plot, share = p.landings ? Math.round(100 * p.perfects / p.landings) : 0, why = [];
      if (!p.reached) why.push(S.whyShort(plot.target, r.floors));
      if (p.reached && q.maxLivesLost != null && p.livesLost > q.maxLivesLost) why.push(S.whyLives(p.livesLost, q.maxLivesLost));
      if (p.reached && q.minPerfectShare != null && !(p.landings > 0 && p.perfects / p.landings >= q.minPerfectShare)) why.push(S.whyPerfect(share, Math.round(q.minPerfectShare * 100)));
      $('#plotTitle').textContent = r.counts ? S.plotBuilt(plotName(plot)) : S.plotNotCounted(plotName(plot));
      $('#plotCount').className = `verdict ${r.counts ? 'ok' : 'bad'}`;
      $('#plotCount').innerHTML = r.counts
        ? `<b>${S.counted}</b> ${esc(S.metRequirement(requirementText(plot)))}`
        : `<b>${S.notCounted}</b> ${esc(S.neededRequirement(why.join('; '), requirementText(plot)))}`;
      $('#plotStars').innerHTML = [1, 2, 3].map((i) => STAR(i <= r.stars)).join('');
      $('#plotStars').setAttribute('aria-label', S.starsOf(r.stars));
      const bon = [r.bonuses.view ? S.bonusView : '', r.bonuses.skyline ? S.bonusSkyline : ''].filter(Boolean).join(' · ');
      const st = (label: string, v: string): string => `<div><span class="lbl">${label}</span><b>${v}</b></div>`;
      $('#plotStats').innerHTML = st(S.stat.height, S.floorsShort(r.floors)) + st(S.stat.perfects, `${p.perfects}/${p.landings}`) + st(S.stat.livesLost, String(p.livesLost))
        + (r.counts ? st(S.stat.residents, String(r.residents)) + st(S.stat.bonus, bon || S.none) : st(S.stat.bestHere, S.floorsShort(r.best)))
        + (r.worstWeather ? st(S.stat.worstWeather, S.names.weather[r.worstWeather].name) : '');
      const t = r.totals, pct = Math.min(100, Math.round(t.residents / t.goal * 100));
      $('#plotDistrict').innerHTML = `<div class="lbl">${S.districtLine(esc(cityName(city)), t.residents, t.goal)}</div>`
        + `<div class="bar res" role="progressbar" aria-label="${S.residentsProgress}" aria-valuemin="0" aria-valuemax="${t.goal}" aria-valuenow="${t.residents}"><i style="width:${pct}%"></i></div>`
        + `<div class="lbl">${S.plotsBuilt(t.counted, t.plots, t.stars, t.maxStars)}</div>`
        + (r.goalReached ? `<div class="verdict ok"><b>${r.goalNew ? S.goalReached : S.goalReachedEarlier}</b> ${r.nextCity ? S.nextCityOpened(esc(cityName(r.nextCity))) : city.fictional ? S.noNextCity : S.nextCityOpenedPlain}</div>` : '');
      nextRef = nextPlotOf(loadDistrictProgress(), city, plot.id, nextLevel(city.id));
      $('#btnPlotNext').hidden = !nextRef;
      const present = (): void => {
        story.showPlotEnd(r, city.id, plot.id);
        stack = []; show('sPlot');
        setTimeout(() => (nextRef ? $('#btnPlotNext') : $('#btnPlotMap')).focus({ preventScroll: true }), 40);
      };
      const finale = (): void => { if (story.shouldRunFinale(city.id, plot.id, r.counts)) story.runFinale(city.id, plot.id, present); else present(); };
      if (!story.maybeEpilogue(city.id, plot.id, r.counts, finale)) finale();   // S0009 03: the epilogue first, then the finale and the credits
    },
    gameOver(r, record) {
      $('#hud').hidden = true;
      const lv = !!game.levelDef;   // a finite-target or level run: result screen, no high-score form
      const customFinite = game.mode === 'custom' && lv;
      const locName = game.customSpec ? S.names.location[game.customSpec.location.id].label : lv ? cityName(game.levelDef as Level) : '';
      $('#overTitle').textContent = customFinite
        ? (r.completed ? S.customComplete(locName) : S.customFailed(locName))
        : lv ? S.levelFailed(locName) : S.gameOver;
      $('#newRecord').hidden = lv || !record;
      $('#saveForm').hidden = lv; $('#overHs').hidden = lv;
      $('#btnAgain').textContent = (lv && !r.completed) ? S.retry : S.playAgain;
      const st = (label: string, v: string): string => `<div><span class="lbl">${label}</span><b>${v}</b></div>`;
      $('#overStats').innerHTML = customFinite
        ? st(S.stat.score, String(r.score)) + st(S.stat.height, S.floorsShort(r.floors)) + st(S.stat.stars, `${r.stars} / 3`)
          + st(S.stat.residents, String(r.pop)) + st(S.stat.perfects, `${r.perfects}/${r.landings}`)
          + (r.worstWeather ? st(S.stat.worstWeather, S.names.weather[r.worstWeather].name) : '')
        : lv ? st(S.stat.height, S.floorsShort(r.floors)) + st(S.stat.stars, '0 / 3')
        : st(S.stat.score, String(r.score)) + st(S.stat.height, S.floorsShort(r.floors)) + st(S.stat.residents, String(r.pop)) + (r.worstWeather ? st(S.stat.worstWeather, S.names.weather[r.worstWeather].name) : '');
      $<HTMLButtonElement>('#btnSave').disabled = false; $('#btnSave').textContent = UI['over.save'];
      try { const nm = localStorage.getItem(NAME_KEY); $<HTMLInputElement>('#name').value = !nm || isDefaultName(nm) ? S.defaultName : nm; } catch { /* storage blocked */ }
      if (!lv) renderScores($('#overHs'), game.cityId as string);
      stack = []; show('sOver');
      if (record) Sfx.fanfare();
    },
    update(rdt, camAz) {
      tutorial.update(rdt);
      story.update(rdt);
      if (wxTimer > 0) { wxTimer -= rdt; if (wxTimer <= 0) $('#wxCard').hidden = true; }
      if (bannerT > 0) { bannerT -= rdt; setText('banner', bannerText); } else setText('banner', '');
      if ($('#hud').hidden) return;
      const T = game.tower, n = T ? T.n : 0, ph = shownWeather(game.weather), w = game.wind;
      setText('hTarget', game.levelDef ? S.hudTarget(n, game.levelDef.target) : '');
      const pd = game.mode === 'plot' ? game.plotDef : null, rr = game.run as Run;   // a plot run always has its run
      const narrow = matchMedia('(max-width: 720px)').matches;   // S0009 05: on a phone the lines are short, one rule per line
      const perfNow = rr.landings ? Math.round(100 * rr.perfects / rr.landings) : 0;
      setText('hReq', !pd ? '' : [pd.require.maxLivesLost != null ? (narrow ? S.hudLivesShort : S.hudLivesMax)(pd.require.maxLivesLost, rr.diff.lives - rr.lives) : '',
        pd.require.minPerfectShare != null ? (narrow ? S.hudPerfectShort : S.hudPerfect)(Math.round(pd.require.minPerfectShare * 100), perfNow) : ''].filter(Boolean).join(narrow ? '\n' : ' · ') || S.hudNoReq);
      $('#hReq').classList.toggle('bad', !!pd && ((pd.require.maxLivesLost != null && rr.diff.lives - rr.lives > pd.require.maxLivesLost) || (pd.require.minPerfectShare != null && rr.landings >= 4 && rr.perfects / rr.landings < pd.require.minPerfectShare)));
      setText('hScore', String(game.score));
      setText('hPop', String(game.pop));
      setText('floorBig', String(n));
      setText('hMeters', S.meters(Math.round(n * CFG.METERS_PER_FLOOR)));
      const pipsOn = game.goldenNext ? 5 : game.combo % CFG.goldenEvery;
      setHTML('pips', Array.from({ length: 5 }, (_, i) => `<i class="${i < pipsOn ? 'on' : ''}"></i>`).join(''));
      $('#pips').classList.toggle('gold', !!game.goldenNext);
      setText('hCombo', game.combo > 0 ? S.combo(Math.min(5, 1 + 0.5 * game.combo)) : game.goldenNext ? S.goldenNext : '');
      setHTML('hLives', Array.from({ length: game.diff.lives }, (_, i) => HEART(i < game.lives)).join(''));
      setText('hWind', S.windSpeed(w.speed * CFG.windShow));
      setText('hTrend', w.trend > 0.08 ? S.trendUp : w.trend < -0.08 ? S.trendDown : S.trendSteady);
      $('#arrow').setAttribute('transform', `rotate(${(Math.round((w.angle - camAz + Math.PI / 2) * 12 / Math.PI) * 15).toFixed(0)} 8.5 8.5)`);
      setText('hWeather', S.names.weather[ph.kind].name);
      setHTML('wxIcon', WX_ICONS[ph.kind]);
      const nx = game.run ? game.run.nextWeather() : null;
      setText('hNextWeather', nx ? S.nextWeather(S.names.weather[nx.wx.kind].name, nx.left) : '');
      const stab = T ? Math.max(0, Math.min(1, 1 - T.dyn.r)) : 1;
      stabFill.style.width = `${(stab * 100).toFixed(0)}%`;
      stabFill.style.background = stab > 0.6 ? 'var(--ok)' : stab > 0.3 ? 'var(--warn)' : 'var(--bad)';
      $('#stabBar').classList.toggle('danger', stab < 0.3);
      focusFill.style.width = `${(game.focus * 100).toFixed(0)}%`;
      $('#focusBar').classList.toggle('active', game.focusActive());
      setText('hAnchor', T && T.anchor > 0 ? S.seconds(T.anchor) : String(game.anchors));
      $<HTMLButtonElement>('#anchorBtn').disabled = !(game.anchors > 0) || !!(T && T.anchor > 0);
      const stActive = game.steadyT > 0, stReady = game.steady > 0 && !stActive;
      setText('hSteady', stActive ? S.seconds(game.steadyT) : String(game.steady));
      const stBtn = $<HTMLButtonElement>('#steadyBtn');
      stBtn.disabled = !stReady;
      stBtn.classList.toggle('ready', stReady);
      stBtn.classList.toggle('active', stActive);
      const nk = game.goldenNext ? 'golden' : specialFor(n + (game.block ? 2 : 1)), nt = BTYPES[nk], nn = S.names.block[nk];
      setHTML('hNext', `${blockSwatch(nk, nt.color)}<span class="mid">${nn.label}</span>`);
      const cb = game.block ? S.names.block[game.block.type] : null;
      const bty = game.run?.buildingType ? S.names.building[game.run.buildingType] : null;
      setText('hType', bty ? bty.label : '');
      $('#hType').title = bty ? bty.hint : '';
      setText('nextHint', !settings.hints ? '' : cb && cb.hint ? S.hintNow(cb.hint) : nn.hint ? S.hintNext(nn.hint) : bty && game.drops < 6 ? `${bty.label}: ${bty.hint}` : '');
      $('#hint').hidden = !(settings.hints && game.state === 'play' && game.drops < 3 && game.block && game.block.state === 'hang');
    },
  };
  // S0037: another language (Settings, from the title or the pause of a run): every text that was written once is written again. The HUD writes its own each frame.
  onLanguage(() => {
    askClose(); xmasClose(); resetArm = 0;
    applyStrings(); xmasTagline(); buildNew(); renderModes(); renderNewStep(); fillHelp(); syncMute(); renderTitleBest();
    if (game.diffKey) $('#hDiff').textContent = S.names.difficulty[game.diffKey].label;
    bannerT = 0; wxTimer = 0; $('#wxCard').hidden = true;   // a message of a moment is not worth a second showing
  });
  show('sTitle');
  return ui;
}
