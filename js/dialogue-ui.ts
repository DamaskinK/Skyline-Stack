// The foreman dialogue (S0006 52 + 55): Fero as a live 3D figure (assets/models/foreman.glb with his clips) in an overlay canvas of his own, with pointing IK,
// torso/head/eye look-at, and typing text with procedural voice blips (Sfx.blip). Used by the tutorial now and by the story (ticket 08) later.
// The overlay renders only while a dialogue is open, so a game without a dialogue pays nothing. Timing and blip rules are pure: js/core/typewriter.ts.
import * as THREE from 'three';
import { DIALOGUE, TUTORIAL } from './config.js';
import { loadGltf } from './assets.js';
import { Sfx } from './audio.js';
import { settings } from './settings.js';
import { schedule, shownCount, blips, blipPitch, type TypeTiming } from './core/typewriter.js';
import {
  HAND_TO_TIP, INDEX_LEN, MOODS, POINT_CURL,
  aimDepth, clamp, cloneFacePose, createBlink, createLip, damp, dampFace, lerp, lookSplit, rayAngleDeg, solvePointArm, stepBlink, stepLip, triggerLipBlip,
  type Mood, type V3,
} from './core/foreman-pose.js';

export type { Mood } from './core/foreman-pose.js';
export interface DialogueEls { canvas: HTMLCanvasElement; line: HTMLElement; panel?: HTMLElement; spot?: HTMLElement }
export interface ScreenPoint { x: number; y: number }
export type PointFn = () => ScreenPoint | null;
export interface SayOpts { clip?: string; restClip?: string; mood?: Mood; point?: PointFn | null; onDone?: () => void }
export interface PoseInfo {
  open: boolean;
  ready: boolean;
  mood: Mood;
  pointMix: number;
  mouthScaleZ: number;
  figRect: { left: number; top: number; right: number; bottom: number; w: number; h: number } | null;
  ray: { hand: ScreenPoint; tip: ScreenPoint; target: ScreenPoint; angleDeg: number } | null;
}

const v1L = new THREE.Vector3(...HAND_TO_TIP).normalize();
const v2L = new THREE.Vector3(0, 0, 1).addScaledVector(v1L, -v1L.z).normalize();
const v3L = new THREE.Vector3().crossVectors(v1L, v2L).normalize();
const M_LOCAL_INV = new THREE.Matrix4().makeBasis(v1L, v2L, v3L).transpose();

const BODY_SAMPLE_PTS: readonly V3[] = [
  [-0.22, 0.0, -0.20], [0.22, 0.0, 0.12], [-0.26, 1.33, 0], [0.26, 1.33, 0], [0, 1.83, 0], [0, 0.93, 0.18], [0, 0.93, -0.18],
];

