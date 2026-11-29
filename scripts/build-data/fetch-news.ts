/**
 * scripts/build-data/fetch-news.ts
 *
 * News fetcher for the data build (US-12, US-13). Node only, not bundled into
 * the site. Writes news.json, or keeps the previous file marked stale.
 */

import {
  DATA_DIR,
  FETCH_TIMEOUT_MS,
  MAX_HEADLINE_CHARS,
  MAX_HEADLINES_PER_FEED,
  NEWS_FEEDS,
} from './config.ts';
import type { NewsFeedConfig } from './config.ts';
import { fitNews } from './fit.ts';
import { fetchText, readJsonIfPresent, writeJson } from './io.ts';
import type { RunResult } from './io.ts';
import { cleanText, truncateAtWord } from './text.ts';
import type { NewsFeed, NewsFile } from '../../src/data/types.ts';

export interface RssItem {
  readonly title: string;
}

type FetchLike = (url: string, init?: { readonly signal?: AbortSignal }) => Promise<Response>;

const ITEM_PATTERN = /<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
const TITLE_PATTERN = /<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i;

// Reads <item><title> (RSS) and <entry><title> (Atom). Titles are cleaned to
// printable ASCII; empty and duplicate titles are dropped, first one kept.
export function parseRss(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const seen = new Set<string>();
  for (const match of xml.matchAll(ITEM_PATTERN)) {
    const body = match[2] ?? '';
    const raw = TITLE_PATTERN.exec(body)?.[1];
    if (raw === undefined) {
      continue;
    }
    const title = cleanText(raw);
    if (title === '' || seen.has(title)) {
      continue;
    }
    seen.add(title);
    items.push({ title });
  }
  return items;
}

export function buildNewsFile(
  results: readonly { feed: NewsFeedConfig; items: readonly RssItem[] }[],
  updated: string,
): NewsFile {
  const feeds: NewsFeed[] = results.map(({ feed, items }) => ({
    p: feed.page,
    sec: feed.sec,
    src: feed.src,
    h: items
      .map((item) => truncateAtWord(item.title, MAX_HEADLINE_CHARS))
      .filter((title) => title !== '')
      .slice(0, MAX_HEADLINES_PER_FEED),
  }));
  return { v: 1, updated, stale: false, feeds };
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function buildFresh(fetchFn: FetchLike, now: Date): Promise<NewsFile> {
  // Adapts the narrow FetchLike type to the signature fetchText expects.
  const adapted: typeof fetch = (input, init) =>
    fetchFn(String(input), init?.signal ? { signal: init.signal } : undefined);
  const results = await Promise.all(
    NEWS_FEEDS.map(async (feed) => {
      const xml = await fetchText(feed.url, FETCH_TIMEOUT_MS, adapted);
      const items = parseRss(xml);
      if (items.length === 0) {
        throw new Error(`no headlines in ${feed.url}`);
      }
      return { feed, items };
    }),
  );
  const built = buildNewsFile(results, isoSeconds(now));
  const fitted = fitNews(built);
  if (fitted.dropped.length > 0) {
    console.log(`news: dropped ${fitted.dropped.join('; ')}`);
  }
  return fitted.file;
}

export async function run(options: {
  fetchFn?: FetchLike;
  dir?: string;
  now?: Date;
}): Promise<RunResult> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const dir = options.dir ?? DATA_DIR;
  const now = options.now ?? new Date();
  const path = `${dir}/news.json`;

  try {
    const file = await buildFresh(fetchFn, now);
    const bytes = writeJson(path, file);
    console.log(`news: wrote ${bytes} bytes`);
    return 'fresh';
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`news: fetch failed (${reason})`);
    const previous = readJsonIfPresent(path);
    if (!isRecord(previous)) {
      console.log('news: no previous file, nothing written');
      return 'missing';
    }
    const bytes = writeJson(path, { ...previous, stale: true });
    console.log(`news: kept previous file as stale, ${bytes} bytes`);
    return 'stale';
  }
}
