/*
 * File:    js/assets.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Loading of level assets by manifest (GLB, HDR, textures, audio, JSON, binary).
 */
// Level assets: each level lists its files in assets/levels/<id>/manifest.json and they load on demand.
// Manifest: { "level": "<id>", "assets": [{ "id", "type": "hdri" | "gltf" | "texture" | "audio" | "json", "url", "bytes", "required"? }] }
// URLs are relative to the page. Loaded files are cached by URL, so a level loads only once per visit.
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { aniso } from './aniso.js';
import { settings } from './settings.js';

export type AssetType = 'hdri' | 'gltf' | 'texture' | 'audio' | 'json' | 'binary';
export interface AssetEntry { id: string; type: AssetType; url: string; bytes?: number; required?: boolean }
export interface AssetError { id: string; url: string; message: string }
// A loaded file: a texture, a glTF scene, parsed JSON or audio bytes, depending on the entry's type; callers know which.
export type AssetValue = unknown;
export interface LoadResult { assets: Record<string, AssetValue>; errors: AssetError[] }
const errorMessage = (e: unknown): string => (e instanceof Error && e.message) || String(e);

const cache = new Map<string, Promise<AssetValue>>();
/** S0010 01: textures of a loaded model get the anisotropic filtering of the ground and facades (Medium and High; Low keeps the default and stays phone-cheap). */
function sharpen<T extends { scene: THREE.Object3D }>(g: T): T {
  if (settings.quality === 'low') return g;
  const a = aniso();
  g.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture && (v as THREE.Texture).anisotropy < a) (v as THREE.Texture).anisotropy = a;
  });
  return g;
}
const gltf = new GLTFLoader(), rgbe = new RGBELoader(), tex = new THREE.TextureLoader();
// Draco-compressed GLB (models built in Blender, scripts/blender/); the decoder is vendored in vendor/draco/ (scripts/vendor-addons.mjs)
const draco = new DRACOLoader().setDecoderPath('vendor/draco/');          // relative to the page, like every asset URL
gltf.setDRACOLoader(draco);

// A whole glTF (scene and animation clips), loaded once: `loadOne` keeps only the scene, characters need their clips (the foreman, S0006 07).
const gltfCache = new Map<string, Promise<GLTF>>();
export function loadGltf(url: string): Promise<GLTF> {
  let p = gltfCache.get(url);
  if (!p) { p = gltf.loadAsync(url).then(sharpen); p.catch(() => gltfCache.delete(url)); gltfCache.set(url, p); }
  return p;
}

// Loads a fresh, independent GLTF instance per caller (skinned characters like foreman.glb cannot share one scene node across multiple mixers/renderers).
const gltfBytesCache = new Map<string, Promise<ArrayBuffer>>();
export function loadFreshGltf(url: string): Promise<GLTF> {
  let p = gltfBytesCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); });
    p.catch(() => gltfBytesCache.delete(url));
    gltfBytesCache.set(url, p);
  }
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  return p.then((buf) => gltf.parseAsync(buf.slice(0), base)).then(sharpen);
}

function loadOne(a: Pick<AssetEntry, 'type' | 'url'>, onBytes: (loaded: number) => void): Promise<AssetValue> {
  const progress = (e: ProgressEvent) => onBytes(e.loaded || 0);
  switch (a.type) {
    case 'hdri': return rgbe.loadAsync(a.url, progress).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; });
    case 'gltf': return gltf.loadAsync(a.url, progress).then((g) => sharpen(g).scene);
    case 'texture': return tex.loadAsync(a.url, progress).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t; });
    case 'json': return fetch(a.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    case 'binary': return fetch(a.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); });
    case 'audio': return fetch(a.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => { onBytes(b.byteLength); return b; });
    default: return Promise.reject(new Error(`unknown asset type "${a.type}"`));
  }
}

// Loads every asset of a level. onProgress(fraction 0..1). Resolves to { assets: { id: value }, errors: [{ id, url, message }] }.
// A failed optional asset is reported in `errors` and left out; a failed required asset (or manifest) rejects.
// onLate(id, value) receives the audio files when they arrive: the level does not wait for them.
export function loadLevelAssets(level: string, onProgress: (fraction: number) => void = () => {}, onLate: ((id: string, value: AssetValue) => void) | null = null): Promise<LoadResult> {
  return loadManifest(`assets/levels/${level}/manifest.json`, onProgress, `level "${level}"`, onLate);
}

// Same loader for any manifest file, e.g. the shared audio list (assets/audio/manifest.json).
const manifestCache = new Map<string, Promise<{ assets?: AssetEntry[] }>>();
export async function loadManifest(url: string, onProgress: (fraction: number) => void = () => {}, label = url, onLate: ((id: string, value: AssetValue) => void) | null = null): Promise<LoadResult> {
  let mp = manifestCache.get(url);
  if (!mp) {
    mp = fetch(url).then((res) => { if (!res.ok) throw new Error(`No asset list for ${label} (HTTP ${res.status})`); return res.json() as Promise<{ assets?: AssetEntry[] }>; });
    mp.catch(() => manifestCache.delete(url));
    manifestCache.set(url, mp);
  }
  const manifest = await mp;
  const all = manifest.assets || [];
  const list = onLate ? all.filter((a) => a.type !== 'audio') : all;   // with onLate, audio is not waited for
  const total = list.reduce((s, a) => s + (a.bytes || 1), 0) || 1;
  const got = new Map<string, number>();
  const report = () => onProgress(Math.min(1, [...got.values()].reduce((s, v) => s + v, 0) / total));
  const assets: Record<string, AssetValue> = {}, errors: AssetError[] = [];
  report();
  if (onLate) for (const a of all) if (a.type === 'audio') {
    if (!cache.has(a.url)) cache.set(a.url, loadOne(a, () => {}));
    (cache.get(a.url) as Promise<AssetValue>).then((v) => onLate(a.id, v), () => cache.delete(a.url));
  }
  await Promise.all(list.map(async (a) => {
    try {
      if (!cache.has(a.url)) cache.set(a.url, loadOne(a, (b) => { got.set(a.id, Math.min(b, a.bytes || b)); report(); }));
      assets[a.id] = await (cache.get(a.url) as Promise<AssetValue>);
    } catch (e) {
      cache.delete(a.url);
      errors.push({ id: a.id, url: a.url, message: errorMessage(e) });
      if (a.required) throw new Error(`Could not load ${a.url}: ${errorMessage(e)}`);
    } finally { got.set(a.id, a.bytes || 1); report(); }
  }));
  return { assets, errors };
}

// One compact OpenStreetMap extract per district plot (assets/levels/<city>/plots/<plot>.json, made by scripts/build-osm-level.mjs <city> plots).
export function loadPlotExtract(city: string, plotId: string): Promise<AssetValue> {
  const url = `assets/levels/${city}/plots/${plotId}.json`;
  if (!cache.has(url)) cache.set(url, loadOne({ type: 'json', url }, () => {}));
  return (cache.get(url) as Promise<AssetValue>).catch((e) => { cache.delete(url); throw e; });
}
