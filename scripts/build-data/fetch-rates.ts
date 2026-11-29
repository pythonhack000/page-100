/**
 * scripts/build-data/fetch-rates.ts
 *
 * Exchange-rate fetcher for the data build (US-12, US-13). Node only, not
 * bundled into the site. Writes rates.json, or keeps the previous file marked
 * stale.
 */

import { DATA_DIR, FETCH_TIMEOUT_MS, PREV_CODES, RATE_CODES, RATES_URL } from './config.ts';
import { fetchText, readJsonIfPresent, writeJson } from './io.ts';
import type { RunResult } from './io.ts';
import type { RatesFile } from '../../src/data/types.ts';

export interface MappedRates {
  readonly t: number;
  readonly r: Record<string, number>;
}

type FetchLike = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

// Rounds to four significant digits.
export function toSig4(n: number): number {
  return Number(n.toPrecision(4));
}

// Throws unless the source reports success and carries a usable TJS rate.
// Requested codes that are absent or not finite positive numbers are omitted.
export function mapRates(json: unknown, codes: readonly string[]): MappedRates {
  if (!isRecord(json)) {
    throw new Error('rates: response is not an object');
  }
  if (json['result'] !== 'success') {
    throw new Error(`rates: result is ${String(json['result'])}`);
  }
  const t = json['time_last_update_unix'];
  if (!isFiniteNumber(t)) {
    throw new Error('rates: time_last_update_unix is not a finite number');
  }
  const table = json['rates'];
  if (!isRecord(table)) {
    throw new Error('rates: rates table is missing');
  }
  const tjs = table['TJS'];
  if (!isFiniteNumber(tjs) || tjs <= 0) {
    throw new Error('rates: TJS is missing or not a positive number');
  }

  const r: Record<string, number> = {};
  for (const code of codes) {
    const value = table[code];
    if (isFiniteNumber(value) && value > 0) {
      r[code] = toSig4(value);
    }
  }
  return { t, r };
}

function pickCodes(
  table: Readonly<Record<string, number>>,
  codes: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const code of codes) {
    const value = table[code];
    if (value !== undefined) {
      out[code] = value;
    }
  }
  return out;
}

// prev rule (design 3.3): t changed -> PREV_CODES subset of the old r;
// t unchanged -> the old prev; no previous file -> no prev.
export function buildRatesFile(
  mapped: MappedRates,
  previous: RatesFile | null,
  updated: string,
): RatesFile {
  const base = { v: 1, updated, stale: false, t: mapped.t, r: mapped.r } as const;
  if (previous === null) {
    return base;
  }
  if (previous.t !== mapped.t) {
    return { ...base, prev: pickCodes(previous.r, PREV_CODES) };
  }
  return previous.prev === undefined ? base : { ...base, prev: previous.prev };
}

// Returns the parsed previous file when it has the fields this script relies on.
function asRatesFile(value: unknown): RatesFile | null {
  if (!isRecord(value) || !isFiniteNumber(value['t']) || !isRecord(value['r'])) {
    return null;
  }
  const r: Record<string, number> = {};
  for (const [code, rate] of Object.entries(value['r'])) {
    if (isFiniteNumber(rate)) {
      r[code] = rate;
    }
  }
  const base = { v: 1, updated: String(value['updated']), stale: false, t: value['t'], r } as const;
  const prev = value['prev'];
  if (!isRecord(prev)) {
    return base;
  }
  const prevTable: Record<string, number> = {};
  for (const [code, rate] of Object.entries(prev)) {
    if (isFiniteNumber(rate)) {
      prevTable[code] = rate;
    }
  }
  return { ...base, prev: prevTable };
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export async function run(options: {
  fetchFn?: FetchLike;
  dir?: string;
  now?: Date;
}): Promise<RunResult> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const dir = options.dir ?? DATA_DIR;
  const now = options.now ?? new Date();
  const path = `${dir}/rates.json`;
  const previousRaw = readJsonIfPresent(path);

  try {
    // Adapts the narrow FetchLike type to the signature fetchText expects.
    const adapted: typeof fetch = (input, init) =>
      fetchFn(String(input), init?.signal ? { signal: init.signal } : undefined);
    const body = await fetchText(RATES_URL, FETCH_TIMEOUT_MS, adapted);
    const json: unknown = JSON.parse(body);
    const mapped = mapRates(json, RATE_CODES);
    const file = buildRatesFile(mapped, asRatesFile(previousRaw), isoSeconds(now));
    const bytes = writeJson(path, file);
    console.log(`rates: wrote ${bytes} bytes`);
    return 'fresh';
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`rates: fetch failed (${reason})`);
    if (!isRecord(previousRaw)) {
      console.log('rates: no previous file, nothing written');
      return 'missing';
    }
    const bytes = writeJson(path, { ...previousRaw, stale: true });
    console.log(`rates: kept previous file as stale, ${bytes} bytes`);
    return 'stale';
  }
}
