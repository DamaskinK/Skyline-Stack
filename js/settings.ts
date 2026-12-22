/*
 * File:    js/settings.ts
 * Project: Skyline Stack, semester project, course Computer Graphics
 * Author:  Kostiantyn Damaskin
 * Version: 2.0.0
 * Date:    2026-12-21
 * Purpose: Player settings and progress in localStorage.
 */
// Player settings and progress, kept in this browser's localStorage.
const KEY = 'skyline_settings_v2';
const PROGRESS = 'skyline_progress_v3';
const DISTRICT = campaign === 'xmas' ? XMAS_DISTRICT_KEY : 'skyline_district_v1';   // S0012 01: the Christmas campaign keeps its own progress and story lines
const LAST_CITY = 'skyline_last_city_v1';
export const NAME_KEY = 'skyline_name_v1';
import { isLang, useLanguage } from './strings.js';
import { PRESETS, effectiveGfx, sanitizeGfx, type Gfx } from './core/gfx.js';
import type { DistrictProgress, PlotResult, EndlessEntry, Progress, QualityId, Settings } from './types.js';
import { sanitize, recordLevel, recordEndless } from './core/stars.js';
import { LEVELS, levelById, cityById, nextLevel } from './levels.js';
import { sanitize as sanitizeTutorial, TUTORIAL_KEY, type TutStored } from './core/tutorial.js';
import { sanitize as sanitizeStory, STORY_KEY, type StoryStored } from './core/story.js';
import { campaign } from './campaign.js';
import { XMAS_DISTRICT_KEY, XMAS_STORY_KEY, UNLOCK_KEY, xmasUnlocked } from './core/xmas-campaign.js';
import { sanitizeMode } from './core/christmas.js';
import { sanitizeCustom, CUSTOM_KEY, type CustomConfig } from './core/custom.js';
import { sanitizeDistrict, recordCityPlot, migrateFromLevels, cityProgress } from './core/district-progress.js';

const DEFAULTS: Settings = { lang: 'en', difficulty: 'normal', sfx: 0.7, music: 0.35, quality: 'medium', custom: false, gfx: { ...PRESETS.medium }, shake: true, hints: true, muted: false, camera: 0, xmas: 'off' };

function read(key: string): unknown { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } }
function write(key: string, v: unknown): void { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked: settings last for this visit only */ } }

// The game used to be called Tower Bloxx 3D and stored its data under "tb3d_*" keys. The first load under the new name
// copies each old value to its new key (once, only when the new key is empty) so no progress is lost; the old keys stay untouched.
const OLD_KEYS: Record<string, string> = { tb3d_settings_v2: KEY, tb3d_progress_v3: PROGRESS, tb3d_district_v1: 'skyline_district_v1', tb3d_name: NAME_KEY };
export function migrateOldKeys(): void {
  try {
    for (const [old, now] of Object.entries(OLD_KEYS)) {
      const v = localStorage.getItem(old);
      if (v !== null && localStorage.getItem(now) === null) localStorage.setItem(now, v);
    }
  } catch { /* storage blocked: nothing to carry over */ }
}
migrateOldKeys();

export const settings: Settings = { ...DEFAULTS, ...((read(KEY) as Partial<Settings> | null) || {}) };
if (!(settings.quality in PRESETS)) settings.quality = DEFAULTS.quality;
if (!isLang(settings.lang)) settings.lang = DEFAULTS.lang;
settings.xmas = sanitizeMode(settings.xmas); settings.custom = settings.custom === true; settings.gfx = sanitizeGfx(settings.gfx, PRESETS[settings.quality]);   // storage can hold anything
const listeners: SettingsListener[] = [];
export type SettingsListener = <K extends keyof Settings>(key: K, value: Settings[K]) => void;
export function onSettings(fn: SettingsListener): void { listeners.push(fn); }
// S0037: the texts are in the stored language before any module of the page shows one, and follow the setting at once
useLanguage(settings.lang);
onSettings((k) => { if (k === 'lang') useLanguage(settings.lang); });
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void { settings[k] = v; write(KEY, settings); for (const fn of listeners) fn(k, v); }

