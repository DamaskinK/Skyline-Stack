// Procedural canvas textures, so the game ships without image files.
import * as THREE from 'three';
import { CFG } from './config.js';
import { aniso } from './aniso.js';

export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d') as CanvasRenderingContext2D];   // a fresh 2d canvas always has a context
}
export function css(hex: number, f = 1) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * f); c.g = Math.min(1, c.g * f); c.b = Math.min(1, c.b * f);
  return '#' + c.getHexString();
}
export function toTex(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso();   // sharper ground and facades at grazing angles, less shimmer
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function toBumpTex(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = aniso();
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// One storey: wall, slab bands, four framed windows, balconies on some variants.
// A second canvas holds only the lit windows and becomes the emissive map at night.
// A colour canvas texture and its lit-window (emissive) twin.
export interface TexPair { map: THREE.CanvasTexture; emis: THREE.CanvasTexture; bump?: THREE.CanvasTexture }
export interface FacadeOpts { gold?: boolean; style?: string }
const facadeCache = new Map<string, TexPair>();
const FACADE_H = Math.round(256 * CFG.H / CFG.W);   // canvas aspect = storey aspect (W x H), so windows are not stretched
export function facade(hex: number, variant: number, opts: FacadeOpts = {}): TexPair {
  const key = `${hex}-${variant}-${opts.gold ? 1 : 0}-${opts.style || ''}`;
  const hit = facadeCache.get(key); if (hit) return hit;
  if ((opts.style === 'light' || opts.style === 'heavy' || opts.style === 'bouncy') && !opts.gold) {
    const res = specialFacade(opts.style, variant); facadeCache.set(key, res); return res;
  }
  if (opts.style === 'panel' && !opts.gold) { const res = panelFacade(variant); facadeCache.set(key, res); return res; }
  if (opts.style && TYPE_FACADES[opts.style] && !opts.gold) { const res = typeFacade(opts.style, variant); facadeCache.set(key, res); return res; }
  const [c, x] = canvas2d(256, FACADE_H), [ce, xe] = canvas2d(256, FACADE_H);
  x.scale(1, FACADE_H / 128); xe.scale(1, FACADE_H / 128);   // layout is drawn on a 256x128 grid, stretched to the storey's aspect
  x.fillStyle = css(hex); x.fillRect(0, 0, 256, 128);
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(0,0,0,.2)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(0,0,0,${0.03 + ((i * 37) % 7) * 0.006})`; x.fillRect((i * 97) % 256, (i * 53) % 128, 2, 2); }
  x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(0, 0, 256, 7);
  x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 121, 256, 7);
  for (let i = 0; i <= 4; i++) { x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(i * 64 - 3, 7, 6, 114); }
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 128);
  const lit = [[1, 0, 1, 1], [0, 1, 1, 0], [1, 1, 0, 1]][variant % 3];
  for (let i = 0; i < 4; i++) {
    const wx = i * 64 + 13, wy = 24, ww = 38, wh = 62;
    x.fillStyle = opts.gold ? '#fff2c0' : '#f6f2e6'; x.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gl.addColorStop(0, '#bfe4ff'); gl.addColorStop(0.55, '#5d8fc4'); gl.addColorStop(1, '#2c4f80');
    x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,.35)';
    x.beginPath(); x.moveTo(wx, wy + 26); x.lineTo(wx + 22, wy); x.lineTo(wx + 32, wy); x.lineTo(wx, wy + 38); x.fill();
    if ((i + variant) % 4 === 1) { x.fillStyle = ['#e85d5d', '#5db8e8', '#e8c85d'][variant % 3]; x.fillRect(wx, wy, 9, wh); x.fillRect(wx + ww - 9, wy, 9, wh); } // curtains
    x.fillStyle = '#f6f2e6'; x.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); x.fillRect(wx, wy + 24, ww, 3);
    if (lit[i]) {
      xe.fillStyle = (i + variant) % 2 ? '#ffcf6e' : '#ffe2a0'; xe.fillRect(wx, wy, ww, wh);
      xe.fillStyle = '#000'; xe.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); xe.fillRect(wx, wy + 24, ww, 3);
      if ((i + variant) % 3 === 0) { xe.fillStyle = '#5a3c18'; xe.fillRect(wx + 4, wy + 34, 12, 28); } // someone at the window
    }
    if (variant % 3 !== 1 && i % 2 === variant % 2) {
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(wx - 9, wy + wh + 5, ww + 18, 4);
      x.fillStyle = '#e8e8e8'; x.fillRect(wx - 9, wy + wh - 12, ww + 18, 3);
      for (let k = 0; k <= 8; k++) x.fillRect(wx - 9 + k * (ww + 18) / 8, wy + wh - 12, 2, 18);
    } else { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(wx - 6, wy + wh + 4, ww + 12, 4); }
    if (variant % 3 === 2 && i === 1) { x.fillStyle = '#3fae5a'; x.beginPath(); x.arc(wx + 8, wy + wh + 2, 7, 0, 7); x.arc(wx + 18, wy + wh, 6, 0, 7); x.fill(); }
  }
  const res = { map: toTex(c, true), emis: toTex(ce, true) };
  facadeCache.set(key, res);
  return res;
}

// Slovak / Czechoslovak prefab panel house (panelak): light concrete panels, visible joints, regular windows,
// a coloured loggia band under the windows. Drawn on the same 256x128 storey grid as the default facade.
const PANEL_ACCENTS = ['#d9772b', '#2f8f9d', '#c9a227'];
function panelFacade(variant: number): TexPair {
  const [c, x] = canvas2d(256, FACADE_H), [ce, xe] = canvas2d(256, FACADE_H);
  x.scale(1, FACADE_H / 128); xe.scale(1, FACADE_H / 128);
  const accent = PANEL_ACCENTS[variant % 3];
  x.fillStyle = '#d4cfc4'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${i % 3 ? '0,0,0' : '255,255,255'},${0.035 + ((i * 37) % 7) * 0.006})`; x.fillRect((i * 97) % 256, (i * 53) % 128, 2, 2); }
  for (let i = 0; i < 4; i++) { x.fillStyle = (i + variant) % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.05)'; x.fillRect(i * 64, 0, 64, 128); }   // each panel a slightly different tone
  x.fillStyle = accent; x.fillRect(0, 88, 256, 20);   // loggia / spandrel band
  x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, 88, 256, 3); x.fillRect(0, 105, 256, 3);
  for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(i * 32 + 4, 93, 24, 2); }   // railing hint
  x.fillStyle = '#6f6b63'; x.fillRect(0, 0, 256, 4); x.fillRect(0, 124, 256, 4);          // horizontal slab joints
  x.fillStyle = 'rgba(40,38,34,.55)'; for (let i = 0; i < 4; i++) x.fillRect(i * 64 - 1.5, 4, 3, 120);   // vertical panel joints
  x.fillStyle = 'rgba(255,255,255,.28)'; x.fillRect(0, 4, 256, 2);
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 128);
  const lit = [[1, 0, 1, 1], [0, 1, 1, 0], [1, 1, 0, 1]][variant % 3];
  for (let i = 0; i < 4; i++) {
    const wx = i * 64 + 14, wy = 16, ww = 36, wh = 60;
    x.fillStyle = '#f4f1e8'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
    const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gl.addColorStop(0, '#b4d6ee'); gl.addColorStop(0.6, '#5f8db8'); gl.addColorStop(1, '#2f4f78');
    x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,.3)'; x.beginPath(); x.moveTo(wx, wy + 24); x.lineTo(wx + 20, wy); x.lineTo(wx + 30, wy); x.lineTo(wx, wy + 36); x.fill();
    if ((i + variant) % 3 === 1) { x.fillStyle = 'rgba(235,225,200,.85)'; x.fillRect(wx, wy, 10, wh); x.fillRect(wx + ww - 10, wy, 10, wh); }   // curtains
    x.fillStyle = '#f4f1e8'; x.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); x.fillRect(wx, wy + 20, ww, 3);
    if (lit[i]) {
      xe.fillStyle = (i + variant) % 2 ? '#ffcf6e' : '#ffe2a0'; xe.fillRect(wx, wy, ww, wh);
      xe.fillStyle = '#000'; xe.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); xe.fillRect(wx, wy + 20, ww, 3);
    }
  }
  return { map: toTex(c, true), emis: toTex(ce, true) };
}


