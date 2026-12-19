// 2D Canvas visual effects overlay for "Thunder of Zeus" (S0014 02):
// burst sparks on winning cells, branching lightning strikes from Zeus to multiplier orbs,
// flying multiplier orbs to the win box, and a spinning golden coin shower for big wins.
// The animation loop runs ONLY while active effects exist, keeping idle cost at zero.
import { settings } from './settings.js';

interface Spark { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; col: string }
interface BoltSeg { x0: number; y0: number; x1: number; y1: number; w: number }
interface Bolt { segs: BoltSeg[]; t: number; dur: number; impactX: number; impactY: number }
interface FlyingOrb { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; label: string; t: number; dur: number; done: boolean; onHit?: () => void }
interface Coin { x: number; y: number; vx: number; vy: number; r: number; spin: number; vspin: number; tilt: number; life: number; max: number }

const SPARK_COLORS = ['#ffe27a', '#fffdf5', '#9fe6ff', '#f0c780'];
const TEMPLE_COLORS = ['#9fe6ff', '#fffdf5', '#4fb8ea', '#ffe27a'];

function jaggedPath(x0: number, y0: number, x1: number, y1: number, depth = 8): BoltSeg[] {
  const segs: BoltSeg[] = [];
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  let px = x0, py = y0;
  for (let i = 1; i <= depth; i++) {
    const u = i / depth;
    const jitter = i === depth ? 0 : (Math.sin(i * 19.7 + x0 * 0.13) * 0.65 + (Math.random() - 0.5) * 0.7) * Math.min(34, len * 0.11);
    const tx = x0 + dx * u + nx * jitter, ty = y0 + dy * u + ny * jitter;
    segs.push({ x0: px, y0: py, x1: tx, y1: ty, w: 3.4 });
    // occasional small fork off the main bolt
    if (i > 1 && i < depth - 1 && i % 2 === 0) {
      const side = (i % 4 === 0 ? 1 : -1) * (18 + Math.random() * 24);
      const fx = tx + dx * 0.14 + nx * side, fy = ty + dy * 0.14 + ny * side;
      segs.push({ x0: tx, y0: ty, x1: fx, y1: fy, w: 1.7 });
    }
    px = tx; py = ty;
  }
  return segs;
}

