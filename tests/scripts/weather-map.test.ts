/**
 * tests/scripts/weather-map.test.ts
 *
 * Weather fetcher for the data build (US-12, US-13), task 58 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/fetch-weather.ts exists.
 *
 * Signatures follow design section 7.3:
 *   mapOpenMeteo(json, cities) -> { d, cities: WeatherCity[] }
 *     accepts an array response (one object per city, request order) or a
 *     single object for one city; rounds every value to an integer; throws on
 *     any missing or non-finite value; `d` is the first city's daily.time[0].
 *   buildWeatherFile(mapped, updated) -> WeatherFile
 *
 * The design does not fix the signature of run(), so this test fixes it the
 * same way tests/scripts/rss.test.ts does for the news fetcher:
 *   run({ fetchFn, dir, now? }) -> Promise<'fresh' | 'stale' | 'missing'>
 *     fetchFn  fake fetch used for the request
 *     dir      directory that receives weather.json (a temp directory here)
 *     now      Date used for `updated` (defaults to the current time)
 * run() reads the cities from config.ts (nine, Dushanbe first).
 */

import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Node built-ins (no @types/node in this project, see tests/scripts/io.test.ts)
// ---------------------------------------------------------------------------

interface NodeFs {
  readonly mkdtempSync: (prefix: string) => string;
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
  readonly rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
  readonly writeFileSync: (path: string, data: string) => void;
  readonly existsSync: (path: string) => boolean;
  readonly readdirSync: (path: string) => string[];
}

interface NodeOs {
  readonly tmpdir: () => string;
}

interface NodePath {
  readonly join: (...parts: string[]) => string;
}

async function loadBuiltin<T>(specifier: string): Promise<T> {
  // Type assertion: the dynamic import is untyped; the caller supplies the
  // minimal interface that matches the built-in module.
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } =
  await loadBuiltin<NodeFs>('node:fs');
const { tmpdir } = await loadBuiltin<NodeOs>('node:os');
const { join } = await loadBuiltin<NodePath>('node:path');

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface CityConfigShape {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
}

type WeatherDayShape = readonly [number, number, number];
type WeatherCityShape = readonly [
  string,
  number,
  number,
  number,
  number,
  readonly WeatherDayShape[],
  date?: string,
];

interface MappedShape {
  readonly d: string;
  readonly cities: readonly WeatherCityShape[];
}

interface WeatherFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly d: string;
  readonly cities: readonly WeatherCityShape[];
}

type FakeFetch = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

type RunResult = 'fresh' | 'stale' | 'missing';

interface FetchWeatherExports {
  readonly mapOpenMeteo: (json: unknown, cities: readonly CityConfigShape[]) => MappedShape;
  readonly buildWeatherFile: (mapped: MappedShape, updated: string) => WeatherFileShape;
  readonly run: (options: {
    fetchFn: FakeFetch;
    dir: string;
    now?: Date;
  }) => Promise<RunResult>;
}

const subject = await loadIfPresent<FetchWeatherExports>('/scripts/build-data/fetch-weather.ts');

// ---------------------------------------------------------------------------
// Open-Meteo response builders
// ---------------------------------------------------------------------------

// Mutable on purpose: tests clone a valid city and break one field.
interface OmCity {
  latitude: number;
  longitude: number;
  current: {
    temperature_2m: unknown;
    relative_humidity_2m: unknown;
    weather_code: unknown;
    wind_speed_10m: unknown;
  };
  daily: {
    time: unknown[];
    weather_code: unknown[];
    temperature_2m_max: unknown[];
    temperature_2m_min: unknown[];
  };
}

const CITIES: readonly CityConfigShape[] = [
  { name: 'Dushanbe', lat: 38.56, lon: 68.77 },
  { name: 'Khujand', lat: 40.28, lon: 69.62 },
  { name: 'Bokhtar', lat: 37.84, lon: 68.78 },
  { name: 'Kulob', lat: 37.91, lon: 69.78 },
  { name: 'Khorog', lat: 37.49, lon: 71.55 },
  { name: 'Tashkent', lat: 41.3, lon: 69.24 },
  { name: 'Almaty', lat: 43.24, lon: 76.89 },
  { name: 'Moscow', lat: 55.76, lon: 37.62 },
  { name: 'Istanbul', lat: 41.01, lon: 28.98 },
];

