export interface FileMeta {
  readonly v: 1;
  readonly updated: string;   // 'YYYY-MM-DDTHH:MM:SSZ', UTC
  readonly stale: boolean;
}

export interface NewsFeed {
  readonly p: number;                 // page, 101-109
  readonly sec: string;               // row 5 section name, <= 20 chars
  readonly src: string;               // 'Source: <src>', <= 20 chars
  readonly h: readonly string[];      // headlines, each <= 120 chars
}
export interface NewsFile extends FileMeta { readonly feeds: readonly NewsFeed[]; }

/** [max, min, code] */
export type WeatherDay = readonly [number, number, number];
/**
 * [name, tempNow, windMs, humidity, codeNow, days x5, date?]
 * `date` is optional: 'YYYY-MM-DD', the date of the city's day 0 in its own time zone.
 * Files written before this field existed have 6 elements; use `WeatherFile.d` for them.
 */
export type WeatherCity = readonly [string, number, number, number, number, readonly WeatherDay[], date?: string];
export interface WeatherFile extends FileMeta {
  readonly d: string;                          // 'YYYY-MM-DD', date of day 0 in the first city's time zone; fallback for 6-element cities
  readonly cities: readonly WeatherCity[];     // 1-9 entries, index 0 = default city
}

export interface RatesFile extends FileMeta {
  readonly t: number;                                  // time_last_update_unix of the source
  readonly r: Readonly<Record<string, number>>;        // units of each code per 1 USD, 4 significant digits; USD omitted (= 1)
  readonly prev?: Readonly<Record<string, number>>;    // same table, previous source update, only the 6 TJS-row codes plus TJS
}

export interface WeightsFile extends FileMeta {
  readonly files: readonly (readonly [page: string, name: string, bytes: number])[];
  readonly total: number;                              // news + weather + rates, bytes
}

export interface SiteData {
  readonly news: NewsFile | null;
  readonly weather: WeatherFile | null;
  readonly rates: RatesFile | null;
  readonly weights: WeightsFile | null;
}

export interface PageEnv {
  readonly now: number;           // Date.now() at render time
  readonly tzOffsetMin: number;   // minutes east of UTC, i.e. -new Date().getTimezoneOffset()
}
