/**
 * tests/scripts/index.test.ts
 *
 * Orchestrator of the data build (US-12, US-13), task 64 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/index.ts exists.
 *
 * The design fixes only `exitCode` by name (design section 7.2). This test
 * fixes the rest of the signatures:
 *
 *   exitCode(results) -> 0 | 1
 *     results  the RunResult of the three fetchers (news, weather, rates) as
 *              an array. Returns 1 only when none of them is 'fresh'.
 *
 *   runAll(runners) -> Promise<{ news, weather, rates, weights }>
 *     runners  { news, weather, rates, weights }, each () => Promise<RunResult>.
 *              News, weather and rates start in that order. Weights starts
 *              only after all three have settled. A runner that throws or
 *              rejects counts as 'missing' or 'stale', never 'fresh', and
 *              does not stop the other runners.
 *
 * Importing the module must not run the build: the CLI part is guarded by the
 * entry-point check (design section 7.3).
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

type RunResultShape = 'fresh' | 'stale' | 'missing';

type Runner = () => Promise<RunResultShape>;

interface RunnersShape {
  readonly news: Runner;
  readonly weather: Runner;
  readonly rates: Runner;
  readonly weights: Runner;
}

interface RunAllResultShape {
  readonly news: RunResultShape;
  readonly weather: RunResultShape;
  readonly rates: RunResultShape;
  readonly weights: RunResultShape;
}

interface IndexExports {
  readonly exitCode: (results: readonly RunResultShape[]) => number;
  readonly runAll: (runners: RunnersShape) => Promise<RunAllResultShape>;
}

const subject = await loadIfPresent<IndexExports>('/scripts/build-data/index.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const RESULTS: readonly RunResultShape[] = ['fresh', 'stale', 'missing'];

/** A runner that records its start and end in `log` and resolves with `result`. */
function recording(
  name: string,
  result: RunResultShape,
  log: string[],
  delayMs = 0,
): Runner {
  return async () => {
    log.push(`${name}:start`);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, delayMs);
    });
    log.push(`${name}:end`);
    return result;
  };
}

function constant(result: RunResultShape): Runner {
  return () => Promise.resolve(result);
}

function throwing(): Runner {
  return () => Promise.reject(new Error('boom'));
}