function dayString(offset: number, base = 29): string {
  return `2026-11-${String(base + offset).padStart(2, '0')}`;
}

// City i gets values that round to known integers:
//   now:  temp i + 0.4 -> i, wind i + 0.6 -> i + 1, humidity 50 + i + 0.2 -> 50 + i, code 3
//   day j: max 10 + i + j + 0.4 -> 10 + i + j, min -5 + i + j + 0.4 -> -5 + i + j, code 61
// The first day differs per city (29 + i) to show that `d` comes from city 0.
function omCity(i: number): OmCity {
  const days = [0, 1, 2, 3, 4];
  return {
    latitude: CITIES[i]?.lat ?? 0,
    longitude: CITIES[i]?.lon ?? 0,
    current: {
      temperature_2m: i + 0.4,
      relative_humidity_2m: 50 + i + 0.2,
      weather_code: 3,
      wind_speed_10m: i + 0.6,
    },
    daily: {
      time: days.map((j) => (i === 0 ? dayString(j) : `2026-12-0${(i % 9) + 1}`)),
      weather_code: days.map(() => 61),
      temperature_2m_max: days.map((j) => 10 + i + j + 0.4),
      temperature_2m_min: days.map((j) => -5 + i + j + 0.4),
    },
  };
}

function omArray(count = 9): OmCity[] {
  return Array.from({ length: count }, (_, i) => omCity(i));
}