// Graphics (S0006 23). A preset copies its fields into `gfx`; changing one field keeps the rest and switches to Custom.
export function gfx(): Gfx { return effectiveGfx(settings.quality, settings.custom, settings.gfx); }
export function pickPreset(q: QualityId): void { settings.gfx = { ...PRESETS[q] }; settings.custom = false; setSetting('quality', q); }
export function setGfx<K extends keyof Gfx>(k: K, v: Gfx[K]): void { settings.gfx = { ...gfx(), [k]: v }; settings.custom = true; setSetting('gfx', settings.gfx); }
export function enterCustom(): void { settings.gfx = gfx(); setSetting('custom', true); }

// Progress (best stars, best height, opened levels, Endless scores per city) lives under its own versioned key.
// The old City-score key tb3d_scores_v2 is never read, so a bad or old value cannot break the game.
export function loadProgress(): Progress { return sanitize(read(PROGRESS)); }
function saveProgress(p: Progress): Progress { write(PROGRESS, p); return p; }
export function saveLevelResult(levelId: string, stars: number, height: number): Progress { return saveProgress(recordLevel(loadProgress(), LEVELS, levelId, { stars, height })); }
export function loadScores(cityId = 'kosice'): EndlessEntry[] { return loadProgress().endless[cityId] || []; }
export function addScore(cityId: string, entry: EndlessEntry): EndlessEntry[] | undefined { return saveProgress(recordEndless(loadProgress(), cityId, entry)).endless[cityId]; }
export function resetScores(): void { const p = loadProgress(); p.endless = {}; saveProgress(p); }

// District progress (S0002): per city, per plot. Own versioned key; the S0001 key above stays as it is (Endless scores
// and level stars still live there). The first load without district data carries Kosice level progress onto its last plot.
export function loadDistrictProgress(): DistrictProgress {
  const p = sanitizeDistrict(read(DISTRICT));
  const kosice = levelById('kosice')?.district;
  if (!kosice) throw new Error('levels.js has no Kosice district');
  return campaign === 'xmas' ? p : migrateFromLevels(p, loadProgress(), 'kosice', kosice);   // the old level progress belongs to the normal campaign
}
// The tutorial with the foreman (S0006 07): seen or not, under its own key.
export function loadTutorialSeen(): TutStored { return sanitizeTutorial(read(TUTORIAL_KEY)); }
export function saveTutorialSeen(t: TutStored): void { write(TUTORIAL_KEY, t); }
// The story with the foreman (S0006 08): the lines that were shown, under their own key.
export function loadStorySeen(): StoryStored { return sanitizeStory(read(campaign === 'xmas' ? XMAS_STORY_KEY : STORY_KEY)); }
export function saveStorySeen(t: StoryStored): void { write(campaign === 'xmas' ? XMAS_STORY_KEY : STORY_KEY, t); if (campaign !== 'xmas') isXmasUnlocked(); }
/** S0012 01: is Christmas Kosice open: the epilogue was seen in the normal story (old saves too), or it was unlocked before. The unlock is stored, so a story replay does not close it again. */
export function isXmasUnlocked(): boolean {
  const open = xmasUnlocked(sanitizeStory(read(STORY_KEY)), read(UNLOCK_KEY) === true);
  if (open && read(UNLOCK_KEY) !== true) write(UNLOCK_KEY, true);
  return open;
}
// Custom mode selection (S0006 57): location, weather, floor target under skyline_custom_v1.
export function loadCustomConfig(): CustomConfig { return sanitizeCustom(read(CUSTOM_KEY)); }
export function saveCustomConfig(cfg: CustomConfig): void { write(CUSTOM_KEY, sanitizeCustom(cfg)); }
// The city of the last started game: the main menu flies over it next time.
export function loadLastCity(): string | null { const v = read(LAST_CITY); return typeof v === 'string' ? v : null; }
export function saveLastCity(id: string): void { write(LAST_CITY, id); }
export function saveDistrictResult(cityId: string, plotId: string, result: PlotResult) {
  const district = cityById(cityId)?.district;
  if (!district) throw new Error(`no district for city ${cityId}`);
  const next = recordCityPlot(loadDistrictProgress(), cityId, district, plotId, result, nextLevel(cityId)?.id || null);
  write(DISTRICT, next);
  return cityProgress(next, cityId);
}
