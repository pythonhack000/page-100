/**
 * scripts/build-data/fetch-weather.ts
 *
 * Weather fetcher for the data build (US-12, US-13). Node only, not bundled
 * into the site. Writes weather.json, or keeps the previous file marked stale.
 */

import { CITIES, DATA_DIR, FETCH_TIMEOUT_MS } from './config.ts';
import type { CityConfig } from './config.ts';
import { fitWeather } from './fit.ts';
import { fetchText, readJsonIfPresent, writeJson } from './io.ts';
import type { RunResult } from './io.ts';
import type { WeatherCity, WeatherDay, WeatherFile } from '../../src/data/types.ts';

export interface MappedWeather {
  readonly d: string;
  readonly cities: WeatherCity[];
  // '<name>: <reason>' for each city other than the first that was skipped.
  readonly dropped: string[];
}

type FetchLike = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

const DAYS = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`weather: ${what} is missing`);
  }
  return value;
}

// Rounds to an integer. Throws on anything that is not a finite number.
// `+ 0` turns -0 into 0 so the stored value never prints as "-0".
function whole(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`weather: ${what} is not a finite number`);
  }
  return Math.round(value) + 0;
}

function dailyArray(daily: Record<string, unknown>, key: string, what: string): readonly unknown[] {
  const list = daily[key];
  if (!Array.isArray(list) || list.length < DAYS) {
    throw new Error(`weather: ${what} ${key} has fewer than ${DAYS} days`);
  }
  return list;
}

// True for a string that is `YYYY-MM-DD` and a real calendar date.
function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function mapCity(entry: unknown, config: CityConfig): WeatherCity {
  const what = config.name;
  const city = requireRecord(entry, what);
  const current = requireRecord(city['current'], `${what} current`);
  const daily = requireRecord(city['daily'], `${what} daily`);

  const maxes = dailyArray(daily, 'temperature_2m_max', what);
  const mins = dailyArray(daily, 'temperature_2m_min', what);
  const codes = dailyArray(daily, 'weather_code', what);

  const days: WeatherDay[] = [];
  for (let i = 0; i < DAYS; i += 1) {
    days.push([
      whole(maxes[i], `${what} max ${i}`),
      whole(mins[i], `${what} min ${i}`),
      whole(codes[i], `${what} code ${i}`),
    ]);
  }

  const times = daily['time'];
  const date: unknown = Array.isArray(times) ? times[0] : undefined;
  if (!isCalendarDate(date)) {
    throw new Error(`weather: ${what} daily.time[0] is not a YYYY-MM-DD date`);
  }

  return [
    config.name,
    whole(current['temperature_2m'], `${what} temperature`),
    whole(current['wind_speed_10m'], `${what} wind`),
    whole(current['relative_humidity_2m'], `${what} humidity`),
    whole(current['weather_code'], `${what} weather code`),
    days,
    date,
  ];
}

// Accepts an array (one object per city, request order) or one object for one city.
// Names come from the config. `d` is daily.time[0] of the first city.
export function mapOpenMeteo(json: unknown, cities: readonly CityConfig[]): MappedWeather {
  const entries: readonly unknown[] = Array.isArray(json) ? json : [json];
  if (cities.length === 0 || entries.length < cities.length) {
    throw new Error(`weather: expected ${cities.length} cities, got ${entries.length}`);
  }

  // City 0 is the default city: any fault in it throws, so the fetch fails.
  // Any other city with a fault is skipped and reported in `dropped`.
  const mapped: WeatherCity[] = [];
  const dropped: string[] = [];
  cities.forEach((config, i) => {
    if (i === 0) {
      mapped.push(mapCity(entries[i], config));
      return;
    }
    try {
      mapped.push(mapCity(entries[i], config));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      dropped.push(`${config.name}: ${reason}`);
    }
  });

  const first = requireRecord(entries[0], 'first city');
  const time = requireRecord(first['daily'], 'first city daily')['time'];
  const d = Array.isArray(time) ? time[0] : undefined;
  if (typeof d !== 'string' || d === '') {
    throw new Error('weather: first city daily.time[0] is missing');
  }

  return { d, cities: mapped, dropped };
}

export function buildWeatherFile(mapped: MappedWeather, updated: string): WeatherFile {
  return { v: 1, updated, stale: false, d: mapped.d, cities: mapped.cities };
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function buildUrl(cities: readonly CityConfig[]): string {
  const lat = cities.map((c) => String(c.lat)).join(',');
  const lon = cities.map((c) => String(c.lon)).join(',');
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&forecast_days=5&wind_speed_unit=ms&timezone=auto'
  );
}

async function buildFresh(fetchFn: FetchLike, now: Date): Promise<WeatherFile> {
  // Adapts the narrow FetchLike type to the signature fetchText expects.
  const adapted: typeof fetch = (input, init) =>
    fetchFn(String(input), init?.signal ? { signal: init.signal } : undefined);
  const body = await fetchText(buildUrl(CITIES), FETCH_TIMEOUT_MS, adapted);
  const json: unknown = JSON.parse(body);
  const mapped = mapOpenMeteo(json, CITIES);
  if (mapped.dropped.length > 0) {
    console.log(`weather: dropped ${mapped.dropped.join('; ')}`);
  }
  const built = buildWeatherFile(mapped, isoSeconds(now));
  const fitted = fitWeather(built);
  if (fitted.dropped.length > 0) {
    console.log(`weather: dropped ${fitted.dropped.join('; ')}`);
  }
  return fitted.file;
}

export async function run(options: {
  fetchFn?: FetchLike;
  dir?: string;
  now?: Date;
}): Promise<RunResult> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const dir = options.dir ?? DATA_DIR;
  const now = options.now ?? new Date();
  const path = `${dir}/weather.json`;

  try {
    const file = await buildFresh(fetchFn, now);
    const bytes = writeJson(path, file);
    console.log(`weather: wrote ${bytes} bytes`);
    return 'fresh';
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`weather: fetch failed (${reason})`);
    const previous = readJsonIfPresent(path);
    if (!isRecord(previous)) {
      console.log('weather: no previous file, nothing written');
      return 'missing';
    }
    const bytes = writeJson(path, { ...previous, stale: true });
    console.log(`weather: kept previous file as stale, ${bytes} bytes`);
    return 'stale';
  }
}