function expectedCity(i: number): WeatherCityShape {
  const name = CITIES[i]?.name ?? '';
  const days: WeatherDayShape[] = [0, 1, 2, 3, 4].map(
    (j): WeatherDayShape => [10 + i + j, -5 + i + j, 61],
  );
  // The 7th element is the city's own daily.time[0] (design section 3.2), see omCity.
  const date = i === 0 ? dayString(0) : `2026-12-0${(i % 9) + 1}`;
  return [name, i, i + 1, 50 + i, 3, days, date];
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

// ---------------------------------------------------------------------------
// Fake fetch helpers
// ---------------------------------------------------------------------------

function respondJson(status: number, body: unknown): FakeFetch {
  return () => Promise.resolve(new Response(JSON.stringify(body), { status }));
}

function respondText(status: number, body: string): FakeFetch {
  return () => Promise.resolve(new Response(body, { status }));
}

function failNetwork(): FakeFetch {
  return () => Promise.reject(new TypeError('fetch failed'));
}

const NOW = new Date(Date.UTC(2026, 10, 29, 15, 30, 0));
const NOW_ISO = '2026-11-29T15:30:00Z';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('fetch-weather', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FetchWeatherExports => {
    if (subject === null) {
      throw new Error('fetch-weather module is missing');
    }
    return subject;
  };

  describe('mapOpenMeteo', () => {
    it('maps an array response of nine cities, in request order', () => {
      const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
      expect(mapped.cities).toHaveLength(9);
      expect(mapped.cities).toEqual(CITIES.map((_, i) => expectedCity(i)));
    });

    it('takes city names from the config, not from the response', () => {
      const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
      expect(mapped.cities.map((c) => c[0])).toEqual(CITIES.map((c) => c.name));
    });

    it('maps a single-object response for one city', () => {
      const first = CITIES.slice(0, 1);
      const mapped = mod().mapOpenMeteo(omCity(0), first);
      expect(mapped.cities).toEqual([expectedCity(0)]);
      expect(mapped.d).toBe('2026-11-29');
    });

    it('maps a one-element array the same way as a single object', () => {
      const first = CITIES.slice(0, 1);
      expect(mod().mapOpenMeteo([omCity(0)], first)).toEqual(mod().mapOpenMeteo(omCity(0), first));
    });

    it('gives each city five days of [max, min, code]', () => {
      const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
      for (const city of mapped.cities) {
        expect(city[5]).toHaveLength(5);
        for (const day of city[5]) {
          expect(day).toHaveLength(3);
        }
      }
    });

    it('takes d from the first city daily.time[0]', () => {
      const response = omArray(9);
      // Other cities start on later dates (see omCity); only city 0 counts.
      expect(mod().mapOpenMeteo(response, CITIES).d).toBe('2026-11-29');
      const moved = clone(response);
      const firstCity = moved[0];
      if (firstCity === undefined) {
        throw new Error('fixture has no first city');
      }
      firstCity.daily.time = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
      expect(mod().mapOpenMeteo(moved, CITIES).d).toBe('2026-12-31');
    });

    describe('rounding', () => {
      function roundedCity(values: {
        temp: number;
        wind: number;
        humidity: number;
        max: number;
        min: number;
      }): WeatherCityShape {
        const city = omCity(0);
        city.current.temperature_2m = values.temp;
        city.current.wind_speed_10m = values.wind;
        city.current.relative_humidity_2m = values.humidity;
        city.daily.temperature_2m_max = [values.max, values.max, values.max, values.max, values.max];
        city.daily.temperature_2m_min = [values.min, values.min, values.min, values.min, values.min];
        const first = mod().mapOpenMeteo(city, CITIES.slice(0, 1)).cities[0];
        if (first === undefined) {
          throw new Error('no city mapped');
        }
        return first;
      }

      it('rounds up from .6 and down from .4', () => {
        const up = roundedCity({ temp: 7.6, wind: 2.6, humidity: 60.6, max: 11.6, min: 1.6 });
        expect(up[1]).toBe(8);
        expect(up[2]).toBe(3);
        expect(up[3]).toBe(61);
        expect(up[5][0]).toEqual([12, 2, 61]);

        const down = roundedCity({ temp: 7.4, wind: 2.4, humidity: 60.4, max: 11.4, min: 1.4 });
        expect(down[1]).toBe(7);
        expect(down[2]).toBe(2);
        expect(down[3]).toBe(60);
        expect(down[5][0]).toEqual([11, 1, 61]);
      });

      it('rounds negative temperatures to the nearest integer', () => {
        const city = roundedCity({ temp: -2.6, wind: 0.6, humidity: 90.2, max: -1.6, min: -9.4 });
        expect(city[1]).toBe(-3);
        expect(city[5][0]).toEqual([-2, -9, 61]);
      });

      it('leaves whole numbers unchanged', () => {
        const city = roundedCity({ temp: 7, wind: 3, humidity: 61, max: 11, min: 2 });
        expect(city[1]).toBe(7);
        expect(city[2]).toBe(3);
        expect(city[3]).toBe(61);
        expect(city[5][0]).toEqual([11, 2, 61]);
      });

      it('writes integers only, within half a unit of the source value', () => {
        fc.assert(
          fc.property(
            fc.double({ min: -60, max: 60, noNaN: true }),
            fc.double({ min: 0, max: 60, noNaN: true }),
            (temp, wind) => {
              const city = roundedCity({ temp, wind, humidity: 50, max: temp, min: temp });
              expect(Number.isInteger(city[1])).toBe(true);
              expect(Math.abs(city[1] - temp)).toBeLessThanOrEqual(0.5);
              expect(Number.isInteger(city[2])).toBe(true);
              expect(Math.abs(city[2] - wind)).toBeLessThanOrEqual(0.5);
            },
          ),
          { numRuns: 200 },
        );
      });
    });

    describe('invalid input', () => {
      const one = CITIES.slice(0, 1);

      function breakCity(change: (city: OmCity) => void): OmCity {
        const city = clone(omCity(0));
        change(city);
        return city;
      }

      it.each([
        ['temperature_2m', (c: OmCity) => { c.current.temperature_2m = undefined; }],
        ['relative_humidity_2m', (c: OmCity) => { c.current.relative_humidity_2m = undefined; }],
        ['weather_code', (c: OmCity) => { c.current.weather_code = undefined; }],
        ['wind_speed_10m', (c: OmCity) => { c.current.wind_speed_10m = undefined; }],
      ])('throws when current.%s is missing', (_name, change) => {
        expect(() => mod().mapOpenMeteo(breakCity(change), one)).toThrow();
      });

      it.each([
        ['temperature_2m_max', (c: OmCity) => { c.daily.temperature_2m_max = c.daily.temperature_2m_max.slice(0, 4); }],
        ['temperature_2m_min', (c: OmCity) => { c.daily.temperature_2m_min = c.daily.temperature_2m_min.slice(0, 4); }],
        ['weather_code', (c: OmCity) => { c.daily.weather_code = c.daily.weather_code.slice(0, 4); }],
      ])('throws when daily.%s has fewer than five days', (_name, change) => {
        expect(() => mod().mapOpenMeteo(breakCity(change), one)).toThrow();
      });

      it('throws when daily.time is missing or empty', () => {
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.daily.time = []; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.daily.time = [undefined]; }), one),
        ).toThrow();
      });

      it('throws when the current or daily block is missing', () => {
        const noCurrent: Record<string, unknown> = { ...omCity(0) };
        delete noCurrent['current'];
        expect(() => mod().mapOpenMeteo(noCurrent, one)).toThrow();

        const noDaily: Record<string, unknown> = { ...omCity(0) };
        delete noDaily['daily'];
        expect(() => mod().mapOpenMeteo(noDaily, one)).toThrow();
      });

      it.each([
        ['NaN', Number.NaN],
        ['Infinity', Number.POSITIVE_INFINITY],
        ['-Infinity', Number.NEGATIVE_INFINITY],
        ['null', null],
        ['a string', '7'],
      ])('throws when a current value is %s', (_label, bad) => {
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.current.temperature_2m = bad; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.current.wind_speed_10m = bad; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.current.relative_humidity_2m = bad; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.current.weather_code = bad; }), one),
        ).toThrow();
      });

      it.each([
        ['NaN', Number.NaN],
        ['Infinity', Number.POSITIVE_INFINITY],
        ['null', null],
      ])('throws when a daily value is %s', (_label, bad) => {
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.daily.temperature_2m_max[2] = bad; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.daily.temperature_2m_min[4] = bad; }), one),
        ).toThrow();
        expect(() =>
          mod().mapOpenMeteo(breakCity((c) => { c.daily.weather_code[0] = bad; }), one),
        ).toThrow();
      });

      it('throws when the first city in the array is broken', () => {
        // Only city 0 (the default city) throws; other cities are dropped (task 108).
        const response = omArray(9);
        const broken = response[0];
        if (broken === undefined) {
          throw new Error('fixture has no first city');
        }
        broken.current.temperature_2m = undefined;
        expect(() => mod().mapOpenMeteo(response, CITIES)).toThrow();
      });

      it('throws when the response has fewer cities than the config', () => {
        expect(() => mod().mapOpenMeteo(omArray(8), CITIES)).toThrow();
      });

      it('throws on a response that is not an object or array', () => {
        expect(() => mod().mapOpenMeteo(null, one)).toThrow();
        expect(() => mod().mapOpenMeteo('nope', one)).toThrow();
        expect(() => mod().mapOpenMeteo(42, one)).toThrow();
        expect(() => mod().mapOpenMeteo([], one)).toThrow();
        expect(() => mod().mapOpenMeteo({ error: true, reason: 'bad request' }, one)).toThrow();
      });
    });
  });

  describe('buildWeatherFile', () => {
    it('builds a version 1 file with the timestamp, stale false, d and cities', () => {
      const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
      const file = mod().buildWeatherFile(mapped, NOW_ISO);
      expect(file.v).toBe(1);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.stale).toBe(false);
      expect(file.d).toBe('2026-11-29');
      expect(file.cities).toEqual(mapped.cities);
    });

    it('keeps Dushanbe first', () => {
      const file = mod().buildWeatherFile(mod().mapOpenMeteo(omArray(9), CITIES), NOW_ISO);
      expect(file.cities[0]?.[0]).toBe('Dushanbe');
    });
  });

  describe('run', () => {
    let dir = '';
    let weatherPath = '';

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'page100-weather-'));
      weatherPath = join(dir, 'weather.json');
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    const previousFile: WeatherFileShape = {
      v: 1,
      updated: '2026-11-28T09:00:00Z',
      stale: false,
      d: '2026-11-28',
      cities: [['Dushanbe', 5, 2, 60, 0, [[9, 1, 0], [8, 0, 3], [4, -2, 61], [3, -3, 71], [6, -1, 0]]]],
    };

    function readWeather(): WeatherFileShape {
      // Type assertion: the file was written by the code under test, and the
      // fields are checked by the expectations that follow.
      return JSON.parse(readFileSync(weatherPath, 'utf8')) as WeatherFileShape;
    }

    it('writes a fresh file with stale false and the current time', async () => {
      const result = await mod().run({ fetchFn: respondJson(200, omArray(9)), dir, now: NOW });
      expect(result).toBe('fresh');
      const file = readWeather();
      expect(file.v).toBe(1);
      expect(file.stale).toBe(false);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.d).toBe('2026-11-29');
      expect(file.cities).toHaveLength(9);
      expect(file.cities[0]).toEqual(expectedCity(0));
    });

    it('writes minified JSON under the 2048 byte limit', async () => {
      await mod().run({ fetchFn: respondJson(200, omArray(9)), dir, now: NOW });
      const text = readFileSync(weatherPath, 'utf8');
      expect(text).toBe(JSON.stringify(JSON.parse(text)));
      expect(new TextEncoder().encode(text).length).toBeLessThan(2048);
    });

    it('makes one request for all nine cities', async () => {
      const urls: string[] = [];
      const fetchFn: FakeFetch = (url) => {
        urls.push(url);
        return Promise.resolve(new Response(JSON.stringify(omArray(9)), { status: 200 }));
      };
      await mod().run({ fetchFn, dir, now: NOW });
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('open-meteo.com');
      // Every configured latitude and longitude is in the one request.
      const decoded = decodeURIComponent(urls[0] ?? '');
      for (const city of CITIES) {
        expect(decoded).toContain(String(city.lat));
        expect(decoded).toContain(String(city.lon));
      }
    });

    it('replaces an older file when the fetch succeeds', async () => {
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: respondJson(200, omArray(9)), dir, now: NOW });
      expect(result).toBe('fresh');
      expect(readWeather().stale).toBe(false);
      expect(readWeather().updated).toBe(NOW_ISO);
      expect(readWeather().cities).toHaveLength(9);
    });

    it('keeps the previous content, sets stale true and keeps updated when the network fails', async () => {
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('goes stale on an HTTP error status', async () => {
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: respondText(503, 'down'), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('goes stale when the body is not JSON', async () => {
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const result = await mod().run({ fetchFn: respondText(200, '<html>oops</html>'), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('goes stale when the first city has a missing value', async () => {
      // Only city 0 (the default city) fails the fetch; other cities are dropped (task 108).
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const response = omArray(9);
      const broken = response[0];
      if (broken === undefined) {
        throw new Error('fixture has no first city');
      }
      broken.current.wind_speed_10m = undefined;
      const result = await mod().run({ fetchFn: respondJson(200, response), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('does not grow the file when it goes stale', async () => {
      const before = JSON.stringify(previousFile);
      writeFileSync(weatherPath, before);
      await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      const after = readFileSync(weatherPath, 'utf8');
      expect(new TextEncoder().encode(after).length).toBeLessThanOrEqual(
        new TextEncoder().encode(before).length,
      );
    });

    it('keeps an already stale previous file stale', async () => {
      writeFileSync(weatherPath, JSON.stringify({ ...previousFile, stale: true }));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('writes nothing when the fetch fails and there is no previous file', async () => {
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(existsSync(weatherPath)).toBe(false);
      expect(readdirSync(dir)).toEqual([]);
    });

    it('treats an unparseable previous file as missing', async () => {
      writeFileSync(weatherPath, '{"v":1,');
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(readFileSync(weatherPath, 'utf8')).toBe('{"v":1,');
    });
  });
});


// ---------------------------------------------------------------------------
// Part a (task 103): each mapped city carries its own date as 7th element.
// Dormant until mapOpenMeteo appends daily.time[0] (task 104).
// ---------------------------------------------------------------------------

// Probe: does a mapped city have 7 elements?
function probeSeventhElement(): boolean {
  if (subject === null) {
    return false;
  }
  try {
    const first = subject.mapOpenMeteo(omArray(9), CITIES).cities[0];
    const length: number | undefined = first?.length;
    return length === 7;
  } catch {
    return false;
  }
}

const hasCityDate = probeSeventhElement();

// The local city type has six elements, so the date is read through a wider view.
function dateOf(city: readonly unknown[] | undefined): unknown {
  return city?.[6];
}

// Sets daily.time[0] of every city; the other four days are not read by the mapper.
function withStarts(starts: readonly string[]): OmCity[] {
  const response = omArray(9);
  response.forEach((city, i) => {
    city.daily.time = [starts[i] ?? '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
  });
  return response;
}

describe.runIf(subject !== null && hasCityDate)('fetch-weather city dates (part a)', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FetchWeatherExports => {
    if (subject === null) {
      throw new Error('fetch-weather module is missing');
    }
    return subject;
  };

  it('gives each mapped city seven elements', () => {
    const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
    expect(mapped.cities).toHaveLength(9);
    for (const city of mapped.cities) {
      expect(city).toHaveLength(7);
    }
  });

  it("sets each city's 7th element to its own daily.time[0]", () => {
    const response = omArray(9);
    const mapped = mod().mapOpenMeteo(response, CITIES);
    mapped.cities.forEach((city, i) => {
      expect(dateOf(city)).toBe(response[i]?.daily.time[0]);
    });
    // The fixture gives every city a different first day, so a shared date would fail.
    expect(new Set(mapped.cities.map((c) => dateOf(c))).size).toBe(9);
  });

  it('gives Moscow and Istanbul the earlier date and the rest the date of d', () => {
    const starts = [
      '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29',
      '2026-11-29', '2026-11-29', '2026-11-28', '2026-11-28',
    ];
    const mapped = mod().mapOpenMeteo(withStarts(starts), CITIES);
    expect(mapped.d).toBe('2026-11-29');
    mapped.cities.forEach((city, i) => {
      const name = CITIES[i]?.name;
      if (name === 'Moscow' || name === 'Istanbul') {
        expect(dateOf(city)).toBe('2026-11-28');
      } else {
        expect(dateOf(city)).toBe(mapped.d);
      }
    });
  });

  it('keeps d equal to the first city date', () => {
    const mapped = mod().mapOpenMeteo(withStarts(['2026-12-31']), CITIES);
    expect(mapped.d).toBe('2026-12-31');
    expect(dateOf(mapped.cities[0])).toBe(mapped.d);
  });

  it('carries the dates through buildWeatherFile', () => {
    const response = withStarts([
      '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29',
      '2026-11-29', '2026-11-29', '2026-11-28', '2026-11-28',
    ]);
    const file = mod().buildWeatherFile(mod().mapOpenMeteo(response, CITIES), NOW_ISO);
    expect(file.d).toBe('2026-11-29');
    expect(file.cities.map((c) => dateOf(c))).toEqual([
      '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29', '2026-11-29',
      '2026-11-29', '2026-11-29', '2026-11-28', '2026-11-28',
    ]);
  });

  it('throws when daily.time[0] of city 0 is missing or empty', () => {
    const emptyTime = omArray(9);
    const first = emptyTime[0];
    if (first === undefined) {
      throw new Error('fixture has no first city');
    }
    first.daily.time = [];
    expect(() => mod().mapOpenMeteo(emptyTime, CITIES)).toThrow();

    const undefinedTime = omArray(9);
    const again = undefinedTime[0];
    if (again === undefined) {
      throw new Error('fixture has no first city');
    }
    again.daily.time = [undefined, '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
    expect(() => mod().mapOpenMeteo(undefinedTime, CITIES)).toThrow();

    const blankTime = omArray(9);
    const blank = blankTime[0];
    if (blank === undefined) {
      throw new Error('fixture has no first city');
    }
    blank.daily.time = ['', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
    expect(() => mod().mapOpenMeteo(blankTime, CITIES)).toThrow();
  });

  it('serialises nine cities with 14-character names and widest values to at most 2000 bytes', () => {
    const wide: readonly CityConfigShape[] = CITIES.map((city, i) => ({
      name: `City${String(i)}`.padEnd(14, 'x'),
      lat: city.lat,
      lon: city.lon,
    }));
    const response = omArray(9);
    for (const city of response) {
      city.current.temperature_2m = -99;
      city.current.wind_speed_10m = 100;
      city.current.relative_humidity_2m = 100;
      city.current.weather_code = 100;
      city.daily.temperature_2m_max = [-99, -99, -99, -99, -99];
      city.daily.temperature_2m_min = [-99, -99, -99, -99, -99];
      city.daily.weather_code = [100, 100, 100, 100, 100];
    }
    const mapped = mod().mapOpenMeteo(response, wide);
    expect(mapped.cities).toHaveLength(9);
    for (const city of mapped.cities) {
      expect(city[0]).toHaveLength(14);
      expect(city).toHaveLength(7);
    }
    const file = mod().buildWeatherFile(mapped, NOW_ISO);
    const byteLength = new TextEncoder().encode(JSON.stringify(file)).length;
    expect(byteLength).toBeLessThanOrEqual(2000);
  });
});


// ---------------------------------------------------------------------------
// Part b (task 107): one bad city drops only that city (US-12, US-13).
// Dormant until mapOpenMeteo returns a `dropped` list (task 108).
// ---------------------------------------------------------------------------

// The local MappedShape has no `dropped`, so it is read through a wider view.
function droppedOf(mapped: MappedShape): unknown {
  return 'dropped' in mapped ? mapped.dropped : undefined;
}

// Probe: does mapOpenMeteo return a `dropped` list?
function probeDropped(): boolean {
  if (subject === null) {
    return false;
  }
  try {
    return Array.isArray(droppedOf(subject.mapOpenMeteo(omArray(9), CITIES)));
  } catch {
    return false;
  }
}

const hasDropped = probeDropped();

// Each fault breaks the city at index k of a nine-city response.
type Fault = (cities: OmCity[], k: number) => unknown[];

function cityAt(cities: OmCity[], k: number): OmCity {
  const city = cities[k];
  if (city === undefined) {
    throw new Error(`fixture has no city ${String(k)}`);
  }
  return city;
}

const FAULTS: readonly (readonly [label: string, fault: Fault])[] = [
  [
    'temperature_2m_min[4] is null',
    (cities, k) => {
      cityAt(cities, k).daily.temperature_2m_min[4] = null;
      return cities;
    },
  ],
  [
    'current.temperature_2m is null',
    (cities, k) => {
      cityAt(cities, k).current.temperature_2m = null;
      return cities;
    },
  ],
  [
    'current.temperature_2m is a string',
    (cities, k) => {
      cityAt(cities, k).current.temperature_2m = 'warm';
      return cities;
    },
  ],
  [
    'daily is a short array',
    (cities, k) => {
      const city = cityAt(cities, k);
      city.daily.temperature_2m_max = city.daily.temperature_2m_max.slice(0, 3);
      return cities;
    },
  ],
  [
    'a value is NaN',
    (cities, k) => {
      cityAt(cities, k).current.wind_speed_10m = Number.NaN;
      return cities;
    },
  ],
  [
    'the entry is null',
    (cities, k) => {
      const list: unknown[] = [...cities];
      list[k] = null;
      return list;
    },
  ],
];

function namesWithout(bad: readonly number[]): string[] {
  return CITIES.filter((_, i) => !bad.includes(i)).map((c) => c.name);
}

describe.runIf(subject !== null && hasDropped)('fetch-weather dropped cities (part b)', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FetchWeatherExports => {
    if (subject === null) {
      throw new Error('fetch-weather module is missing');
    }
    return subject;
  };

  function dropped(mapped: MappedShape): string[] {
    const list = droppedOf(mapped);
    if (!Array.isArray(list)) {
      throw new Error('mapOpenMeteo returned no dropped list');
    }
    return list.map((item) => String(item));
  }

  const MOSCOW = 7;

  describe('mapOpenMeteo', () => {
    it('returns an empty dropped list when every city is good', () => {
      const mapped = mod().mapOpenMeteo(omArray(9), CITIES);
      expect(mapped.cities).toHaveLength(9);
      expect(dropped(mapped)).toEqual([]);
    });

    it.each(FAULTS)('drops only Moscow when %s', (_label, fault) => {
      const mapped = mod().mapOpenMeteo(fault(omArray(9), MOSCOW), CITIES);
      expect(mapped.cities).toHaveLength(8);
      expect(mapped.cities.map((c) => c[0])).toEqual(namesWithout([MOSCOW]));
      expect(mapped.cities.map((c) => c[0])).not.toContain('Moscow');
      expect(mapped.cities[0]?.[0]).toBe('Dushanbe');
      const list = dropped(mapped);
      expect(list).toHaveLength(1);
      expect(list[0]).toContain('Moscow');
    });

    it('keeps the good cities unchanged when one is dropped', () => {
      const mapped = mod().mapOpenMeteo(FAULTS[0]?.[1](omArray(9), MOSCOW) ?? [], CITIES);
      const good = mod().mapOpenMeteo(omArray(9), CITIES);
      expect(mapped.cities).toEqual(good.cities.filter((c) => c[0] !== 'Moscow'));
      expect(mapped.d).toBe(good.d);
    });

    it('drops two bad cities and names both', () => {
      const response = omArray(9);
      cityAt(response, 2).daily.temperature_2m_min[4] = null;
      cityAt(response, 8).current.temperature_2m = null;
      const mapped = mod().mapOpenMeteo(response, CITIES);
      expect(mapped.cities.map((c) => c[0])).toEqual(namesWithout([2, 8]));
      const list = dropped(mapped);
      expect(list).toHaveLength(2);
      expect(list.some((item) => item.includes('Bokhtar'))).toBe(true);
      expect(list.some((item) => item.includes('Istanbul'))).toBe(true);
    });

    it.each(FAULTS)('throws when Dushanbe has the fault: %s', (_label, fault) => {
      expect(() => mod().mapOpenMeteo(fault(omArray(9), 0), CITIES)).toThrow();
    });

    it('still throws on a response with too few entries', () => {
      expect(() => mod().mapOpenMeteo(omArray(8), CITIES)).toThrow();
    });

    it('keeps the kept names in config order and dropped one per bad city (property)', () => {
      fc.assert(
        fc.property(
          fc.uniqueArray(fc.integer({ min: 1, max: 8 }), { maxLength: 8 }),
          (bad) => {
            const response = omArray(9);
            for (const k of bad) {
              cityAt(response, k).daily.temperature_2m_min[4] = null;
            }
            const mapped = mod().mapOpenMeteo(response, CITIES);
            expect(mapped.cities.map((c) => c[0])).toEqual(namesWithout(bad));
            expect(dropped(mapped)).toHaveLength(bad.length);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('run', () => {
    let dir = '';
    let weatherPath = '';

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'page100-weather-b-'));
      weatherPath = join(dir, 'weather.json');
    });

    afterEach(() => {
      vi.restoreAllMocks();
      rmSync(dir, { recursive: true, force: true });
    });

    const previousFile: WeatherFileShape = {
      v: 1,
      updated: '2026-11-28T09:00:00Z',
      stale: false,
      d: '2026-11-28',
      cities: [['Dushanbe', 5, 2, 60, 0, [[9, 1, 0], [8, 0, 3], [4, -2, 61], [3, -3, 71], [6, -1, 0]]]],
    };

    function readWeather(): WeatherFileShape {
      // Type assertion: the file was written by the code under test, and the
      // fields are checked by the expectations that follow.
      return JSON.parse(readFileSync(weatherPath, 'utf8')) as WeatherFileShape;
    }

    it('writes a fresh file without Moscow and logs the dropped city', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const response = FAULTS[0]?.[1](omArray(9), MOSCOW) ?? [];
      const result = await mod().run({ fetchFn: respondJson(200, response), dir, now: NOW });
      expect(result).toBe('fresh');
      const file = readWeather();
      expect(file.stale).toBe(false);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.cities).toHaveLength(8);
      expect(file.cities.map((c) => c[0])).toEqual(namesWithout([MOSCOW]));
      const logged = log.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
      expect(logged).toContain('Moscow');
    });

    it('keeps the previous content as stale when Dushanbe is bad', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      writeFileSync(weatherPath, JSON.stringify(previousFile));
      const response = FAULTS[0]?.[1](omArray(9), 0) ?? [];
      const result = await mod().run({ fetchFn: respondJson(200, response), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readWeather()).toEqual({ ...previousFile, stale: true });
    });

    it('writes nothing when Dushanbe is bad and there is no previous file', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const response = FAULTS[0]?.[1](omArray(9), 0) ?? [];
      const result = await mod().run({ fetchFn: respondJson(200, response), dir, now: NOW });
      expect(result).toBe('missing');
      expect(existsSync(weatherPath)).toBe(false);
    });
  });
});
