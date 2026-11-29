/**
 * tests/scripts/weights.test.ts
 *
 * Page weight file for the data build (US-12), task 62 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/build-weights.ts exists.
 *
 * Signatures follow design section 7.3:
 *   buildWeightsFile({ news, weather, rates }, updated) -> WeightsFile
 *     files = [['100','index',weather + rates], ['101','news',news],
 *              ['400','weather',weather], ['500','rates',rates]]
 *     total = news + weather + rates (index is not counted twice)
 *     stale is always false
 *
 * The design does not fix the signature of run(), so this test fixes it the
 * same way tests/scripts/rates.test.ts does:
 *   run({ dir, now? }) -> Promise<unknown>
 *     dir  directory that holds news.json, weather.json and rates.json and
 *          receives weights.json (a temp directory here)
 *     now  Date used for `updated` (defaults to the current time)
 *   Sizes are the byte sizes of the files on disk. A missing file counts as 0.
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

const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await loadBuiltin<NodeFs>('node:fs');
const { tmpdir } = await loadBuiltin<NodeOs>('node:os');
const { join } = await loadBuiltin<NodePath>('node:path');

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface SizesShape {
  readonly news: number;
  readonly weather: number;
  readonly rates: number;
}

type WeightEntry = readonly [string, string, number];

interface WeightsFileShape {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly files: readonly WeightEntry[];
  readonly total: number;
}

interface BuildWeightsExports {
  readonly buildWeightsFile: (sizes: SizesShape, updated: string) => WeightsFileShape;
  readonly run: (options: { dir: string; now?: Date }) => Promise<unknown>;
}

const subject = await loadIfPresent<BuildWeightsExports>('/scripts/build-data/build-weights.ts');

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const NOW = new Date(Date.UTC(2026, 10, 29, 15, 30, 0));
const NOW_ISO = '2026-11-29T15:30:00Z';

const SIZES: SizesShape = { news: 1480, weather: 904, rates: 731 };

/** A string whose UTF-8 size is exactly `bytes` (ASCII only). */
function bytesOf(bytes: number): string {
  return 'x'.repeat(bytes);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('build-weights', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): BuildWeightsExports => {
    if (subject === null) {
      throw new Error('build-weights module is missing');
    }
    return subject;
  };

  describe('buildWeightsFile', () => {
    it('builds a version 1 file with the timestamp', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(file.v).toBe(1);
      expect(file.updated).toBe(NOW_ISO);
    });

    it('lists index, news, weather, rates in that order with their page numbers', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(file.files.map((entry) => [entry[0], entry[1]])).toEqual([
        ['100', 'index'],
        ['101', 'news'],
        ['400', 'weather'],
        ['500', 'rates'],
      ]);
    });

    it('sets the index size to weather plus rates', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(file.files[0]).toEqual(['100', 'index', 904 + 731]);
    });

    it('reports news, weather and rates sizes unchanged', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(file.files[1]).toEqual(['101', 'news', 1480]);
      expect(file.files[2]).toEqual(['400', 'weather', 904]);
      expect(file.files[3]).toEqual(['500', 'rates', 731]);
    });

    it('sets the total to news plus weather plus rates, without the index', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(file.total).toBe(1480 + 904 + 731);
    });

    it('counts a size of 0 as 0 in the entry, the index and the total', () => {
      const file = mod().buildWeightsFile({ news: 0, weather: 904, rates: 0 }, NOW_ISO);
      expect(file.files).toEqual([
        ['100', 'index', 904],
        ['101', 'news', 0],
        ['400', 'weather', 904],
        ['500', 'rates', 0],
      ]);
      expect(file.total).toBe(904);
    });

    it('gives all zeros when every size is 0', () => {
      const file = mod().buildWeightsFile({ news: 0, weather: 0, rates: 0 }, NOW_ISO);
      expect(file.files.map((entry) => entry[2])).toEqual([0, 0, 0, 0]);
      expect(file.total).toBe(0);
    });

    it('is always stale false', () => {
      expect(mod().buildWeightsFile(SIZES, NOW_ISO).stale).toBe(false);
      expect(mod().buildWeightsFile({ news: 0, weather: 0, rates: 0 }, NOW_ISO).stale).toBe(false);
    });

    it('matches the weights fixture shape', () => {
      const file = mod().buildWeightsFile(SIZES, NOW_ISO);
      expect(Object.keys(file).sort()).toEqual(['files', 'stale', 'total', 'updated', 'v']);
    });

    it('keeps index = weather + rates and total = news + weather + rates for any sizes', () => {
      const size = fc.integer({ min: 0, max: 2047 });
      fc.assert(
        fc.property(size, size, size, (news, weather, rates) => {
          const file = mod().buildWeightsFile({ news, weather, rates }, NOW_ISO);
          expect(file.files[0]?.[2]).toBe(weather + rates);
          expect(file.total).toBe(news + weather + rates);
          expect(file.stale).toBe(false);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('run', () => {
    let dir = '';
    let weightsPath = '';

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'page100-weights-'));
      weightsPath = join(dir, 'weights.json');
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    function readWeights(): WeightsFileShape {
      // Type assertion: the file was written by the code under test, and the
      // fields are checked by the expectations that follow.
      return JSON.parse(readFileSync(weightsPath, 'utf8')) as WeightsFileShape;
    }

    function writeSized(name: string, bytes: number): void {
      writeFileSync(join(dir, name), bytesOf(bytes));
    }

    it('reads the sizes of the three files from disk and writes weights.json', async () => {
      writeSized('news.json', 1480);
      writeSized('weather.json', 904);
      writeSized('rates.json', 731);
      await mod().run({ dir, now: NOW });
      const file = readWeights();
      expect(file.v).toBe(1);
      expect(file.updated).toBe(NOW_ISO);
      expect(file.stale).toBe(false);
      expect(file.files).toEqual([
        ['100', 'index', 904 + 731],
        ['101', 'news', 1480],
        ['400', 'weather', 904],
        ['500', 'rates', 731],
      ]);
      expect(file.total).toBe(1480 + 904 + 731);
    });

    it('counts a missing file as 0 bytes', async () => {
      writeSized('weather.json', 904);
      writeSized('rates.json', 731);
      await mod().run({ dir, now: NOW });
      const file = readWeights();
      expect(file.files).toEqual([
        ['100', 'index', 904 + 731],
        ['101', 'news', 0],
        ['400', 'weather', 904],
        ['500', 'rates', 731],
      ]);
      expect(file.total).toBe(904 + 731);
    });

    it('writes zeros when no page file exists', async () => {
      await mod().run({ dir, now: NOW });
      const file = readWeights();
      expect(file.files.map((entry) => entry[2])).toEqual([0, 0, 0, 0]);
      expect(file.total).toBe(0);
    });

    it('measures bytes, not characters', async () => {
      // 'é' is two bytes in UTF-8.
      writeFileSync(join(dir, 'news.json'), 'é'.repeat(10));
      await mod().run({ dir, now: NOW });
      expect(readWeights().files[1]).toEqual(['101', 'news', 20]);
    });

    it('is always stale false, even when the other files are stale', async () => {
      writeFileSync(join(dir, 'news.json'), '{"v":1,"stale":true}');
      await mod().run({ dir, now: NOW });
      expect(readWeights().stale).toBe(false);
    });

    it('writes minified JSON with no trailing newline', async () => {
      writeSized('news.json', 100);
      await mod().run({ dir, now: NOW });
      const text = readFileSync(weightsPath, 'utf8');
      expect(text).toBe(JSON.stringify(JSON.parse(text)));
    });

    it('does not count its own previous weights.json', async () => {
      writeSized('news.json', 100);
      await mod().run({ dir, now: NOW });
      await mod().run({ dir, now: NOW });
      expect(readWeights().total).toBe(100);
    });
  });
});
