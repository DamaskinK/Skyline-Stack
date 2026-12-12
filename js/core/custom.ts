// Pure configuration and run-spec resolution for Custom mode (S0006 57).
// Replaces the old Endless mode on #sNew: pick location (5 Kosice plots or Newtown), weather (Auto or fixed), and floor target (or Infinite).
// No Three.js, DOM, or storage access here so unit tests run directly in Node.
import { WEATHER, WEATHER_PROFILES } from '../config.js';
import { cityById } from '../levels.js';
import type { BuildingTypeId, DrawKind, Level, Plot, WeatherProfile, WeatherSegment } from '../types.js';

export const CUSTOM_KEY = 'skyline_custom_v1';

export type CustomLocationId = 'terasa' | 'juzna' | 'kulturpark' | 'hlavna-south' | 'cathedral' | 'newtown';
export type CustomWeatherId = 'auto' | DrawKind;
export type CustomTarget = 12 | 16 | 20 | 30 | 50 | null;

export interface CustomConfig {
  location: CustomLocationId;
  weather: CustomWeatherId;
  target: CustomTarget;
}

export interface CustomLocation {
  id: CustomLocationId;
  cityId: 'kosice' | 'newtown';
  plotId: string;
  label: string;
  sub: string;
  buildingType: BuildingTypeId;
  themedKit: boolean;
}

export const CUSTOM_LOCATIONS: readonly CustomLocation[] = Object.freeze([
  { id: 'terasa', cityId: 'kosice', plotId: 'terasa', label: 'Terasa', sub: 'Kosice · Panel', buildingType: 'panel', themedKit: true },
  { id: 'juzna', cityId: 'kosice', plotId: 'juzna', label: 'Juzna trieda', sub: 'Kosice · Panel', buildingType: 'panel', themedKit: true },
  { id: 'kulturpark', cityId: 'kosice', plotId: 'kulturpark', label: 'Kulturpark', sub: 'Kosice · Hotel', buildingType: 'hotel', themedKit: true },
  { id: 'hlavna-south', cityId: 'kosice', plotId: 'hlavna-south', label: 'Business centre', sub: 'Kosice · Office', buildingType: 'office', themedKit: true },
  { id: 'cathedral', cityId: 'kosice', plotId: 'cathedral', label: 'Cathedral square', sub: 'Kosice · Deco', buildingType: 'deco', themedKit: true },
  { id: 'newtown', cityId: 'newtown', plotId: 'plaza', label: 'Newtown', sub: 'Fictional · Plaza', buildingType: 'glass', themedKit: false },
]);

export const CUSTOM_WEATHERS: readonly { id: CustomWeatherId; label: string }[] = Object.freeze([
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: WEATHER.clear.name },
  { id: 'partly', label: WEATHER.partly.name },
  { id: 'overcast', label: WEATHER.overcast.name },
  { id: 'fog', label: WEATHER.fog.name },
  { id: 'drizzle', label: WEATHER.drizzle.name },
  { id: 'rain', label: WEATHER.rain.name },
  { id: 'snow', label: WEATHER.snow.name },
  { id: 'storm', label: WEATHER.storm.name },
]);

export const CUSTOM_TARGETS: readonly { value: CustomTarget; label: string }[] = Object.freeze([
  { value: 12, label: '12' },
  { value: 16, label: '16' },
  { value: 20, label: '20' },
  { value: 30, label: '30' },
  { value: 50, label: '50' },
  { value: null, label: 'Infinite' },
]);

export const DEFAULT_CUSTOM: Readonly<CustomConfig> = Object.freeze({
  location: 'terasa',
  weather: 'auto',
  target: null,
});

const LOCATION_IDS = new Set<string>(CUSTOM_LOCATIONS.map((l) => l.id));
const WEATHER_IDS = new Set<string>(CUSTOM_WEATHERS.map((w) => w.id));
const TARGET_VALUES = new Set<number>([12, 16, 20, 30, 50]);

/** Sanitizes raw storage or partial input into a valid CustomConfig, falling back to DEFAULT_CUSTOM per invalid field. */
export function sanitizeCustom(raw: unknown): CustomConfig {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  let loc = typeof o.location === 'string' ? o.location : '';
  if (loc.startsWith('kosice:')) loc = loc.slice('kosice:'.length);
  if (loc === 'kosice') loc = 'cathedral';
  if (loc === 'plaza') loc = 'newtown';
  const location = (LOCATION_IDS.has(loc) ? loc : DEFAULT_CUSTOM.location) as CustomLocationId;

  const wx = typeof o.weather === 'string' ? o.weather : '';
  const weather = (WEATHER_IDS.has(wx) ? wx : DEFAULT_CUSTOM.weather) as CustomWeatherId;

  let target: CustomTarget = DEFAULT_CUSTOM.target;
  if (o.target === null || o.target === 'infinite') target = null;
  else if (typeof o.target === 'number' && TARGET_VALUES.has(o.target)) target = o.target as CustomTarget;

  return { location, weather, target };
}

export interface CustomRunSpec {
  config: CustomConfig;
  location: CustomLocation;
  cityId: 'kosice' | 'newtown';
  plotId: string;
  city: Level;
  plot: Plot;
  level: Level;
  endless: boolean;
  target: number | null;
  weatherProfile: WeatherProfile | undefined;
  windScale: number;
  buildingType: BuildingTypeId;
  themedPlotId: string | null;
}

/** Resolves a CustomConfig into the concrete city, plot, Run level definition, weather lock/profile, and target. */
export function buildCustomRunSpec(rawCfg: CustomConfig | Partial<CustomConfig> | unknown): CustomRunSpec {
  const config = sanitizeCustom(rawCfg);
  const location = CUSTOM_LOCATIONS.find((l) => l.id === config.location) ?? CUSTOM_LOCATIONS[0];
  const city = cityById(location.cityId);
  if (!city) throw new Error(`Missing city ${location.cityId}`);
  const plot = city.district?.plots.find((p) => p.id === location.plotId);
  if (!plot) throw new Error(`Missing plot ${location.plotId} in ${location.cityId}`);

  const endless = config.target === null;
  const isAuto = config.weather === 'auto';
  const weatherProfile = isAuto ? (WEATHER_PROFILES[location.plotId] ?? WEATHER_PROFILES.endless) : undefined;
  const weather: WeatherSegment[] = isAuto
    ? (plot.weather?.length ? plot.weather : [{ fromFloor: 0, kind: 'clear' }])
    : [{ fromFloor: 0, kind: config.weather as DrawKind }];

  const level: Level = {
    ...city,
    target: config.target ?? 0,
    weather,
    buildingType: plot.buildingType,
    events: [],
  };

  return {
    config,
    location,
    cityId: location.cityId,
    plotId: location.plotId,
    city,
    plot,
    level,
    endless,
    target: config.target,
    weatherProfile,
    windScale: plot.windScale,
    buildingType: plot.buildingType,
    themedPlotId: location.themedKit ? location.plotId : null,
  };
}