// Facades of the other building types, drawn on the same 256x128 storey grid. Placeholders in spirit (only panel is final)
// but each type already reads differently: wall colour, window shape and the way the lights come on at night.
type TypeFacade = { wall: string; band: string; glass: string[]; lit: string; cols: number };
const TYPE_FACADES: Record<string, TypeFacade> = {
  hotel:  { wall: '#e8dcc2', band: '#b9a47c', glass: ['#cfe3f2', '#6d94b8', '#34517a'], lit: '#ffd58a', cols: 4 },
  office: { wall: '#a9adb3', band: '#7c8189', glass: ['#9fd3e6', '#4d8fb0', '#25506f'], lit: '#fff0c0', cols: 1 },
  glass:  { wall: '#2d4a66', band: '#1d3248', glass: ['#b8e6f7', '#5fb0d6', '#2a6a96'], lit: '#e8f6ff', cols: 8 },
  deco:   { wall: '#d6c39a', band: '#a07d34', glass: ['#c8dcea', '#6a8fae', '#2f4a68'], lit: '#ffdf8a', cols: 5 },
  neon:   { wall: '#181a2c', band: '#2a2d4a', glass: ['#3a3f80', '#222659', '#12143a'], lit: '#ff5fd2', cols: 6 },
};
function typeFacade(style: string, variant: number): TexPair {
  const t = TYPE_FACADES[style];
  const [c, x] = canvas2d(256, FACADE_H), [ce, xe] = canvas2d(256, FACADE_H);
  x.scale(1, FACADE_H / 128); xe.scale(1, FACADE_H / 128);
  x.fillStyle = t.wall; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${i % 3 ? '0,0,0' : '255,255,255'},${0.03 + ((i * 37) % 7) * 0.005})`; x.fillRect((i * 97) % 256, (i * 53) % 128, 2, 2); }
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 128);
  x.fillStyle = t.band; x.fillRect(0, 0, 256, 6); x.fillRect(0, 122, 256, 6);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, 6, 256, 2);
  const n = t.cols, cw = 256 / n;
  // office: one ribbon window; the others: n windows. Glass tower: windows nearly fill the bay.
  const ribbon = style === 'office', fill = style === 'glass';
  const wy = fill ? 10 : ribbon ? 26 : 18, wh = fill ? 108 : ribbon ? 56 : 66;
  for (let i = 0; i < (ribbon ? 1 : n); i++) {
    const ww = ribbon ? 244 : fill ? cw - 4 : cw * (style === 'deco' ? 0.4 : 0.52);
    const wx = ribbon ? 6 : i * cw + (cw - ww) / 2;
    if (!fill && !ribbon) { x.fillStyle = style === 'neon' ? t.band : '#f4efe2'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); }
    const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gl.addColorStop(0, t.glass[0]); gl.addColorStop(0.55, t.glass[1]); gl.addColorStop(1, t.glass[2]);
    x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(wx, wy + wh * 0.4); x.lineTo(wx + ww * 0.55, wy); x.lineTo(wx + ww * 0.8, wy); x.lineTo(wx, wy + wh * 0.65); x.fill();
    const lit = ((i * 7 + variant * 3) % 5) < 3;
    if (lit) { xe.fillStyle = t.lit; xe.fillRect(wx, wy, ww, wh); }
    x.fillStyle = style === 'neon' ? t.lit : '#e9e5da';
    if (style === 'hotel') { x.fillStyle = '#5a4630'; x.fillRect(wx - 7, wy, 6, wh); x.fillRect(wx + ww + 1, wy, 6, wh); x.fillStyle = '#e9e5da'; }   // shutters
    if (!ribbon && !fill) x.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
    if (style === 'neon') { x.fillStyle = t.lit; x.fillRect(wx - 3, wy + wh + 4, ww + 6, 3); xe.fillStyle = t.lit; xe.fillRect(wx - 3, wy + wh + 4, ww + 6, 3); }
  }
  if (ribbon) { x.fillStyle = '#d8dbe0'; for (let i = 1; i < 8; i++) x.fillRect(i * 32 - 1.5, 26, 3, 56); }
  if (style === 'deco') { x.fillStyle = t.band; for (let i = 0; i <= n; i++) x.fillRect(i * cw - 4, 6, 8, 116); x.fillStyle = '#e7c75a'; for (let i = 0; i < n; i++) x.fillRect(i * cw + cw * 0.3, 92, cw * 0.4, 8); }
  if (fill) { x.fillStyle = t.band; for (let i = 0; i <= n; i++) x.fillRect(i * cw - 1.5, 6, 3, 116); x.fillRect(0, 62, 256, 3); }
  return { map: toTex(c, true), emis: toTex(ce, true) };
}

// ── Special block facades & roofs (S0011 04): light, heavy, bouncy ──
// Drawn at 512x358 in the crisp stylized Kosice aesthetic so every kind reads instantly at a glance
// from the game camera by day, by night, on Low, and in greyscale (distinct value tier + architectural motif).
const SPEC_W = 512, SPEC_H = Math.round(512 * CFG.H / CFG.W);
function roundRectPath(x: CanvasRenderingContext2D, px: number, py: number, pw: number, ph: number, r: number): void {
  const rr = Math.min(r, pw / 2, ph / 2);
  x.beginPath();
  x.moveTo(px + rr, py);
  x.lineTo(px + pw - rr, py); x.quadraticCurveTo(px + pw, py, px + pw, py + rr);
  x.lineTo(px + pw, py + ph - rr); x.quadraticCurveTo(px + pw, py + ph, px + pw - rr, py + ph);
  x.lineTo(px + rr, py + ph); x.quadraticCurveTo(px, py + ph, px, py + ph - rr);
  x.lineTo(px, py + rr); x.quadraticCurveTo(px, py, px + rr, py);
  x.closePath();
}

function specialFacade(kind: 'light' | 'heavy' | 'bouncy', variant: number): TexPair {
  const W = SPEC_W, H = SPEC_H;
  const [c, x] = canvas2d(W, H), [ce, xe] = canvas2d(W, H), [cb, xb] = canvas2d(W, H);
  xe.fillStyle = '#000'; xe.fillRect(0, 0, W, H);
  xb.fillStyle = '#808080'; xb.fillRect(0, 0, W, H);

  if (kind === 'light') {
    // Pale, airy modern sunroom/pavilion: very high luminance (~85-95%), huge panoramic glass bays, slim white louvres.
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#f7faff'); bg.addColorStop(0.5, '#eaf1fa'); bg.addColorStop(1, '#dce6f3');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 600; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,.16)' : 'rgba(130,155,190,.05)';
      x.fillRect((i * 113) % W, (i * 67) % H, 3, 2);
    }
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, 16);
    x.fillStyle = '#b4d6f4'; x.fillRect(0, 16, W, 8);
    x.fillStyle = '#c8d6e8'; x.fillRect(0, H - 22, W, 22);
    x.fillStyle = '#ffffff'; x.fillRect(0, H - 26, W, 4);
    xb.fillStyle = '#b8b8b8'; xb.fillRect(0, 0, W, 16); xb.fillRect(0, H - 22, W, 22);
    for (const px of [12, W - 36]) {
      for (let ly = 36; ly < H - 40; ly += 14) {
        x.fillStyle = '#cdd9ea'; x.fillRect(px, ly, 24, 5);
        x.fillStyle = '#ffffff'; x.fillRect(px, ly + 5, 24, 3);
        xb.fillStyle = '#555555'; xb.fillRect(px, ly, 24, 5);
        xb.fillStyle = '#b0b0b0'; xb.fillRect(px, ly + 5, 24, 3);
      }
    }
    for (let i = 0; i < 2; i++) {
      const wx = 52 + i * 212, wy = 34, ww = 196, wh = H - 72;
      x.fillStyle = '#ffffff'; x.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
      x.fillStyle = 'rgba(80,115,155,.22)'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      xb.fillStyle = '#c8c8c8'; xb.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
      xb.fillStyle = '#383838'; xb.fillRect(wx, wy, ww, wh);
      const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
      gl.addColorStop(0, '#eaf7ff'); gl.addColorStop(0.55, '#bddff6'); gl.addColorStop(1, '#8fbde0');
      x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
      x.fillStyle = 'rgba(255,255,255,.58)';
      x.beginPath(); x.moveTo(wx, wy + 76); x.lineTo(wx + 78, wy); x.lineTo(wx + 114, wy); x.lineTo(wx, wy + 112); x.fill();
      x.fillStyle = 'rgba(255,255,255,.32)';
      x.beginPath(); x.moveTo(wx + 55, wy + wh); x.lineTo(wx + ww, wy + wh - 145); x.lineTo(wx + ww, wy + wh - 120); x.lineTo(wx + 80, wy + wh); x.fill();
      x.fillStyle = 'rgba(255,255,255,.68)';
      x.fillRect(wx, wy, 20, wh); x.fillRect(wx + ww - 20, wy, 20, wh);
      x.fillStyle = '#f8fbff';
      x.fillRect(wx + Math.round(ww / 3) - 2, wy, 4, wh);
      x.fillRect(wx + Math.round((2 * ww) / 3) - 2, wy, 4, wh);
      x.fillRect(wx, wy + Math.round(wh * 0.34), ww, 5);
      x.fillStyle = '#dbe7f5'; x.fillRect(wx - 4, wy + wh - 46, ww + 8, 6);
      x.fillStyle = '#ffffff'; x.fillRect(wx - 4, wy + wh - 48, ww + 8, 3);
      for (let k = 0; k <= 8; k++) { x.fillStyle = '#eef4fb'; x.fillRect(wx + k * (ww / 8) - 1.5, wy + wh - 44, 3, 44); }
      xe.fillStyle = (i + variant) % 2 ? '#8eb8d6' : '#c6bc98';
      xe.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      xe.fillStyle = '#000';
      xe.fillRect(wx + Math.round(ww / 3) - 3, wy, 6, wh);
      xe.fillRect(wx + Math.round((2 * ww) / 3) - 3, wy, 6, wh);
      xe.fillRect(wx, wy + Math.round(wh * 0.34) - 1, ww, 7);
      xe.fillRect(wx - 4, wy + wh - 48, ww + 8, 9);
    }
    xe.fillStyle = '#7ca8cc'; xe.fillRect(16, 18, W - 32, 4);
  } else if (kind === 'heavy') {
    // Dark riveted industrial cast-steel & reinforced bunker: low luminance (~30-42%), bold metallic rivets, armored slits.
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#4c5462'); bg.addColorStop(0.5, '#3b424e'); bg.addColorStop(1, '#2d333d');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = i % 3 ? 'rgba(0,0,0,.12)' : 'rgba(200,215,235,.08)';
      x.fillRect((i * 131) % W, (i * 89) % H, 3, 3);
    }
    const beam = (px: number, py: number, pw: number, ph: number) => {
      x.fillStyle = '#5a6373'; x.fillRect(px, py, pw, ph);
      x.fillStyle = 'rgba(225,235,248,.28)'; x.fillRect(px, py, pw, 4); x.fillRect(px, py, 3, ph);
      x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(px, py + ph - 5, pw, 5); x.fillRect(px + pw - 4, py, 4, ph);
      xb.fillStyle = '#c4c4c4'; xb.fillRect(px, py, pw, ph);
      xb.fillStyle = '#383838'; xb.fillRect(px, py + ph - 4, pw, 4);
    };
    beam(0, 0, W, 38);
    beam(0, H - 40, W, 40);
    beam(0, 38, 34, H - 78);
    beam(W - 34, 38, 34, H - 78);
    beam(0, Math.round(H * 0.50), W, 24);
    for (const sx of [170, 342]) {
      x.fillStyle = '#1b1f26'; x.fillRect(sx - 3, 38, 6, H - 78);
      x.fillStyle = 'rgba(215,228,242,.22)'; x.fillRect(sx + 3, 38, 2, H - 78);
      xb.fillStyle = '#202020'; xb.fillRect(sx - 3, 38, 6, H - 78);
    }
    const ly = Math.round(H * 0.50) + 32, lh = H - 48 - ly;
    for (let i = 0; i < 3; i++) {
      const px = 46 + i * 144, pw = 132;
      x.fillStyle = '#303642'; x.fillRect(px, ly, pw, lh);
      x.strokeStyle = '#181c22'; x.lineWidth = 4; x.strokeRect(px + 2, ly + 2, pw - 4, lh - 4);
      xb.fillStyle = '#505050'; xb.fillRect(px, ly, pw, lh);
      x.strokeStyle = '#566070'; x.lineWidth = 10;
      x.beginPath(); x.moveTo(px + 10, ly + 10); x.lineTo(px + pw - 10, ly + lh - 10); x.moveTo(px + pw - 10, ly + 10); x.lineTo(px + 10, ly + lh - 10); x.stroke();
      x.strokeStyle = 'rgba(225,235,248,.24)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(px + 10, ly + 8); x.lineTo(px + pw - 10, ly + lh - 12); x.stroke();
      xb.strokeStyle = '#b4b4b4'; xb.lineWidth = 10;
      xb.beginPath(); xb.moveTo(px + 10, ly + 10); xb.lineTo(px + pw - 10, ly + lh - 10); xb.moveTo(px + pw - 10, ly + 10); xb.lineTo(px + 10, ly + lh - 10); xb.stroke();
    }
    const lit = [[1, 1, 0], [1, 0, 1], [0, 1, 1]][variant % 3];
    for (let i = 0; i < 3; i++) {
      const wx = 56 + i * 144, wy = 66, ww = 112, wh = 76;
      x.fillStyle = '#1c2028'; x.fillRect(wx - 10, wy - 10, ww + 20, wh + 20);
      x.fillStyle = '#687385'; x.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
      x.fillStyle = '#171b22'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      xb.fillStyle = '#d4d4d4'; xb.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
      xb.fillStyle = '#222222'; xb.fillRect(wx, wy, ww, wh);
      const gl = x.createLinearGradient(wx, wy, wx, wy + wh);
      gl.addColorStop(0, '#4d6178'); gl.addColorStop(1, '#212d3b');
      x.fillStyle = gl; x.fillRect(wx, wy, ww, wh);
      x.fillStyle = 'rgba(225,240,255,.24)';
      x.beginPath(); x.moveTo(wx, wy + 26); x.lineTo(wx + 32, wy); x.lineTo(wx + 48, wy); x.lineTo(wx, wy + 42); x.fill();
      x.fillStyle = '#262b34';
      for (const bx of [wx + 34, wx + ww - 38]) x.fillRect(bx, wy, 7, wh);
      if (lit[i]) {
        xe.fillStyle = '#ff9c38'; xe.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        xe.fillStyle = '#000';
        for (const bx of [wx + 34, wx + ww - 38]) xe.fillRect(bx, wy, 7, wh);
      }
    }
    const rivet = (rx: number, ry: number, r = 6.5) => {
      x.fillStyle = '#12151b'; x.beginPath(); x.arc(rx + 1.5, ry + 2, r + 1.2, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#8692a6'; x.beginPath(); x.arc(rx, ry, r, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#d6e0ee'; x.beginPath(); x.arc(rx - 2, ry - 2, r * 0.45, 0, Math.PI * 2); x.fill();
      xb.fillStyle = '#ffffff'; xb.beginPath(); xb.arc(rx, ry, r, 0, Math.PI * 2); xb.fill();
    };
    for (let rx = 20; rx <= W - 20; rx += 32) { rivet(rx, 19, 6.5); rivet(rx, H - 20, 6.5); }
    for (let rx = 52; rx <= W - 52; rx += 40) rivet(rx, Math.round(H * 0.50) + 12, 5.5);
    for (let ry = 60; ry <= H - 60; ry += 36) { rivet(17, ry, 6); rivet(W - 17, ry, 6); }
  } else {
    // Bouncy block: rubberized elastomer shock module with thick dark treaded bumpers, high-contrast chevrons & rounded capsule windows.
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#f05696'); bg.addColorStop(0.55, '#dc3c7e'); bg.addColorStop(1, '#b82864');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) {
      const qx = 36 + i * 110;
      x.fillStyle = 'rgba(255,255,255,.10)'; roundRectPath(x, qx, 76, 98, H - 154, 18); x.fill();
      x.strokeStyle = 'rgba(60,10,35,.22)'; x.lineWidth = 3; roundRectPath(x, qx, 76, 98, H - 154, 18); x.stroke();
      xb.fillStyle = '#9c9c9c'; roundRectPath(xb, qx, 76, 98, H - 154, 18); xb.fill();
    }
    const bumper = (py: number, ph: number) => {
      x.fillStyle = '#24212d'; x.fillRect(0, py, W, ph);
      x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, py + 2, W, 4);
      x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, py + ph - 4, W, 4);
      xb.fillStyle = '#d4d4d4'; xb.fillRect(0, py, W, ph);
      for (let tx = 10; tx < W; tx += 22) {
        x.fillStyle = '#383344'; x.fillRect(tx, py + 6, 10, ph - 12);
        xb.fillStyle = '#606060'; xb.fillRect(tx + 10, py + 6, 10, ph - 12);
      }
    };
    bumper(0, 30);
    bumper(H - 32, 32);
    const stripeBand = (sy: number, sh: number) => {
      x.save();
      x.beginPath(); x.rect(0, sy, W, sh); x.clip();
      x.fillStyle = '#251929'; x.fillRect(0, sy, W, sh);
      x.fillStyle = '#fff3f8';
      for (let sx = -sh; sx < W + sh; sx += 44) {
        x.beginPath(); x.moveTo(sx, sy + sh); x.lineTo(sx + 22, sy + sh); x.lineTo(sx + 22 + sh, sy); x.lineTo(sx + sh, sy); x.closePath(); x.fill();
      }
      x.restore();
      x.fillStyle = '#16111c'; x.fillRect(0, sy, W, 3); x.fillRect(0, sy + sh - 3, W, 3);
      xb.fillStyle = '#b0b0b0'; xb.fillRect(0, sy, W, sh);
    };
    stripeBand(30, 26);
    stripeBand(H - 58, 26);
    for (const cx of [0, W - 26]) {
      x.fillStyle = '#24212d'; x.fillRect(cx, 56, 26, H - 114);
      x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(cx + 4, 58, 5, H - 118);
      xb.fillStyle = '#d0d0d0'; xb.fillRect(cx, 56, 26, H - 114);
    }
    const lit = [[1, 1, 1], [1, 0, 1], [1, 1, 0]][variant % 3];
    for (let i = 0; i < 3; i++) {
      const wx = 58 + i * 140, wy = 98, ww = 116, wh = 152, rad = 42;
      x.fillStyle = 'rgba(35,8,24,.45)'; roundRectPath(x, wx - 10, wy - 6, ww + 20, wh + 18, rad + 10); x.fill();
      x.fillStyle = '#fff5fa'; roundRectPath(x, wx - 11, wy - 11, ww + 22, wh + 22, rad + 10); x.fill();
      x.fillStyle = '#2a2233'; roundRectPath(x, wx - 3, wy - 3, ww + 6, wh + 6, rad + 2); x.fill();
      xb.fillStyle = '#ececec'; roundRectPath(xb, wx - 11, wy - 11, ww + 22, wh + 22, rad + 10); xb.fill();
      xb.fillStyle = '#303030'; roundRectPath(xb, wx, wy, ww, wh, rad); xb.fill();
      const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
      gl.addColorStop(0, '#ffd8ec'); gl.addColorStop(0.45, '#7e6ea8'); gl.addColorStop(1, '#312650');
      x.fillStyle = gl; roundRectPath(x, wx, wy, ww, wh, rad); x.fill();
      x.fillStyle = 'rgba(255,255,255,.55)';
      roundRectPath(x, wx + 16, wy + 18, 22, 54, 11); x.fill();
      if (lit[i]) {
        xe.fillStyle = '#c47aa4'; roundRectPath(xe, wx + 3, wy + 3, ww - 6, wh - 6, rad - 2); xe.fill();
        xe.fillStyle = '#2a0e20'; xe.fillRect(wx, wy + Math.round(wh * 0.54) - 1, ww, 8);
      }
      x.fillStyle = '#fff5fa'; x.fillRect(wx + 4, wy + Math.round(wh * 0.54), ww - 8, 6);
    }
    xe.fillStyle = '#b4487e';
    for (const rx of [40, W - 84]) { xe.fillRect(rx, 38, 44, 10); xe.fillRect(rx, H - 50, 44, 10); }
  }

  return { map: toTex(c, true), emis: toTex(ce, true), bump: toBumpTex(cb, true) };
}

export interface RoofTexPair { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }
const specialRoofCache = new Map<string, RoofTexPair>();
export function specialRoofTex(kind: 'light' | 'heavy' | 'bouncy'): RoofTexPair {
  const hit = specialRoofCache.get(kind); if (hit) return hit;
  const S = 256, [c, x] = canvas2d(S, S), [cb, xb] = canvas2d(S, S);
  xb.fillStyle = '#808080'; xb.fillRect(0, 0, S, S);
  if (kind === 'light') {
    x.fillStyle = '#eef4fb'; x.fillRect(0, 0, S, S);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, 14); x.fillRect(0, S - 14, S, 14); x.fillRect(0, 0, 14, S); x.fillRect(S - 14, 0, 14, S);
    xb.fillStyle = '#c8c8c8'; xb.fillRect(0, 0, S, 14); xb.fillRect(0, S - 14, S, 14); xb.fillRect(0, 0, 14, S); xb.fillRect(S - 14, 0, 14, S);
    x.fillStyle = '#c5d6e8'; x.fillRect(36, 36, S - 72, S - 72);
    const gl = x.createLinearGradient(44, 44, S - 44, S - 44);
    gl.addColorStop(0, '#e6f6ff'); gl.addColorStop(1, '#9fc8e8');
    x.fillStyle = gl; x.fillRect(44, 44, S - 88, S - 88);
    x.fillStyle = '#f8fbff'; x.fillRect(S / 2 - 5, 40, 10, S - 80); x.fillRect(40, S / 2 - 5, S - 80, 10);
    xb.fillStyle = '#404040'; xb.fillRect(44, 44, S - 88, S - 88);
    xb.fillStyle = '#c0c0c0'; xb.fillRect(S / 2 - 5, 40, 10, S - 80); xb.fillRect(40, S / 2 - 5, S - 80, 10);
  } else if (kind === 'heavy') {
    x.fillStyle = '#3b424e'; x.fillRect(0, 0, S, S);
    for (let gy = 20; gy < S - 20; gy += 16) for (let gx = 20; gx < S - 20; gx += 16) {
      x.fillStyle = (gx + gy) % 32 === 0 ? 'rgba(215,228,245,.18)' : 'rgba(0,0,0,.18)';
      x.fillRect(gx, gy, 6, 3);
      xb.fillStyle = '#a8a8a8'; xb.fillRect(gx, gy, 6, 3);
    }
    x.strokeStyle = '#5a6373'; x.lineWidth = 24; x.strokeRect(12, 12, S - 24, S - 24);
    x.fillStyle = '#2a303a'; x.fillRect(58, 58, S - 116, S - 116);
    x.strokeStyle = '#677285'; x.lineWidth = 8; x.strokeRect(62, 62, S - 124, S - 124);
    xb.strokeStyle = '#d0d0d0'; xb.lineWidth = 24; xb.strokeRect(12, 12, S - 24, S - 24);
    const rv = (rx: number, ry: number) => {
      x.fillStyle = '#0f1217'; x.beginPath(); x.arc(rx + 1, ry + 1.5, 4.5, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#9aa4b5'; x.beginPath(); x.arc(rx, ry, 3.8, 0, Math.PI * 2); x.fill();
      xb.fillStyle = '#ffffff'; xb.beginPath(); xb.arc(rx, ry, 4, 0, Math.PI * 2); xb.fill();
    };
    for (let p = 18; p <= S - 18; p += 28) { rv(p, 12); rv(p, S - 12); rv(12, p); rv(S - 12, p); }
    for (const [hx, hy] of [[72, 72], [S - 72, 72], [72, S - 72], [S - 72, S - 72]]) rv(hx, hy);
  } else {
    x.fillStyle = '#24212d'; x.fillRect(0, 0, S, S);
    x.fillStyle = '#df4282'; roundRectPath(x, 22, 22, S - 44, S - 44, 24); x.fill();
    x.strokeStyle = '#fff3f8'; x.lineWidth = 10; x.beginPath(); x.arc(S / 2, S / 2, 72, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = '#241b2c'; x.lineWidth = 6; x.setLineDash([16, 12]); x.beginPath(); x.arc(S / 2, S / 2, 72, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#fff3f8'; x.beginPath(); x.arc(S / 2, S / 2, 22, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#df4282'; x.beginPath(); x.arc(S / 2, S / 2, 10, 0, Math.PI * 2); x.fill();
    xb.fillStyle = '#d0d0d0'; xb.fillRect(0, 0, S, S);
    xb.fillStyle = '#707070'; roundRectPath(xb, 22, 22, S - 44, S - 44, 24); xb.fill();
  }
  const res = { map: toTex(c), bump: toBumpTex(cb) };
  specialRoofCache.set(kind, res);
  return res;
}

export const roofTex = (() => {
  const [c, x] = canvas2d(128, 128);
  x.fillStyle = '#8d919c'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.02})`; x.fillRect((i * 71) % 128, (i * 29) % 128, 3, 3); }
  x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2;
  for (let i = 0; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); }
  x.fillStyle = '#c9ccd3'; x.fillRect(0, 0, 128, 6); x.fillRect(0, 122, 128, 6); x.fillRect(0, 0, 6, 128); x.fillRect(122, 0, 6, 128);
  x.fillStyle = '#5b5f6a'; x.fillRect(84, 20, 22, 16); x.fillStyle = '#444'; x.fillRect(24, 80, 10, 10);
  return toTex(c);
})();

