/**
 * tests/data/validate.test.ts
 *
 * Boundary validation of the four page files (US-02), task 20 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/data/validate.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import type { NewsFile, RatesFile, WeatherFile, WeightsFile } from '../../src/data/types.ts';
import newsRaw from '../pages/fixtures/news.json?raw';
import weatherRaw from '../pages/fixtures/weather.json?raw';
import ratesRaw from '../pages/fixtures/rates.json?raw';
import weightsRaw from '../pages/fixtures/weights.json?raw';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface ValidateExports {
  readonly parseNews: (input: unknown) => NewsFile | null;
  readonly parseWeather: (input: unknown) => WeatherFile | null;
  readonly parseRates: (input: unknown) => RatesFile | null;
  readonly parseWeights: (input: unknown) => WeightsFile | null;
}

const subject = await loadIfPresent<ValidateExports>('/src/data/validate.ts');

function api(): ValidateExports {
  if (subject === null) {
    throw new Error('src/data/validate.ts is not present');
  }
  return subject;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Path = readonly (string | number)[];

const NEWS: unknown = JSON.parse(newsRaw);
const WEATHER: unknown = JSON.parse(weatherRaw);
const RATES: unknown = JSON.parse(ratesRaw);
const WEIGHTS: unknown = JSON.parse(weightsRaw);

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Deep copy with the value at `path` replaced (or removed when `remove` is true). */
function edit(root: unknown, path: Path, value: unknown, remove = false): unknown {
  const [head, ...rest] = path;
  if (head === undefined) {
    return value;
  }
  if (Array.isArray(root)) {
    const copy: unknown[] = [...root];
    const i = Number(head);
    if (rest.length === 0 && remove) {
      copy.splice(i, 1);
    } else {
      copy[i] = edit(copy[i], rest, value, remove);
    }
    return copy;
  }
  if (isRecord(root)) {
    const copy: Record<string, unknown> = { ...root };
    const key = String(head);
    if (rest.length === 0 && remove) {
      delete copy[key];
    } else {
      copy[key] = edit(copy[key], rest, value, remove);
    }
    return copy;
  }
  return root;
}

function set(root: unknown, path: Path, value: unknown): unknown {
  return edit(root, path, value);
}

function drop(root: unknown, path: Path): unknown {
  return edit(root, path, undefined, true);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('parseNews', () => {
  it('accepts the fixture unchanged', () => {
    expect(api().parseNews(NEWS)).toEqual(NEWS);
  });

  it.each(['v', 'updated', 'stale', 'feeds'])('returns null when %s is missing', (key) => {
    expect(api().parseNews(drop(NEWS, [key]))).toBeNull();
  });

  it.each(['p', 'sec', 'src', 'h'])('returns null when a feed is missing %s', (key) => {
    expect(api().parseNews(drop(NEWS, ['feeds', 0, key]))).toBeNull();
  });

  it('returns null for wrong types', () => {
    const p = api().parseNews;
    expect(p(set(NEWS, ['v'], '1'))).toBeNull();
    expect(p(set(NEWS, ['updated'], 12345))).toBeNull();
    expect(p(set(NEWS, ['stale'], 'false'))).toBeNull();
    expect(p(set(NEWS, ['feeds'], 'none'))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'p'], '101'))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'sec'], 5))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'h'], 'one headline'))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'h', 0], 42))).toBeNull();
  });

  it('returns null for input that is not an object', () => {
    const p = api().parseNews;
    expect(p(null)).toBeNull();
    expect(p(undefined)).toBeNull();
    expect(p('text')).toBeNull();
    expect(p(7)).toBeNull();
    expect(p([])).toBeNull();
  });

  it('returns null for a non-finite page number', () => {
    expect(api().parseNews(set(NEWS, ['feeds', 0, 'p'], Number.NaN))).toBeNull();
    expect(api().parseNews(set(NEWS, ['feeds', 0, 'p'], Number.POSITIVE_INFINITY))).toBeNull();
  });

  it('returns null for a page outside 101-109', () => {
    const p = api().parseNews;
    expect(p(set(NEWS, ['feeds', 0, 'p'], 100))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'p'], 110))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'p'], 0))).toBeNull();
  });

  it('accepts the page range edges 101 and 109', () => {
    expect(api().parseNews(set(NEWS, ['feeds', 0, 'p'], 101))).not.toBeNull();
    expect(api().parseNews(set(NEWS, ['feeds', 0, 'p'], 109))).not.toBeNull();
  });

  it('returns null for a headline over 120 characters and accepts exactly 120', () => {
    const p = api().parseNews;
    expect(p(set(NEWS, ['feeds', 0, 'h', 0], 'a'.repeat(121)))).toBeNull();
    expect(p(set(NEWS, ['feeds', 0, 'h', 0], 'a'.repeat(120)))).not.toBeNull();
  });

  it('strips non-ASCII characters from headlines', () => {
    const dirty = 'Caf\u00e9 \u201Ctalks\u201D \u2014 end \u{1F600}\u0007';
    const result = api().parseNews(set(NEWS, ['feeds', 0, 'h', 0], dirty));
    expect(result).not.toBeNull();
    const headline = result?.feeds[0]?.h[0] ?? '';
    expect(headline.length).toBeGreaterThan(0);
    expect(headline).toMatch(/^[\x20-\x7E]*$/);
  });
});

