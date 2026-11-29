/**
 * tests/scripts/fit.test.ts
 *
 * Size fitting for the data build (US-12), task 52 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/fit.ts exists.
 *
 * Assumed shape of the subject (design sections 3.1 and 3.2 do not fix the
 * signatures, so this test pins them): `fitNews(file)` and `fitWeather(file)`
 * take a file object and return `{ file, dropped }`, where `file` is the fitted
 * file and `dropped` is the list of drops made, for logging. The budget is the
 * 2000-byte builder target.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import type { NewsFeed, NewsFile, WeatherCity, WeatherFile } from '../../src/data/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface FitResult<T> {
  readonly file: T;
  readonly dropped: readonly unknown[];
}

interface FitExports {
  readonly fitNews: (file: NewsFile) => FitResult<NewsFile>;
  readonly fitWeather: (file: WeatherFile) => FitResult<WeatherFile>;
}

const subject = await loadIfPresent<FitExports>('/scripts/build-data/fit.ts');

const BUDGET = 2000;

const sizeOf = (file: unknown): number => new TextEncoder().encode(JSON.stringify(file)).length; // UTF-8 byte count, same as Buffer.byteLength

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

const META = { v: 1, updated: '2026-11-29T15:30:00Z', stale: false } as const;

/** A headline of exactly `len` printable ASCII characters, distinct per `tag`. */
function headline(tag: string, len: number): string {
  return (tag + ' ').padEnd(len, 'x').slice(0, len);
}

function feed(page: number, count: number, len: number): NewsFeed {
  const h: string[] = [];
  for (let i = 0; i < count; i += 1) {
    h.push(headline(`${page}-${i}`, len));
  }
  return { p: page, sec: 'WORLD', src: 'World feed', h };
}

function newsFile(feeds: readonly NewsFeed[]): NewsFile {
  return { ...META, feeds };
}

function city(name: string, seed: number): WeatherCity {
  return [
    name,
    seed,
    3,
    61,
    0,
    [
      [11, 2, 0],
      [9, 1, 3],
      [4, -2, 61],
      [3, -4, 71],
      [6, -1, 0],
    ],
  ];
}

function weatherFile(cities: readonly WeatherCity[]): WeatherFile {
  return { ...META, d: '2026-11-29', cities };
}