// Ground floor of the player's tower: one texture per building type and sign text (the sign is a city or shop name).
const lobbyCache = new Map<string, TexPair>();
const LOBBY_WALL: Record<string, string> = { panel: '#cfc9bb', hotel: '#e6d8bd', office: '#8f949b', glass: '#2d4a66', deco: '#cdb98e', neon: '#181a2c' };
export function lobbyTexture(style: string, sign: string): TexPair {
  const key = `${style}-${sign}`;
  const hit = lobbyCache.get(key); if (hit) return hit;
  const [c, x] = canvas2d(256, 128), [ce, xe] = canvas2d(256, 128);
  const dark = style === 'glass' || style === 'neon';
  x.fillStyle = LOBBY_WALL[style] || LOBBY_WALL.panel; x.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 16) { x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(0, y, 256, 2); }
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 128);
  x.fillStyle = dark ? '#0f1a28' : '#4a4640'; x.fillRect(0, 0, 256, 6);
  // shop window with sign fascia, left and right; central glass entrance under the canopy
  const fascia = style === 'panel' ? '#2f6f5e' : dark ? '#10131f' : '#5a4630';
  x.fillStyle = fascia; x.fillRect(8, 22, 240, 20);
  x.fillStyle = '#fff'; x.font = 'bold 15px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sign, 128, 33);
  xe.fillStyle = '#ffe9b0'; xe.font = 'bold 15px sans-serif'; xe.textAlign = 'center'; xe.textBaseline = 'middle'; xe.fillText(sign, 128, 33);
  for (const wx of [14, 176]) {
    x.fillStyle = '#eee9dc'; x.fillRect(wx - 3, 50, 72, 70);
    const gl = x.createLinearGradient(wx, 53, wx + 66, 120); gl.addColorStop(0, '#b4d6ee'); gl.addColorStop(1, '#3a6a98');
    x.fillStyle = gl; x.fillRect(wx, 53, 66, 64);
    x.fillStyle = '#eee9dc'; x.fillRect(wx + 32, 53, 3, 64);
    xe.fillStyle = '#ffd890'; xe.fillRect(wx, 53, 66, 64);
    xe.fillStyle = '#000'; xe.fillRect(wx + 32, 53, 3, 64);
  }
  x.fillStyle = '#2b2b2b'; x.fillRect(94, 52, 68, 76); x.fillStyle = '#8fc0ea'; x.fillRect(98, 56, 28, 72); x.fillRect(130, 56, 28, 72);
  xe.fillStyle = '#fff1c4'; xe.fillRect(98, 56, 28, 72); xe.fillRect(130, 56, 28, 72);
  const res = { map: toTex(c), emis: toTex(ce) };
  lobbyCache.set(key, res); return res;
}

