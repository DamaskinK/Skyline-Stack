// Shop fronts of the old town (S0006 45): what js/core/shopfronts.ts planned, drawn against the walls. One unit = pilasters, a fascia board with the name of the shop
// (a sign from the shared atlas), a bulkhead, shop windows with mullions, a door, mostly a striped or plain awning in a varied colour, often a hanging blade sign, and
// flower crates in front of florists. The whole row is merged into three meshes (frame and awnings with vertex colours, glass that lights up at night, signs from one
// canvas atlas), so a plot pays three draw calls however many shops it has; the units come in order of distance from the tower and `setShare` shows the first part of
// them (the shops open as the district grows). All names are invented and come from js/strings.ts.
import * as THREE from 'three';
import { glowMats } from './world.js';
import { SHOP_NAMES } from './strings.js';
import { canvas2d, toTex } from './textures.js';
import { settings } from './settings.js';
import { SHOP_KINDS } from './core/shopfronts.js';
import type { Shopfront, ShopKind } from './core/shopfronts.js';

// ── the sign atlas: fascia boards (512 x 80) on top, blade signs (128 x 128) below ──
const AW = 1024, AH = 2048, FW = 512, FH = 80, BW = 128, FASCIA_ROWS = 20, BLADE_Y = FH * FASCIA_ROWS;
const BOARDS: [string, string][] = [['#1f3a2e', '#f3e7c9'], ['#2a2f45', '#e9d9a6'], ['#6b2a2f', '#f6ead2'], ['#f1e8d4', '#2b2f36'], ['#2f4a63', '#ffffff'], ['#3b2a22', '#e9c97a'], ['#e9d9a6', '#3a2a1f'], ['#1d1d22', '#d9b45a']];
interface Cell { kind: ShopKind; name: string; col: number; row: number; bg: string; fg: string }
const KIND_INDEX: Record<string, number> = Object.fromEntries(SHOP_KINDS.map((k, i) => [k.id, i]));
function fasciaCells(): { cells: Cell[]; first: Record<string, number> } {
  const cells: Cell[] = [], first: Record<string, number> = {};
  for (const k of SHOP_KINDS) {
    const list = SHOP_NAMES[k.id]?.names ?? [k.id]; first[k.id] = cells.length;
    list.forEach((name, i) => { const n = cells.length, [bg, fg] = BOARDS[(KIND_INDEX[k.id] * 3 + i * 5 + n) % BOARDS.length]; if (n < 2 * FASCIA_ROWS) cells.push({ kind: k.id, name, col: n % 2, row: Math.floor(n / 2), bg, fg }); });
  }
  return { cells, first };
}
type G = CanvasRenderingContext2D;
/** A small line icon for each kind of shop, centred at (cx, cy) with the half size r. */
function icon(g: G, kind: ShopKind, cx: number, cy: number, r: number, c: string): void {
  g.save(); g.translate(cx, cy); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = Math.max(2, r * 0.14); g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (pts: number[][]): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r))); g.stroke(); };
  switch (kind) {
    case 'cafe': g.beginPath(); g.moveTo(-0.7 * r, -0.2 * r); g.lineTo(0.5 * r, -0.2 * r); g.lineTo(0.4 * r, 0.6 * r); g.lineTo(-0.6 * r, 0.6 * r); g.closePath(); g.stroke(); g.beginPath(); g.arc(0.55 * r, 0.15 * r, 0.25 * r, -1.2, 1.2); g.stroke(); line([[-0.4, -0.75], [-0.3, -0.45]]); line([[0, -0.8], [0.1, -0.45]]); break;
    case 'restaurant': line([[-0.5, -0.8], [-0.5, 0.8]]); line([[-0.8, -0.8], [-0.8, -0.2], [-0.2, -0.2], [-0.2, -0.8]]); line([[0.45, 0.8], [0.45, -0.8], [0.8, -0.3], [0.8, 0.1], [0.45, 0.1]]); break;
    case 'bakery': g.beginPath(); g.ellipse(0, 0.05 * r, 0.85 * r, 0.5 * r, 0, 0, 7); g.stroke(); line([[-0.4, -0.3], [-0.25, 0.3]]); line([[0, -0.4], [0.05, 0.4]]); line([[0.4, -0.3], [0.3, 0.3]]); break;
    case 'gelato': g.beginPath(); g.moveTo(-0.45 * r, -0.1 * r); g.lineTo(0.45 * r, -0.1 * r); g.lineTo(0, 0.9 * r); g.closePath(); g.stroke(); g.beginPath(); g.arc(0, -0.35 * r, 0.5 * r, 0, Math.PI * 2); g.stroke(); break;
    case 'books': g.strokeRect(-0.8 * r, -0.6 * r, 0.7 * r, 1.3 * r); g.strokeRect(-0.1 * r, -0.6 * r, 0.7 * r, 1.3 * r); line([[0.75, -0.55], [0.95, 0.7]]); break;
    case 'flowers': for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 0.4 * r, -0.2 * r + Math.sin(a) * 0.4 * r, 0.26 * r, 0, 7); g.stroke(); } line([[0, 0.2], [0, 0.9]]); break;
    case 'boutique': line([[0, -0.8], [0, -0.45], [0.3, -0.2]]); line([[0.9, 0.55], [-0.9, 0.55], [0, -0.3], [0.2, -0.38]]); break;
    case 'gifts': g.strokeRect(-0.7 * r, -0.2 * r, 1.4 * r, 0.95 * r); line([[0, -0.2], [0, 0.75]]); line([[0, -0.2], [-0.45, -0.7], [-0.15, -0.75], [0, -0.2], [0.15, -0.75], [0.45, -0.7], [0, -0.2]]); break;
    case 'jeweller': g.beginPath(); g.arc(0, 0.3 * r, 0.55 * r, 0, 7); g.stroke(); line([[-0.3, -0.35], [-0.15, -0.8], [0.15, -0.8], [0.3, -0.35], [0, -0.2], [-0.3, -0.35]]); break;
    case 'pharmacy': line([[0, -0.8], [0, 0.8]]); line([[-0.8, 0], [0.8, 0]]); g.strokeRect(-0.9 * r, -0.9 * r, 1.8 * r, 1.8 * r); break;
    case 'wine': g.beginPath(); g.moveTo(-0.55 * r, -0.8 * r); g.lineTo(0.55 * r, -0.8 * r); g.quadraticCurveTo(0.6 * r, 0.1 * r, 0, 0.15 * r); g.quadraticCurveTo(-0.6 * r, 0.1 * r, -0.55 * r, -0.8 * r); g.stroke(); line([[0, 0.15], [0, 0.8]]); line([[-0.4, 0.85], [0.4, 0.85]]); break;
  }
  g.restore();
}
const SIGN_FONT = (px: number): string => `700 ${px}px Georgia, "Times New Roman", serif`;
function fit(g: G, text: string, maxW: number, px: number): number { g.font = SIGN_FONT(px); while (px > 12 && g.measureText(text).width > maxW) { px -= 2; g.font = SIGN_FONT(px); } return px; }

