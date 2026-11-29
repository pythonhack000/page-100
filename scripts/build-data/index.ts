/**
 * scripts/build-data/index.ts
 *
 * Orchestrator of the data build (US-12, US-13). Node only, not bundled into
 * the site. Runs news, weather and rates in that order, then weights, which
 * reads the sizes of the files the other three wrote.
 */

import { run as runNews } from './fetch-news.ts';
import { run as runWeather } from './fetch-weather.ts';
import { run as runRates } from './fetch-rates.ts';
import { run as runWeights } from './build-weights.ts';
import type { RunResult } from './io.ts';

export type Runner = () => Promise<RunResult>;

export interface Runners {
  readonly news: Runner;
  readonly weather: Runner;
  readonly rates: Runner;
  readonly weights: Runner;
}

export interface AllResults {
  readonly news: RunResult;
  readonly weather: RunResult;
  readonly rates: RunResult;
  readonly weights: RunResult;
}

interface NodeProcess {
  argv: string[];
  exitCode?: number;
}
interface NodePath {
  resolve(...parts: string[]): string;
}
interface NodeUrl {
  pathToFileURL(path: string): { href: string };
}

// The build fails only when none of the three fetchers produced fresh data.
export function exitCode(results: readonly RunResult[]): number {
  return results.includes('fresh') ? 0 : 1;
}

// A runner that throws or rejects counts as 'missing' and never stops the others.
async function settle(name: string, runner: Runner): Promise<RunResult> {
  try {
    return await runner();
  } catch (error) {
    console.log(`${name}: failed: ${error instanceof Error ? error.message : String(error)}`);
    return 'missing';
  }
}

// Starts news, weather and rates in that order, waits for all three, then runs weights.
export async function runAll(runners: Runners): Promise<AllResults> {
  const newsPromise = settle('news', runners.news);
  const weatherPromise = settle('weather', runners.weather);
  const ratesPromise = settle('rates', runners.rates);
  const [news, weather, rates] = await Promise.all([newsPromise, weatherPromise, ratesPromise]);
  const weights = await settle('weights', runners.weights);
  return { news, weather, rates, weights };
}

// A variable specifier keeps tsc from resolving Node modules it has no types for.
// The assertion is safe: these are the built-in Node modules with the shapes declared above.
async function loadNode<T>(specifier: string): Promise<T> {
  return (await import(/* @vite-ignore */ specifier)) as T;
}

// The assertion is safe: `process` exists when this runs under Node, and is absent elsewhere.
const proc = (globalThis as { process?: NodeProcess }).process;
const entry = proc?.argv[1];
if (proc !== undefined && entry !== undefined) {
  const [path, url] = await Promise.all([
    loadNode<NodePath>('node:path'),
    loadNode<NodeUrl>('node:url'),
  ]);
  if (import.meta.url === url.pathToFileURL(path.resolve(entry)).href) {
    const results = await runAll({
      news: () => runNews({}),
      weather: () => runWeather({}),
      rates: () => runRates({}),
      weights: () => runWeights(),
    });
    console.log(
      `build-data: news ${results.news}, weather ${results.weather}, rates ${results.rates}, weights ${results.weights}`,
    );
    proc.exitCode = exitCode([results.news, results.weather, results.rates]);
  }
}