// Ground floor shops for the background buildings.
const SHOPS = [['CAFE', '#c0392b'], ['PIZZA', '#e67e22'], ['BANK', '#2c3e50'], ['BOOKS', '#16a085'], ['HOTEL', '#8e44ad'], ['MARKET', '#27ae60'], ['BAKERY', '#d35400'], ['CINEMA', '#c0392b']];
export function shopTex(i: number) {
  const [name, col] = SHOPS[i % SHOPS.length];
  const [c, x] = canvas2d(256, 128), [ce, xe] = canvas2d(256, 128);
  x.fillStyle = '#e4dccb'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = col; x.fillRect(0, 8, 256, 26);
  x.fillStyle = '#fff'; x.font = 'bold 20px monospace'; x.textAlign = 'center'; x.fillText(name, 128, 29);
  for (let k = 0; k < 16; k++) { x.fillStyle = k % 2 ? '#fff' : col; x.beginPath(); x.moveTo(k * 16, 34); x.lineTo(k * 16 + 16, 34); x.lineTo(k * 16 + 8, 46); x.fill(); }
  x.fillStyle = '#2a3a4f'; x.fillRect(12, 52, 150, 70); x.fillStyle = '#7fb6e6'; x.fillRect(16, 56, 142, 62);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(30, 56, 20, 62);
  x.fillStyle = '#3b2a1a'; x.fillRect(184, 52, 52, 76); x.fillStyle = '#c9a36a'; x.fillRect(190, 58, 40, 70);
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 128);
  xe.fillStyle = '#ffd890'; xe.fillRect(16, 56, 142, 62);
  xe.fillStyle = '#fff'; xe.font = 'bold 20px monospace'; xe.textAlign = 'center'; xe.fillText(name, 128, 29);
  return { map: toTex(c), emis: toTex(ce) };
}

