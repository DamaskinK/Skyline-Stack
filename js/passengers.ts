// Passengers seen through the windows of the trams (S0007 08): a few figure shapes (js/people/figure.ts), seated and standing, drawn as instanced
// meshes at the places of js/core/passengers.ts. How many ride in each vehicle (trams and buses) is kept there too; the stop life (js/stop-life.ts)
// changes it when people get off and on at a stop. One draw call per shape, no shadows (they are inside). Low quality: a few seated passengers.
// The buses are not drawn with passengers yet: the windows of the bus model (scripts/blender/bus.py) are painted on the body, nothing shows through.
import * as THREE from 'three';
import { buildFigure, makeFigureMaterial } from './people/figure.js';
import { styleFor, skinFor } from './people/styles.js';
import type { Outfit } from './people/styles.js';
import { settings } from './settings.js';
import { FILL, PLACES, Passengers, capOf } from './core/passengers.js';
import type { Vehicle } from './core/passengers.js';

const SCALE = 1.25, THIGH = 0.475;       // the figures' scale in the game (js/fx.ts makePerson); a seated figure's thighs rest this high in its own frame
const SHAPES = { high: [5, 2], medium: [4, 2], low: [2, 0] } as const;       // seated, standing shapes per quality
const LOW_MAX = 4;                                                           // Low: at most this many in a vehicle

/** Deterministic little random for the shapes (every load looks the same). */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const mix = (a: number, b: number): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return (h ^ (h >>> 15)) >>> 0; };

/** How many ride in each vehicle, for the buses and the trams alike (the stop life lets people off and on). */
export const riding = new Passengers();
const ONE = new THREE.Vector3(SCALE, SCALE, SCALE);

export class Riders {
  readonly group = new THREE.Group();
  private sit: THREE.InstancedMesh[] = [];
  private stand: THREE.InstancedMesh[] = [];
  private used: number[] = [];
  private m = new THREE.Matrix4();
  private p = new THREE.Matrix4();
  private readonly low: boolean;

  /** `slots`: how many figures one shape can show at most; `name`: of the meshes (the placement audit skips 'tram…': they ride on rails, js/placement-audit.ts). */
  constructor(slots: number, name = 'passenger', quality = settings.quality) {
    this.group.name = 'passengers';
    this.low = quality === 'low';
    const [ns, nt] = SHAPES[quality as keyof typeof SHAPES] ?? SHAPES.high;
    const st = styleFor('kosice'), skins = skinFor('kosice'), rnd = rng(7), mat = makeFigureMaterial();
    const outfit = (k: number): Outfit => { const list = st.outfits.filter((o) => o.garment !== 'robe' && !(o.scale && o.scale < 1)); return list[k % list.length]; };
    const make = (sit: boolean, k: number): THREE.InstancedMesh => {
      const o = { ...outfit(k * 3 + (sit ? 0 : 1)), sit, coat: k % 2 ? 'jacket' : undefined };
      const im = new THREE.InstancedMesh(buildFigure(o, skins[k % skins.length], rnd), mat, slots);
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.count = 0; im.name = name; this.group.add(im); return im;
    };
    for (let k = 0; k < ns; k++) this.sit.push(make(true, k));
    for (let k = 0; k < nt; k++) this.stand.push(make(false, k));
    this.used = [...this.sit, ...this.stand].map(() => 0);
  }

  /** Start of a frame. */
  begin(): void { this.used.fill(0); }

  /** The passengers of one body of a vehicle. `key`: the vehicle ('b' + slot, 't' + slot); `whole`: its kind (the room in all its bodies);
   *  `M`: the body's matrix. The passengers of an articulated vehicle spread over its bodies by their room. */
  put(key: string, whole: 'bus12' | 'bus18' | 'tram', body: Vehicle, M: THREE.Matrix4): void {
    const cap = capOf(whole), places = PLACES[body], order = FILL[body], all = Math.min(riding.count(key, cap), this.low ? LOW_MAX : cap);
    const front = whole === 'bus12' ? all : Math.round(all * (whole === 'bus18' ? PLACES.bus18_front.length : PLACES.tram_front.length) / cap);
    const n = Math.min(places.length, body === 'bus18_rear' || body === 'tram_rear' ? all - front : front);
    const kh = mix(key.charCodeAt(0), Number(key.slice(1)) || 0);
    for (let i = 0; i < n; i++) {
      const q = places[order[i]], pool = q.sit || !this.stand.length ? this.sit : this.stand;
      if (!q.sit && !this.stand.length) continue;
      const s = mix(kh, order[i]) % pool.length, im = pool[s], idx = (q.sit ? 0 : this.sit.length) + s;
      if (this.used[idx] >= im.instanceMatrix.count) continue;
      const y = q.sit ? q.y - THIGH * SCALE : q.y;
      this.p.makeRotationY(q.rot).setPosition(q.x, y, q.z).scale(ONE);
      im.setMatrixAt(this.used[idx]++, this.m.copy(M).multiply(this.p));
    }
  }

  /** End of a frame: upload (an empty shape is hidden: it costs no draw call). */
  end(): void { [...this.sit, ...this.stand].forEach((im, k) => { im.count = this.used[k]; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; }); }

  dispose(): void { this.group.removeFromParent(); for (const im of [...this.sit, ...this.stand]) { im.geometry.dispose(); im.dispose(); } }
}