let atlas: { tex: THREE.Texture; first: Record<string, number>; count: number } | null = null;
function signAtlas(): { tex: THREE.Texture; first: Record<string, number>; count: number } {
  if (atlas) return atlas;
  const [c, g] = canvas2d(AW, AH), { cells, first } = fasciaCells();
  g.fillStyle = '#2b2f36'; g.fillRect(0, 0, AW, AH);
  for (const cell of cells) {
    const x = cell.col * FW, y = cell.row * FH;
    g.fillStyle = cell.bg; g.fillRect(x, y, FW, FH);
    g.strokeStyle = cell.fg; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, FW - 10, FH - 10); g.globalAlpha = 1;
    icon(g, cell.kind, x + 40, y + FH / 2, 20, cell.fg);
    g.fillStyle = cell.fg; g.textBaseline = 'middle'; g.textAlign = 'center';
    const px = fit(g, cell.name, FW - 100, 40); g.font = SIGN_FONT(px); g.fillText(cell.name, x + 66 + (FW - 76) / 2, y + FH / 2 + 2);
  }
  // blade signs: two colourings of an icon and the short word of the kind
  const bladeCols: [string, string][] = [['#f1e8d4', '#2b2f36'], ['#1f3a2e', '#f3e7c9']];
  SHOP_KINDS.forEach((k, ki) => bladeCols.forEach(([bg, fg], v) => {
    const n = ki * 2 + v, x = (n % 8) * BW, y = BLADE_Y + Math.floor(n / 8) * BW;
    g.fillStyle = bg; g.fillRect(x, y, BW, BW); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, BW - 10, BW - 10);
    icon(g, k.id, x + BW / 2, y + 52, 30, fg);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const label = SHOP_NAMES[k.id]?.label ?? k.id, px = fit(g, label, BW - 24, 24); g.font = SIGN_FONT(px); g.fillText(label, x + BW / 2, y + 100);
  }));
  const tex = toTex(c); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return (atlas = { tex, first, count: cells.length });
}
const fasciaUV = (cell: number): [number, number, number, number] => {      // u0, v0 (bottom), u1, v1 (top) of a fascia cell, one texel in
  const col = cell % 2, row = Math.floor(cell / 2), e = 1 / AW;
  return [col * FW / AW + e, 1 - (row + 1) * FH / AH + e, (col + 1) * FW / AW - e, 1 - row * FH / AH - e];
};
const bladeUV = (n: number): [number, number, number, number] => {
  const col = n % 8, row = Math.floor(n / 8), e = 1 / AW, y = BLADE_Y + row * BW;
  return [col * BW / AW + e, 1 - (y + BW) / AH + e, (col + 1) * BW / AW - e, 1 - y / AH - e];
};

