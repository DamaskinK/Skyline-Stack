/*
 * File:    js/main.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Entry point: creates the game and the interface, runs the frame loop (fixed 120 Hz simulation, free-running render).
 */
// Entry point: wires the game to the interface and runs the frame loop (fixed 120 Hz simulation, free-running render).
import * as THREE from 'three';
import { updateLook, shownWeather, installWeatherPicker, setSnowFloor, consumeWorldSnap } from './weather-look.js';   // keep this the first game import: it patches the materials before any compiles
import { xmasOn } from './christmas.js';
import { updateSnowfall, stormNow } from './blizzard.js';
import { airNow, updateAir } from './weather-air.js';
import { updateLightning } from './lightning.js';
import { updateWinterTrees } from './vegetation.js';
import { CFG, CHRISTMAS, CROWD_SHARE, MUSIC_STORM, STORY, camOffset, phaseAt } from './config.js';
import { atm, renderer, scene, camera, applyQuality, resize, updateWorld, setFlightShadow, setFarSight } from './world.js';
import { farEase } from './core/far-sight.js';
import { dayAt } from './core/dayarc.js';
import { shotAt } from './core/flight-path.js';
import { updateCrane, updateMarker, setCarriedMesh } from './entities.js';
import { FX, People, updateBolt, setCrowdShare } from './fx.js';
import { Sfx } from './audio.js';
import type { SoundIn } from './core/weather-sound.js';
import { Music } from './music.js';
import { Trams } from './trams.js';
import { StopLife } from './stop-life.js';
import { SiteLife } from './site-life.js';
import { settings, onSettings } from './settings.js';
import { Game } from './game.js';
import { createUI } from './ui.js';
import { S } from './strings.js';
import { installDebug } from './debug.js';
import { DISTRICT_CITIES } from './levels.js';
import { menuWorld } from './menu-world.js';
import { nearPlane } from './core/near-plane.js';
import { CityTiles } from './city-tiles.js';
import { FINALE_LOOKS } from './finale-look.js';
import { menuCrane, hookRestY, IDLE_Y, IDLE_SWING, IDLE_HOOK } from './core/menu-crane.js';
import { standingBox } from './district-towers.js';
import { Stills } from './plot-stills.js';
import { FreeCam } from './freecam.js';
import { CasinoTrip } from './casino-entry.js';
import { installZeus } from './zeus-slot-ui.js';
import { applyPostQuality, resizePost, renderFrame, post } from './post.js';

// Handles the browser checks reach through window.
declare global {
  interface Window { __music: unknown; __sfx: unknown; __game: unknown; __CFG: unknown; __scene: unknown; __post: unknown; __menu: unknown; __freecam: unknown; __casino: unknown; __zeus: unknown }
}

const game = new Game();
game.camera = camera;
installZeus(game);   // S0014 01: the hidden slot; installed first so its capture handler sees the keys before the game's own
CasinoTrip.bindButton(game);
game.ui = createUI(game);
Music.bind(game);
window.__music = Music;   // director state, log and levels for the browser checks
window.__sfx = Sfx;
installWeatherPicker();
window.__game = game; window.__CFG = CFG; window.__scene = scene;   // handles for automated tests
installDebug({ renderer, scene, camera, loadPlot: async (n, city = 'kosice') => { await menuWorld.hold(true); return game.loadPlot(city, (DISTRICT_CITIES.find((c) => c.id === city)?.district?.plots[n] as { id: string }).id); } });

applyQuality(); People.applyTraffic(); resize(); applyPostQuality();
window.addEventListener('resize', () => { resize(); resizePost(); });
// the car count follows the preset and the finished plots
onSettings((k) => { if (k === 'quality' || k === 'custom' || k === 'gfx') { applyQuality(); if (k === 'quality') People.applyTraffic(); applyPostQuality(); } });
window.__post = post;
window.__menu = menuWorld;
window.__freecam = FreeCam;
window.__casino = CasinoTrip;

const $flash = document.getElementById('flash') as HTMLElement, $vig = document.getElementById('vignette') as HTMLElement;   // both live in index.html
const camPos = new THREE.Vector3(30, 20, 40), camLook = new THREE.Vector3(0, 10, 0);
const tmpOff = new THREE.Vector3(), tmpLook = new THREE.Vector3(), tmpTarget = new THREE.Vector3();
let clock = 0, camY = 8, fovGoal = 50;
const CFG_LOW_LIFT = 5, CFG_LOW_FOV = 4;   // metres the look-at point rises and degrees the field of view opens at floor 0, fading out by floor 10

