// Synthesised Web Audio sounds for "Thunder of Zeus" and the casino entrance (S0014 02).
// Zero downloads: every sound is built from oscillators, filters and Sfx.noiseBuf and routed into Sfx.fx,
// so the game's sound effects volume slider and mute toggle apply automatically.
import { Sfx } from './audio.js';
import type { WinTier } from './core/zeus-slot.js';

// Major pentatonic ratios (original, bright Greek lyre / bronze feel) for escalating tumble bursts.
const BURST_SCALE = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];

function ctx(): AudioContext | null {
  if (!Sfx.ctx) Sfx.init();
  const c = Sfx.ctx;
  if (c && c.state === 'suspended') void c.resume();
  return c;
}

/** Filtered noise envelope with optional frequency sweep, routed through Sfx.fx. */
function noiseSweep(dur: number, f0: number, f1: number, vol: number, type: BiquadFilterType = 'bandpass', q = 1.2, when = 0): void {
  const c = ctx(); if (!c || !Sfx.noiseBuf) return;
  const t = c.currentTime + when;
  const s = c.createBufferSource(); s.buffer = Sfx.noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(Sfx.fx);
  s.start(t); s.stop(t + dur + 0.04);
}

/** Smoothly enveloped oscillator with attack & decay, routed through Sfx.fx. */
function voice(f0: number, f1: number | null, dur: number, type: OscillatorType, vol: number, when = 0, attack = 0.006): void {
  const c = ctx(); if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.35));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(Sfx.fx);
  o.start(t); o.stop(t + dur + 0.04);
}

export const ZeusSfx = {
  /** Crisp bronze button click (bet +/-, fast toggle, close). */
  click(): void {
    voice(920, 520, 0.045, 'triangle', 0.11);
    noiseSweep(0.025, 2800, 1400, 0.07, 'highpass', 0.9);
  },

  /** Spin start: airy upward whoosh and mechanical release clack. */
  spin(): void {
    voice(240, 520, 0.14, 'triangle', 0.14);
    voice(360, 680, 0.11, 'sine', 0.08, 0.02);
    noiseSweep(0.24, 340, 1600, 0.12, 'bandpass', 1.5);
  },

  /** Staggered column landing thump (col 0..5). */
  reelStop(col: number): void {
    const base = 128 + col * 15;
    voice(base, base * 0.52, 0.09, 'sine', 0.18);
    voice(base * 2.4, base * 1.9, 0.055, 'triangle', 0.07);
    noiseSweep(0.045, 700 + col * 90, 320, 0.09, 'bandpass', 1.4);
  },

  /** Winning cluster burst: sparkling chord ascending with consecutive tumble step. */
  burst(step: number): void {
    const r = BURST_SCALE[Math.min(step, BURST_SCALE.length - 1)];
    const root = 523.25 * r;   // C5 up the scale
    voice(root, root * 1.01, 0.24, 'triangle', 0.14, 0);
    voice(root * 1.25, root * 1.26, 0.26, 'sine', 0.11, 0.035);
    voice(root * 1.5, root * 1.52, 0.28, 'triangle', 0.10, 0.07);
    noiseSweep(0.14, 2400, 5200, 0.08, 'highpass', 0.8, 0.02);
  },

  /** Remaining symbols tumbling down into gaps. */
  tumble(): void {
    noiseSweep(0.18, 950, 380, 0.09, 'bandpass', 1.8);
    for (let i = 0; i < 3; i++) {
      voice(210 - i * 26, 110, 0.065, 'sine', 0.1, i * 0.045);
    }
  },

  /** Multiplier thunder strike: sharp electric crack + rolling storm boom. */
  thunder(): void {
    noiseSweep(0.11, 4200, 1200, 0.26, 'highpass', 0.7);
    voice(2100, 160, 0.14, 'sawtooth', 0.11);
    voice(76, 30, 0.65, 'sine', 0.34, 0.02, 0.015);
    noiseSweep(0.85, 280, 68, 0.28, 'lowpass', 0.9, 0.03);
  },

  /** Multiplier orb flying to the win box. */
  multFly(): void {
    voice(480, 1320, 0.34, 'triangle', 0.11);
    voice(720, 1980, 0.3, 'sine', 0.07, 0.04);
    noiseSweep(0.32, 1200, 3600, 0.06, 'bandpass', 2.4);
  },

  /** Multiplier hitting the win total box: bright bronze bell + storm chord. */
  multHit(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => voice(f, f * 1.004, 0.42, 'triangle', 0.11, i * 0.025));
    voice(1568, 1568, 0.36, 'sine', 0.07, 0.03);
  },

  /** Metallic drachma clink for coin count-up ticks. */
  coinTick(step = 0): void {
    const lift = Math.pow(1.022, Math.min(step, 24));
    voice(2150 * lift, 2240 * lift, 0.045, 'sine', 0.055);
    voice(3420 * lift, 3550 * lift, 0.035, 'triangle', 0.035, 0.004);
  },

  /** Heroic Greek fanfare for BIG / MEGA / EPIC wins. */
  bigWin(tier: WinTier): void {
    const notes = tier === 'epic'
      ? [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98]
      : tier === 'mega'
        ? [392, 493.88, 587.33, 783.99, 987.77, 1174.66]
        : [392, 493.88, 587.33, 783.99, 1046.5];
    const gap = tier === 'epic' ? 0.095 : 0.11;
    notes.forEach((f, i) => {
      voice(f, null, 0.48, 'triangle', 0.14, i * gap, 0.015);
      voice(f * 0.5, null, 0.52, 'sawtooth', 0.045, i * gap, 0.02);
    });
    const end = notes.length * gap;
    [392, 587.33, 783.99, 1174.66].forEach((f) => voice(f, null, 0.9, 'triangle', 0.1, end, 0.03));
    noiseSweep(0.45, 2200, 4800, 0.07, 'highpass', 0.8, end);
  },

  /** Temple scatter hit and free spins intro fanfare. */
  scatter(): void {
    [293.66, 440, 587.33, 880].forEach((f, i) => voice(f, f * 1.005, 0.65, 'triangle', 0.12, i * 0.08, 0.015));
    voice(1174.66, 1174.66, 0.7, 'sine', 0.08, 0.24, 0.02);
    noiseSweep(0.5, 900, 2600, 0.07, 'bandpass', 1.6, 0.1);
  },

  /** Warm resolution chord for the free spins end summary. */
  freeEnd(): void {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => voice(f, null, 0.75, 'triangle', 0.11, i * 0.07, 0.02));
  },

  /** Casino entrance sounds: camera glide, sliding glass doors open / close. */
  door(kind: 'glide' | 'doorOpen' | 'doorClose'): void {
    if (kind === 'glide') {
      noiseSweep(0.95, 260, 620, 0.09, 'bandpass', 1.2);
      voice(196, 293.66, 0.65, 'sine', 0.06, 0.05, 0.12);
    } else if (kind === 'doorOpen') {
      noiseSweep(0.75, 420, 1250, 0.11, 'bandpass', 2.0);
      voice(260, 320, 0.55, 'sine', 0.04, 0.02, 0.08);
      // subtle warm welcoming chime as the glass doors part
      voice(587.33, null, 0.45, 'triangle', 0.07, 0.22, 0.015);
      voice(880, null, 0.55, 'sine', 0.06, 0.34, 0.015);
    } else {
      noiseSweep(0.55, 1100, 360, 0.09, 'bandpass', 2.0);
      voice(150, 82, 0.12, 'sine', 0.08, 0.42);
    }
  },
};
