import { FILE_BUDGET_BYTES } from './config.ts';
import type { NewsFeed, NewsFile, WeatherCity, WeatherFile } from '../../src/data/types.ts';

export interface FitResult<T> {
  readonly file: T;
  readonly dropped: readonly string[];
}

const encoder = new TextEncoder();

// UTF-8 size of the minified JSON, the same count as Buffer.byteLength(JSON.stringify(value)).
export function byteLength(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

// Drops the last headline of the last feed until the file fits.
// A feed that loses its last headline is removed with it.
export function fitNews(file: NewsFile): FitResult<NewsFile> {
  let feeds: NewsFeed[] = [...file.feeds];
  const dropped: string[] = [];

  while (feeds.length > 0 && byteLength({ ...file, feeds }) > FILE_BUDGET_BYTES) {
    const last = feeds[feeds.length - 1];
    if (last === undefined) {
      break;
    }
    if (last.h.length === 0) {
      feeds = feeds.slice(0, -1);
      dropped.push(`feed ${last.p}`);
      continue;
    }
    const removed = last.h[last.h.length - 1];
    const rest = last.h.slice(0, -1);
    dropped.push(`headline ${last.p}: ${removed ?? ''}`);
    if (rest.length === 0) {
      feeds = feeds.slice(0, -1);
      dropped.push(`feed ${last.p}`);
    } else {
      feeds = [...feeds.slice(0, -1), { ...last, h: rest }];
    }
  }

  if (dropped.length === 0) {
    return { file, dropped };
  }
  return { file: { ...file, feeds }, dropped };
}

// Drops cities from the end until the file fits. City 0 is never dropped.
export function fitWeather(file: WeatherFile): FitResult<WeatherFile> {
  let cities: WeatherCity[] = [...file.cities];
  const dropped: string[] = [];

  while (cities.length > 1 && byteLength({ ...file, cities }) > FILE_BUDGET_BYTES) {
    const last = cities[cities.length - 1];
    cities = cities.slice(0, -1);
    dropped.push(`city ${last === undefined ? '' : last[0]}`);
  }

  if (dropped.length === 0) {
    return { file, dropped };
  }
  return { file: { ...file, cities }, dropped };
}