// During a flight (S0006 22) the plot being entered is an empty site with its crane: the last run's floors, foundation, debris and hanging block are hidden. The towers
// the player finished on the other plots stay on screen (S0017 04). Only `visible` is switched, so nothing is added to or removed from the scene; the flight also sees a clear, calm day.
const heard: SoundIn = { kind: 'clear', speed: 0, night: 0, snowfall: 0, place: 'menu' };      // S0036: what the weather sounds follow, one object for every frame
const FLIGHT_WIND = { x: 0.3, z: 0.1 } as typeof game.wind;
let builtHidden = false;
function hideBuilt(on: boolean): void {
  if (on === builtHidden) return; builtHidden = on;
  for (const m of game.floorMeshes) m.visible = !on;
  for (const o of game.objects) o.visible = !on;
  for (const d of game.debris) d.mesh.visible = !on;
  if (game.blockView) game.blockView.mesh.visible = !on;
}

let stormMix = 0, stormSent = 0;
let lastRunRef: typeof game.run = null, lastState = '', lastPlotId: string | undefined = undefined, lastLoadedPlotId: string | null = null, lastFlying = false;
let visCraneY = NaN, visHookY = NaN, visHookX = NaN, visHookZ = NaN, menuCraneY = IDLE_Y;
function render(rdt: number) {
  clock += rdt;
  // main menu: the live 3D menu (js/menu-world.ts); only if it could not be built the pixel picture stands in and nothing is drawn
  if (document.body.classList.contains('menu-bg')) { Music.update(); game.ui.update(rdt, 0); return; }
  menuWorld.update(rdt);
  const T = game.tower, bv = game.blockView, b = bv ? game.block : null, playing = game.state === 'play' && T;
  game.syncTower(rdt);
  FreeCam.guard(game);
  if (!FreeCam.active && CasinoTrip.state !== 'off') CasinoTrip.abort();
  const flying = !!game.intro, fin = !!game.finale;
  const runChanged = lastState === ''
    || game.run !== lastRunRef
    || (lastState === 'menu' && game.state === 'play')
    || (lastState !== 'menu' && game.state === 'menu')
    || game.plotDef?.id !== lastPlotId
    || game.loadedPlotId !== lastLoadedPlotId
    || flying !== lastFlying;
  lastRunRef = game.run; lastState = game.state; lastPlotId = game.plotDef?.id; lastLoadedPlotId = game.loadedPlotId; lastFlying = flying;
  const wxSnap = runChanged || consumeWorldSnap();
  hideBuilt(flying); setFlightShadow(flying || fin || FreeCam.active);   // the free camera and finale see far, like a flight: the wide shadow box
  const sight = game.intro ? farEase(game.intro.t, game.intro.dur) : 0; setFarSight(sight);   // S0028 03
  const n = T ? T.n : 0, ph = shownWeather((flying || fin) ? phaseAt(0) : game.state === 'menu' ? game.weather : game.run ? game.run.wx : game.weather);

  // hanging block pops in and tilts a little with the swing
  if (b && bv && T) {
    const mesh = bv.mesh;
    mesh.position.set(b.x, b.y, b.z);
    if (b.state === 'hang') {
      bv.appear = Math.min(1, bv.appear + rdt * 4); mesh.scale.setScalar(0.6 + 0.4 * bv.appear);
      mesh.rotation.set(-Math.atan2(b.z - T.bz, CFG.ropeLen) * 0.3, 0, Math.atan2(b.x - T.bx, CFG.ropeLen) * 0.3);
    } else { mesh.scale.setScalar(1); mesh.rotation.x *= 0.95; mesh.rotation.z *= 0.95; }
  }

  // crane smoothly climbs after each landed floor (visual only; core physics stays deterministic); in the menu it idles over the demo tower
  // S0021: in the menu it stands clear of the tower the player built there, whatever its height and lean (js/core/menu-crane.ts)
  const mc = game.state === 'menu' && !flying && !fin ? menuCrane(standingBox(game.loadedPlotId)) : null;
  const cx = T ? T.bx : mc ? mc.cx : 0, cz = T ? T.bz : mc ? mc.cz : 0;
  const targetCraneY = (playing || (game.state === 'over' && T)) ? Math.max(game.craneY, T ? T.topY() : 0) : mc ? mc.y : IDLE_Y;
  const kCrane = 1 - Math.exp(-Math.max(0, rdt) * 11);
  const craneSnap = runChanged || (!!mc && mc.y !== menuCraneY); if (mc) menuCraneY = mc.y;
  if (craneSnap || targetCraneY < visCraneY - 6 || !Number.isFinite(visCraneY)) visCraneY = targetCraneY;
  else visCraneY += (targetCraneY - visCraneY) * kCrane;
  const jibY = visCraneY + CFG.dropGap + CFG.H + CFG.ropeLen;
  const hx = playing && game.hook ? game.hook.x : fin ? cx - 10 : cx + Math.sin(clock * 1.2) * IDLE_SWING;
  const hz = playing && game.hook ? game.hook.z : fin ? cz - 2 : cz;
  // S0032 03: after a run the hook glides from where it was to its idle swing
  const glide = game.state === 'over' && !fin && !runChanged && Number.isFinite(visHookX), kHook = 1 - Math.exp(-Math.max(0, rdt) * 4);
  visHookX = glide ? visHookX + (hx - visHookX) * kHook : hx; visHookZ = glide ? visHookZ + (hz - visHookZ) * kHook : hz;
  // and waits over the crown; while the last floor of a level falls it lifts that floor higher, so the crown does not appear around it
  const lastFall = playing && b?.state === 'fall' && !!game.levelDef && T.n + 1 >= game.levelDef.target;
  const targetHookY = b && b.state === 'hang' ? b.y + CFG.H / 2 + 1.2 : playing ? targetCraneY + CFG.dropGap + CFG.H + 1.6 + (lastFall ? CFG.H : 0)
    : game.state === 'over' && T ? hookRestY(visCraneY, T.topY() + game.crownH) : visCraneY + IDLE_HOOK;
  if ((b && b.state === 'hang') || craneSnap || !Number.isFinite(visHookY) || targetHookY < visHookY - 6) visHookY = targetHookY;
  else visHookY += (targetHookY - visHookY) * kCrane;
  setCarriedMesh(b && bv ? bv.mesh : null);
  updateCrane(cx, cz, jibY, visHookX, visHookY, visHookZ, b && b.state === 'hang' ? b : null, b && bv ? bv.mesh : null, clock);
  const top = T && T.n ? T.top() : { x: cx, z: cz };
  const markerOn = !!(playing && b) && Math.max(Math.abs(b.x - top.x), Math.abs(b.z - top.z)) < CFG.W;
  updateMarker(markerOn, b?.x ?? 0, T ? T.topY() + 0.02 : 0, b?.z ?? 0, ph.kind === 'fog' ? 0.45 : 0.22 + 0.2 * stormNow.storm);

  // camera
  if (game.intro) {
    // cinematic flight to the plot: the camera follows the shot list (skipped or finished by the UI)
    const it = game.intro; it.t += rdt;
    const q = it.flight.pose(it.t);
    camPos.set(...q.p); camLook.set(...q.l); tmpLook.copy(camLook);
    camY = CFG.FOUND_H + 4.5;   // S0009 02: the game camera rides this height at floor 0 (settlePose); without it camY kept the height of the last tower and the camera shot up, then sank, when the flight ended
    const si = shotAt(it.flight, it.t); if (si !== it.shot) { it.shot = si; it.onShot?.(it.flight.shots[si], si); }
    if (it.t >= it.dur) it.done();
  } else if (game.finale) {
    // sunset finale flyover over Kosice (S0006 08)
    const fn = game.finale; fn.t += rdt;
    const q = fn.path.pose(fn.t);
    camPos.set(...q.p); camLook.set(...q.l); tmpLook.copy(camLook);
    fn.update?.(rdt, fn.t);
  } else if (game.state === 'menu' && menuWorld.pose(camera.aspect)) {
    // live menu: the camera path of the location on show
    const q = menuWorld.pose(camera.aspect) as NonNullable<ReturnType<typeof menuWorld.pose>>;
    camPos.set(...q.p); camLook.set(...q.l); tmpLook.copy(camLook);
  } else if (game.state === 'menu') {
    // slow fly-over of the loaded city: a wide orbit that rises and sinks; on wide screens the tower sits right of centre, clear of the menu
    const a = clock * 0.06, k = camera.aspect > 1.1 ? 10 : 0, r = 48 + 6 * Math.sin(clock * 0.05), h = 25 + 4 * Math.sin(clock * 0.11);
    camPos.lerp(tmpTarget.set(Math.cos(a) * r, h, Math.sin(a) * r), Math.min(1, rdt * 2));
    tmpLook.set(-k * Math.sin(a), 19, k * Math.cos(a));
  } else {
    const targetY = T ? T.topY() + 4.5 : 8;
    camY += (targetY - camY) * Math.min(1, rdt * 2.5);
    const off = !T ? tmpOff.set(30, 34, 44) : tmpOff.set(...camOffset(game.camMode, game.plotDef?.camYaw ?? 0, game.plotDef?.camScale ?? 1));
    camPos.lerp(tmpTarget.set(cx, camY, cz).add(off), Math.min(1, rdt * 3));
    // low tower: look a little higher and open the field of view, so the skyline and the cathedral spire are not cut off at floor 0
    const low = T && game.camMode < 2 ? Math.max(0, 1 - T.n / 10) : 0;
    tmpLook.set(cx, camY - (T ? 0.5 : 6) + CFG_LOW_LIFT * low, cz);
    fovGoal = 50 + CFG_LOW_FOV * low;
  }
  if (!game.intro && !game.finale) camLook.lerp(tmpLook, Math.min(1, rdt * 3));
  if (game.intro || game.finale || game.state === 'menu') fovGoal = 50;
  if (Math.abs(camera.fov - fovGoal) > 0.01) { camera.fov += (fovGoal - camera.fov) * Math.min(1, rdt * 3); camera.updateProjectionMatrix(); }
  camera.position.copy(camPos);
  if (game.shake > 0) {
    game.shake -= rdt;
    if (settings.shake) { const s = Math.min(0.35, game.shake * 0.25); camera.position.x += Math.sin(clock * 53) * s; camera.position.y += Math.cos(clock * 47) * s; }
  }
  camera.lookAt(camLook);
  camera.updateMatrixWorld();
  FreeCam.update(rdt); FreeCam.apply(camera, rdt, camLook);   // the free camera (S0006 30) replaces the game pose, or blends back to it
  CityTiles.update(camera.position, game.intro ? 'flight' : game.finale ? 'finale' : 'play', FreeCam.active ? 1 : sight);      // S0016: the city corridor builds in the background and shows round the camera; S0040: round the free camera too (it followed the game's), as far as in a flight
  { const near = nearPlane(camera.position.y, FreeCam.active); if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); } }   // S0026: finer depth from high up
  CasinoTrip.syncButton(game);
  const focus = FreeCam.active ? FreeCam.focus : camLook;

  const day = fin ? { hour: xmasOn() ? CHRISTMAS.fireworks.hour : STORY.sunsetHour, grade: null, look: xmasOn() ? FINALE_LOOKS.xmas : FINALE_LOOKS.normal }
    : !flying && game.state !== 'menu' && game.run ? dayAt(game.run.level, n, game.run.endless) : undefined;
  updateWorld(rdt, ph, (flying || fin) ? FLIGHT_WIND : game.wind, focus, game.flashV, day, wxSnap);
  game.flashV = Math.max(0, game.flashV - rdt * 2.5);
  $flash.style.opacity = String(Math.min(0.75, game.flashV * 0.8));
  updateBolt(rdt);
  setSnowFloor(xmasOn() ? CHRISTMAS.snow : 0);   // S0013 09: a white Christmas whatever the weather
  const look = updateLook(rdt, ph, camera, wxSnap); updateWinterTrees(look.snow); setCrowdShare(CROWD_SHARE[ph.kind] ?? 1, look.snowAmt > 0.02 && game.state !== 'menu' && !flying && !fin);
  { const goal = MUSIC_STORM[ph.kind] ?? 0; stormMix = wxSnap ? goal : stormMix + Math.max(-rdt * 0.4, Math.min(rdt * 0.4, goal - stormMix)); if (Math.abs(stormMix - stormSent) > 0.01) { stormSent = stormMix; Music.setStorm(stormMix); } }   // the music closes up in storms over a few seconds
  const running = game.state === 'play' && !game.paused, alive = running || FreeCam.active;      // S0036: weather is heard and strikes while the run moves or the free camera looks round
  game.flashV = Math.max(game.flashV, updateLightning(rdt, look.lightning && alive && !flying && !fin, (d) => Sfx.thunder(d)));
  updateAir(rdt, ph, look, (flying || fin) ? FLIGHT_WIND : game.wind, running && game.run ? game.run.t : null, wxSnap, game.state !== 'menu' && !flying && !fin,
    T && !flying && !fin ? { x: top.x, y: T.topY(), z: top.z, block: b && b.state === 'hang' ? { x: b.x, y: b.y + CFG.H / 2, z: b.z } : null } : null);
  updateSnowfall(rdt, ph.kind, xmasOn(), (flying || fin) ? FLIGHT_WIND : game.wind, playing && !game.paused && game.run ? game.run.t : null, clock, wxSnap, T && !flying && !fin ? { x: top.x, y: T.topY(), z: top.z, tower: true } : null);   // S0022: the festive snow and the blizzard (a look, not weather)

  // the weakest floor blinks red when the tower is close to tipping
  if (T) {
    for (const m of game.floorMeshes) m.userData.warn.visible = false;
    const stab = 1 - T.dyn.r, wi = T.dyn.k + 1;
    if (!fin && stab < 0.3 && wi >= 0 && wi < game.floorMeshes.length) game.floorMeshes[wi].userData.warn.visible = Math.sin(clock * 14) > -0.2;
    $vig.style.opacity = !fin && stab < 0.3 ? String(0.4 + 0.3 * Math.sin(clock * 6)) : '0';
  } else $vig.style.opacity = '0';

  FX.update(rdt);
  People.update((game.paused && !FreeCam.active) ? 0 : rdt, game.wind, !!ph.rain);
  Trams.update((game.paused && !FreeCam.active) ? 0 : rdt);
  StopLife.update((game.paused && !FreeCam.active) ? 0 : rdt, !!ph.rain);
  SiteLife.update((game.paused && !FreeCam.active) ? 0 : rdt, game.state === 'play' && !!game.hook, game.hook ? [game.hook.x, game.hook.z] : null);
  heard.kind = ph.kind; heard.speed = airNow.blow; heard.night = atm.night; heard.snowfall = stormNow.fall * (1 - stormNow.storm); heard.place = flying || fin || game.state === 'menu' ? 'menu' : alive ? 'play' : game.state === 'over' ? 'soft' : 'off';
  Sfx.weather(rdt, heard, wxSnap); Sfx.blizzard(stormNow.storm, stormNow.gust, FreeCam.active || (game.state === 'play' && !game.paused), clock);
  Music.update();
  renderFrame();
  Stills.grab(renderer.domElement, look.snow);
  game.ui.update(rdt, Math.atan2(camera.position.z - camLook.z, camera.position.x - camLook.x));
}