/** Nine cities with 200-character names: about 3 KB, well over the budget. */
function bigWeather(): WeatherFile {
  const cities: WeatherCity[] = [];
  for (let i = 0; i < 9; i += 1) {
    cities.push(city(`C${i}`.padEnd(200, 'n'), i));
  }
  return weatherFile(cities);
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const asciiText = (maxLength: number): fc.Arbitrary<string> =>
  fc.string({ unit: 'grapheme-ascii', minLength: 0, maxLength });

const feedArb: fc.Arbitrary<NewsFeed> = fc.record({
  p: fc.integer({ min: 101, max: 109 }),
  sec: asciiText(20),
  src: asciiText(20),
  h: fc.array(asciiText(120), { maxLength: 14 }),
});

const newsArb: fc.Arbitrary<NewsFile> = fc
  .array(feedArb, { maxLength: 4 })
  .map((feeds) => newsFile(feeds));

const dayArb: fc.Arbitrary<readonly [number, number, number]> = fc.tuple(
  fc.integer({ min: -60, max: 60 }),
  fc.integer({ min: -60, max: 60 }),
  fc.integer({ min: 0, max: 99 }),
);

const cityArb: fc.Arbitrary<WeatherCity> = fc.tuple(
  asciiText(300),
  fc.integer({ min: -60, max: 60 }),
  fc.integer({ min: 0, max: 60 }),
  fc.integer({ min: 0, max: 100 }),
  fc.integer({ min: 0, max: 99 }),
  fc.array(dayArb, { minLength: 5, maxLength: 5 }),
);

const weatherArb: fc.Arbitrary<WeatherFile> = fc
  .array(cityArb, { minLength: 1, maxLength: 9 })
  .map((cities) => weatherFile(cities));

// ---------------------------------------------------------------------------
// Prefix checks
// ---------------------------------------------------------------------------

function isPrefix<T>(prefix: readonly T[], full: readonly T[]): boolean {
  return prefix.length <= full.length && prefix.every((item, i) => Object.is(item, full[i]));
}

/** Kept feeds are a prefix of the input feeds, and each kept feed's headlines a prefix of the original's. */
function newsIsPrefix(out: NewsFile, input: NewsFile): boolean {
  if (out.feeds.length > input.feeds.length) {
    return false;
  }
  return out.feeds.every((f, i) => {
    const original = input.feeds[i];
    return (
      original !== undefined &&
      f.p === original.p &&
      f.sec === original.sec &&
      f.src === original.src &&
      isPrefix(f.h, original.h)
    );
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('build-data fit helpers', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FitExports => {
    if (subject === null) {
      throw new Error('build-data fit module is missing');
    }
    return subject;
  };
  const fitNews = (f: NewsFile): FitResult<NewsFile> => mod().fitNews(f);
  const fitWeather = (f: WeatherFile): FitResult<WeatherFile> => mod().fitWeather(f);

  describe('fitNews', () => {
    it('leaves a file under budget unchanged and reports no drops', () => {
      const input = newsFile([feed(101, 12, 70)]);
      expect(sizeOf(input)).toBeLessThanOrEqual(BUDGET);
      const out = fitNews(input);
      expect(out.file).toEqual(input);
      expect(out.dropped).toHaveLength(0);
    });

    it('fits two feeds of 12 headlines at 70 characters without drops', () => {
      const input = newsFile([feed(101, 12, 70), feed(102, 12, 70)]);
      expect(sizeOf(input)).toBeLessThanOrEqual(BUDGET);
      const out = fitNews(input);
      expect(out.file).toEqual(input);
      expect(out.dropped).toHaveLength(0);
    });

    it('drops the last headline of the last feed first', () => {
      // Two feeds at 120 characters are over budget by less than one headline.
      const input = newsFile([feed(101, 12, 120), feed(102, 3, 120)]);
      expect(sizeOf(input)).toBeGreaterThan(BUDGET);
      const out = fitNews(input);

      expect(sizeOf(out.file)).toBeLessThanOrEqual(BUDGET);
      expect(out.dropped.length).toBeGreaterThan(0);
      // The first feed is untouched; only the last feed lost headlines, from its end.
      expect(out.file.feeds[0]).toEqual(input.feeds[0]);
      const last = out.file.feeds[1];
      const original = input.feeds[1];
      expect(last).toBeDefined();
      expect(original).toBeDefined();
      if (last === undefined || original === undefined) {
        return;
      }
      expect(last.h.length).toBeLessThan(original.h.length);
      expect(isPrefix(last.h, original.h)).toBe(true);
    });

    it('drops only as many headlines as needed', () => {
      const input = newsFile([feed(101, 12, 120), feed(102, 3, 120)]);
      const out = fitNews(input);
      const lastFeed = out.file.feeds[1];
      expect(lastFeed).toBeDefined();
      if (lastFeed === undefined) {
        return;
      }
      // Putting one more headline back would break the budget.
      const original = input.feeds[1];
      expect(original).toBeDefined();
      if (original === undefined) {
        return;
      }
      const restored = newsFile([
        input.feeds[0] as NewsFeed, // index 0 exists: the input has two feeds
        { ...original, h: original.h.slice(0, lastFeed.h.length + 1) },
      ]);
      expect(sizeOf(restored)).toBeGreaterThan(BUDGET);
    });

    it('returns one drop entry per headline dropped', () => {
      const input = newsFile([feed(101, 12, 120), feed(102, 3, 120)]);
      const out = fitNews(input);
      const before = input.feeds.reduce((n, f) => n + f.h.length, 0);
      const after = out.file.feeds.reduce((n, f) => n + f.h.length, 0);
      expect(before - after).toBeGreaterThan(0);
      expect(out.dropped.length).toBeGreaterThanOrEqual(before - after);
    });

    it('removes a feed that has lost all its headlines', () => {
      // 15 headlines fill the first feed to about 1966 bytes; the second feed cannot keep even one.
      const input = newsFile([feed(101, 15, 120), feed(102, 1, 120)]);
      expect(sizeOf(input)).toBeGreaterThan(BUDGET);
      const out = fitNews(input);
      expect(sizeOf(out.file)).toBeLessThanOrEqual(BUDGET);
      expect(out.file.feeds.some((f) => f.p === 102)).toBe(false);
      expect(out.file.feeds.every((f) => f.h.length > 0)).toBe(true);
      expect(out.dropped.length).toBeGreaterThan(0);
    });

    it('keeps the file metadata', () => {
      const input = newsFile([feed(101, 12, 120), feed(102, 12, 120)]);
      const out = fitNews(input);
      expect(out.file.v).toBe(1);
      expect(out.file.updated).toBe(input.updated);
      expect(out.file.stale).toBe(input.stale);
    });

    it('measures size in bytes, not characters', () => {
      // Quotes and backslashes cost two bytes each in JSON, so 120 of them are 240 bytes.
      const escaped = '"\\'.repeat(60);
      expect(escaped).toHaveLength(120);
      const feeds: NewsFeed[] = [
        { p: 101, sec: 'WORLD', src: 'World feed', h: Array.from({ length: 12 }, () => escaped) },
      ];
      const input = newsFile(feeds);
      expect(sizeOf(input)).toBeGreaterThan(BUDGET);
      const out = fitNews(input);
      expect(sizeOf(out.file)).toBeLessThanOrEqual(BUDGET);
    });
  });

  describe('fitWeather', () => {
    it('leaves a file under budget unchanged and reports no drops', () => {
      const cities: WeatherCity[] = [];
      for (let i = 0; i < 9; i += 1) {
        cities.push(city(`City${i}`, i));
      }
      const input = weatherFile(cities);
      expect(sizeOf(input)).toBeLessThanOrEqual(BUDGET);
      const out = fitWeather(input);
      expect(out.file).toEqual(input);
      expect(out.dropped).toHaveLength(0);
    });

    it('drops cities from the end', () => {
      const input = bigWeather();
      expect(sizeOf(input)).toBeGreaterThan(BUDGET);
      const out = fitWeather(input);

      expect(sizeOf(out.file)).toBeLessThanOrEqual(BUDGET);
      expect(out.file.cities.length).toBeLessThan(input.cities.length);
      expect(isPrefix(out.file.cities, input.cities)).toBe(true);
      expect(out.dropped).toHaveLength(input.cities.length - out.file.cities.length);
    });

    it('drops only as many cities as needed', () => {
      const input = bigWeather();
      const out = fitWeather(input);
      const oneMore = weatherFile(input.cities.slice(0, out.file.cities.length + 1));
      expect(sizeOf(oneMore)).toBeGreaterThan(BUDGET);
    });

    it('never drops city 0', () => {
      const input = bigWeather();
      const out = fitWeather(input);
      expect(out.file.cities.length).toBeGreaterThanOrEqual(1);
      expect(out.file.cities[0]).toEqual(input.cities[0]);
    });

    it('keeps city 0 even when it alone is the whole file', () => {
      const input = weatherFile([city('Dushanbe', 7)]);
      const out = fitWeather(input);
      expect(out.file).toEqual(input);
      expect(out.dropped).toHaveLength(0);
    });

    it('keeps the date and file metadata', () => {
      const input = bigWeather();
      const out = fitWeather(input);
      expect(out.file.v).toBe(1);
      expect(out.file.updated).toBe(input.updated);
      expect(out.file.stale).toBe(input.stale);
      expect(out.file.d).toBe(input.d);
    });
  });

  describe('properties', () => {
    it('fitNews: result is at most 2000 bytes', () => {
      fc.assert(
        fc.property(newsArb, (input) => {
          expect(sizeOf(fitNews(input).file)).toBeLessThanOrEqual(BUDGET);
        }),
      );
    });

    it('fitNews: kept items are a prefix of the input', () => {
      fc.assert(
        fc.property(newsArb, (input) => {
          expect(newsIsPrefix(fitNews(input).file, input)).toBe(true);
        }),
      );
    });

    it('fitNews: is idempotent', () => {
      fc.assert(
        fc.property(newsArb, (input) => {
          const once = fitNews(input);
          const twice = fitNews(once.file);
          expect(twice.file).toEqual(once.file);
          expect(twice.dropped).toHaveLength(0);
        }),
      );
    });

    it('fitNews: reports a drop whenever the input was over budget', () => {
      fc.assert(
        fc.property(newsArb, (input) => {
          const out = fitNews(input);
          if (sizeOf(input) > BUDGET) {
            expect(out.dropped.length).toBeGreaterThan(0);
          }
        }),
      );
    });

    it('fitWeather: result is at most 2000 bytes', () => {
      fc.assert(
        fc.property(weatherArb, (input) => {
          expect(sizeOf(fitWeather(input).file)).toBeLessThanOrEqual(BUDGET);
        }),
      );
    });

    it('fitWeather: kept cities are a prefix of the input and include city 0', () => {
      fc.assert(
        fc.property(weatherArb, (input) => {
          const out = fitWeather(input).file;
          expect(out.cities.length).toBeGreaterThanOrEqual(1);
          expect(isPrefix(out.cities, input.cities)).toBe(true);
        }),
      );
    });

    it('fitWeather: is idempotent', () => {
      fc.assert(
        fc.property(weatherArb, (input) => {
          const once = fitWeather(input);
          const twice = fitWeather(once.file);
          expect(twice.file).toEqual(once.file);
          expect(twice.dropped).toHaveLength(0);
        }),
      );
    });
  });
});