describe.runIf(subject !== null)('parseWeather', () => {
  it('accepts the fixture unchanged', () => {
    expect(api().parseWeather(WEATHER)).toEqual(WEATHER);
  });

  it.each(['v', 'updated', 'stale', 'd', 'cities'])('returns null when %s is missing', (key) => {
    expect(api().parseWeather(drop(WEATHER, [key]))).toBeNull();
  });

  it('returns null for wrong types', () => {
    const p = api().parseWeather;
    expect(p(set(WEATHER, ['v'], 2))).toBeNull();
    expect(p(set(WEATHER, ['stale'], 0))).toBeNull();
    expect(p(set(WEATHER, ['d'], 20261129))).toBeNull();
    expect(p(set(WEATHER, ['cities'], {}))).toBeNull();
    expect(p(set(WEATHER, ['cities', 0, 0], 8))).toBeNull();
    expect(p(set(WEATHER, ['cities', 0, 1], '7'))).toBeNull();
    expect(p(set(WEATHER, ['cities', 0, 5], 'days'))).toBeNull();
    expect(p(set(WEATHER, ['cities', 0, 5, 0, 0], '11'))).toBeNull();
  });

  it('returns null for non-finite numbers', () => {
    const p = api().parseWeather;
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(p(set(WEATHER, ['cities', 0, 1], bad))).toBeNull();
      expect(p(set(WEATHER, ['cities', 0, 2], bad))).toBeNull();
      expect(p(set(WEATHER, ['cities', 0, 3], bad))).toBeNull();
      expect(p(set(WEATHER, ['cities', 0, 4], bad))).toBeNull();
      expect(p(set(WEATHER, ['cities', 0, 5, 2, 1], bad))).toBeNull();
    }
  });

  it('returns null for a city with the wrong number of days or day fields', () => {
    const p = api().parseWeather;
    expect(p(drop(WEATHER, ['cities', 0, 5, 4]))).toBeNull();
    expect(p(drop(WEATHER, ['cities', 0, 5, 0, 2]))).toBeNull();
  });

  it('returns null for 10 cities and accepts 9', () => {
    const p = api().parseWeather;
    const cities = (WEATHER as { cities: unknown[] }).cities; // fixture shape is known
    expect(cities).toHaveLength(9);
    const ten = set(WEATHER, ['cities'], [...cities, cities[0]]);
    expect(p(ten)).toBeNull();
    expect(p(WEATHER)).not.toBeNull();
  });

  it('returns null for an empty city list', () => {
    expect(api().parseWeather(set(WEATHER, ['cities'], []))).toBeNull();
  });

  it('returns null for a 15-character city name and accepts 14', () => {
    const p = api().parseWeather;
    expect(p(set(WEATHER, ['cities', 0, 0], 'A'.repeat(15)))).toBeNull();
    expect(p(set(WEATHER, ['cities', 0, 0], 'A'.repeat(14)))).not.toBeNull();
  });
});

