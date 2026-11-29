/**
 * tests/scripts/rates.test.ts
 *
 * Exchange-rate fetcher for the data build (US-12, US-13), task 60 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/fetch-rates.ts exists.
 *
 * Signatures follow design section 7.3:
 *   toSig4(n) -> Number(n.toPrecision(4))
 *   mapRates(json, codes) -> { t, r }
 *     throws unless result === 'success' and TJS is present; other codes
 *     that are absent from the response are omitted; values have 4
 *     significant digits.
 *   buildRatesFile(mapped, previous, updated) -> RatesFile
 *     prev rule (design 3.3): previous.t !== mapped.t -> prev is the
 *     PREV_CODES subset of previous.r; previous.t === mapped.t -> prev is
 *     previous.prev; no previous file -> no prev.
 *
 * The design does not fix the signature of run(), so this test fixes it the
 * same way tests/scripts/weather-map.test.ts does:
 *   run({ fetchFn, dir, now? }) -> Promise<'fresh' | 'stale' | 'missing'>
 *     fetchFn  fake fetch used for the request
 *     dir      directory that receives rates.json (a temp directory here)
 *     now      Date used for `updated` (defaults to the current time)
 */

import { afterEach, beforeEach, describe, it, expect } from 'vitest';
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

type Table = Readonly<Record<string, number>>;

interface MappedRatesShape {
  readonly t: number;
  readonly r: Table;
}

interface RatesFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly t: number;
  readonly r: Table;
  readonly prev?: Table;
}

type FakeFetch = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

type RunResult = 'fresh' | 'stale' | 'missing';

interface FetchRatesExports {
  readonly toSig4: (n: number) => number;
  readonly mapRates: (json: unknown, codes: readonly string[]) => MappedRatesShape;
  readonly buildRatesFile: (
    mapped: MappedRatesShape,
    previous: RatesFileShape | null,
    updated: string,
  ) => RatesFileShape;
  readonly run: (options: {
    fetchFn: FakeFetch;
    dir: string;
    now?: Date;
  }) => Promise<RunResult>;
}

const subject = await loadIfPresent<FetchRatesExports>('/scripts/build-data/fetch-rates.ts');

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const CODES: readonly string[] = [
  'TJS',
  'EUR',
  'RUB',
  'CNY',
  'KZT',
  'UZS',
  'GBP',
  'JPY',
  'TRY',
  'INR',
  'AED',
];
const PREV_CODES: readonly string[] = ['TJS', 'EUR', 'RUB', 'CNY', 'KZT', 'UZS'];

const NOW = new Date(Date.UTC(2026, 10, 29, 15, 30, 0));
const NOW_ISO = '2026-11-29T15:30:00Z';

const T_NEW = 1764374400;
const T_OLD = 1764288000;

// Source rates carry more than four significant digits on purpose.
const SOURCE_RATES: Readonly<Record<string, number>> = {
  USD: 1,
  TJS: 10.94123,
  EUR: 0.925634,
  RUB: 79.8512,
  CNY: 7.24518,
  KZT: 521.3345,
  UZS: 12720.77,
  GBP: 0.790412,
  JPY: 151.2345,
  TRY: 34.1234,
  INR: 84.3456,
  AED: 3.67301,
  CHF: 0.88, // not in CODES, must not appear in the output
};

const ROUNDED: Table = {
  TJS: 10.94,
  EUR: 0.9256,
  RUB: 79.85,
  CNY: 7.245,
  KZT: 521.3,
  UZS: 12720,
  GBP: 0.7904,
  JPY: 151.2,
  TRY: 34.12,
  INR: 84.35,
  AED: 3.673,
};

function source(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    result: 'success',
    provider: 'test',
    time_last_update_unix: T_NEW,
    base_code: 'USD',
    rates: { ...SOURCE_RATES },
    ...overrides,
  };
}

function sourceWithRates(rates: Record<string, unknown>): Record<string, unknown> {
  return source({ rates });
}

function without(table: Record<string, unknown>, code: string): Record<string, unknown> {
  const copy = { ...table };
  delete copy[code];
  return copy;
}

