/**
 * scripts/build-data/build-weights.ts
 *
 * Page weight file for the data build (US-12). Node only, not bundled into
 * the site. Reads the byte sizes of news.json, weather.json and rates.json
 * from disk and writes weights.json. Runs after the three fetchers.
 */

import { DATA_DIR } from './config.ts';
import { writeJson } from './io.ts';
import type { RunResult } from './io.ts';
import type { WeightsFile } from '../../src/data/types.ts';

export interface PageSizes {
  readonly news: number;
  readonly weather: number;
  readonly rates: number;
}

// @types/node is not installed, so declare the one Node API this script uses.
interface NodeFs {
  statSync(path: string): { readonly size: number };
}

// A variable specifier keeps tsc from resolving Node modules it has no types for.
// The assertion is safe: this is the built-in Node module with the shape declared above.
async function loadNode<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

const fs = await loadNode<NodeFs>('node:fs');

// index = weather + rates (the TODAY strip is all page 100 needs).
// total = news + weather + rates, so index is not counted twice (design conflict 6).
export function buildWeightsFile(sizes: PageSizes, updated: string): WeightsFile {
  return {
    v: 1,
    updated,
    stale: false,
    files: [
      ['100', 'index', sizes.weather + sizes.rates],
      ['101', 'news', sizes.news],
      ['400', 'weather', sizes.weather],
      ['500', 'rates', sizes.rates],
    ],
    total: sizes.news + sizes.weather + sizes.rates,
  };
}

// Size in bytes of a file on disk. A missing or unreadable file counts as 0.
function sizeOf(path: string): number {
  try {
    return fs.statSync(path).size;
  } catch {
    return 0;
  }
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export async function run(options: { dir?: string; now?: Date } = {}): Promise<RunResult> {
  const dir = options.dir ?? DATA_DIR;
  const now = options.now ?? new Date();
  const sizes: PageSizes = {
    news: sizeOf(`${dir}/news.json`),
    weather: sizeOf(`${dir}/weather.json`),
    rates: sizeOf(`${dir}/rates.json`),
  };
  const file = buildWeightsFile(sizes, isoSeconds(now));
  const bytes = writeJson(`${dir}/weights.json`, file);
  console.log(`weights: wrote ${bytes} bytes (total ${file.total})`);
  return 'fresh';
}