describe.runIf(subject !== null)('parseRates', () => {
  it('accepts the fixture unchanged', () => {
    expect(api().parseRates(RATES)).toEqual(RATES);
  });

  it.each(['v', 'updated', 'stale', 't', 'r'])('returns null when %s is missing', (key) => {
    expect(api().parseRates(drop(RATES, [key]))).toBeNull();
  });

  it('accepts a file without prev (first build)', () => {
    expect(api().parseRates(drop(RATES, ['prev']))).not.toBeNull();
  });

  it('returns null for wrong types', () => {
    const p = api().parseRates;
    expect(p(set(RATES, ['t'], '1764374400'))).toBeNull();
    expect(p(set(RATES, ['r'], []))).toBeNull();
    expect(p(set(RATES, ['r'], 'none'))).toBeNull();
    expect(p(set(RATES, ['r', 'EUR'], '0.92'))).toBeNull();
    expect(p(set(RATES, ['prev'], 'none'))).toBeNull();
    expect(p(set(RATES, ['prev', 'EUR'], '0.92'))).toBeNull();
    expect(p(set(RATES, ['stale'], null))).toBeNull();
  });

  it('returns null for non-finite numbers', () => {
    const p = api().parseRates;
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(p(set(RATES, ['t'], bad))).toBeNull();
      expect(p(set(RATES, ['r', 'EUR'], bad))).toBeNull();
      expect(p(set(RATES, ['prev', 'EUR'], bad))).toBeNull();
    }
  });
});

describe.runIf(subject !== null)('parseWeights', () => {
  it('accepts the fixture unchanged', () => {
    expect(api().parseWeights(WEIGHTS)).toEqual(WEIGHTS);
  });

  it.each(['v', 'updated', 'stale', 'files', 'total'])('returns null when %s is missing', (key) => {
    expect(api().parseWeights(drop(WEIGHTS, [key]))).toBeNull();
  });

  it('returns null for wrong types', () => {
    const p = api().parseWeights;
    expect(p(set(WEIGHTS, ['files'], 'none'))).toBeNull();
    expect(p(set(WEIGHTS, ['files', 0], 'index'))).toBeNull();
    expect(p(set(WEIGHTS, ['files', 0, 0], 100))).toBeNull();
    expect(p(set(WEIGHTS, ['files', 0, 1], 5))).toBeNull();
    expect(p(set(WEIGHTS, ['files', 0, 2], '612'))).toBeNull();
    expect(p(set(WEIGHTS, ['total'], '3115'))).toBeNull();
  });

  it('returns null for non-finite numbers', () => {
    const p = api().parseWeights;
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(p(set(WEIGHTS, ['total'], bad))).toBeNull();
      expect(p(set(WEIGHTS, ['files', 0, 2], bad))).toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('parsers on arbitrary JSON', () => {
  const parsers: readonly [string, (input: unknown) => unknown][] = [
    ['parseNews', (x) => api().parseNews(x)],
    ['parseWeather', (x) => api().parseWeather(x)],
    ['parseRates', (x) => api().parseRates(x)],
    ['parseWeights', (x) => api().parseWeights(x)],
  ];

  it.each(parsers)('%s never throws and returns null or a stable value', (_name, parse) => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const result = parse(value);
        if (result === null) {
          return;
        }
        const roundTripped: unknown = JSON.parse(JSON.stringify(result));
        expect(parse(roundTripped)).toEqual(roundTripped);
      }),
      { numRuns: 200 },
    );
  });

  it.each(parsers)('%s never throws on arbitrary non-JSON values', (_name, parse) => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(() => parse(value)).not.toThrow();
      }),
      { numRuns: 200 },
    );
  });

  it('parseNews returns an equal value after a round trip for generated valid files', () => {
    const feed = fc.record({
      p: fc.integer({ min: 101, max: 109 }),
      sec: fc.constant('WORLD'),
      src: fc.constant('World feed'),
      h: fc.array(fc.string({ unit: 'binary', maxLength: 120 }), { maxLength: 12 }),
    });
    fc.assert(
      fc.property(fc.array(feed, { maxLength: 3 }), (feeds) => {
        const input = { v: 1, updated: '2026-11-29T15:30:00Z', stale: false, feeds };
        const first = api().parseNews(input);
        if (first === null) {
          return;
        }
        const again = api().parseNews(JSON.parse(JSON.stringify(first)));
        expect(again).toEqual(first);
        for (const f of first.feeds) {
          for (const h of f.h) {
            expect(h).toMatch(/^[\x20-\x7E]*$/);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
