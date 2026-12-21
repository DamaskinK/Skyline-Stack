/*
 * File:    js/music.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Music director: tracks, states and filters that follow the game.
 */
// Music director. Plays the menu track and the level track from decoded files, loops them without a gap, and moves
// between states as the game changes: menu, calm, streak, danger, dropout, win.
//   calm     quiet, gentle low-pass (a normal stack)
//   streak   two or more Perfect landings in a row: full and open
//   danger   stability under 30 %: louder, plus a synthesised tension layer (heartbeat, drone, ticks) in the track's
//            tempo and key
//   dropout  short duck and muffle after a collapse or a lost life; the game-over screen keeps it
//   win      sting at the target, then full
// A track that is missing or cannot be decoded is replaced by the old synthesised chiptune loop, so music never goes silent.
// The director reads the game each frame (stability is game.tower.dyn.r, streak is game.combo) and gets events from game.js.
import { Sfx } from './audio.js';
import { settings } from './settings.js';
import type { Game } from './game.js';
import type { RunEventType } from './types.js';
import type { Run } from './core/run.js';
import { TRACKS, OWN_TRACKS, FALLBACK_TRACK, XMAS_MENU_TRACK, XMAS_FINALE_TRACK, xmasTrackFor } from './core/music-tracks.js';
import { xmasOn } from './christmas.js';

export { TRACKS, OWN_TRACKS };
export type MusicState = 'menu' | 'calm' | 'streak' | 'danger' | 'dropout' | 'win';
export const STATES: Record<MusicState, { g: number; lp: number; tension: number }> = {
  menu:    { g: 0.8,  lp: 12000, tension: 0 },
  calm:    { g: 0.5,  lp: 2200,  tension: 0 },
  streak:  { g: 0.9,  lp: 20000, tension: 0 },
  danger:  { g: 1.0,  lp: 20000, tension: 1 },
  dropout: { g: 0.1,  lp: 320,   tension: 0 },
  win:     { g: 1.0,  lp: 20000, tension: 0 },
};
const DANGER_IN = 0.3, DANGER_OUT = 0.36, DROPOUT_S = 1.8, FADE_S = 0.5;
const UP = Float32Array.from({ length: 64 }, (_, i) => Math.sin((i / 63) * Math.PI / 2));
const DOWN = Float32Array.from({ length: 64 }, (_, i) => Math.cos((i / 63) * Math.PI / 2));
const now = () => performance.now() / 1000;

// Old synthesised loop, kept as the fallback for a missing track.
const CHORDS = [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-2, 2, 5]];
const LEAD_A = [12, 15, 19, 15, 17, 15, 12, 10, 8, 12, 15, 12, 10, 7, 10, 12];
const LEAD_B = [19, 17, 15, 12, 15, 17, 19, 22, 20, 19, 15, 12, 14, 15, 17, 19];
const hz = (s: number): number => 220 * Math.pow(2, s / 12);
const Chip = {
  next: 0, step: 0,
  update(out: AudioNode, menu: boolean, tension: number): void {
    const c = Sfx.ctx as AudioContext;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const bpm = menu ? 96 : 118 + Math.min(22, tension * 22), sixteenth = 60 / bpm / 4;
    while (this.next < c.currentTime + 0.25) {
      const s = this.step, bar = Math.floor(s / 16) % 4, beat = s % 16, ch = CHORDS[bar], t = this.next - c.currentTime;
      if (beat % 2 === 0) Sfx.tone(hz(ch[0] - 12 + (beat % 8 === 4 ? 7 : 0)) / 2, sixteenth * 1.8, 'triangle', 0.3, null, t, out);
      if (!menu || beat % 2 === 0) Sfx.tone(hz(ch[beat % 3] + 12), sixteenth * 0.9, 'square', 0.035, null, t, out);
      if (beat % 4 === 0 || (!menu && beat % 4 === 3)) {
        const mel = (Math.floor(s / 64) % 2 ? LEAD_B : LEAD_A)[(bar * 4 + Math.floor(beat / 4)) % 16];
        Sfx.tone(hz(mel), sixteenth * 3, 'square', 0.05, null, t, out);
      }
      if (beat % 8 === 0) Sfx.tone(140, 0.12, 'sine', 0.35, 45, t, out);
      if (beat % 8 === 4) Sfx.noise(0.1, 1800, 0.12, 'bandpass', t, out);
      if (!menu && beat % 2 === 1) Sfx.noise(0.03, 7000, 0.04, 'highpass', t, out);
      this.next += sixteenth; this.step++;
    }
  },
};

