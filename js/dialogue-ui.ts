// The foreman dialogue (S0006 52 + 55): Fero as a live 3D figure (assets/models/foreman.glb with his clips) in a widened overlay canvas,
// with entrance/exit walk animations, pointing IK, torso/head/eye look-at, face moods, blinking, lip sync, one-shot reactions,
// and typing text with procedural voice blips (Sfx.blip). Used by the tutorial and by the story (ticket 08).
// The overlay renders only while a dialogue is open or Fero walks out, so a game without a dialogue pays nothing.
import { dressFero } from './christmas.js';
import * as THREE from 'three';
import { DIALOGUE, TUTORIAL } from './config.js';
import { loadFreshGltf } from './assets.js';
import { Sfx } from './audio.js';
import { settings } from './settings.js';
import { schedule, shownCount, blips, blipPitch, type TypeTiming } from './core/typewriter.js';
import {
  HAND_TO_TIP, INDEX_LEN, MOODS, POINT_CURL,
  aimDepth, clamp, cloneFacePose, createBlink, createLip, damp, dampFace, lerp, lookSplit, rayAngleDeg, solvePointArm, stepBlink, stepLip, triggerLipBlip,
  type Mood, type V3,
} from './core/foreman-pose.js';

export type { Mood } from './core/foreman-pose.js';
export type ReactKind = 'cheer' | 'thumbsup' | 'worried' | 'facepalm' | 'surprised' | 'nod';
export interface DialogueEls { canvas: HTMLCanvasElement; line: HTMLElement; panel?: HTMLElement; spot?: HTMLElement }
export interface ScreenPoint { x: number; y: number }
export type PointFn = () => ScreenPoint | null;
export interface SayOpts { clip?: string; restClip?: string; mood?: Mood; point?: PointFn | null; onDone?: () => void }
export interface PoseInfo {
  open: boolean;
  hat: boolean;      // the Santa hat of Christmas Kosice is on his head (S0006 14)
  ready: boolean;
  stage: 'closed' | 'entering' | 'ready' | 'exiting';
  mood: Mood;
  clip: string;
  reacting: boolean;
  pointMix: number;
  mouthScaleZ: number;
  figX: number;
  figRect: { left: number; top: number; right: number; bottom: number; w: number; h: number } | null;
  ray: { hand: ScreenPoint; tip: ScreenPoint; target: ScreenPoint; angleDeg: number } | null;
}

const REACTS: Record<ReactKind, { clip: string; mood: Mood; dur: number }> = {
  cheer:     { clip: 'cheer',     mood: 'proud',     dur: 0.95 },
  thumbsup:  { clip: 'thumbsup',  mood: 'proud',     dur: 0.85 },
  worried:   { clip: 'worried',   mood: 'worried',   dur: 0.95 },
  facepalm:  { clip: 'facepalm',  mood: 'worried',   dur: 1.05 },
  surprised: { clip: 'surprised', mood: 'surprised', dur: 0.75 },
  nod:       { clip: 'talk',      mood: 'happy',     dur: 0.65 },
};

const v1L = new THREE.Vector3(...HAND_TO_TIP).normalize();
const v2L = new THREE.Vector3(0, 0, 1).addScaledVector(v1L, -v1L.z).normalize();
const v3L = new THREE.Vector3().crossVectors(v1L, v2L).normalize();
const M_LOCAL_INV = new THREE.Matrix4().makeBasis(v1L, v2L, v3L).transpose();

const BODY_SAMPLE_PTS: readonly V3[] = [
  [-0.22, 0.0, -0.20], [0.22, 0.0, 0.12], [-0.26, 1.33, 0], [0.26, 1.33, 0], [0, 1.83, 0], [0, 0.93, 0.18], [0, 0.93, -0.18],
];