export class ZeusFX {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 1; private h = 1; private dpr = 1;
  private raf = 0; private last = 0;
  private sparksList: Spark[] = [];
  private bolts: Bolt[] = [];
  private orbs: FlyingOrb[] = [];
  private coins: Coin[] = [];
  private coinRate = 0; private coinAcc = 0;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'z-fx';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.resize();
  }

  resize(): void {
    const maxDpr = settings.quality === 'low' ? 1 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.w = Math.max(1, window.innerWidth);
    this.h = Math.max(1, window.innerHeight);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  private wake(): void {
    if (this.raf) return;
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Burst of glowing sparks at viewport point (x, y). */
  sparks(x: number, y: number, count = 11, temple = false): void {
    const low = settings.quality === 'low';
    const n = low ? Math.max(5, Math.round(count * 0.6)) : count;
    const pal = temple ? TEMPLE_COLORS : SPARK_COLORS;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.55;
      const spd = 80 + Math.random() * 210;
      this.sparksList.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 45,
        r: 2 + Math.random() * 2.8, life: 0, max: 0.38 + Math.random() * 0.28,
        col: pal[i % pal.length],
      });
    }
    this.wake();
  }

  /** Jagged electric lightning strike from (x0, y0) to (x1, y1). */
  lightning(x0: number, y0: number, x1: number, y1: number, durMs = 420): void {
    this.bolts.push({ segs: jaggedPath(x0, y0, x1, y1), t: 0, dur: durMs / 1000, impactX: x1, impactY: y1 });
    this.sparks(x1, y1, 14, true);
    this.wake();
  }

  /** Glowing multiplier badge flying along an arc to the target, firing onHit on arrival. */
  flyOrb(x0: number, y0: number, x1: number, y1: number, label: string, durMs = 460, onHit?: () => void): void {
    const cx = (x0 + x1) * 0.5 + (y0 - y1) * 0.16;
    const cy = Math.min(y0, y1) - Math.max(55, Math.hypot(x1 - x0, y1 - y0) * 0.22);
    this.orbs.push({ x0, y0, cx, cy, x1, y1, label, t: 0, dur: Math.max(0.08, durMs / 1000), done: false, onHit });
    this.wake();
  }

  /** Starts a golden drachma coin shower (intensity 1 = big, 1.5 = mega, 2.2 = epic). */
  startCoins(intensity = 1): void {
    const low = settings.quality === 'low';
    this.coinRate = (low ? 16 : 30) * intensity;
    this.coinAcc = 0;
    // immediate opening fountain burst from bottom-centre
    const init = low ? 10 : Math.round(16 * intensity);
    for (let i = 0; i < init; i++) this.spawnCoin(true);
    this.wake();
  }

  stopCoins(): void { this.coinRate = 0; }

  private spawnCoin(fountain = false): void {
    const maxCoins = settings.quality === 'low' ? 32 : 68;
    if (this.coins.length >= maxCoins) return;
    if (fountain) {
      const spread = (Math.random() - 0.5) * this.w * 0.55;
      this.coins.push({
        x: this.w * 0.5 + spread * 0.35, y: this.h * 0.92,
        vx: spread * 0.85 + (Math.random() - 0.5) * 140,
        vy: -(this.h * (0.72 + Math.random() * 0.45)),
        r: 11 + Math.random() * 7, spin: Math.random() * 6.28, vspin: 7 + Math.random() * 6,
        tilt: (Math.random() - 0.5) * 0.6, life: 0, max: 2.6,
      });
    } else {
      this.coins.push({
        x: Math.random() * this.w, y: -24,
        vx: (Math.random() - 0.5) * 90, vy: 160 + Math.random() * 210,
        r: 10 + Math.random() * 7, spin: Math.random() * 6.28, vspin: 6 + Math.random() * 7,
        tilt: (Math.random() - 0.5) * 0.5, life: 0, max: 2.8,
      });
    }
  }

  clear(): void {
    this.sparksList.length = 0; this.bolts.length = 0; this.orbs.length = 0; this.coins.length = 0;
    this.coinRate = 0; this.coinAcc = 0;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);

    // 1. Coin shower
    if (this.coinRate > 0) {
      this.coinAcc += this.coinRate * dt;
      while (this.coinAcc >= 1) { this.coinAcc -= 1; this.spawnCoin(Math.random() < 0.35); }
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 760 * dt; c.spin += c.vspin * dt;
      if (c.y > this.h + 40 || c.life > c.max) { this.coins.splice(i, 1); continue; }
      const sx = Math.max(0.16, Math.abs(Math.cos(c.spin)));
      g.save();
      g.translate(c.x, c.y); g.rotate(c.tilt); g.scale(sx, 1);
      g.beginPath(); g.arc(0, 0, c.r, 0, Math.PI * 2);
      g.fillStyle = '#e2b061'; g.fill();
      g.lineWidth = 2.2; g.strokeStyle = '#6b4118'; g.stroke();
      g.beginPath(); g.arc(0, 0, c.r * 0.68, 0, Math.PI * 2);
      g.fillStyle = '#fff0b3'; g.fill();
      g.beginPath(); g.arc(-c.r * 0.22, -c.r * 0.22, c.r * 0.24, 0, Math.PI * 2);
      g.fillStyle = '#ffffff'; g.globalAlpha = 0.7; g.fill();
      g.restore();
    }

    // 2. Sparks
    for (let i = this.sparksList.length - 1; i >= 0; i--) {
      const s = this.sparksList[i];
      s.life += dt;
      if (s.life >= s.max) { this.sparksList.splice(i, 1); continue; }
      const u = s.life / s.max, a = 1 - u * u;
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= Math.pow(0.25, dt); s.vy += 380 * dt;
      g.save();
      g.globalAlpha = a;
      g.fillStyle = s.col;
      g.beginPath(); g.arc(s.x, s.y, s.r * (1 - u * 0.45), 0, Math.PI * 2); g.fill();
      // short glowing streak
      g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1, s.r * 0.5); g.globalAlpha = a * 0.75;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * 0.028, s.y - s.vy * 0.028); g.stroke();
      g.restore();
    }

    // 3. Lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t >= b.dur) { this.bolts.splice(i, 1); continue; }
      const u = b.t / b.dur;
      const flicker = u < 0.35 ? 1 : (1 - u) * (Math.sin(b.t * 90) > -0.3 ? 1 : 0.45);
      g.save();
      g.lineCap = 'round'; g.lineJoin = 'round';
      // outer cyan glow
      g.globalAlpha = flicker * 0.55; g.strokeStyle = '#6fd8ff';
      for (const s of b.segs) { g.lineWidth = s.w * 3.2; g.beginPath(); g.moveTo(s.x0, s.y0); g.lineTo(s.x1, s.y1); g.stroke(); }
      // bright core
      g.globalAlpha = flicker; g.strokeStyle = '#fffdf5';
      for (const s of b.segs) { g.lineWidth = s.w * 0.9; g.beginPath(); g.moveTo(s.x0, s.y0); g.lineTo(s.x1, s.y1); g.stroke(); }
      // impact flash at orb
      const rad = 16 + u * 34;
      const gr = g.createRadialGradient(b.impactX, b.impactY, 2, b.impactX, b.impactY, rad);
      gr.addColorStop(0, `rgba(255,253,245,${(flicker * 0.9).toFixed(2)})`);
      gr.addColorStop(0.4, `rgba(143,208,240,${(flicker * 0.6).toFixed(2)})`);
      gr.addColorStop(1, 'rgba(143,208,240,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(b.impactX, b.impactY, rad, 0, Math.PI * 2); g.fill();
      g.restore();
    }

    // 4. Flying multiplier orbs
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.t += dt;
      const u = Math.min(1, o.t / o.dur);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const iv = 1 - e;
      const x = iv * iv * o.x0 + 2 * iv * e * o.cx + e * e * o.x1;
      const y = iv * iv * o.y0 + 2 * iv * e * o.cy + e * e * o.y1;
      // trail spark
      if (Math.random() < 0.65) {
        this.sparksList.push({ x, y, vx: (Math.random() - 0.5) * 45, vy: (Math.random() - 0.5) * 45, r: 2.2, life: 0, max: 0.24, col: '#ffe27a' });
      }
      g.save();
      const sc = 1 + Math.sin(u * Math.PI) * 0.28;
      g.translate(x, y); g.scale(sc, sc);
      const glow = g.createRadialGradient(0, 0, 4, 0, 0, 34);
      glow.addColorStop(0, 'rgba(255,226,122,0.95)');
      glow.addColorStop(0.55, 'rgba(143,208,240,0.45)');
      glow.addColorStop(1, 'rgba(143,208,240,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0b1f3a'; g.strokeStyle = '#ffe27a'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, 21, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff8da'; g.font = 'bold 14px "Press Start 2P", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(o.label, 0, 1);
      g.restore();
      if (u >= 1 && !o.done) {
        o.done = true;
        this.sparks(o.x1, o.y1, 16, false);
        o.onHit?.();
        this.orbs.splice(i, 1);
      }
    }

    const active = this.sparksList.length > 0 || this.bolts.length > 0 || this.orbs.length > 0 || this.coins.length > 0 || this.coinRate > 0;
    if (active) this.raf = requestAnimationFrame(this.tick);
    else this.raf = 0;
  };
}