// One playing track: its buffer, its gain and the passes scheduled so far; or just { id, chip } while the chiptune stands in.
interface FileTrack {
  id: string; chip?: false; buf: AudioBuffer; gain: GainNode; next: number; first: boolean; passes: AudioBufferSourceNode[];
  dyingAt?: number; dead?: boolean; gone?: boolean;
}
interface ChipTrack { id: string; chip: true }
interface MusicLogEntry { t: number; from: MusicState; to: MusicState; stability: number | null; track: string }

class MusicDirector {
  state: MusicState = 'menu'; trackId: string | null = null; usingChip = false; log: MusicLogEntry[] = [];
  game: Game | null = null; raw: Record<string, ArrayBuffer> = {}; buf: Record<string, AudioBuffer> = {};
  cur: FileTrack | ChipTrack | null = null; old: FileTrack[] = []; danger = false; won = false; dropUntil = 0; runRef: Run | null = null;
  tens = { next: 0, step: 0 }; want: MusicState = 'menu';
  decoding = new Set<string>(); fetching = new Set<string>(); failed = new Set<string>(); storm = 0; forced: string | null = null;
  // Nodes made by setup(), which runs once the AudioContext exists.
  pre!: GainNode; lp!: BiquadFilterNode; duck!: GainNode; tensG!: GainNode; meter!: AnalyserNode;