People.setWalkers(9);   // the menu demo tower is built by the UI (ui.ts loadMenuScene)
let last = performance.now(), acc = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }   // S0015 05: a hidden tab (where a browser still calls rAF) neither steps nor renders; it resumes without a catch-up step
  const rdt = Math.min(0.1, (now - last) / 1000); last = now;
  if ((game.state === 'play' || game.state === 'over') && !game.paused) {
    acc += rdt * (game.state === 'play' ? game.timeScale(rdt) : 1);
    let steps = 0;
    while (acc >= CFG.DT && steps < 24) { game.step(CFG.DT); acc -= CFG.DT; steps++; }
    if (steps >= 24) acc = 0;
  } else acc = 0;
  render(rdt);
}
requestAnimationFrame(frame);

// Boot loader (S0005 01): the page shows #boot until the first menu location is built and compiled, then fades into the menu.
{
  const $boot = document.getElementById('boot') as HTMLElement, fill = $boot.querySelector('.bar i') as HTMLElement, hint = document.getElementById('bootHint') as HTMLElement;
  const bar = $boot.querySelector('.bar') as HTMLElement;
  let hi = Math.floor(Math.random() * S.bootHints.length); hint.textContent = S.bootHints[hi];
  const timer = setInterval(() => { hi = (hi + 1) % S.bootHints.length; hint.textContent = S.bootHints[hi]; }, 2600);
  let shown = 0;
  const setP = (p: number): void => { shown = Math.max(shown, p); fill.style.width = `${(shown * 100).toFixed(0)}%`; bar.setAttribute('aria-valuenow', String(Math.round(shown * 100))); };
  menuWorld.boot(game, setP).then(() => {
    clearInterval(timer);
    $boot.classList.add('done');
    setTimeout(() => { $boot.hidden = true; }, 700);
    game.ui.resumeAfterReload();   // a reload for the Christmas setting during a run: the same plot starts again
  });
}
