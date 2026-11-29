/**
 * Loading of the four page files (US-02).
 *
 * The only module that calls `fetch`. The fetch function is passed in so
 * tests can use a fake. Any failure (non-2xx status, network error,
 * timeout, bad JSON, failed validation) gives `null` for that file only.
 * Nothing is retried.
 */

import type { SiteData } from './types.ts';
import { parseNews, parseRates, parseWeather, parseWeights } from './validate.ts';

const DEFAULT_TIMEOUT_MS = 8000;

/** Fetches one file and parses it with `parse`; `null` on any failure. */
async function loadOne<T>(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number,
  parse: (input: unknown) => T | null,
): Promise<T | null> {
  try {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      return null;
    }
    const body: unknown = await response.json();
    return parse(body);
  } catch {
    return null;
  }
}

export async function loadSiteData(
  fetchFn: typeof fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<SiteData> {
  // Paths are relative to the page because Vite's `base` is `./`.
  const [news, weather, rates, weights] = await Promise.all([
    loadOne(fetchFn, 'data/news.json', timeoutMs, parseNews),
    loadOne(fetchFn, 'data/weather.json', timeoutMs, parseWeather),
    loadOne(fetchFn, 'data/rates.json', timeoutMs, parseRates),
    loadOne(fetchFn, 'data/weights.json', timeoutMs, parseWeights),
  ]);
  return { news, weather, rates, weights };
}
