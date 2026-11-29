/**
 * Boundary validation of the four page files (US-02).
 *
 * Each parser takes untrusted input and returns a typed file or `null`.
 * None of them throws. Text fields are reduced to printable ASCII, because
 * the JSON is untrusted even though the data build already cleaned it.
 */

import type {
  NewsFeed,
  NewsFile,
  RatesFile,
  WeatherCity,
  WeatherDay,
  WeatherFile,
  WeightsFile,
} from './types.ts';
import { sanitise } from '../pages/text.ts';

const MAX_HEADLINE_CHARS = 120;
const MAX_CITY_NAME_CHARS = 14;
const MAX_CITIES = 9;
const FORECAST_DAYS = 5;
const MAX_CODE_CHARS = 8;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

interface Meta {
  readonly updated: string;
  readonly stale: boolean;
}

/** Checks `v`, `updated` and `stale`. */
function readMeta(o: Record<string, unknown>): Meta | null {
  const { v, updated, stale } = o;
  if (v !== 1 || typeof updated !== 'string' || typeof stale !== 'boolean') {
    return null;
  }
  return { updated, stale };
}

function readNumberTable(x: unknown): Record<string, number> | null {
  if (!isRecord(x)) {
    return null;
  }
  const out: Record<string, number> = {};
  for (const key of Object.keys(x)) {
    const value = x[key];
    if (key === '__proto__' || key.length === 0 || key.length > MAX_CODE_CHARS) {
      return null;
    }
    if (!isFiniteNumber(value)) {
      return null;
    }
    out[key] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

function readFeed(x: unknown): NewsFeed | null {
  if (!isRecord(x)) {
    return null;
  }
  const { p, sec, src, h } = x;
  if (!isFiniteNumber(p) || !Number.isInteger(p) || p < 101 || p > 109) {
    return null;
  }
  if (typeof sec !== 'string' || typeof src !== 'string' || !Array.isArray(h)) {
    return null;
  }
  const headlines: string[] = [];
  for (const item of h as unknown[]) { // narrowed to an array above; elements are checked below
    if (typeof item !== 'string' || item.length > MAX_HEADLINE_CHARS) {
      return null;
    }
    headlines.push(sanitise(item));
  }
  return { p, sec: sanitise(sec), src: sanitise(src), h: headlines };
}

export function parseNews(input: unknown): NewsFile | null {
  try {
    if (!isRecord(input)) {
      return null;
    }
    const meta = readMeta(input);
    if (meta === null || !Array.isArray(input.feeds)) {
      return null;
    }
    const feeds: NewsFeed[] = [];
    for (const item of input.feeds as unknown[]) { // narrowed to an array above; elements are checked below
      const feed = readFeed(item);
      if (feed === null) {
        return null;
      }
      feeds.push(feed);
    }
    return { v: 1, updated: meta.updated, stale: meta.stale, feeds };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Weather
// ---------------------------------------------------------------------------

function readDay(x: unknown): WeatherDay | null {
  if (!Array.isArray(x) || x.length !== 3) {
    return null;
  }
  const [max, min, code] = x as unknown[]; // length checked above; elements are checked below
  if (!isFiniteNumber(max) || !isFiniteNumber(min) || !isFiniteNumber(code)) {
    return null;
  }
  return [max, min, code];
}

/** True for `YYYY-MM-DD` strings that name a real calendar date. */
function isCalendarDate(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) {
    return false;
  }
  const year = Number(x.slice(0, 4));
  const month = Number(x.slice(5, 7));
  const day = Number(x.slice(8, 10));
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function readCity(x: unknown): WeatherCity | null {
  if (!Array.isArray(x) || (x.length !== 6 && x.length !== 7)) {
    return null;
  }
  const [name, temp, wind, humidity, code, days, date] = x as unknown[]; // length checked above; elements are checked below
  if (x.length === 7 && !isCalendarDate(date)) {
    return null;
  }
  if (typeof name !== 'string' || name.length > MAX_CITY_NAME_CHARS) {
    return null;
  }
  const cleanName = sanitise(name);
  if (cleanName.length === 0) {
    return null;
  }
  if (!isFiniteNumber(temp) || !isFiniteNumber(wind) || !isFiniteNumber(humidity) || !isFiniteNumber(code)) {
    return null;
  }
  if (!Array.isArray(days) || days.length !== FORECAST_DAYS) {
    return null;
  }
  const parsedDays: WeatherDay[] = [];
  for (const d of days as unknown[]) { // narrowed to an array above; elements are checked below
    const day = readDay(d);
    if (day === null) {
      return null;
    }
    parsedDays.push(day);
  }
  if (typeof date === 'string') {
    return [cleanName, temp, wind, humidity, code, parsedDays, date];
  }
  return [cleanName, temp, wind, humidity, code, parsedDays];
}

export function parseWeather(input: unknown): WeatherFile | null {
  try {
    if (!isRecord(input)) {
      return null;
    }
    const meta = readMeta(input);
    if (meta === null || typeof input.d !== 'string' || !Array.isArray(input.cities)) {
      return null;
    }
    if (input.cities.length < 1 || input.cities.length > MAX_CITIES) {
      return null;
    }
    const cities: WeatherCity[] = [];
    for (const item of input.cities as unknown[]) { // narrowed to an array above; elements are checked below
      const city = readCity(item);
      if (city === null) {
        return null;
      }
      cities.push(city);
    }
    return { v: 1, updated: meta.updated, stale: meta.stale, d: input.d, cities };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

export function parseRates(input: unknown): RatesFile | null {
  try {
    if (!isRecord(input)) {
      return null;
    }
    const meta = readMeta(input);
    if (meta === null || !isFiniteNumber(input.t)) {
      return null;
    }
    const r = readNumberTable(input.r);
    if (r === null) {
      return null;
    }
    if (input.prev === undefined) {
      return { v: 1, updated: meta.updated, stale: meta.stale, t: input.t, r };
    }
    const prev = readNumberTable(input.prev);
    if (prev === null) {
      return null;
    }
    return { v: 1, updated: meta.updated, stale: meta.stale, t: input.t, r, prev };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Weights
// ---------------------------------------------------------------------------

export function parseWeights(input: unknown): WeightsFile | null {
  try {
    if (!isRecord(input)) {
      return null;
    }
    const meta = readMeta(input);
    if (meta === null || !Array.isArray(input.files) || !isFiniteNumber(input.total)) {
      return null;
    }
    const files: [string, string, number][] = [];
    for (const item of input.files as unknown[]) { // narrowed to an array above; elements are checked below
      if (!Array.isArray(item) || item.length !== 3) {
        return null;
      }
      const [page, name, bytes] = item as unknown[]; // length checked above; elements are checked below
      if (typeof page !== 'string' || typeof name !== 'string' || !isFiniteNumber(bytes)) {
        return null;
      }
      files.push([sanitise(page), sanitise(name), bytes]);
    }
    return { v: 1, updated: meta.updated, stale: meta.stale, files, total: input.total };
  } catch {
    return null;
  }
}