// ── geometry soup: non-indexed triangles with a normal, a colour and a uv ──
class Soup {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  get n(): number { return this.pos.length / 3; }
  tri(a: number[], b: number[], c: number[], nn: number[], color: THREE.Color, uvs?: number[][]): void {
    const gx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), gy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), gz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const flip = gx * nn[0] + gy * nn[1] + gz * nn[2] < 0, vs = flip ? [a, c, b] : [a, b, c], us = uvs ? (flip ? [uvs[0], uvs[2], uvs[1]] : uvs) : [[0, 0], [0, 0], [0, 0]];
    vs.forEach((p, i) => { this.pos.push(p[0], p[1], p[2]); this.nor.push(nn[0], nn[1], nn[2]); this.col.push(color.r, color.g, color.b); this.uv.push(us[i][0], us[i][1]); });
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere(); return g;
  }
}

const FRAME = [0x2b2f36, 0x3a4f43, 0x5a3a2c, 0x30415a, 0x6b6257, 0x8a2f3a, 0x3d3d3d, 0x4b3a5a].map((c) => new THREE.Color(c));
const DOOR = [0x233b2f, 0x6b2a2f, 0x1f3550, 0x4a3426, 0x2b2f36, 0xb08a2e].map((c) => new THREE.Color(c));
const AWN = [0xb8342f, 0x2f5f9c, 0x2e7d4a, 0xd9a02a, 0x7a3b8a, 0xd0663a, 0x1f6f78, 0xe6e0d0].map((c) => new THREE.Color(c));
const CREAM = new THREE.Color(0xf1ece0), STEEL = new THREE.Color(0x9aa0a6), CRATE = new THREE.Color(0x7a5a3a);
const BLOSSOM = [0xe74c3c, 0xf1c40f, 0xd96a8a, 0xffffff, 0x9b59b6, 0xff7f50].map((c) => new THREE.Color(c));
const GLASS = (kind: ShopKind): THREE.Color => new THREE.Color({ cafe: 0xa89a82, restaurant: 0xa89a82, bakery: 0xb59f7c, gelato: 0xb7aab8, books: 0x8c9aa3, flowers: 0x8fae93, boutique: 0x9aa0b4, gifts: 0xa8a0a0, jeweller: 0x7f8ea6, pharmacy: 0x9bb5a8, wine: 0x8f7d85 }[kind] ?? 0x8fa6b2);
const AWNING_SHARE: Record<string, number> = { cafe: 0.95, restaurant: 0.9, bakery: 0.85, gelato: 0.9, wine: 0.8, flowers: 0.8, books: 0.4, boutique: 0.45, gifts: 0.5, jeweller: 0.25, pharmacy: 0.2 };