function previousFile(overrides: Partial<RatesFileShape> = {}): RatesFileShape {
  return {
    v: 1,
    updated: '2026-11-28T09:00:00Z',
    stale: false,
    t: T_OLD,
    r: {
      TJS: 10.93,
      EUR: 0.92,
      RUB: 79.8,
      CNY: 7.3,
      KZT: 520,
      UZS: 12600,
      GBP: 0.78,
      JPY: 150.1,
      TRY: 33.9,
      INR: 84.1,
      AED: 3.67,
    },
    ...overrides,
  };
}

function pick(table: Table, codes: readonly string[]): Table {
  const out: Record<string, number> = {};
  for (const code of codes) {
    const value = table[code];
    if (value !== undefined) {
      out[code] = value;
    }
  }
  return out;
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('fetch-rates', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): FetchRatesExports => {
    if (subject === null) {
      throw new Error('fetch-rates module is missing');
    }
    return subject;
  };

  describe('toSig4', () => {
    it('keeps four significant digits', () => {
      expect(mod().toSig4(10.94123)).toBe(10.94);
      expect(mod().toSig4(0.925634)).toBe(0.9256);
      expect(mod().toSig4(12720.77)).toBe(12720);
      expect(mod().toSig4(521.3345)).toBe(521.3);
      expect(mod().toSig4(0.0013706)).toBe(0.001371);
    });

    it('leaves a value with four or fewer significant digits unchanged', () => {
      expect(mod().toSig4(3.67)).toBe(3.67);
      expect(mod().toSig4(520)).toBe(520);
      expect(mod().toSig4(1)).toBe(1);
      expect(mod().toSig4(0)).toBe(0);
    });

    it('returns a number, not a string', () => {
      expect(typeof mod().toSig4(10.94123)).toBe('number');
    });

    it('has a relative error of at most 5e-4', () => {
      fc.assert(
        fc.property(fc.double({ min: 1e-6, max: 1e9, noNaN: true }), (n) => {
          const rounded = mod().toSig4(n);
          expect(Math.abs(rounded - n) / n).toBeLessThanOrEqual(5e-4);
        }),
        { numRuns: 500 },
      );
    });

    it('is idempotent', () => {
      fc.assert(
        fc.property(fc.double({ min: 1e-6, max: 1e9, noNaN: true }), (n) => {
          const once = mod().toSig4(n);
          expect(mod().toSig4(once)).toBe(once);
        }),
        { numRuns: 500 },
      );
    });
  });

  describe('mapRates', () => {
    it('reads t from time_last_update_unix', () => {
      expect(mod().mapRates(source(), CODES).t).toBe(T_NEW);
    });

    it('keeps only the requested codes, rounded to four significant digits', () => {
      expect(mod().mapRates(source(), CODES).r).toEqual(ROUNDED);
    });

    it('does not include USD or codes outside the list', () => {
      const r = mod().mapRates(source(), CODES).r;
      expect(r).not.toHaveProperty('USD');
      expect(r).not.toHaveProperty('CHF');
    });

    it('omits a requested code that is absent from the response', () => {
      const rates = without(SOURCE_RATES, 'JPY');
      const r = mod().mapRates(sourceWithRates(rates), CODES).r;
      expect(r).not.toHaveProperty('JPY');
      expect(r).toEqual(pick(ROUNDED, CODES.filter((c) => c !== 'JPY')));
    });

    it('works when only TJS is present', () => {
      const r = mod().mapRates(sourceWithRates({ USD: 1, TJS: 10.94123 }), CODES).r;
      expect(r).toEqual({ TJS: 10.94 });
    });

    it('throws when TJS is missing', () => {
      const rates = without(SOURCE_RATES, 'TJS');
      expect(() => mod().mapRates(sourceWithRates(rates), CODES)).toThrow();
    });

    it('throws when result is not success', () => {
      expect(() => mod().mapRates(source({ result: 'error' }), CODES)).toThrow();
      expect(() =>
        mod().mapRates({ result: 'error', 'error-type': 'quota-reached' }, CODES),
      ).toThrow();
    });

    it('throws when result is missing', () => {
      const noResult = source();
      delete noResult['result'];
      expect(() => mod().mapRates(noResult, CODES)).toThrow();
    });

    it('throws when the rates table is missing', () => {
      const noRates = source();
      delete noRates['rates'];
      expect(() => mod().mapRates(noRates, CODES)).toThrow();
    });

    it('throws when time_last_update_unix is missing or not a finite number', () => {
      const noTime = source();
      delete noTime['time_last_update_unix'];
      expect(() => mod().mapRates(noTime, CODES)).toThrow();
      expect(() => mod().mapRates(source({ time_last_update_unix: 'soon' }), CODES)).toThrow();
      expect(() => mod().mapRates(source({ time_last_update_unix: null }), CODES)).toThrow();
    });

    it('throws when the TJS rate is not a finite positive number', () => {
      expect(() =>
        mod().mapRates(sourceWithRates({ ...SOURCE_RATES, TJS: 'ten' }), CODES),
      ).toThrow();
      expect(() => mod().mapRates(sourceWithRates({ ...SOURCE_RATES, TJS: null }), CODES)).toThrow();
    });

    it('throws on a response that is not an object', () => {
      expect(() => mod().mapRates(null, CODES)).toThrow();
      expect(() => mod().mapRates('nope', CODES)).toThrow();
      expect(() => mod().mapRates(42, CODES)).toThrow();
      expect(() => mod().mapRates([], CODES)).toThrow();
    });
  });

  describe('buildRatesFile', () => {
    const mapped: MappedRatesShape = { t: T_NEW, r: ROUNDED };

    it('builds a version 1 file with the timestamp, stale false, t and r', () => {
      const file = mod().buildRatesFile(mapped, null, NOW_ISO);
      expect(file.v).toBe(1);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.stale).toBe(false);
      expect(file.t).toBe(T_NEW);
      expect(file.r).toEqual(ROUNDED);
    });

    it('has no prev on a first build', () => {
      const file = mod().buildRatesFile(mapped, null, NOW_ISO);
      expect(file).not.toHaveProperty('prev');
    });

    it('sets prev to the old r subset when t changed', () => {
      const previous = previousFile();
      const file = mod().buildRatesFile(mapped, previous, NOW_ISO);
      expect(file.prev).toEqual(pick(previous.r, PREV_CODES));
    });

    it('limits prev to the six TJS-row codes plus TJS', () => {
      const file = mod().buildRatesFile(mapped, previousFile(), NOW_ISO);
      expect(Object.keys(file.prev ?? {}).sort()).toEqual([...PREV_CODES].sort());
      expect(file.prev).not.toHaveProperty('GBP');
      expect(file.prev).not.toHaveProperty('JPY');
    });

    it('ignores the old prev when t changed', () => {
      const previous = previousFile({ prev: { TJS: 1, EUR: 1 } });
      const file = mod().buildRatesFile(mapped, previous, NOW_ISO);
      expect(file.prev).toEqual(pick(previous.r, PREV_CODES));
    });

    it('keeps the old prev when t is unchanged', () => {
      const oldPrev: Table = { TJS: 10.9, EUR: 0.91, RUB: 79, CNY: 7.2, KZT: 518, UZS: 12500 };
      const previous = previousFile({ t: T_NEW, prev: oldPrev });
      const file = mod().buildRatesFile(mapped, previous, NOW_ISO);
      expect(file.prev).toEqual(oldPrev);
    });

    it('has no prev when t is unchanged and the previous file had none', () => {
      const previous = previousFile({ t: T_NEW });
      const file = mod().buildRatesFile(mapped, previous, NOW_ISO);
      expect(file).not.toHaveProperty('prev');
    });

    it('takes r from the new data, not from the previous file', () => {
      const file = mod().buildRatesFile(mapped, previousFile(), NOW_ISO);
      expect(file.r).toEqual(ROUNDED);
    });
  });

  describe('run', () => {
    let dir = '';
    let ratesPath = '';

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'page100-rates-'));
      ratesPath = join(dir, 'rates.json');
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    function readRates(): RatesFileShape {
      // Type assertion: the file was written by the code under test, and the
      // fields are checked by the expectations that follow.
      return JSON.parse(readFileSync(ratesPath, 'utf8')) as RatesFileShape;
    }

    it('writes a fresh file with stale false and the current time', async () => {
      const result = await mod().run({ fetchFn: respondJson(200, source()), dir, now: NOW });
      expect(result).toBe('fresh');
      const file = readRates();
      expect(file.v).toBe(1);
      expect(file.stale).toBe(false);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.t).toBe(T_NEW);
      expect(file.r).toEqual(ROUNDED);
      expect(file).not.toHaveProperty('prev');
    });

    it('writes minified JSON under the 2048 byte limit', async () => {
      await mod().run({ fetchFn: respondJson(200, source()), dir, now: NOW });
      const text = readFileSync(ratesPath, 'utf8');
      expect(text).toBe(JSON.stringify(JSON.parse(text)));
      expect(new TextEncoder().encode(text).length).toBeLessThan(2048);
    });

    it('makes one request, to open.er-api.com', async () => {
      const urls: string[] = [];
      const fetchFn: FakeFetch = (url) => {
        urls.push(url);
        return Promise.resolve(new Response(JSON.stringify(source()), { status: 200 }));
      };
      await mod().run({ fetchFn, dir, now: NOW });
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('open.er-api.com');
    });

    it('sets prev from the old file when the source time changed', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const result = await mod().run({ fetchFn: respondJson(200, source()), dir, now: NOW });
      expect(result).toBe('fresh');
      const file = readRates();
      expect(file.stale).toBe(false);
      expect(file.t).toBe(T_NEW);
      expect(file.prev).toEqual(pick(previous.r, PREV_CODES));
    });

    it('keeps the old prev when the source time did not change', async () => {
      const oldPrev: Table = { TJS: 10.9, EUR: 0.91, RUB: 79, CNY: 7.2, KZT: 518, UZS: 12500 };
      writeFileSync(ratesPath, JSON.stringify(previousFile({ t: T_NEW, prev: oldPrev })));
      const result = await mod().run({ fetchFn: respondJson(200, source()), dir, now: NOW });
      expect(result).toBe('fresh');
      expect(readRates().prev).toEqual(oldPrev);
    });

    it('keeps the previous content, sets stale true and keeps updated when the network fails', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('goes stale on an HTTP error status', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const result = await mod().run({ fetchFn: respondText(503, 'down'), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('goes stale when the body is not JSON', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const result = await mod().run({
        fetchFn: respondText(200, '<html>oops</html>'),
        dir,
        now: NOW,
      });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('goes stale when the source reports an error', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const result = await mod().run({
        fetchFn: respondJson(200, { result: 'error', 'error-type': 'quota-reached' }),
        dir,
        now: NOW,
      });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('goes stale when TJS is missing from the response', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify(previous));
      const response = sourceWithRates(without(SOURCE_RATES, 'TJS'));
      const result = await mod().run({ fetchFn: respondJson(200, response), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('keeps an already stale previous file stale', async () => {
      const previous = previousFile();
      writeFileSync(ratesPath, JSON.stringify({ ...previous, stale: true }));
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('stale');
      expect(readRates()).toEqual({ ...previous, stale: true });
    });

    it('does not grow the file when it goes stale', async () => {
      const before = JSON.stringify(previousFile());
      writeFileSync(ratesPath, before);
      await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      const after = readFileSync(ratesPath, 'utf8');
      expect(new TextEncoder().encode(after).length).toBeLessThanOrEqual(
        new TextEncoder().encode(before).length + 'stale":true'.length,
      );
    });

    it('writes nothing when the fetch fails and there is no previous file', async () => {
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(existsSync(ratesPath)).toBe(false);
      expect(readdirSync(dir)).toEqual([]);
    });

    it('treats an unparseable previous file as missing', async () => {
      writeFileSync(ratesPath, '{"v":1,');
      const result = await mod().run({ fetchFn: failNetwork(), dir, now: NOW });
      expect(result).toBe('missing');
      expect(readFileSync(ratesPath, 'utf8')).toBe('{"v":1,');
    });
  });
});
