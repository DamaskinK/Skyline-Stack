// Plays the weather (S0036): one source, filter and gain per layer of js/core/weather-sound.ts, all into the sound-effects bus, so volume and mute apply. The filters and
// gains are made once, the first time a layer is heard; a source only runs while its layer is audible. The recordings (wind, rain, city) are used where they are loaded,
// everything else is computed (js/core/sound-bake.ts). No downloads.
import { SOUND } from './config.js';
import { BAKE, bake, crossSeam, type BakeId } from './core/sound-bake.js';
import { LAYERS, newSound, stepSound, thunderFrom, type SoundIn } from './core/weather-sound.js';
import { farness } from './core/lightning.js';
import type { SoundLayer } from './types.js';

interface Voice { f: BiquadFilterNode; g: GainNode; src: AudioBufferSourceNode | null; rec: boolean; quiet: number; norm: number }
const FROM: Record<SoundLayer, BakeId | null> = { city: null, wind: 'pink', rain: 'noise', birds: 'birds', air: 'pink', low: 'pink', whistle: 'noise', fine: 'fine', drops: 'drops', hiss: 'noise', grains: 'grains', hush: 'pink', drip: 'drip', horn: 'horn', cicada: 'cicada' };
const RECORDED: ReadonlySet<SoundLayer> = new Set<SoundLayer>(['wind', 'rain', 'city']);
const STEP = 1 / 15;                       // s between two updates of the levels: the gains glide between them

const LOOPS = new WeakMap<AudioBuffer, [number, number]>();      // where each recording loops; its ends are joined once, in place

export class WeatherSound {
  readonly state = newSound();
  private voices: (Voice | null)[] = LAYERS.map(() => null);
  private baked: Partial<Record<BakeId, AudioBuffer>> = {};
  private acc = STEP; private fresh = true;
  /** `recording(id)`: a decoded file of the shared sound list, or undefined while it is not there. */
  constructor(private c: BaseAudioContext, private dest: AudioNode, private recording: (id: string) => AudioBuffer | undefined) {}

  /** Per frame. `instant`: the scene was cut, no fade from the last weather. */
  update(dt: number, i: SoundIn, instant = false): void {
    this.acc += dt; if (instant) this.fresh = true; if (this.acc < STEP) return;
    stepSound(this.state, this.acc, i, this.fresh); this.fresh = false; const dtl = this.acc; this.acc = 0;
    let baked = false;
    for (let l = 0; l < LAYERS.length; l++) {
      const v = this.state.level[l], on = v > 2e-5; let q = this.voices[l];
      if (!q && !on) continue;
      if (!q) { const id = FROM[LAYERS[l]]; if (id && !this.baked[id]) { if (baked) continue; baked = true; } q = this.voices[l] = this.make(LAYERS[l]); }       // at most one loop is computed per step
      const rec = RECORDED.has(LAYERS[l]) ? this.recording(LAYERS[l]) : undefined, swap = !!rec && !!q.src && !q.rec;                                             // the recording arrived: fade the stand-in out, then start it
      if (on && !swap) { q.quiet = 0; if (!q.src) this.start(l, q, rec); } else q.quiet += dtl;
      if (q.src) {
        q.g.gain.setTargetAtTime(on && !swap ? v * q.norm : 0, this.c.currentTime, on ? 0.22 : 0.16);
        q.f.frequency.setTargetAtTime(this.state.freq[l], this.c.currentTime, 0.25);
        if (q.quiet > 1.4) { q.src.stop(); q.src.disconnect(); q.src = null; }                                                                                  // nothing runs in silence
      }
    }
  }
  /** How many sources run now (for the checks). */
  running(): string[] { return LAYERS.filter((_, l) => this.voices[l]?.src); }

  private make(layer: SoundLayer): Voice {
    const c = this.c, f = c.createBiquadFilter(), g = c.createGain(), s = SOUND.filter[layer]; f.type = s[2]; f.Q.value = s[3]; f.frequency.value = s[0]; g.gain.value = 0;
    f.connect(g).connect(this.dest); return { f, g, src: null, rec: false, quiet: 0, norm: 1 };
  }
  private start(l: number, q: Voice, rec: AudioBuffer | undefined): void {
    const layer = LAYERS[l], id = FROM[layer], b = rec ?? (id ? this.loop(id) : undefined); if (!b) return;
    const s = this.c.createBufferSource(); s.buffer = b; s.loop = true;
    const p = rec ? this.seam(rec) : [0, b.length], a = p[0] / b.sampleRate, z = p[1] / b.sampleRate; if (rec) { s.loopStart = a; s.loopEnd = z; }
    q.norm = SOUND.norm[rec ? `${layer}Rec` : layer] ?? 10; q.rec = !!rec; s.connect(q.f); q.g.gain.cancelScheduledValues(0); q.g.gain.setValueAtTime(0, this.c.currentTime);
    s.start(0, layer === 'horn' ? 0 : a + (z - a) * ((l * 0.37 + this.state.clock * 0.13) % 1)); q.src = s;                                                                 // somewhere in the loop, never the same place
  }
  private loop(id: BakeId): AudioBuffer { let b = this.baked[id]; if (!b) { const d = bake(id); b = this.baked[id] = this.c.createBuffer(1, d.length, BAKE[id].sr); b.copyToChannel(d, 0); } return b; }
  private seam(b: AudioBuffer): [number, number] { let p = LOOPS.get(b); if (!p) { p = crossSeam(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), Math.floor(b.sampleRate * 0.5)); LOOPS.set(b, p); } return p; }

  /** The thunder of a strike `dist` metres away, called when the sound arrives. False when the recording is not there. */
  thunder(dist: number): boolean {
    const b = this.recording('thunder'); if (!b) return false;
    const c = this.c, far = farness(dist), w = thunderFrom(far), t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.playbackRate.value = w.rate; f.type = 'lowpass'; f.frequency.value = w.cut;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(w.gain, t + w.rise); g.gain.setTargetAtTime(0, t + 4.5, 1.6); s.connect(f).connect(g).connect(this.dest); s.start(t, w.from); s.stop(t + 13); return true;
  }
}