function throwsSynchronously(): Runner {
  return () => {
    throw new Error('boom');
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('build-data index', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): IndexExports => {
    if (subject === null) {
      throw new Error('index module is missing');
    }
    return subject;
  };

  describe('exitCode', () => {
    it('is 0 when all three fetchers are fresh', () => {
      expect(mod().exitCode(['fresh', 'fresh', 'fresh'])).toBe(0);
    });

    it('is 0 when only one fetcher is fresh, whichever it is', () => {
      expect(mod().exitCode(['fresh', 'missing', 'missing'])).toBe(0);
      expect(mod().exitCode(['missing', 'fresh', 'missing'])).toBe(0);
      expect(mod().exitCode(['stale', 'stale', 'fresh'])).toBe(0);
    });

    it('is 1 when all three are stale', () => {
      expect(mod().exitCode(['stale', 'stale', 'stale'])).toBe(1);
    });

    it('is 1 when all three are missing', () => {
      expect(mod().exitCode(['missing', 'missing', 'missing'])).toBe(1);
    });

    it('is 1 for a mix of stale and missing with no fresh', () => {
      expect(mod().exitCode(['stale', 'missing', 'stale'])).toBe(1);
    });

    it('is 1 only when none of the three is fresh (property)', () => {
      const result = fc.constantFrom(...RESULTS);
      fc.assert(
        fc.property(fc.tuple(result, result, result), (results) => {
          const anyFresh = results.includes('fresh');
          expect(mod().exitCode(results)).toBe(anyFresh ? 0 : 1);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('runAll', () => {
    it('returns the result of each runner', async () => {
      const result = await mod().runAll({
        news: constant('fresh'),
        weather: constant('stale'),
        rates: constant('missing'),
        weights: constant('fresh'),
      });
      expect(result).toEqual({
        news: 'fresh',
        weather: 'stale',
        rates: 'missing',
        weights: 'fresh',
      });
    });

    it('starts news, weather and rates in that order', async () => {
      const log: string[] = [];
      await mod().runAll({
        news: recording('news', 'fresh', log),
        weather: recording('weather', 'fresh', log),
        rates: recording('rates', 'fresh', log),
        weights: recording('weights', 'fresh', log),
      });
      const starts = log.filter((entry) => entry.endsWith(':start'));
      expect(starts.slice(0, 3)).toEqual(['news:start', 'weather:start', 'rates:start']);
    });

    it('starts weights only after the three fetchers have finished', async () => {
      const log: string[] = [];
      await mod().runAll({
        // The slowest fetcher is not the last one started.
        news: recording('news', 'fresh', log, 30),
        weather: recording('weather', 'fresh', log, 5),
        rates: recording('rates', 'fresh', log, 15),
        weights: recording('weights', 'fresh', log),
      });
      const weightsStart = log.indexOf('weights:start');
      expect(weightsStart).toBe(log.length - 2);
      for (const name of ['news', 'weather', 'rates']) {
        expect(log.indexOf(`${name}:end`)).toBeLessThan(weightsStart);
      }
    });

    it('runs weights exactly once', async () => {
      const log: string[] = [];
      await mod().runAll({
        news: constant('fresh'),
        weather: constant('fresh'),
        rates: constant('fresh'),
        weights: recording('weights', 'fresh', log),
      });
      expect(log).toEqual(['weights:start', 'weights:end']);
    });

    it('counts a rejecting fetcher as missing or stale, not fresh', async () => {
      const result = await mod().runAll({
        news: throwing(),
        weather: constant('fresh'),
        rates: constant('fresh'),
        weights: constant('fresh'),
      });
      expect(['missing', 'stale']).toContain(result.news);
    });

    it('counts a fetcher that throws synchronously as missing or stale, not fresh', async () => {
      const result = await mod().runAll({
        news: constant('fresh'),
        weather: throwsSynchronously(),
        rates: constant('fresh'),
        weights: constant('fresh'),
      });
      expect(['missing', 'stale']).toContain(result.weather);
    });

    it('still runs the other fetchers and weights after one fetcher throws', async () => {
      const log: string[] = [];
      const result = await mod().runAll({
        news: throwing(),
        weather: recording('weather', 'fresh', log),
        rates: recording('rates', 'stale', log),
        weights: recording('weights', 'fresh', log),
      });
      expect(log).toContain('weather:end');
      expect(log).toContain('rates:end');
      expect(log).toContain('weights:end');
      expect(result.weather).toBe('fresh');
      expect(result.rates).toBe('stale');
      expect(result.weights).toBe('fresh');
    });

    it('still runs weights when every fetcher throws', async () => {
      const log: string[] = [];
      const result = await mod().runAll({
        news: throwing(),
        weather: throwing(),
        rates: throwsSynchronously(),
        weights: recording('weights', 'fresh', log),
      });
      expect(log).toEqual(['weights:start', 'weights:end']);
      expect(result.weights).toBe('fresh');
    });

    it('gives exit code 1 when every fetcher throws', async () => {
      const result = await mod().runAll({
        news: throwing(),
        weather: throwing(),
        rates: throwing(),
        weights: constant('fresh'),
      });
      expect(mod().exitCode([result.news, result.weather, result.rates])).toBe(1);
    });

    it('gives exit code 0 when one fetcher is fresh and the others throw', async () => {
      const result = await mod().runAll({
        news: throwing(),
        weather: constant('fresh'),
        rates: throwing(),
        weights: constant('fresh'),
      });
      expect(mod().exitCode([result.news, result.weather, result.rates])).toBe(0);
    });

    it('does not let the weights result decide the exit code', async () => {
      const result = await mod().runAll({
        news: constant('missing'),
        weather: constant('missing'),
        rates: constant('missing'),
        weights: constant('fresh'),
      });
      expect(mod().exitCode([result.news, result.weather, result.rates])).toBe(1);
    });
  });
});