  bind(game: Game): void { this.game = game; }
  // A level track as loaded bytes (ArrayBuffer) from the level manifest. Decoded as soon as the AudioContext exists.
  provide(id: string, raw: unknown): void { if (raw && !this.buf[id]) { this.raw[id] = raw as ArrayBuffer; this.decodePending(); } }   // level audio arrives as bytes
  async decodePending() {
    if (!Sfx.ctx) return;
    for (const id of Object.keys(this.raw)) {
      if (this.decoding.has(id)) continue;
      this.decoding.add(id);
      const b = await Sfx.decode(this.raw[id]); if (b) this.buf[id] = b;
      delete this.raw[id]; this.decoding.delete(id);
    }
  }
  // Track file of a Kosice plot: fetched on first need. While it loads the music director keeps the current track playing.
  fetchTrack(id: string): void {
    if (!OWN_TRACKS.includes(id) || this.buf[id] || this.raw[id] || this.fetching.has(id) || this.failed.has(id)) return;
    this.fetching.add(id);
    fetch(`assets/audio/music/${id}.mp3`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((b) => { this.fetching.delete(id); this.provide(id, b); }, () => { this.fetching.delete(id); this.failed.add(id); });
  }
  // The track a run or flight plays: holiday track when Christmas is on, else the plot's own for Kosice or the city's file otherwise.
  trackFor(cityId: string | null, plotId: string | null): string {
    if (xmasOn()) return xmasTrackFor(plotId);
    if (cityId === 'kosice' || !cityId) return OWN_TRACKS.includes(plotId || '') ? (plotId as string) : FALLBACK_TRACK;
    return cityId;
  }
  // Weather (ticket 13): 0 = clear, 1 = worst storm. Closes the low-pass a little; the director keeps its own states.
  setStorm(amount: number): void { this.storm = Math.max(0, Math.min(1, amount)); this.apply(); }
  // Story or credits screen: play the finale track whatever the game is doing, until finale(false).
  finale(on: boolean): void { this.forced = on ? 'finale' : null; }
  setup(): void {
    const c = Sfx.ctx as AudioContext;
    this.pre = c.createGain();                         // tracks and the chiptune enter here
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 12000;
    this.duck = c.createGain(); this.duck.gain.value = STATES.menu.g;
    this.tensG = c.createGain(); this.tensG.gain.value = 0;
    this.meter = c.createAnalyser(); this.meter.fftSize = 2048;
    this.pre.connect(this.lp).connect(this.duck); this.tensG.connect(this.duck);
    this.duck.connect(Sfx.mus); this.duck.connect(this.meter);
    this.apply(); this.decodePending();
  }
  // Level of the music alone (before the volume setting), for checks.
  rms() {
    if (!this.meter) return 0;
    const d = new Float32Array(this.meter.fftSize); this.meter.getFloatTimeDomainData(d);
    let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; return Math.sqrt(s / d.length);
  }

  // Events from game.js.
  event(type: RunEventType): void {
    if (type === 'collapse' || type === 'lifeLost') this.dropUntil = now() + DROPOUT_S;
    else if (type === 'target') { this.won = true; this.sting(); }
    this.evaluate();
  }
  sting() {
    if (!Sfx.ctx || !this.pre) return;
    const root = 261.63 * Math.pow(2, (TRACKS[this.trackId as string]?.root ?? 0) / 12);
    [0, 4, 7, 12, 16, 19, 24].forEach((st, i) => {
      const f = root * Math.pow(2, st / 12);
      Sfx.tone(f, 0.9, 'triangle', 0.14, null, i * 0.09, Sfx.mus);
      Sfx.tone(f * 2, 0.5, 'sine', 0.05, null, i * 0.09, Sfx.mus);
    });
  }

  // Which state now.
  evaluate() {
    const g = this.game; if (!g) return;
    const run = g.run;
    if (run !== this.runRef) { this.runRef = run; this.danger = false; this.won = false; this.dropUntil = 0; }
    let want: MusicState, id: string;
    if (g.state === 'menu' || !run) {
      want = 'menu'; id = xmasOn() ? XMAS_MENU_TRACK : 'menu';
      // the flight to a plot: its own track fades in while the camera flies, the menu state (open filter) stays until play starts
      if (g.intro && g.loadedPlotId && g.levelId) { id = this.trackFor(g.levelId, g.loadedPlotId); this.fetchTrack(id); }
    } else {
      id = this.trackFor(g.cityId, g.plotId);
      const T = g.tower, stab = T && T.n ? 1 - T.dyn.r : 1;
      if (stab < DANGER_IN) this.danger = true; else if (stab > DANGER_OUT) this.danger = false;
      if (g.state === 'over') want = this.won ? 'win' : 'dropout';
      else if (this.won) want = 'win';
      else if (now() < this.dropUntil) want = 'dropout';
      else if (this.danger) want = 'danger';
      else want = g.combo >= 2 ? 'streak' : 'calm';
      if (g.state === 'over' && this.won && g.mode === 'plot' && g.plotId === 'cathedral') id = xmasOn() ? XMAS_FINALE_TRACK : 'finale';   // the last plot is won: the finale carries the result screen
    }
    if (this.forced) id = xmasOn() && this.forced === 'finale' ? XMAS_FINALE_TRACK : this.forced;
    this.want = want;
    if (id !== 'menu') this.fetchTrack(id);
    if (id !== this.trackId && !this.fetching.has(id) && this.raw[id] === undefined) this.playTrack(id);   // a track still loading or decoding: the current one plays on
    if (want !== this.state) {
      this.log.push({ t: +now().toFixed(2), from: this.state, to: want, stability: g.tower && g.tower.n ? +(1 - g.tower.dyn.r).toFixed(2) : null, track: id });
      if (this.log.length > 300) this.log.shift();
      this.state = want;
      this.apply();
    }
  }
  apply() {
    const c = Sfx.ctx; if (!c || !this.duck) return;
    const s = STATES[this.state], t = c.currentTime, tau = this.state === 'dropout' ? 0.06 : FADE_S;
    this.duck.gain.setTargetAtTime(s.g, t, tau);
    this.lp.frequency.setTargetAtTime(s.lp * (1 - 0.6 * this.storm), t, tau);
    this.tensG.gain.setTargetAtTime(s.tension * 0.9, t, this.state === 'danger' ? 0.4 : 0.25);
  }

  playTrack(id: string): void {
    this.trackId = id;
    const c = Sfx.ctx; if (!c || !this.pre) return;
    const t = c.currentTime, buf = id === 'menu' ? Sfx.menuTrack : this.buf[id];
    if (this.cur && !this.cur.chip) { this.cur.gain.gain.setTargetAtTime(0, t, 0.6); this.cur.dyingAt = t + 4; this.cur.dead = true; this.old.push(this.cur); }
    if (!buf) { this.cur = { id, chip: true }; this.usingChip = true; return; }
    this.usingChip = false;
    const gain = c.createGain(); gain.gain.value = 0; gain.gain.setTargetAtTime(1, t, 0.5); gain.connect(this.pre);
    this.cur = { id, buf, gain, next: t + 0.05, first: true, passes: [] };
  }
  pass(tr: FileTrack): void {
    const c = Sfx.ctx as AudioContext, dur = tr.buf.duration, xf = Math.min(2, dur * 0.08), t = tr.next;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = tr.buf; g.gain.value = 0; s.connect(g).connect(tr.gain);
    const fin = tr.first ? 0.3 : xf;
    g.gain.setValueCurveAtTime(UP, t, fin);
    g.gain.setValueCurveAtTime(DOWN, t + dur - xf, xf);
    s.start(t); s.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
    tr.passes.push(s); tr.first = false; tr.next = t + dur - xf;
  }

  // Heartbeat, drone and ticks in the track's tempo and key, only while the danger state is on.
  tension(): void {
    const c = Sfx.ctx as AudioContext, tn = this.tens, info = TRACKS[this.trackId as string] || TRACKS.cathedral, out = this.tensG;
    if (tn.next < c.currentTime) { tn.next = c.currentTime + 0.05; tn.step = 0; }
    const beat = 60 / info.bpm, eighth = beat / 2, f0 = 65.41 * Math.pow(2, info.root / 12);
    while (tn.next < c.currentTime + 0.4) {
      const k = tn.step % 8, t = tn.next - c.currentTime;
      if (k % 2 === 0) { const acc = k === 0; Sfx.tone(acc ? 95 : 80, 0.22, 'sine', acc ? 0.9 : 0.6, 38, t, out); }
      if (k === 3 || k === 7) Sfx.tone(70, 0.14, 'sine', 0.4, 35, t, out);            // second half of the heartbeat
      Sfx.noise(0.04, 7000, k % 2 ? 0.07 : 0.04, 'highpass', t, out);                  // tick
      if (k === 0 || k === 4) Sfx.tone(k === 0 ? f0 : f0 * 1.5, beat * 1.8, 'sawtooth', 0.12, null, t, out);   // root and fifth drone
      tn.next += eighth; tn.step++;
    }
  }

  update() {
    const c = Sfx.ctx; if (!c || !this.pre) return;
    this.evaluate();
    const t = c.currentTime;
    if (!this.cur && this.trackId) this.playTrack(this.trackId);
    if (this.cur && this.cur.chip) {
      const id = this.cur.id, b = id === 'menu' ? Sfx.menuTrack : this.buf[id];   // a chip track always has its id
      if (b) this.playTrack(id);                      // the file arrived late
      else if (settings.music > 0 && !settings.muted) Chip.update(this.pre, this.trackId === 'menu', this.state === 'danger' ? 1 : 0.3);
      else Chip.next = t + 0.05;
    } else if (this.cur) while (this.cur.next < t + 0.8) this.pass(this.cur);
    for (const o of this.old) if (t > (o.dyingAt as number)) { for (const s of o.passes) { try { s.stop(); } catch { /* done */ } } try { o.gain.disconnect(); } catch { /* gone */ } o.gone = true; }
    this.old = this.old.filter((o) => !o.gone);
    if (this.state === 'danger') this.tension();
  }
}
export const Music = new MusicDirector();

Sfx.onReady.push(() => Music.setup());
Sfx.onShared.push(() => Music.update());
setInterval(() => Music.update(), 200);   // keeps the loop scheduled while the tab is in the background