export interface Shopfronts { meshes: THREE.Mesh[]; units: number; shown: number; setShare(share: number): number }
/** Builds the shop fronts of a plot (see the file head). `shops` come nearest first; on Low the row is cut to the nearest 60. */
export function buildShopfronts(shops: Shopfront[], group: THREE.Object3D): Shopfronts {
  const list = settings.quality === 'low' ? shops.slice(0, 60) : shops, { tex, first } = signAtlas();
  const body = new Soup(), glass = new Soup(), sign = new Soup();
  const ends: [number, number, number][] = [];
  const dark = (c: THREE.Color, k: number): THREE.Color => c.clone().multiplyScalar(k);
  list.forEach((s, ui) => {
    const { x, z, nx, nz, tx, tz, w } = s, h1 = hashOf(s.x, s.z), h2 = hashOf(s.z, s.x), hw = w / 2;
    const P = (u: number, y: number, v: number): number[] => [x + tx * u + nx * v, y, z + tz * u + nz * v];
    const N = (au: number, ay: number, av: number): number[] => [tx * au + nx * av, ay, tz * au + nz * av];
    const quad = (soup: Soup, a: number[], b: number[], c: number[], d: number[], nn: number[], color: THREE.Color, uv?: number[][]): void => {
      soup.tri(a, b, c, nn, color, uv && [uv[0], uv[1], uv[2]]); soup.tri(a, c, d, nn, color, uv && [uv[0], uv[2], uv[3]]);
    };
    const box = (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, color: THREE.Color, soup = body): void => {
      quad(soup, P(u0, y0, v1), P(u1, y0, v1), P(u1, y1, v1), P(u0, y1, v1), N(0, 0, 1), color);                              // front
      quad(soup, P(u0, y1, v0), P(u0, y1, v1), P(u1, y1, v1), P(u1, y1, v0), N(0, 1, 0), color);                              // top
      if (y0 > 0.05) quad(soup, P(u0, y0, v0), P(u1, y0, v0), P(u1, y0, v1), P(u0, y0, v1), N(0, -1, 0), color);               // bottom
      quad(soup, P(u0, y0, v0), P(u0, y0, v1), P(u0, y1, v1), P(u0, y1, v0), N(-1, 0, 0), color);                              // left
      quad(soup, P(u1, y0, v1), P(u1, y0, v0), P(u1, y1, v0), P(u1, y1, v1), N(1, 0, 0), color);                               // right
    };
    const F = FRAME[Math.floor(h1 * 97) % FRAME.length], doorCol = DOOR[Math.floor(h2 * 89) % DOOR.length];
    const door = s.door, uD = door === 0 ? 0 : door * (hw - 0.3 - 0.65), dw = 0.58;
    // pilasters, fascia board with the cornice, bulkhead
    box(-hw, -hw + 0.3, 0, 3.3, 0, 0.24, F); box(hw - 0.3, hw, 0, 3.3, 0, 0.24, F);
    box(-hw + 0.3, hw - 0.3, 2.62, 3.3, 0, 0.2, F); box(-hw, hw, 3.3, 3.38, 0, 0.3, dark(F, 1.25));
    box(-hw + 0.3, hw - 0.3, 0, 0.6, 0, 0.12, dark(F, 1.15));
    // the name on the fascia
    const names = SHOP_NAMES[s.kind]?.names ?? [s.kind], inKind = names.length, cell = first[s.kind] + (s.sign % inKind), [fu0, fv0, fu1, fv1] = fasciaUV(cell);
    const sw = Math.min(hw * 2 - 0.7, 3.84), sh = sw / 6.4, y0 = 2.96 - sh / 2;
    quad(sign, P(-sw / 2, y0, 0.206), P(sw / 2, y0, 0.206), P(sw / 2, y0 + sh, 0.206), P(-sw / 2, y0 + sh, 0.206), N(0, 0, 1), CREAM, [[fu0, fv0], [fu1, fv0], [fu1, fv1], [fu0, fv1]]);
    // door: frame, leaf, glass pane, handle, lintel
    box(uD - dw - 0.07, uD - dw, 0, 2.62, 0, 0.14, F); box(uD + dw, uD + dw + 0.07, 0, 2.62, 0, 0.14, F); box(uD - dw, uD + dw, 2.35, 2.62, 0, 0.12, F);
    box(uD - dw, uD + dw, 0, 2.35, 0, 0.09, doorCol);
    quad(glass, P(uD - dw + 0.15, 0.8, 0.098), P(uD + dw - 0.15, 0.8, 0.098), P(uD + dw - 0.15, 2.2, 0.098), P(uD - dw + 0.15, 2.2, 0.098), N(0, 0, 1), GLASS(s.kind));
    box(uD + dw - 0.22, uD + dw - 0.17, 0.95, 1.2, 0.1, 0.16, STEEL);
    // shop windows on both sides of the door
    const win = (a: number, b: number): void => {
      if (b - a < 0.7) return;
      quad(glass, P(a, 0.6, 0.07), P(b, 0.6, 0.07), P(b, 2.5, 0.07), P(a, 2.5, 0.07), N(0, 0, 1), GLASS(s.kind));
      box(a, a + 0.06, 0.6, 2.6, 0, 0.13, F); box(b - 0.06, b, 0.6, 2.6, 0, 0.13, F); box(a, b, 2.44, 2.6, 0, 0.13, F);
      if (b - a > 1.9 && settings.quality !== 'low') box((a + b) / 2 - 0.03, (a + b) / 2 + 0.03, 0.6, 2.5, 0, 0.12, F);
      box(a, b, 0.55, 0.62, 0, 0.18, dark(F, 1.4));                                                                    // sill
    };
    win(-hw + 0.3, uD - dw - 0.07); win(uD + dw + 0.07, hw - 0.3);
    // the awning: sloping from under the fascia to 1.15 m out, in stripes, with a valance
    if (h1 < (AWNING_SHARE[s.kind] ?? 0.5)) {
      const A = AWN[s.awning % AWN.length], B = s.stripe ? (A === AWN[7] ? AWN[0] : CREAM) : dark(A, 0.9), a0 = -hw + 0.12, a1 = hw - 0.12, k = Math.max(2, Math.round((a1 - a0) / 0.3)), du = (a1 - a0) / k;
      const yT = 2.58, vT = 0.22, yF = 2.22, vF = 1.15, yV = 1.98;
      for (let i = 0; i < k; i++) {
        const c = i % 2 ? B : A, u0 = a0 + du * i, u1 = u0 + du, l = Math.hypot(vF - vT, yT - yF);
        quad(body, P(u0, yT, vT), P(u1, yT, vT), P(u1, yF, vF), P(u0, yF, vF), N(0, (vF - vT) / l, (yT - yF) / l), c);       // the slope: its normal points up and out
        quad(body, P(u0, yF, vF), P(u1, yF, vF), P(u1, yV, vF), P(u0, yV, vF), N(0, 0, 1), c);
      }
      for (const u of [a0, a1]) { const c = A; body.tri(P(u, yT, vT), P(u, yF, vF), P(u, yV, vF), N(u < 0 ? -1 : 1, 0, 0), c); body.tri(P(u, yT, vT), P(u, yV, vF), P(u, yV, vT + 0.05), N(u < 0 ? -1 : 1, 0, 0), c); }
    }
    // the blade sign on the pilaster side away from the door
    if (s.blade) {
      const ub = (door > 0 ? -1 : 1) * (hw - 0.45), bl = bladeUV(KIND_INDEX[s.kind] * 2 + (h2 < 0.5 ? 0 : 1)), v0 = 0.36, v1 = 0.92, y0b = 2.72, y1b = 3.28;
      box(ub - 0.02, ub + 0.02, 3.3 - 0.06, 3.3 - 0.02, 0.2, v1 + 0.02, STEEL);
      for (const sideU of [-1, 1]) {
        const u = ub + sideU * 0.018;
        // seen from the +t side the picture runs toward the wall (v0 is its right edge), from the -t side away from it
        quad(sign, P(u, y0b, v0), P(u, y1b, v0), P(u, y1b, v1), P(u, y0b, v1), N(sideU, 0, 0), CREAM, sideU > 0 ? [[bl[2], bl[1]], [bl[2], bl[3]], [bl[0], bl[3]], [bl[0], bl[1]]] : [[bl[0], bl[1]], [bl[0], bl[3]], [bl[2], bl[3]], [bl[2], bl[1]]]);
      }
    }
    // florists put crates of flowers out in front of the window
    if (s.kind === 'flowers') for (let k = 0; k < 2; k++) {
      const u = (k ? 1 : -1) * Math.min(hw - 0.9, 1.1) + (door === 0 ? 0 : -door * 0.2);
      box(u - 0.45, u + 0.45, 0, 0.42, 0.28, 0.62, CRATE);
      for (let b = 0; b < 6; b++) { const bu = u - 0.36 + (b % 3) * 0.36, bv = 0.36 + Math.floor(b / 3) * 0.18; box(bu - 0.12, bu + 0.12, 0.42, 0.62 + 0.1 * ((b + k) % 2), bv - 0.09, bv + 0.09, BLOSSOM[(b + ui + k) % BLOSSOM.length]); }
    }
    ends.push([body.n, glass.n, sign.n]);
  });
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xffc468, emissiveIntensity: 0, roughness: 0.2, metalness: 0.1 });
  const signMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7, side: THREE.DoubleSide });
  glowMats.push(glassMat, signMat);
  const mk = (soup: Soup, mat: THREE.Material, name: string): THREE.Mesh => { const m = new THREE.Mesh(soup.geometry(), mat); m.name = name; m.receiveShadow = true; group.add(m); return m; };
  const meshes = [mk(body, bodyMat, 'shopfront-body'), mk(glass, glassMat, 'shopfront-glass'), mk(sign, signMat, 'shopfront-signs')];
  const api: Shopfronts = {
    meshes, units: list.length, shown: 0,
    setShare(share: number): number {
      const n = Math.max(0, Math.min(list.length, Math.round(list.length * share)));
      meshes.forEach((m, i) => { m.geometry.setDrawRange(0, n ? ends[n - 1][i] : 0); m.visible = n > 0; m.userData.shown = n; });
      this.shown = n; return n;
    },
  };
  api.setShare(1);
  return api;
}
const hashOf = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
