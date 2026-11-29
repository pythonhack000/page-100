export const DATA_DIR = 'public/data';
export const FILE_LIMIT_BYTES = 2048; // check-sizes.ts
export const FILE_BUDGET_BYTES = 2000; // fit*()
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_HEADLINE_CHARS = 120;
export const MAX_HEADLINES_PER_FEED = 12;

export interface NewsFeedConfig {
  page: number;
  sec: string;
  src: string;
  url: string;
}

// One entry per feed, pages 101-109. `sec` and `src` are the on-screen labels.
// They are neutral text: no publisher names in strings (design conflict 8).
export const NEWS_FEEDS: readonly NewsFeedConfig[] = [
  {
    page: 101,
    sec: 'WORLD',
    src: 'World feed',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  },
];

export interface CityConfig {
  name: string; // 14 characters at most
  lat: number;
  lon: number;
}

// The order is the order of the picker digits 1-9 on page 401. Index 0 is the default city.
export const CITIES: readonly CityConfig[] = [
  { name: 'Dushanbe', lat: 38.56, lon: 68.77 },
  { name: 'Khujand', lat: 40.28, lon: 69.62 },
  { name: 'Bokhtar', lat: 37.84, lon: 68.78 },
  { name: 'Kulob', lat: 37.91, lon: 69.78 },
  { name: 'Khorog', lat: 37.49, lon: 71.55 },
  { name: 'Tashkent', lat: 41.3, lon: 69.24 },
  { name: 'Almaty', lat: 43.24, lon: 76.89 },
  { name: 'Moscow', lat: 55.76, lon: 37.62 },
  { name: 'Istanbul', lat: 41.01, lon: 28.98 },
];

export const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
export const RATE_CODES: readonly string[] = [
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
export const PREV_CODES: readonly string[] = ['TJS', 'EUR', 'RUB', 'CNY', 'KZT', 'UZS'];