const smooth01 = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function createDialogue(els: DialogueEls, timing?: TypeTiming) {
  let open = false, text = '', sch = schedule(''), elapsed = 0, shown = 0, done = true, onDone: (() => void) | null = null;
  let stage: 'closed' | 'entering' | 'ready' | 'exiting' = 'closed';
  let stageT = 0, exitFast = false, exitStartX = 0;
  let enterResolve: (() => void) | null = null, exitResolve: (() => void) | null = null;
  let pendingSay: { line: string; opts: SayOpts } | null = null;

  let renderer: THREE.WebGLRenderer | null = null, scene: THREE.Scene | null = null, cam: THREE.PerspectiveCamera | null = null;
  let fig: THREE.Object3D | null = null, mixer: THREE.AnimationMixer | null = null, loading: Promise<void> | null = null;
  let lastW = 0, lastH = 0, lastQ = '', lastSpotKey = '';
  let standX = 0, edgeLeftX = -2.2, pxToM = 0.005;
  const actions = new Map<string, THREE.AnimationAction>();
  const bones = new Map<string, THREE.Object3D>();
  const restPos = new Map<THREE.Object3D, THREE.Vector3>();
  const restQuat = new Map<THREE.Object3D, THREE.Quaternion>();
  const restScale = new Map<THREE.Object3D, THREE.Vector3>();
  const getBone = (name: string): THREE.Object3D | undefined => bones.get(name) ?? bones.get(name.replace(/\./g, ''));
  let clip = '', wanted = 'idle', talkClip = 'talk', restClip = DIALOGUE.restClip;

  // Pointing & look-at state
  let pointFn: PointFn | null = null, lastTarget: ScreenPoint | null = null;
  let pointMix = 0, curTurn = DIALOGUE.figure.turn;
  let smoothTarget: ScreenPoint | null = null;
  let lastFigRect: PoseInfo['figRect'] = null, lastRay: PoseInfo['ray'] = null;

  // Face moods, blinking, lip sync, and reactions
  let baseMood: Mood = 'happy';
  let reactTimer = 0, reactClip = '', reactMood: Mood = 'happy';
  const curFace = cloneFacePose(MOODS.happy);
  const blink = createBlink();
  const lip = createLip();
  let lastMouthScaleZ = 1;

  // Reusable scratch objects (avoid per-frame allocations)
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3();
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), qD = new THREE.Quaternion();
  const qUpWorld = new THREE.Quaternion(), qFoWorld = new THREE.Quaternion(), qHandWorld = new THREE.Quaternion();
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mInv = new THREE.Matrix4();
  const eA = new THREE.Euler(0, 0, 0, 'YXZ');
  const qPointFingers = new THREE.Quaternion(...POINT_CURL.fingers);
  const qPointIndex = new THREE.Quaternion(...POINT_CURL.index);
  const qPointThumb = new THREE.Quaternion(...POINT_CURL.thumb);

  const offLeftX = (): number => edgeLeftX - 0.55;
  const setPanelHidden = (hide: boolean): void => { els.panel?.classList.toggle('dlg-hide', hide); };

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
    if (!ensureRenderer()) {
      if (stage === 'entering') finishEnter();
      if (stage === 'exiting') finishExit();
      return Promise.resolve();
    }
    return loading ??= loadFreshGltf('assets/models/foreman.glb').then((g) => {
      fig = g.scene; mixer = new THREE.AnimationMixer(fig);
      const lod1 = fig.getObjectByName('foreman_LOD1'); if (lod1) lod1.visible = false;
      fig.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
        if (o.name) {
          bones.set(o.name, o);
          restPos.set(o, o.position.clone());
          restQuat.set(o, o.quaternion.clone());
          restScale.set(o, o.scale.clone());
        }
      });
      for (const a of g.animations) actions.set(a.name, mixer.clipAction(a));
      scene!.add(fig);
      dressFero(fig);                                  // S0006 14: the Santa hat while Christmas Kosice is on
      fit();
      if (stage === 'entering') {
        fig.position.set(offLeftX(), 0, 0);
        curTurn = Math.PI * 0.42;
        fig.rotation.y = curTurn;
        play('walk');
      } else {
        fig.position.set(standX, 0, 0);
        curTurn = DIALOGUE.figure.turn;
        fig.rotation.y = curTurn;
        play(wanted);
      }
    }).catch(() => {
      loading = null;
      if (stage === 'entering') finishEnter();
      if (stage === 'exiting') finishExit();
    });
  }

  function play(name: string, fade = TUTORIAL.fade, speed = 1): void {
    wanted = name; const a = actions.get(name); if (!a) return;
    a.timeScale = speed;
    if (name === clip) return;
    const prev = actions.get(clip); a.reset().play();
    if (prev) prev.crossFadeTo(a, fade, false);
    clip = name;
  }

  function fit(): void {
    if (!renderer || !cam) return;
    const w = els.canvas.clientWidth, h = els.canvas.clientHeight; if (!w || !h) return;
    const sr = (els.spot ?? els.canvas).getBoundingClientRect();
    const spotH = sr.height > 10 ? sr.height : Math.min(h * 0.58, 500);
    const spotW = sr.width > 10 ? sr.width : spotH * 0.8;
    const spotLeft = sr.height > 10 ? sr.left : Math.min(236, w * 0.25);
    const spotBottom = sr.height > 10 ? sr.bottom : h;
    const q = settings.quality, pr = Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : 2);
    const spotKey = `${spotLeft.toFixed(1)},${spotBottom.toFixed(1)},${spotW.toFixed(1)},${spotH.toFixed(1)}`;
    if (w === lastW && h === lastH && q === lastQ && spotKey === lastSpotKey) return;
    lastW = w; lastH = h; lastQ = q; lastSpotKey = spotKey;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);

    const fh = DIALOGUE.figure.height * DIALOGUE.figure.fill;
    pxToM = fh / spotH;
    const hFull = h * pxToM;
    const d = hFull / (2 * Math.tan(THREE.MathUtils.degToRad(DIALOGUE.figure.fov / 2)));
    const camY = (spotBottom - h / 2) * pxToM;
    standX = (spotLeft + spotW / 2 - w / 2) * pxToM;
    edgeLeftX = (-w / 2) * pxToM;

    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    cam.position.set(0, camY, d);
    cam.lookAt(0, camY, 0);
    cam.updateMatrixWorld(true);
    if (fig && stage === 'ready') fig.position.x = standX;
  }

  function projectWorldToPx(wp: THREE.Vector3, w: number, h: number): ScreenPoint {
    vC.copy(wp).project(cam!);
    return { x: (vC.x + 1) * 0.5 * w, y: (1 - vC.y) * 0.5 * h };
  }

  function slerpLookBone(name: string, pitch: number, yaw: number, mix: number): void {
    const b = getBone(name), rq = b && restQuat.get(b);
    if (!b || !rq || mix <= 0.001) return;
    eA.set(pitch, yaw, 0, 'YXZ');
    qA.setFromEuler(eA);
    qB.copy(rq).multiply(qA);
    b.quaternion.slerp(qB, mix);
  }

  function stepWalkStage(rdt: number): void {
    if (stage === 'entering') {
      if (!fig) return;
      stageT += rdt;
      const u = clamp(stageT / DIALOGUE.enterDur, 0, 1);
      const ease = 1 - (1 - u) * (1 - u);
      fig.position.x = lerp(offLeftX(), standX, ease);
      const turnT = u > 0.72 ? smooth01((u - 0.72) / 0.28) : 0;
      curTurn = lerp(Math.PI * 0.42, DIALOGUE.figure.turn, turnT);
      fig.rotation.y = curTurn;
      if (u >= 0.85 && clip === 'walk') play(pendingSay ? (pendingSay.opts.clip ?? 'talk') : 'idle', 0.18, 1);
      if (u >= 1) finishEnter();
      return;
    }
    if (stage === 'exiting') {
      const dur = exitFast ? DIALOGUE.exitFastDur : DIALOGUE.exitDur;
      stageT += rdt;
      const waveEnd = exitFast ? 0 : 0.28;
      if (fig) {
        if (stageT < waveEnd) {
          play('wave', 0.14, 1);
          curTurn = damp(curTurn, DIALOGUE.figure.turn, 12, rdt);
          fig.rotation.y = curTurn;
        } else {
          const walkDur = Math.max(0.15, dur - waveEnd);
          const u = clamp((stageT - waveEnd) / walkDur, 0, 1);
          const turnT = smooth01(Math.min(1, u / 0.25));
          curTurn = lerp(DIALOGUE.figure.turn, -Math.PI * 0.48, turnT);
          fig.rotation.y = curTurn;
          play('walk', 0.14, exitFast ? 1.6 : 1.15);
          fig.position.x = lerp(exitStartX, offLeftX(), u * u * (1.6 - 0.6 * u));
        }
      }
      if (stageT >= dur) finishExit();
    }
  }

  function applyPointingAndLook(rdt: number): void {
    if (!fig || !cam || !lastW || !lastH) return;
    const allowPoint = stage === 'ready' && reactTimer <= 0;
    const live = allowPoint && pointFn ? pointFn() : null;
    if (live) {
      lastTarget = live;
      if (!smoothTarget) smoothTarget = { x: live.x, y: live.y };
      else {
        smoothTarget.x = damp(smoothTarget.x, live.x, 34, rdt);
        smoothTarget.y = damp(smoothTarget.y, live.y, 34, rdt);
      }
    }
    pointMix = damp(pointMix, live ? 1 : 0, 14, rdt);

    const tgt = smoothTarget ?? lastTarget;
    let bodyTurnGoal = DIALOGUE.figure.turn;
    let aimWorld: THREE.Vector3 | null = null;
    let lookSplitRes: ReturnType<typeof lookSplit> | null = null;

    if (tgt && pointMix > 0.002 && stage === 'ready') {
      const ndcX = (tgt.x / lastW) * 2 - 1;
      const ndcY = 1 - (tgt.y / lastH) * 2;
      const rayDir = vA.set(ndcX, ndcY, 0.5).unproject(cam).sub(cam.position).normalize();
      const t0 = Math.abs(rayDir.z) > 1e-5 ? -cam.position.z / rayDir.z : 1;
      const p0x = cam.position.x + rayDir.x * t0;
      const p0y = cam.position.y + rayDir.y * t0;
      const zAim = aimDepth(p0x - (standX - 0.18), p0y - 1.33);
      const tAim = Math.abs(rayDir.z) > 1e-5 ? (zAim - cam.position.z) / rayDir.z : t0;
      aimWorld = vB.copy(cam.position).addScaledVector(rayDir, tAim);
      lookSplitRes = lookSplit(aimWorld.x - standX, aimWorld.y - 1.56, aimWorld.z);
      bodyTurnGoal = lerp(DIALOGUE.figure.turn, clamp(DIALOGUE.figure.turn * 0.35 + lookSplitRes.bodyTurnOffset, -0.42, 0.48), pointMix);
    }

    if (stage === 'ready') {
      curTurn = damp(curTurn, bodyTurnGoal, 12, rdt);
      fig.rotation.y = curTurn;
    }

    if (lookSplitRes && pointMix > 0.002 && stage === 'ready') {
      slerpLookBone('chest', lookSplitRes.chestPitch, lookSplitRes.chestYaw, pointMix);
      slerpLookBone('neck', lookSplitRes.neckPitch, lookSplitRes.neckYaw, pointMix);
      slerpLookBone('head', lookSplitRes.headPitch, lookSplitRes.headYaw, pointMix);
      for (const en of ['eye.L', 'eye.R']) {
        const eb = getBone(en), erp = eb && restPos.get(eb);
        if (eb && erp) {
          eb.position.set(erp.x - lookSplitRes.eyeShiftX * pointMix, erp.y + 0.001 * pointMix, erp.z + lookSplitRes.eyeShiftY * pointMix);
        }
      }
    }

    fig.updateMatrixWorld(true);

    const upperArmR = getBone('upper_arm.R'), forearmR = getBone('forearm.R'), handR = getBone('hand.R');
    const indexR = getBone('index.R'), fingersR = getBone('fingers.R'), thumbR = getBone('thumb.R');
    const upRest = upperArmR && restQuat.get(upperArmR);

    if (aimWorld && pointMix > 0.002 && stage === 'ready' && upperArmR && forearmR && handR && upRest && upperArmR.parent) {
      const figWorld = fig.matrixWorld;
      const sWorld = upperArmR.getWorldPosition(vC);
      const qParentWorld = upperArmR.parent.getWorldQuaternion(qA);
      const qFigWorld = fig.getWorldQuaternion(qB);
      const upBias = clamp((aimWorld.y - sWorld.y) * 1.4, 0, 1);
      const poleWorld = vD.set(lerp(-0.55, -0.88, upBias), lerp(-0.85, -0.25, upBias), lerp(-0.35, 0.22, upBias)).normalize().applyQuaternion(qFigWorld);

      mInv.copy(figWorld).invert();
      const adjustWrist = (w: V3): V3 => {
        const p = new THREE.Vector3(w[0], w[1], w[2]).applyMatrix4(mInv);
        let changed = false;
        if (Math.abs(p.x) < 0.25 && p.y > 0.85 && p.y < 1.45 && p.z < 0.28) {
          p.z = 0.28; changed = true;
        }
        const hr = Math.hypot(p.x, p.z);
        if (p.y >= 1.40 && hr < 0.30) {
          const sx = Math.abs(p.x) > 0.04 ? p.x : -0.22, sz = Math.max(0.20, p.z);
          const k = 0.30 / (Math.hypot(sx, sz) || 1);
          p.x = sx * k; p.z = sz * k; changed = true;
        }
        if (changed) {
          p.applyMatrix4(figWorld);
          return [p.x, p.y, p.z];
        }
        return w;
      };

      const sol = solvePointArm(
        [sWorld.x, sWorld.y, sWorld.z],
        [aimWorld.x, aimWorld.y, aimWorld.z],
        [poleWorld.x, poleWorld.y, poleWorld.z],
        0.92,
        adjustWrist,
      );

      const qUpRestWorld = qC.copy(qParentWorld).multiply(upRest);
      const yRef = vD.set(0, 1, 0).applyQuaternion(qUpRestWorld);
      const dUp = new THREE.Vector3(...sol.dirUpper);
      const dFo = new THREE.Vector3(...sol.dirFore);
      const dHand = new THREE.Vector3(...sol.dirHand);

      qUpWorld.setFromUnitVectors(yRef, dUp).multiply(qUpRestWorld);
      qFoWorld.setFromUnitVectors(dUp, dFo).multiply(qUpWorld);

      const zFo = new THREE.Vector3(0, 0, 1).applyQuaternion(qFoWorld);
      const thumbHint = new THREE.Vector3(0, 0.85, 0.52).multiplyScalar(0.75).addScaledVector(zFo, 0.25);
      const v2W = thumbHint.addScaledVector(dHand, -thumbHint.dot(dHand));
      if (v2W.lengthSq() < 1e-5) v2W.set(0, 1, 0).addScaledVector(dHand, -dHand.y);
      v2W.normalize();
      const v3W = new THREE.Vector3().crossVectors(dHand, v2W).normalize();
      mA.makeBasis(dHand, v2W, v3W);
      mB.multiplyMatrices(mA, M_LOCAL_INV);
      qHandWorld.setFromRotationMatrix(mB);

      const rel = qD.copy(qFoWorld).invert().multiply(qHandWorld);
      let twist = 2 * Math.atan2(rel.y, rel.w);
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      qFoWorld.multiply(qD.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5 * twist));

      const qUpLocal = qD.copy(qParentWorld).invert().multiply(qUpWorld);
      upperArmR.quaternion.slerp(qUpLocal, pointMix);

      const qFoLocal = qD.copy(qUpWorld).invert().multiply(qFoWorld);
      forearmR.quaternion.slerp(qFoLocal, pointMix);

      const qHandLocal = qD.copy(qFoWorld).invert().multiply(qHandWorld);
      handR.quaternion.slerp(qHandLocal, pointMix);

      if (fingersR) fingersR.quaternion.slerp(qPointFingers, pointMix);
      if (indexR) indexR.quaternion.slerp(qPointIndex, pointMix);
      if (thumbR) thumbR.quaternion.slerp(qPointThumb, pointMix);

      fig.updateMatrixWorld(true);
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of BODY_SAMPLE_PTS) {
      vA.set(pt[0], pt[1], pt[2]).applyMatrix4(fig.matrixWorld);
      const sp = projectWorldToPx(vA, lastW, lastH);
      if (sp.x < minX) minX = sp.x;
      if (sp.y < minY) minY = sp.y;
      if (sp.x > maxX) maxX = sp.x;
      if (sp.y > maxY) maxY = sp.y;
    }
    lastFigRect = { left: minX, top: minY, right: maxX, bottom: maxY, w: maxX - minX, h: maxY - minY };

    if (live && handR && indexR) {
      const hPx = projectWorldToPx(handR.getWorldPosition(vA), lastW, lastH);
      const tPx = projectWorldToPx(vB.set(0, INDEX_LEN, 0).applyMatrix4(indexR.matrixWorld), lastW, lastH);
      lastRay = { hand: hPx, tip: tPx, target: live, angleDeg: rayAngleDeg(hPx, tPx, live) };
    } else {
      lastRay = null;
    }
  }

  function applyFace(rdt: number): void {
    if (!fig) return;
    const goalMood: Mood = stage === 'exiting' ? 'happy' : stage === 'entering' ? 'happy' : reactTimer > 0 ? reactMood : baseMood;
    dampFace(curFace, MOODS[goalMood], 10, rdt);
    const blinkScale = stepBlink(blink, rdt);
    const lipOpen = stepLip(lip, rdt);

    const browL = getBone('brow.L'), browR = getBone('brow.R');
    const eyeL = getBone('eye.L'), eyeR = getBone('eye.R');
    const mouth = getBone('mouth');

    if (browL) {
      const rp = restPos.get(browL), rq = restQuat.get(browL);
      if (rp) browL.position.set(rp.x, rp.y, rp.z + curFace.browLZ);
      if (rq) browL.quaternion.copy(rq).multiply(qA.setFromAxisAngle(vA.set(0, 1, 0), curFace.browLTilt));
    }
    if (browR) {
      const rp = restPos.get(browR), rq = restQuat.get(browR);
      if (rp) browR.position.set(rp.x, rp.y, rp.z + curFace.browRZ);
      if (rq) browR.quaternion.copy(rq).multiply(qA.setFromAxisAngle(vA.set(0, 1, 0), curFace.browRTilt));
    }
    if (eyeL) {
      const rs = restScale.get(eyeL);
      const clipShut = clip === 'facepalm' || clip === 'cheer' ? eyeL.scale.z : 1;
      const sz = Math.min(clipShut, curFace.eyeLScaleZ * blinkScale);
      if (rs) eyeL.scale.set(rs.x * curFace.eyeLScaleX, rs.y, rs.z * sz);
    }
    if (eyeR) {
      const rs = restScale.get(eyeR);
      const clipShut = clip === 'facepalm' || clip === 'cheer' ? eyeR.scale.z : 1;
      const sz = Math.min(clipShut, curFace.eyeRScaleZ * blinkScale);
      if (rs) eyeR.scale.set(rs.x * curFace.eyeRScaleX, rs.y, rs.z * sz);
    }
    if (mouth) {
      const rp = restPos.get(mouth), rq = restQuat.get(mouth), rs = restScale.get(mouth);
      if (rp) mouth.position.set(rp.x - curFace.mouthOffsetX, rp.y, rp.z + curFace.mouthOffsetZ);
      if (rq) mouth.quaternion.copy(rq).multiply(qA.setFromAxisAngle(vA.set(0, 1, 0), curFace.mouthTilt));
      const mScaleZ = clamp(curFace.mouthScaleZ + lipOpen * 1.45, 0.35, 2.8);
      const mScaleX = clamp(curFace.mouthScaleX - lipOpen * 0.14, 0.65, 1.3);
      lastMouthScaleZ = mScaleZ;
      if (rs) mouth.scale.set(rs.x * mScaleX, rs.y, rs.z * mScaleZ);
    }
  }

  function applySay(line: string, o: SayOpts): void {
    text = line; sch = schedule(line, timing); elapsed = 0; shown = 0; done = !line;
    onDone = o.onDone ?? null;
    baseMood = o.mood ?? 'happy';
    pointFn = o.point ?? null;
    if (!pointFn) { lastTarget = null; smoothTarget = null; }
    talkClip = o.clip ?? 'talk';
    restClip = o.restClip ?? DIALOGUE.restClip;
    els.line.textContent = '';
    if (reactTimer <= 0) play(done ? restClip : talkClip);
  }

  function finishEnter(): void {
    if (stage !== 'entering') return;
    stage = 'ready';
    curTurn = DIALOGUE.figure.turn;
    if (fig) { fig.position.x = standX; fig.rotation.y = curTurn; }
    setPanelHidden(false);
    const p = pendingSay; pendingSay = null;
    if (p) applySay(p.line, p.opts);
    else play(restClip, 0.18, 1);
    const r = enterResolve; enterResolve = null; r?.();
  }

  function finishExit(): void {
    open = false; stage = 'closed';
    text = ''; els.line.textContent = ''; done = true; onDone = null; pendingSay = null;
    clip = ''; pointFn = null; pointMix = 0; reactTimer = 0;
    lastTarget = null; smoothTarget = null; lastRay = null; lip.hold = 0; lip.value = 0;
    for (const a of actions.values()) a.timeScale = 1;
    if (renderer) renderer.clear();
    const r = exitResolve; exitResolve = null; r?.();
  }

  /** The line is complete: he settles to rest and the caller is told. */
  function settle(): void {
    done = true; lip.hold = 0;
    if (reactTimer <= 0 && stage === 'ready') play(restClip);
    const f = onDone; onDone = null; f?.();
  }

  const api = {
    /** Opens immediately without walk-in (legacy compatibility). */
    open(): void { open = true; stage = 'ready'; setPanelHidden(false); dressFero(fig); void loadFigure(); },
    /** Fero walks in from the left screen edge (~1 s), turns to the player, and reveals the panel on arrival. */
    enter(): Promise<void> {
      if (exitResolve) { const r = exitResolve; exitResolve = null; r(); }
      if (enterResolve) { const r = enterResolve; enterResolve = null; r(); }
      open = true; stage = 'entering'; stageT = 0; dressFero(fig);
      text = ''; els.line.textContent = ''; done = true; onDone = null; pendingSay = null;
      pointFn = null; pointMix = 0; reactTimer = 0; lastTarget = null; smoothTarget = null; lastRay = null;
      setPanelHidden(true);
      if (fig) {
        fit();
        fig.position.set(offLeftX(), 0, 0);
        curTurn = Math.PI * 0.42;
        fig.rotation.y = curTurn;
        play('walk', 0.08, 1);
      } else {
        void loadFigure();
      }
      return new Promise<void>((resolve) => { enterResolve = resolve; });
    },
    /** Skips the entrance walk-in immediately to the arrived state. Returns true if skipped. */
    skipEnter(): boolean {
      if (stage !== 'entering') return false;
      finishEnter();
      return true;
    },
    /** Fades the panel first, waves/nods (unless fast), turns left and walks off screen. Resolves once hidden. */
    exit(fast = false): Promise<void> {
      if (enterResolve) { const r = enterResolve; enterResolve = null; r(); }
      if (!open || stage === 'closed') return Promise.resolve();
      if (exitResolve) { const r = exitResolve; exitResolve = null; r(); }
      text = ''; done = true; onDone = null; pendingSay = null;
      pointFn = null; reactTimer = 0; lip.hold = 0;
      setPanelHidden(true);
      stage = 'exiting'; stageT = 0; exitFast = fast;
      exitStartX = fig ? fig.position.x : standX;
      return new Promise<void>((resolve) => { exitResolve = resolve; });
    },
    /** Closes immediately without walk-out and stops rendering the overlay. */
    close(): void {
      if (enterResolve) { const r = enterResolve; enterResolve = null; r(); }
      setPanelHidden(false);
      finishExit();
    },
    /** Starts typing a new line. Queues cleanly if called while still walking in. */
    say(line: string, opts: SayOpts | string = {}, whenDone?: () => void): void {
      const o: SayOpts = typeof opts === 'string' ? { clip: opts } : { ...opts };
      if (whenDone && !o.onDone) o.onDone = whenDone;
      if (stage === 'entering') { pendingSay = { line, opts: o }; return; }
      applySay(line, o);
    },
    /** Plays a short body + face reaction without restarting or interrupting the typewriter. */
    react(kind: ReactKind, dur?: number): void {
      if (!open || stage !== 'ready') return;
      const r = REACTS[kind];
      reactClip = r.clip;
      reactMood = r.mood;
      reactTimer = dur ?? r.dur;
      play(reactClip, 0.14, 1);
    },
    /** Shows a line at once, without typing (a line that only grew). */
    show(line: string): void { text = line; sch = schedule(line, timing); shown = line.length; els.line.textContent = line; done = true; onDone = null; },
    /** The line is typing right now. */
    typing: (): boolean => open && stage === 'ready' && !done,
    entering: (): boolean => open && stage === 'entering',
    exiting: (): boolean => open && stage === 'exiting',
    /** A tap while typing: the whole line at once. Returns true when it did something. */
    finish(): boolean {
      if (stage !== 'ready' || done) return false;
      shown = text.length; els.line.textContent = text; settle(); return true;
    },
    /** Every frame while a dialogue may be open (also while the game holds still); rdt = real seconds. */
    update(rdt: number): void {
      if (!open) return;
      if (stage === 'entering' || stage === 'exiting') stepWalkStage(rdt);
      if (stage === 'ready') {
        if (reactTimer > 0) {
          reactTimer -= rdt;
          if (reactTimer <= 0) {
            reactTimer = 0;
            play(done ? restClip : talkClip, 0.2, 1);
          }
        }
        if (!done) {
          elapsed += rdt * 1000;
          const n = shownCount(sch, elapsed);
          if (n !== shown) {
            for (let i = shown; i < n; i++) if (blips(text, i, DIALOGUE.blipEvery)) {
              const pitch = blipPitch(text[i]);
              Sfx.blip(pitch, DIALOGUE.voice.base, DIALOGUE.voice.dur, DIALOGUE.voice.vol);
              triggerLipBlip(lip, pitch);
            }
            shown = n; els.line.textContent = text.slice(0, n);
          }
          if (n >= text.length) settle();
        }
      }
      if (mixer) mixer.update(rdt);
      if (renderer && scene && cam && fig && open) {
        fit();
        applyPointingAndLook(rdt);
        applyFace(rdt);
        renderer.render(scene, cam);
      }
    },
    isOpen: (): boolean => open,
    poseInfo: (): PoseInfo => ({
      open,
      hat: !!fig?.getObjectByName('santa_hat_xmas')?.visible,
      ready: !!fig,
      stage,
      mood: reactTimer > 0 ? reactMood : baseMood,
      clip,
      reacting: reactTimer > 0,
      pointMix,
      mouthScaleZ: lastMouthScaleZ,
      figX: fig ? fig.position.x : 0,
      figRect: lastFigRect,
      ray: lastRay,
    }),
  };
  (els.canvas as unknown as { __dialogue?: typeof api }).__dialogue = api;
  return api;
}
export type Dialogue = ReturnType<typeof createDialogue>;