const BILL = [['SKYLINE COLA', '#e74c3c', '#fff'], ['FLY AIR', '#2980b9', '#fff'], ['BUILD HIGH', '#f1c40f', '#222'], ['RADIO SKYLINE', '#8e44ad', '#fff']];
export function billboardTex(i: number) {
  const [t, bg, fg] = BILL[i % BILL.length];
  const [c, x] = canvas2d(256, 96);
  x.fillStyle = bg; x.fillRect(0, 0, 256, 96); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 90);
  x.fillStyle = fg; x.font = 'bold 30px monospace'; x.textAlign = 'center'; x.fillText(t, 128, 60);
  return toTex(c);
}

export function latticeTex() {
  const [c, x] = canvas2d(64, 64);
  x.strokeStyle = '#f5b400'; x.lineWidth = 6;
  x.strokeRect(3, 3, 58, 58); x.lineWidth = 4; x.beginPath(); x.moveTo(3, 3); x.lineTo(61, 61); x.moveTo(61, 3); x.lineTo(3, 61); x.stroke();
  return toTex(c, true);
}
export const puffTex = (() => {
  const [c, x] = canvas2d(64, 64); const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return toTex(c);
})();
export const starTex = (() => {
  const [c, x] = canvas2d(64, 64); x.translate(32, 32); x.fillStyle = '#fff';
  x.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 7 : 30, a = i * Math.PI / 4; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill();
  return toTex(c);
})();
export const pavingTex = (() => {
  const [c, x] = canvas2d(128, 128); x.fillStyle = '#b9b4aa'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#c4bfb4' : '#ada89e'; x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); }
  const t = toTex(c, true); t.repeat.set(10, 10); return t;
})();
export const grassTex = (() => {
  const [c, x] = canvas2d(128, 128); x.fillStyle = '#5e9a48'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { x.fillStyle = i % 3 ? 'rgba(30,70,20,.25)' : 'rgba(170,220,120,.25)'; x.fillRect((i * 37) % 128, (i * 91) % 128, 2, 3); }
  const t = toTex(c, true); t.repeat.set(160, 160); return t;
})();
export const sidewalkTex = (() => {
  const [c, x] = canvas2d(64, 64); x.fillStyle = '#c9c4ba'; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2; x.strokeRect(0, 0, 64, 64); x.beginPath(); x.moveTo(32, 0); x.lineTo(32, 64); x.stroke();
  return toTex(c, true);
})();