export function createDialogue(els: DialogueEls, timing?: TypeTiming) {
  let open = false, text = '', sch = schedule(''), elapsed = 0, shown = 0, done = true, onDone: (() => void) | null = null;
  let renderer: THREE.WebGLRenderer | null = null, scene: THREE.Scene | null = null, cam: THREE.PerspectiveCamera | null = null;
  let fig: THREE.Object3D | null = null, mixer: THREE.AnimationMixer | null = null, loading: Promise<void> | null = null;
  let lastW = 0, lastH = 0, lastQ = '', lastSpotKey = '';
  let standX = 0, pxToM = 0.005;
  const actions = new Map<string, THREE.AnimationAction>();
  const bones = new Map<string, THREE.Object3D>();
  const restPos = new Map<THREE.Object3D, THREE.Vector3>();
  const restQuat = new Map<THREE.Object3D, THREE.Quaternion>();
  const restScale = new Map<THREE.Object3D, THREE.Vector3>();
  const getBone = (name: string): THREE.Object3D | undefined => bones.get(name) ?? bones.get(name.replace(/\./g, ''));
  let clip = '', wanted = 'idle', restClip = DIALOGUE.restClip;

  // Pointing & look-at state
  let pointFn: PointFn | null = null, lastTarget: ScreenPoint | null = null;
  let pointMix = 0, curTurn = DIALOGUE.figure.turn;
  let smoothTarget: ScreenPoint | null = null;
  let lastFigRect: PoseInfo['figRect'] = null, lastRay: PoseInfo['ray'] = null;

  // Face moods, blinking, and lip sync state
  let baseMood: Mood = 'happy';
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
      curTurn = DIALOGUE.figure.turn;
      fig.rotation.y = curTurn;
      scene!.add(fig);
      fit();
      fig.position.set(standX, 0, 0);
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

    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    cam.position.set(0, camY, d);
    cam.lookAt(0, camY, 0);
    cam.updateMatrixWorld(true);
    if (fig) fig.position.x = standX;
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

  function applyPointingAndLook(rdt: number): void {
    if (!fig || !cam || !lastW || !lastH) return;
    const live = pointFn ? pointFn() : null;
    if (live) {
      lastTarget = live;
      if (!smoothTarget) smoothTarget = { x: live.x, y: live.y };
      else {
        smoothTarget.x = damp(smoothTarget.x, live.x, 26, rdt);
        smoothTarget.y = damp(smoothTarget.y, live.y, 26, rdt);
      }
    }
    pointMix = damp(pointMix, live ? 1 : 0, 14, rdt);

    const tgt = smoothTarget ?? lastTarget;
    let bodyTurnGoal = DIALOGUE.figure.turn;
    let aimWorld: THREE.Vector3 | null = null;
    let lookSplitRes: ReturnType<typeof lookSplit> | null = null;

    if (tgt && pointMix > 0.002) {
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

    curTurn = damp(curTurn, bodyTurnGoal, 12, rdt);
    fig.rotation.y = curTurn;

    if (lookSplitRes && pointMix > 0.002) {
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

    if (aimWorld && pointMix > 0.002 && upperArmR && forearmR && handR && upRest && upperArmR.parent) {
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
        // Keep wrist outside the helmet/face cylinder when pointing upward (combo/lives/residents)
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

      // Upper arm & forearm world rotations
      const qUpRestWorld = qC.copy(qParentWorld).multiply(upRest);
      const yRef = vD.set(0, 1, 0).applyQuaternion(qUpRestWorld);
      const dUp = new THREE.Vector3(...sol.dirUpper);
      const dFo = new THREE.Vector3(...sol.dirFore);
      const dHand = new THREE.Vector3(...sol.dirHand);

      qUpWorld.setFromUnitVectors(yRef, dUp).multiply(qUpRestWorld);
      qFoWorld.setFromUnitVectors(dUp, dFo).multiply(qUpWorld);

      // Hand world rotation: align HAND_TO_TIP local vector with dHand, thumb biased upright so the pointing finger reads cleanly in silhouette
      const zFo = new THREE.Vector3(0, 0, 1).applyQuaternion(qFoWorld);
      const thumbHint = new THREE.Vector3(0, 0.85, 0.52).multiplyScalar(0.75).addScaledVector(zFo, 0.25);
      const v2W = thumbHint.addScaledVector(dHand, -thumbHint.dot(dHand));
      if (v2W.lengthSq() < 1e-5) v2W.set(0, 1, 0).addScaledVector(dHand, -dHand.y);
      v2W.normalize();
      const v3W = new THREE.Vector3().crossVectors(dHand, v2W).normalize();
      mA.makeBasis(dHand, v2W, v3W);
      mB.multiplyMatrices(mA, M_LOCAL_INV);
      qHandWorld.setFromRotationMatrix(mB);

      // Share half the wrist twist with the forearm so the wrist mesh stays smooth
      const rel = qD.copy(qFoWorld).invert().multiply(qHandWorld);
      let twist = 2 * Math.atan2(rel.y, rel.w);
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      qFoWorld.multiply(qD.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5 * twist));

      // Convert to local space and slerp over clip pose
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

    // Update diagnostics (projected figure bounds & pointing ray)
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
    dampFace(curFace, MOODS[baseMood], 10, rdt);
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

  /** The line is complete: he settles to rest and the caller is told. */
  function settle(): void { done = true; lip.hold = 0; play(restClip); const f = onDone; onDone = null; f?.(); }

  const api = {
    /** Shows the dialogue (the canvas and the loading of the figure); `clip` is the clip he plays while the line types. */
    open(): void { open = true; void loadFigure(); },
    /** Hides it and stops rendering the overlay. */
    close(): void { open = false; text = ''; els.line.textContent = ''; done = true; onDone = null; clip = ''; pointFn = null; pointMix = 0; lastTarget = null; smoothTarget = null; lastRay = null; lip.hold = 0; lip.value = 0; },
    /** Starts typing a new line. Accepts either `{ clip, restClip, mood, point, onDone }` or a legacy clip string. */
    say(line: string, opts: SayOpts | string = {}, whenDone?: () => void): void {
      const o: SayOpts = typeof opts === 'string' ? { clip: opts } : opts;
      text = line; sch = schedule(line, timing); elapsed = 0; shown = 0; done = !line;
      onDone = o.onDone ?? whenDone ?? null;
      baseMood = o.mood ?? 'happy';
      pointFn = o.point ?? null;
      if (!pointFn) { lastTarget = null; smoothTarget = null; }
      restClip = o.restClip ?? DIALOGUE.restClip;
      els.line.textContent = '';
      play(o.clip ?? 'talk');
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
          for (let i = shown; i < n; i++) if (blips(text, i, DIALOGUE.blipEvery)) {
            const pitch = blipPitch(text[i]);
            Sfx.blip(pitch, DIALOGUE.voice.base, DIALOGUE.voice.dur, DIALOGUE.voice.vol);
            triggerLipBlip(lip, pitch);
          }
          shown = n; els.line.textContent = text.slice(0, n);
        }
        if (n >= text.length) settle();
      }
      if (mixer) mixer.update(rdt);
      if (renderer && scene && cam && fig) {
        fit();
        applyPointingAndLook(rdt);
        applyFace(rdt);
        renderer.render(scene, cam);
      }
    },
    isOpen: (): boolean => open,
    poseInfo: (): PoseInfo => ({ open, ready: !!fig, mood: baseMood, pointMix, mouthScaleZ: lastMouthScaleZ, figRect: lastFigRect, ray: lastRay }),
  };
  (els.canvas as unknown as { __dialogue?: typeof api }).__dialogue = api;
  return api;
}
export type Dialogue = ReturnType<typeof createDialogue>;