// UVs scaled per face so a facade keeps the size of one storey on any box.
export function storeyUV(geo: THREE.BufferGeometry, w: number, h: number, d: number): THREE.BufferGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let f = 0; f < 6; f++) {
    if (f === 2 || f === 3) continue;
    const across = f < 2 ? d : w;
    for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * across / CFG.W, uv.getY(i) * h / CFG.H); }
  }
  return geo;
}

// ── calm facades for real-city buildings (near, middle ring) ──
// One tile = 6 m wide x 3.4 m storey with two windows, so a facade reads as a few big openings, not a grid of tiny ones.
// kind 'old': plaster with framed tall windows and a cornice (baroque / classicist houses); 'plain': wide windows, flat wall;
// 'panel': prefab concrete with a coloured loggia band. The second canvas is the lit-window map for night.
export const STOREY_W = 6, STOREY_H = 3.4;
const calmCache = new Map();
export function calmFacade(hex: number, kind: string, variant = 0): TexPair {
  const key = `${hex}-${kind}-${variant}`;
  if (calmCache.has(key)) return calmCache.get(key);
  const W = 256, H = 145, [c, x] = canvas2d(W, H), [ce, xe] = canvas2d(W, H);
  x.fillStyle = css(hex); x.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},${0.025 + ((i * 37) % 5) * 0.004})`; x.fillRect((i * 97) % W, (i * 53) % H, 3, 2); }
  xe.fillStyle = '#000'; xe.fillRect(0, 0, W, H);
  const glass = (wx: number, wy: number, ww: number, wh: number, lit: boolean) => {
    const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh); g.addColorStop(0, '#9fc2dd'); g.addColorStop(0.6, '#56789f'); g.addColorStop(1, '#2f4a70');
    x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
    if (lit) { xe.fillStyle = (variant + wx) % 3 ? '#ffd27a' : '#ffe6a8'; xe.fillRect(wx, wy, ww, wh); }
  };
  if (kind === 'old') {
    x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(0, 0, W, 7); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 7, W, 4);    // cornice
    x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(0, H - 6, W, 6);                                                           // storey band
    for (let i = 0; i < 2; i++) {
      const cx = 64 + i * 128, ww = 48, wh = 78, wx = cx - ww / 2, wy = 34;
      x.fillStyle = '#f3eee2'; x.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
      x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(wx - 6, wy + wh + 6, ww + 12, 4);
      if ((variant + i) % 2) { x.fillStyle = '#f3eee2'; x.beginPath(); x.moveTo(wx - 8, wy - 6); x.lineTo(cx, wy - 18); x.lineTo(wx + ww + 8, wy - 6); x.fill(); }   // small pediment
      glass(wx, wy, ww, wh, (variant + i) % 3 !== 1);
      x.fillStyle = '#f3eee2'; x.fillRect(cx - 1.5, wy, 3, wh); x.fillRect(wx, wy + 26, ww, 3);
      if (xe) { xe.fillStyle = '#000'; xe.fillRect(cx - 1.5, wy, 3, wh); }
    }
  } else if (kind === 'plain') {
    x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, H - 5, W, 5);
    for (let i = 0; i < 2; i++) {
      const cx = 64 + i * 128, ww = 80, wh = 66, wx = cx - ww / 2, wy = 40;
      x.fillStyle = '#e9e6de'; x.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      glass(wx, wy, ww, wh, (variant + i) % 3 !== 0);
      x.fillStyle = '#e9e6de'; x.fillRect(cx - 1.5, wy, 3, wh);
      xe.fillStyle = '#000'; xe.fillRect(cx - 1.5, wy, 3, wh);
    }
  } else {   // panel
    const accents = ['#d9772b', '#2f8f9d', '#c9a227', '#b5503c'];
    x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, 0, 3, H); x.fillRect(W - 3, 0, 3, H); x.fillRect(0, H - 3, W, 3);           // panel joints
    x.fillStyle = accents[variant % 4]; x.fillRect(8, 96, W - 16, 38);                                                        // loggia band
    x.fillStyle = 'rgba(255,255,255,.35)'; for (let k = 0; k < 6; k++) x.fillRect(14 + k * 40, 100, 3, 30);
    for (let i = 0; i < 2; i++) {
      const cx = 64 + i * 128, ww = 58, wh = 58, wx = cx - ww / 2, wy = 24;
      x.fillStyle = '#f2efe8'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      glass(wx, wy, ww, wh, (variant + i) % 3 !== 2);
      x.fillStyle = '#f2efe8'; x.fillRect(cx - 1.5, wy, 3, wh);
      xe.fillStyle = '#000'; xe.fillRect(cx - 1.5, wy, 3, wh);
    }
  }
  const res = { map: toTex(c, true), emis: toTex(ce, true) };
  calmCache.set(key, res);
  return res;
}
// pitched tile roof: greyscale tile courses, multiplied by a terracotta / brown / slate vertex colour
export const tileRoofTex = (() => {
  const [c, x] = canvas2d(64, 64); x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 64, 64);
  for (let r = 0; r < 8; r++) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, r * 8, 64, 2); for (let k = 0; k < 4; k++) { x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(k * 16 + (r % 2) * 8, r * 8 + 2, 2, 6); } }
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(0,0,0,${0.03 + (i % 4) * 0.01})`; x.fillRect((i * 29) % 64, (i * 47) % 64, 4, 3); }
  return toTex(c, true);
})();
