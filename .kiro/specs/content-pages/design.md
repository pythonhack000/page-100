# Design: Content pages, data pipeline and hooks

Implements `.kiro/specs/content-pages/requirements.md` (US-01 to US-14). Layout source of truth is `docs/page-content.md`. Row numbers below are grid rows (row 0 is the header, row 23 is Fastext), the same convention as `src/pages/p666.ts`.

## 0. Conflicts found while reading, and how this design settles them

Each item needs a "yes" from the maintainer or a one-line edit to the named file before implementation.

| # | Conflict | Decision in this design | File to edit |
|---|----------|-------------------------|--------------|
| 1 | US-04 says the subpage notation sits at columns 19–21. In the docs row `NEWS  101           1/3` the `1/3` starts at column 20. | Columns 20–22 (docs win). | `requirements.md` US-04 |
| 2 | US-07 gives a decimals rule (≥1: 2 decimals, otherwise 3). The docs row `UZS ... 0.86` has 2 decimals for a value below 1. | A fixed decimals table per row (section 4.5). It reproduces every docs row. | `requirements.md` US-07 |
| 3 | US-04: 4 headlines × 3 lines + 3 blank rows is 15 rows. Rows 6–18 give 13. | Paginate by rows as well as by count (section 4.2). The count is `ceil(n/4)` whenever headlines are short, which covers the tests listed in US-04. | `requirements.md` US-04 |
| 4 | The docs name the files `p101.json`, `p400.json`, `p500.json`. Steering and requirements say `news.json`, `weather.json`, `rates.json`. | Steering names. | `docs/page-content.md` |
| 5 | Page 401 has no row layout in the docs. | Layout fixed in section 4.3. | `docs/page-content.md` |
| 6 | Page 888 row `100  index` has no data file. | `weights.json` reports `index` as `weather.json` + `rates.json` bytes, because the TODAY strip is the only data page 100 needs. The service total is news + weather + rates, so `index` is not counted twice. | none |
| 7 | "Next" on the last news page. | Next = the next page up (wrapping from 109 to 101) that has a feed entry. When no other page has data, the green slot is empty and row 21 reads `Index 100`. | none |
| 8 | `tech.md` names BBC and Reuters as example feeds. `tech.md` and `product.md` forbid third-party marks in strings. | The label printed on screen (`src`, `sec`) is set in `config.ts` and defaults to neutral text (`World feed`). The feed URL stays in `config.ts` only. The maintainer decides whether a publisher name is acceptable. | `config.ts`, decision |
| 9 | A commit pushed by `data-build.yml` with `GITHUB_TOKEN` does not trigger other workflows, so `deploy.yml` will not run on it. | Out of scope. `deploy.yml` needs a `workflow_run` or `workflow_dispatch` trigger from `data-build.yml`. | `.github/workflows/deploy.yml` |
| 10 | `package.json` already has `build:data` pointing at `scripts/build-data/index.ts`; requirements list no `index.ts`. | `index.ts` is the orchestrator and is kept. | none |

## 1. Module list

New or changed files, with exact paths. Nothing under `src/fx/` or `src/pages/p666.ts` changes.

### `src/data/` (pure except `load.ts`)

| Path | Purpose |
|------|---------|
| `src/data/types.ts` | `NewsFile`, `WeatherFile`, `RatesFile`, `WeightsFile`, `SiteData`, `PageEnv`. Types only. |
| `src/data/validate.ts` | `parseNews`, `parseWeather`, `parseRates`, `parseWeights`: `unknown -> File | null`. Never throw. |
| `src/data/load.ts` | `loadSiteData(fetchFn, signalFactory)`: the only code that calls `fetch`. Called once from `main.ts`. Takes `fetch` as an argument so tests use a fake. |

### `src/pages/` (all pure)

| Path | Purpose |
|------|---------|
| `src/pages/rows.ts` | Row helpers shared by the new pages: `textRow`, `titleRow`, `bandRow`, `concealedRow`, `composeRow`, `mosaicRow`, `assemble`, `blank`. Same behaviour as the private helpers in `p666.ts`, which stays untouched. |
| `src/pages/text.ts` | `sanitise`, `wrapWords`, `wrapHeadline`, `formatTemp`, `formatHm`, `pad3`, `isStale`, `staleLine`. |
| `src/pages/offline.ts` | `renderOffline(spec)`: the shared `NO SIGNAL` layout (US-02). |
| `src/pages/icons.ts` | Weather icon bitmaps and `bitmapToSixels`. |
| `src/pages/not-found.ts` | `notFound: PageModule` (moved out of `main.ts`). |
| `src/pages/p100.ts` | `renderIndex` (replaces the static `p100` export). |
| `src/pages/p101_109.ts` | `renderNews`, `paginateNews`, `newsSubpageCount`, `nextNewsPage`. |
| `src/pages/p400.ts` | `renderWeather`, `conditionOf`. |
| `src/pages/p401.ts` | `renderCityPicker`, `CITY_COUNT`. |
| `src/pages/p500.ts` | `renderRates`, `formatRateRow`. |
| `src/pages/p777.ts` | `STATION_LINE_URL`, `stationLineHref`, `renderCall`. |
| `src/pages/p888.ts` | `renderAbout`. |
| `src/pages/p999.ts` | `renderNotForBroadcast`. |
| `src/pages/registry.ts` | `SiteContext`, `buildModules(ctx)`: turns the pure render functions into `PageModule`s. |

### `src/nav/`

| Path | Purpose |
|------|---------|
| `src/nav/router.ts` | Changed: not-found header, page 999, `currentPage` (section 6). |
| `src/nav/session.ts` | New, pure: `SessionState`, reveal toggle and 999 unlock, pages-viewed counter, first-visit read with injected storage. |
| `src/nav/city-pick.ts` | New, pure: `cityFromTimeout` (section 5.4). |

### `src/renderer/`

| Path | Purpose |
|------|---------|
| `src/renderer/reveal.ts` | New, pure: `paintColours(cell, reveal)`. |
| `src/renderer/dom-renderer.ts` | Changed: `renderPage(mounted, page, reveal = false)` and the mosaic-to-text fix from `docs/page-content.md` ("Known renderer bug"). |

### Other

| Path | Purpose |
|------|---------|
| `src/main.ts` | Changed: data loading, `SiteContext`, REVEAL key, page 401 selection, page 777 timers, page 999 collapse class. |
| `src/styles.css` | One rule added: `.tt-collapse` (white-dot collapse, disabled under `prefers-reduced-motion`). This file belongs to the visual layer, so the change is one rule and nothing else. |
| `index.html` | One REVEAL button with `data-key="reveal"` and `aria-label="Reveal hidden text"`. |
| `scripts/build-data/config.ts` | All sources, cities, currency codes and limits. |
| `scripts/build-data/io.ts` | `fetchText`, `readJsonIfPresent`, `writeJson`. |
| `scripts/build-data/text.ts` | `cleanText`, `truncateAtWord`. |
| `scripts/build-data/fit.ts` | `byteLength`, `fitNews`, `fitWeather`. |
| `scripts/build-data/fetch-news.ts` | `parseRss`, `buildNewsFile`, `run`. |
| `scripts/build-data/fetch-weather.ts` | `mapOpenMeteo`, `buildWeatherFile`, `run`. |
| `scripts/build-data/fetch-rates.ts` | `toSig4`, `mapRates`, `buildRatesFile`, `run`. |
| `scripts/build-data/build-weights.ts` | `buildWeightsFile`, `run`. |
| `scripts/build-data/check-sizes.ts` | `findOversize`, CLI entry. |
| `scripts/build-data/index.ts` | Runs the three fetchers, then weights. Sets the exit code. |
| `.kiro/hooks/vitest-on-save.kiro.hook` | Hook 1 (section 8). |
| `.kiro/hooks/check-sizes-on-save.kiro.hook` | Hook 2 (section 8). |
| `public/data/*.json` | Written by the build; seeded once by running `npm run build:data` locally. |

Scripts run under `node --experimental-strip-types`, so they use only erasable TypeScript: no `enum`, no `namespace`, no constructor parameter properties, `import type` for types, and explicit `.ts` extensions in imports. The existing `tsconfig.json` already includes `scripts`.

## 2. Shared types (`src/data/types.ts`)

```ts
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
 * Files written before this field existed have 6 elements; readers fall back to `WeatherFile.d`.
 */
export type WeatherCity = readonly [string, number, number, number, number, readonly WeatherDay[], date?: string];
export interface WeatherFile extends FileMeta {
  readonly d: string;                          // 'YYYY-MM-DD', date of day 0 of the first city; fallback for cities without a date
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
```

`PageEnv` is read in `main.ts` and passed in, so page functions never read the clock or the time zone.

## 3. JSON schemas and byte budgets

Every file is minified `JSON.stringify` output with no trailing newline, in UTF-8. Size is measured in bytes with `Buffer.byteLength`, not `string.length`. Headlines are reduced to printable ASCII by the fetcher (section 7.3), so one character is one byte, apart from `"` and `\`, which JSON escapes to two bytes.

Hard limit: 2048 bytes (US-12, `check-sizes.ts`). Builder target: 2000 bytes, which leaves 47 bytes of slack for escapes the estimate missed. Flipping `stale` from `false` to `true` shortens the file by one byte, so a stale rewrite never grows a file.

### 3.1 `news.json`

```json
{"v":1,"updated":"2026-11-29T15:30:00Z","stale":false,"feeds":[{"p":101,"sec":"WORLD","src":"World feed","h":["Talks resume on regional water deal after two days of delay","Markets steady as fuel prices ease"]}]}
```

| Part | Bytes |
|------|-------|
| Envelope (`v`, `updated`, `stale`, `feeds`) | 66 |
| One feed object without headlines | about 55 |
| One headline of `n` characters | `n + 3` (quotes and comma) |
| Worst case, one feed of 12 headlines at 120 characters | 66 + 55 + 12 × 123 = 1597 |
| Typical, one feed of 12 headlines at 70 characters | 66 + 55 + 12 × 73 = 997 |

`fitNews` drops the last headline of the last feed until the file is at most 2000 bytes, then drops empty feeds. It returns the list of drops for logging. Two feeds of 12 headlines at 70 characters (about 1930 bytes) fit. Two feeds at 120 characters do not, and the second one loses headlines.

### 3.2 `weather.json`

```json
{"v":1,"updated":"2026-11-29T15:30:00Z","stale":false,"d":"2026-11-29","cities":[["Dushanbe",7,3,61,0,[[11,2,0],[9,1,3],[4,-2,61],[3,-4,71],[6,-1,0]],"2026-11-29"]]}
```

Each city ends with its own date, the 7th array element: the `YYYY-MM-DD` date of that city's day 0 in its own time zone. `d` stays and equals the first city's date. It is the fallback for a city with only 6 elements (a file written before the date was added).

| Part | Bytes |
|------|-------|
| Envelope including `d` | 90 |
| One city: name (up to 14 characters) + 4 integers + 5 × `[max,min,code]` | 70 to 105 |
| City date: `,"YYYY-MM-DD"` | 14 |
| One city with its date | 84 to 119 |
| Nine cities | up to 90 + 9 × 119 = 1161 |

Planning figure for nine cities: about 1030 bytes (about 900 before the per-city date). All values are integers, so no decimal digits are stored. Temperatures are `Math.round` of Open-Meteo's °C, wind is `Math.round` of m/s, humidity is a whole percent. `fitWeather` drops cities from the end (never index 0) if the file exceeds 2000 bytes.

Day labels come from the chosen city's own date, `city[6] ?? d`: day 0 is `TODAY`, day 1 is `TOMORROW`, days 2 to 4 are `SUN`…`SAT` computed from `new Date(date + 'T12:00:00Z').getUTCDay() + offset`. The city order in the file is the order in `config.ts`, and the picker digits 1–9 index into it.

### 3.3 `rates.json`

```json
{"v":1,"updated":"2026-11-29T15:30:00Z","stale":false,"t":1764374400,"r":{"TJS":10.94,"EUR":0.9244,"RUB":79.9,"CNY":7.246,"KZT":518.2,"UZS":12710,"GBP":0.7891,"JPY":151.2,"TRY":34.1,"INR":84.3,"AED":3.673},"prev":{"TJS":10.93,"EUR":0.9251,"RUB":79.8,"CNY":7.241,"KZT":517.9,"UZS":12705}}
```

| Part | Bytes |
|------|-------|
| Envelope plus `t` | 85 |
| `r`: 11 entries at 11 to 16 bytes | about 160 |
| `prev`: 6 entries | about 85 |
| Total | about 330 |

`r` holds `TJS` plus ten codes; USD is implied as 1. `prev` is written only when the source's `t` changed since the last build (the source updates about once a day, so rolling `prev` every 30 minutes would show `flat` almost always). On a build where `t` is unchanged, the old `prev` is carried over. On a first build `prev` is absent and every row shows `flat`.

### 3.4 `weights.json`

```json
{"v":1,"updated":"2026-11-29T15:30:00Z","stale":false,"files":[["100","index",1234],["101","news",1480],["400","weather",904],["500","rates",331]],"total":2715}
```

Planning size: about 200 bytes. `files` order is the order printed on page 888. The page prints at most 4 entries and ignores extras.

## 4. Page modules

All render functions are pure: `(data, env, …) -> TeletextPage`, built with `composePage` from `src/renderer/layout.ts`.

### 4.1 Common pieces

```ts
// src/pages/rows.ts
export interface Segment { readonly col: number; readonly text: string; readonly fg: TeletextColour; }
export function blank(): RowSpec;
export function textRow(text: string, fg: TeletextColour): RowSpec;                 // clipped to 40
export function titleRow(text: string, fg: TeletextColour): RowSpec;                // doubleHeight: true
export function composeRow(segments: readonly Segment[], doubleHeight?: boolean): RowSpec; // later segments overwrite earlier ones; text past column 39 is clipped
export function bandRow(fg: TeletextColour): RowSpec;                               // 40 mosaic cells, sixels 63
export function mosaicRow(sixels: readonly number[], fg: TeletextColour, startCol?: number): RowSpec;
export function concealedRow(text: string): RowSpec;                                // Black on Black, attrs.concealed = true
export function assemble(rows: ReadonlyMap<number, RowSpec>): RowSpec[];            // grid row -> 22 slots; a double-height row skips the next row
```

```ts
// src/pages/text.ts
export function sanitise(s: string): string;                 // printable ASCII only, whitespace collapsed, trimmed
export function wrapWords(text: string, width: number): string[];
export function wrapHeadline(text: string): string[];        // <= 3 lines of <= 40 chars (US-04)
export function formatTemp(n: number): string;               // 7 -> '+7C', -2 -> '-2C', 0 -> '+0C'
export function formatHm(epochMs: number, tzOffsetMin: number): string;   // 'HH:MM'
export function pad3(n: number): string;                     // 7 -> '007', clamped to 0..999
export function isStale(meta: FileMeta, env: PageEnv): boolean;           // stale flag, or updated > 6 h before env.now
export function staleLine(meta: FileMeta, env: PageEnv): RowSpec;         // Red 'Feed down - data from HH:MM'
```

`sanitise` maps typographic quotes and dashes to ASCII, drops every other non-ASCII or control character, and collapses whitespace. It runs again at the client boundary in `validate.ts`, because the JSON is untrusted input.

`wrapHeadline` rules: split on spaces; fill lines greedily to 40; a word longer than 40 is cut to 37 characters plus `...`; when more than 3 lines result, line 3 ends at the last whole word that fits in 37 characters and gets `...` appended.

```ts
// src/pages/offline.ts
export interface OfflineSpec {
  readonly pageNumber: number;
  readonly title: string;                 // e.g. 'NEWS  101'
  readonly titleColour: TeletextColour;
  readonly fastext: FastextDescriptor;
}
export function renderOffline(spec: OfflineSpec): TeletextPage;
// header P<pageNumber>, row 1 title (double-height), row 5 'NO SIGNAL' Red, row 7 'Try again later.' White
```

Service name in every header is `'PAGE 100'`, as in `p100.ts` and `p666.ts`.

### 4.2 News, `src/pages/p101_109.ts`

```ts
export function paginateNews(headlines: readonly string[]): string[][][];
// subpages -> headlines -> wrapped lines. A subpage holds at most 4 headlines and at most 13 rows
// (lines + one blank row between headlines). Headlines keep their order and none is dropped.
export function newsSubpageCount(page: number, news: NewsFile | null): number;   // max(1, paginateNews(...).length); 1 when no feed
export function nextNewsPage(page: number, news: NewsFile | null): number | null;
export function renderNews(page: number, subpage: number, news: NewsFile | null, env: PageEnv): TeletextPage;
```

Layout (docs section 101):

| Row | Content | Colour |
|-----|---------|--------|
| 1–2 | `NEWS  <page>` at column 0 and `n/N` at columns 20–22, double-height | Yellow |
| 3 | band | Red |
| 5 | `feed.sec` | Cyan |
| 6–18 | up to 4 wrapped headlines, one blank row between | White |
| 19 | stale line when `isStale` | Red |
| 20 | `Source: <src>   Updated HH:MM` | Green |
| 21 | `More news on <next>   Index 100`, or `Index 100` when `nextNewsPage` is null | Cyan |

Fastext: red 100 `Index `, green `<next>` `Next  ` (omitted when null), yellow 400 `Wthr  `, cyan 500 `Rates `. A subpage number outside `1..N` renders subpage 1. A page with no feed entry, or `news === null`, renders `renderOffline` with title `NEWS  <page>`, Yellow, and green pointing at `page < 109 ? page + 1 : 101`.

### 4.3 Weather and city picker

```ts
// src/pages/p400.ts
export type Condition = 'sun' | 'cloud' | 'rain' | 'snow';
export function conditionOf(code: number): Condition;
export function renderWeather(weather: WeatherFile | null, cityIndex: number, env: PageEnv): TeletextPage;
```

`conditionOf` implements the table in US-05 (0–2 sun; 3, 45–48 cloud; 51–67 rain; 71–77 snow; 80–82 rain; 85–86 snow; 95–99 rain; other cloud). `cityIndex` outside the file's city list is replaced by 0.

Day labels on rows 9–13 are computed from the chosen city's own date, `city[6] ?? weather.d`, not from `weather.d` alone. Index 0 is `TODAY`, index 1 is `TOMORROW`, indexes 2 to 4 are weekday abbreviations counted from that date. A city with only 6 elements falls back to `weather.d`. Each city's labels follow its own calendar, so Moscow can read one weekday earlier than Dushanbe shortly after midnight in Dushanbe.

Column map, from the docs example:

| Row | Content | Columns |
|-----|---------|---------|
| 1–2 | `WEATHER  <CITY>` Yellow double-height | 0 |
| 3 | band Blue | all |
| 5 | icon row 0 · `NOW` · temperature padded to 5 · condition word upper case (`CLEAR`, `CLOUDY`, `RAIN`, `SNOW`) | icon 0–5 · 12 · 18 · 23 |
| 6 | icon row 1 · `wind <n> m/s` | 0–5 · 18 |
| 7 | icon row 2 · `humidity <n>%` | 0–5 · 18 |
| 9–13 | `<label padEnd 10>max <temp padStart 3>   min <temp padStart 3>   <condition>` | 0 |
| 18 | `Other city: page 401` Cyan | 0 |
| 19 | `Data: Open-Meteo        Updated HH:MM` Green | 0 |
| 20 | stale line | 0 |

Row 9–13 colour by condition: sun and cloud Green, rain Cyan, snow White. Icon rows: sun Yellow; cloud White; rain cloud White with Cyan drops in cell row 2; snow cloud White with White dots in cell row 2. Fastext: red 100 `Index `, green 401 `City  `, yellow 500 `Rates `, cyan 888 `About `. `null` weather renders `renderOffline` with title `WEATHER`.

Icons (`src/pages/icons.ts`) are 12 × 9 pixel bitmaps (`#` set). `bitmapToSixels(rows: readonly string[]): number[][]` returns 3 rows of 6 sixel values. Pixel `(x, y)` sets bit `((y % 3) * 2) + (x % 2)` of cell `(floor(y / 3), floor(x / 2))`, which matches the layout in `teletext.md` (bit 0 top-left … bit 5 bottom-right).

```
SUN (9 rows)       CLOUD TOP (rows 0-5, shared)
.....##.....       ............
.#...##...#.       .....###....
..#.####.#..       ...#######..
...######...       ..#########.
##.######.##       .###########
...######...       ..#########.
..#.####.#..
.#...##...#.       RAIN rows 6-8      SNOW rows 6-8
.....##.....       ..#...#...#.       ..#...#...#.
                   .#...#...#..       ............
                   ............       ....#...#...
```

CLOUD is the cloud top followed by three blank rows. RAIN and SNOW are the cloud top followed by their own rows 6–8. Sun cells are all Yellow, cloud-top cells are White, and the cell row made of rows 6–8 is Cyan for rain and White for snow.

City picker, which also goes into `docs/page-content.md` as section "401 City picker":

```
01 |CITY  401                               | Yellow (double-height)
02 |(bottom half)                           |
03 |~mosaic band, Blue                      | Blue
04 |                                        |
05 |CHOOSE A CITY                           | Cyan
06 |                                        |
07 |* 1  Dushanbe                           | Yellow (selected), others White
08 |  2  Khujand                            | White
09 |  3  Bokhtar                            |
10 |  4  Kulob                              |
11 |  5  Khorog                             |
12 |  6  Tashkent                           |
13 |  7  Almaty                             |
14 |  8  Moscow                             |
15 |  9  Istanbul                           |
16 |                                        |
17 |Press 1-9 to choose                     | Cyan
18 |                                        |
19 |Data: Open-Meteo        Updated HH:MM   | Green
20 |(stale line when stale)                 | Red
21 |                                        |
22 |                                        |
```

```ts
// src/pages/p401.ts
export const CITY_COUNT = 9;
export function renderCityPicker(weather: WeatherFile | null, selected: number, env: PageEnv): TeletextPage;
```

City names print as in the file (title case) in the picker and upper-case in titles and the TODAY strip. Rows 7 onwards list only the cities present in the file. Fastext: red 100 `Index `, green 400 `Wthr  `, yellow 500 `Rates `, cyan 888 `About `. `null` weather renders `renderOffline` with title `CITY  401`.

### 4.4 Index with TODAY strip, `src/pages/p100.ts`

```ts
export function renderIndex(weather: WeatherFile | null, rates: RatesFile | null, cityIndex: number, env: PageEnv): TeletextPage;
```

Rows follow docs section 100. The existing contents rows move from 7–11 to 10–14, `CONTENTS` moves to row 8, and row 17 gets `About 1 KB a page. Works on 2G.` (Green).

| Row | Content |
|-----|---------|
| 5 | `TODAY  ` + city upper case at column 7, temperature (padded to 5) at column 23, lower-case condition (`clear`, `cloudy`, `rain`, `snow`) at column 28. Yellow. |
| 6 | `1 USD = <rate> TJS  <up\|down\|flat>` starting at column 7. Yellow. |

`weather === null`: columns 23 onward on row 5 become `no signal` in Red. `rates === null`: columns 7 onward on row 6 become `no signal` in Red. The rate uses `formatRate` and the arrow uses `rowDirection` from `p500.ts`, so the strip and page 500 cannot disagree. Fastext as in US-03. Page 100 does not list 777 or 999.

### 4.5 Rates, `src/pages/p500.ts`

```ts
export interface RateRowSpec { readonly code: string; readonly name: string; readonly decimals: number; readonly perUnits: number; }
export const TJS_ROWS: readonly RateRowSpec[];
// USD 'US dollar' 2 1 | EUR 'Euro' 2 1 | RUB 'Russian rouble' 3 1 | CNY 'Chinese yuan' 2 1 | KZT 'Kazakh tenge (100)' 2 100 | UZS 'Uzbek sum (1000)' 2 1000
export const USD_PAIRS: readonly string[];   // ['EUR','GBP','JPY','TRY','INR','AED']

export function tjsPer(table: Readonly<Record<string, number>>, code: string): number | null;  // r.TJS / r[code]; USD -> r.TJS; missing -> null
export function formatRate(value: number | null, decimals: number): string;                      // toFixed(decimals), or '---'
export function rowDirection(spec: RateRowSpec, r: RatesFile): 'up' | 'down' | 'flat';           // compares the printed strings of r and r.prev
export function formatRateRow(spec: RateRowSpec, r: RatesFile): RowSpec;
export function renderRates(rates: RatesFile | null, env: PageEnv): TeletextPage;
```

`perUnits` multiplies the TJS value before formatting (KZT per 100 tenge, UZS per 1000 sum). KZT is per 100 so that it prints with 2 decimals and the value ends at column 30, clear of the direction word at column 32. Row column map from the docs example: code at column 0, name at column 6, the decimal point at column 27 (integer part right-aligned to end at column 26), decimals from column 28, direction word at column 32. The word is Green for `up`, Red for `down`, White for `flat`; the rest of the row is White. `---` is written starting at column 26.

`up` or `down` is decided by comparing the formatted strings of the current and `prev` values, so a change below the printed precision is `flat`. No `prev`, or no `prev[code]`, gives `flat`.

Second table, rows 16–17: three pairs per row at columns 0, 11 and 22: `<CODE> <value>` where `value = String(Number(r[code].toPrecision(4)))` (`0.92`, `151.2`, `3.67`). A missing code prints `---`. Rows 5, 7–12, 14, 19, 20, 21 as in the docs and US-07 (stale line on 21). Fastext: red 100 `Index `, green 101 `News  `, yellow 400 `Wthr  `, cyan 888 `About `. `null` rates renders `renderOffline` with title `RATES  500`.

### 4.6 About, `src/pages/p888.ts`

```ts
export function renderAbout(weights: WeightsFile | null): TeletextPage;
export function sizeLine(page: string, name: string, bytes: number): RowSpec;   // dots end at column 22, bytes padStart(6), ' bytes'
export function totalLine(totalBytes: number): RowSpec;                         // 'Whole service today ' + dots to column 24 + (KB padStart 5) + ' KB'
```

`sizeLine` is Green below 2048 bytes and Red at 2048 or more, so 2047 is Green and 2048 is Red. Example output: `100  index ............   612 bytes`. `totalLine` prints `bytes / 1024` with one decimal, White. Rows 11–14 take the first four entries of `weights.files`. When `weights === null`, rows 11–15 are `no signal` in Red. Row 21 is `concealedRow('CALL THE STATION: 777')`. Fastext: red 100 `Index `, green 101 `News  `, yellow 666 `???   `, cyan 500 `Rates `. The weights file has no stale line (US-08 defines none).

### 4.7 Call the station, `src/pages/p777.ts`

```ts
export const STATION_LINE_URL = 'https://pythonhack000.github.io/answering-machine/';
export function stationLineHref(): string;       // STATION_LINE_URL + '?from=page100'
export const DIAL_STEPS = 3;
export function renderCall(step: number, blocked: boolean): TeletextPage;
```

| Row | Content | Colour |
|-----|---------|--------|
| 1–2 | `CALL THE STATION` double-height | Magenta |
| 6 | `DIALLING THE STATION` + `'.'.repeat(clamp(step, 0, 3))` | White |
| 8 | `Opens in a new tab.` | Cyan |
| 8–10 when `blocked` | `Tab blocked. Open this address:` (Red), then `stationLineHref()` cut into 40-column pieces (White) | |

Fastext: red 100 `Index `. The page module has one subpage. The step comes from `SiteContext.dial()`, so no subpage cycling starts.

### 4.8 Page 999, `src/pages/p999.ts`

```ts
export function renderNotForBroadcast(firstVisit: string /* 'HH:MM' */, pagesViewed: number): TeletextPage;
```

Rows per the docs: 1–2 title Red; 5 `YOU FIRST TUNED IN AT <HH:MM>.` White; 6 `YOU HAVE TURNED <n> PAGES TONIGHT.` White (`1 PAGE` when `n === 1`); 8–9 Yellow; 13–14 Cyan with four leading spaces. Fastext: red 100 `Index `. `pagesViewed` below 1 prints as 1.

### 4.9 Not found, `src/pages/not-found.ts`

```ts
export const notFound: PageModule;   // pageNumber 0, subpageCount 1
// load(_subpage, requested = 0) composes the page with header pageNumber = clamp(trunc(requested), 0, 999)
```

Body text and rows are the ones currently in `main.ts` (`PAGE NOT FOUND` on row 3, `That page does not exist.` on row 5). `composeHeader` already writes `P` + the number zero-padded to 3 digits and does no range check, so `P099`, `P123` and `P999` all work. The header still matches `/^P(\d{3})$/` that `src/fx/crt.ts` reads.

### 4.10 Registry, `src/pages/registry.ts`

```ts
export interface SiteContext {
  readonly data: () => SiteData;                                   // current data; all null until the fetches settle
  readonly city: () => number;                                     // 0-based selected city
  readonly env: () => PageEnv;
  readonly session: () => { firstVisit: string; pagesViewed: number };
  readonly dial: () => { step: number; blocked: boolean };
}
export function buildModules(ctx: SiteContext): PageModule[];
// 100, 101..109 (always all nine), 400, 401, 500, 777, 888, 999
```

The getters only read values that `main.ts` owns, so the page functions stay pure and the registry is built once. News modules expose `subpageCount` as a getter (`get subpageCount() { return newsSubpageCount(page, ctx.data().news); }`), which satisfies `readonly subpageCount: number`. `p666` is registered directly, not through `buildModules`.

## 5. `src/main.ts`

### 5.1 Loading

```ts
// src/data/load.ts
export async function loadSiteData(fetchFn: typeof fetch, timeoutMs?: number): Promise<SiteData>;
```

It calls `fetchFn('data/news.json')`, `'data/weather.json'`, `'data/rates.json'`, `'data/weights.json'` in parallel with `Promise.allSettled`. Paths are relative to the page because Vite's `base` is `./`. Each request uses `AbortSignal.timeout(8000)`, a non-2xx status, a network error, a timeout and a parse error all give `null` for that file, and the parsed value passes through the matching `parse*` function from `validate.ts`, so a file that fails validation also gives `null`. Nothing is retried, and nothing refetches while the page is open (US-02).

### 5.2 Startup order

1. Build `ctx` with `let siteData: SiteData = { news: null, weather: null, rates: null, weights: null }`, `let cityIndex = 0`, `let session: SessionState`, `let dial = { step: 0, blocked: false }`.
2. `registry = createRegistry([notFound, p666, ...buildModules(ctx)])`.
3. Render page 100 immediately with all data `null`. The first screen shows `no signal` in the TODAY strip until the fetches settle; a local or cached fetch settles in tens of milliseconds, a slow one later.
4. `loadSiteData(fetch).then(d => { siteData = d; onDataLoaded(); })`.
5. `onDataLoaded` reloads the current page with `loadPage(current, /* addToHistory */ false, /* count */ false)` when the current page is 100, 101–109, 400, 401, 500 or 888. It resets the subpage to 1, which is correct because the data just arrived, and it starts the cycling timer when the news page now has more than one subpage. It does not touch reveal mode or the pages-viewed counter, and it does not reload any other page (a reload of 666 would restart the effects).

### 5.3 `loadPage` changes

- `navigateTo(nav.router, registry, pageNumber, { unlocked: session.unlocked })` (section 6). `session.unlocked` is a `ReadonlySet<number>` that contains 999 after REVEAL on 666.
- History push is skipped for the sentinel (0) and for 999.
- When the navigation counts as a view (the resolved page is not the sentinel and the call is not a data reload), `session = onNavigate(session)`, which increments `pagesViewed` and turns reveal off.
- Cancels the page 777 timers and removes `tt-collapse` from the screen element whenever the new page is not 777 or 999 respectively. Page 777 resets `dial` to `{ step: 0, blocked: false }` on entry.
- Page 999: when it is shown and `matchMedia('(prefers-reduced-motion: reduce)').matches` is false, set a 6 000 ms timeout that adds `tt-collapse` to `mounted.screen`. The timeout handle is cleared on any navigation.
- Page 777: a 1 000 ms interval increments `dial.step` up to 3 and calls `renderCurrent()`; at 3 000 ms it calls `window.open(stationLineHref(), '_blank', 'noopener,noreferrer')`. A `null` return sets `dial.blocked = true` and calls `renderCurrent()`.
- `renderCurrent()` is `renderPage(mounted, currentPage(nav.router, registry), session.reveal)` plus `captureHeader`.

### 5.4 Page 401 selection

```ts
// src/nav/city-pick.ts
export function cityFromTimeout(page: number, buffer: string, cityCount: number): number | null;
// page === 401, buffer is exactly one digit 1..cityCount  ->  digit - 1.  Otherwise null.
```

In `applyNavEvent`, the `keypadTimeout` case calls `cityFromTimeout(state.router.currentPage, state.keypad.buffer, siteData.weather?.cities.length ?? 0)` before `timeoutExpired` clears the buffer. A non-null result sets `cityIndex` and sets `navigate = 400`. A second or third digit before the timeout takes the normal page-number path, so no keypad behaviour changes on other pages. The 2 000 ms delay is the cost of keeping three-digit entry working on 401. `cityIndex` lives in memory only.

### 5.5 REVEAL

```ts
// src/nav/session.ts
export interface SessionState {
  readonly reveal: boolean;
  readonly unlocked: ReadonlySet<number>;   // contains 999 once REVEAL was turned on at 666
  readonly pagesViewed: number;
  readonly firstVisitMs: number;
}
export function initialSession(firstVisitMs: number): SessionState;
export function toggleReveal(s: SessionState, currentPage: number): SessionState;
export function onNavigate(s: SessionState): SessionState;
export function readFirstVisit(storage: Pick<Storage, 'getItem' | 'setItem'> | null, nowMs: number): number;
// every storage call in try/catch; null storage or any throw returns nowMs
```

`toggleReveal` flips `reveal`, and adds 999 to `unlocked` when it turns reveal on while `currentPage === 666`. `unlocked` never shrinks within a session. `main.ts` obtains storage as `try { return window.localStorage } catch { return null }`. The storage key is `page100.firstVisit`.

Input: `keydown` for `?` and a click on `[data-key="reveal"]` dispatch `{ type: 'reveal' }`, handled before the digit branch, because the existing click handler treats every `data-key` as a digit. The `reveal` event calls `session = toggleReveal(...)` and `renderCurrent()`. Subpage advances call `renderPage(..., session.reveal)`, so reveal survives them.

### 5.6 Renderer

```ts
// src/renderer/reveal.ts
export function paintColours(cell: Cell, reveal: boolean): { fg: TeletextColour; bg: TeletextColour };
// concealed && reveal -> { fg: 'White', bg: 'Black' }; otherwise the stored fg and bg
```

`dom-renderer.ts` calls it in `applyCell`. The grid keeps the stored colours and the `concealed` flag unchanged. `buildPlainText` is not changed, so the screen-reader text includes concealed text; the text is hidden visually, not from assistive technology.

The mosaic-to-text bug: when `applyCell` turns a mosaic cell into a text cell it sets `mc.sixSpans = null`; when it later turns it back into a mosaic cell it rebuilds the six `.tt-six` children if `sixSpans` is null or the spans are detached. This is needed for the 100 → 400 → 100 path.

## 6. Router change

```ts
export interface PageModule {
  readonly pageNumber: number;     // 0 (not found), 100-899, or 999
  readonly subpageCount: number;   // >= 1
  readonly load: (subpage: number, requested?: number) => TeletextPage;
}
export const HIDDEN_PAGES: readonly number[] = [999];
export interface NavigateOptions { readonly unlocked?: ReadonlySet<number>; }

export function navigateTo(state, registry, pageNumber, options?: NavigateOptions): RouterResult;
export function currentPage(state: RouterState, registry): TeletextPage;   // load(state.subpageIndex) without changing state
```

- `createRegistry` accepts `pageNumber` 0, 100–899 and 999; everything else throws `RangeError`. The message names the allowed set.
- `resolveModule(registry, n, unlocked)`: `100 <= n <= 899` and registered → that module. `n === 999` and `unlocked` has 999 and 999 is registered → that module. Everything else, including 900–998, 1000 and above, and 0–99, → the sentinel.
- `navigateTo` calls `mod.load(1, pageNumber)`. The not-found module uses `requested`; every other module ignores the second argument. `RouterState.currentPage` stays `mod.pageNumber`, so it is 0 after a not-found.
- `advance` and `getSubpageNotation` resolve `state.currentPage` with `registry.get(state.currentPage) ?? sentinel`, so a visited 999 does not need `unlocked` again.
- `currentPage` is new and is used by `renderCurrent()`. When `state.currentPage === 0` it calls `load(subpageIndex, 0)`, so `main.ts` does not call it after a not-found (data reloads skip that case).
- The router stays free of DOM access and timers.

Existing tests in `tests/nav/router.test.ts` keep passing because the new parameters are optional.

## 7. Data pipeline

### 7.1 `scripts/build-data/config.ts`

```ts
export const DATA_DIR = 'public/data';
export const FILE_LIMIT_BYTES = 2048;   // check-sizes.ts
export const FILE_BUDGET_BYTES = 2000;  // fit*()
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_HEADLINE_CHARS = 120;
export const MAX_HEADLINES_PER_FEED = 12;

export interface NewsFeedConfig { page: number; sec: string; src: string; url: string; }
export const NEWS_FEEDS: readonly NewsFeedConfig[];      // pages 101-109, one entry per feed; `sec`/`src` are the on-screen labels (conflict 8)

export interface CityConfig { name: string; lat: number; lon: number; }   // name <= 14 chars
export const CITIES: readonly CityConfig[];
// Dushanbe 38.56 68.77, Khujand 40.28 69.62, Bokhtar 37.84 68.78, Kulob 37.91 69.78, Khorog 37.49 71.55,
// Tashkent 41.30 69.24, Almaty 43.24 76.89, Moscow 55.76 37.62, Istanbul 41.01 28.98

export const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
export const RATE_CODES: readonly string[];   // ['TJS','EUR','RUB','CNY','KZT','UZS','GBP','JPY','TRY','INR','AED']
export const PREV_CODES: readonly string[];   // ['TJS','EUR','RUB','CNY','KZT','UZS']
```

### 7.2 Shared behaviour (`io.ts`)

```ts
export async function fetchText(url: string, timeoutMs: number, fetchFn?: typeof fetch): Promise<string>; // throws on network error, non-2xx, timeout
export function readJsonIfPresent(path: string): unknown | null;       // null when missing or unparseable
export function writeJson(path: string, value: unknown): number;        // minified, no trailing newline, returns bytes
export type RunResult = 'fresh' | 'stale' | 'missing';
```

Every fetcher's `run()` follows one pattern, which implements US-13:

1. Try to fetch and build the new file object. On success: fit to budget, write with `stale: false`, `updated` = now, return `'fresh'`.
2. On any throw: read the previous file. If it exists and parses: write it back with `stale: true` and the old `updated`, log the reason, return `'stale'`. If it does not exist: write nothing, log, return `'missing'`.

`index.ts` runs news, weather and rates in that order (each wrapped so a throw becomes `'missing'` or `'stale'`), then `build-weights`. Exit code is 1 only when none of the three returned `'fresh'`. `check-sizes.ts` runs as a separate workflow step and fails the job on its own.

No script reads a secret, an environment variable or a token. Logs print URLs, byte counts and the names of dropped items, nothing else.

### 7.3 Fetchers

**`fetch-news.ts`**

```ts
export interface RssItem { readonly title: string; }
export function parseRss(xml: string): RssItem[];     // <item><title> and <entry><title>, CDATA unwrapped
export function buildNewsFile(results: readonly { feed: NewsFeedConfig; items: readonly RssItem[] }[], updated: string): NewsFile;
```

`cleanText` (in `scripts/build-data/text.ts`) runs in this order: unwrap CDATA, strip tags, decode entities (`&amp; &lt; &gt; &quot; &apos; &nbsp;`, decimal and hex numeric), strip tags again and remove any remaining `<` and `>`, map typographic characters to ASCII, drop other non-ASCII and control characters, collapse whitespace, trim. It never changes letter case. `truncateAtWord(text, 120)` cuts at the last space at or before 120 characters, or at 120 when the first word is longer. Empty and duplicate headlines are dropped, then the first 12 per feed are kept. A feed that fails keeps its previous entry only if the whole file falls back to stale (the file is the unit of staleness).

**`fetch-weather.ts`**

One request for all nine cities:

```
https://api.open-meteo.com/v1/forecast?latitude=<lat,lat,…>&longitude=<lon,lon,…>
  &current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m
  &daily=weather_code,temperature_2m_max,temperature_2m_min
  &forecast_days=5&wind_speed_unit=ms&timezone=auto
```

```ts
export interface MappedWeather { d: string; cities: WeatherCity[]; dropped: string[]; }   // dropped: '<name>: <reason>'
export function mapOpenMeteo(json: unknown, cities: readonly CityConfig[]): MappedWeather;
export function buildWeatherFile(mapped: MappedWeather, updated: string): WeatherFile;
```

A response for several coordinates is an array, one object per city, in request order; a single coordinate returns one object, and `mapOpenMeteo` accepts both. Each mapped city ends with its own `daily.time[0]` as its date (7th element), which must be a `YYYY-MM-DD` string. `d` is the first city's date.

Failure handling: a missing or non-finite value, or an invalid date, in any city other than index 0 drops that city only. The others keep their order, and the reason is added to `dropped` as `<name>: <reason>`. `buildFresh` logs `dropped` the same way it logs `fitWeather` drops. The same fault in city 0 (the default city) throws, so the fetch fails and the previous file is kept as stale (US-13). Response-level faults (not an array or object, too few entries for the requested cities) also throw.

**`fetch-rates.ts`**

```ts
export function toSig4(n: number): number;                                  // Number(n.toPrecision(4))
export function mapRates(json: unknown, codes: readonly string[]): { t: number; r: Record<string, number> };  // throws unless result === 'success' and TJS is present; absent other codes are omitted
export function buildRatesFile(mapped, previous: RatesFile | null, updated: string): RatesFile;
```

`prev` rule (section 3.3): if `previous` exists and `previous.t !== mapped.t`, `prev` = the `PREV_CODES` subset of `previous.r`; if `previous.t === mapped.t`, `prev` = `previous.prev`; with no previous file, no `prev`.

**`build-weights.ts`**

```ts
export function buildWeightsFile(sizes: { news: number; weather: number; rates: number }, updated: string): WeightsFile;
```

`run()` reads the byte size of the three files on disk (a missing file counts as 0 and is listed with 0 bytes), and sets `index = weather + rates`. It always writes `stale: false`.

**`check-sizes.ts`**

```ts
export function findOversize(files: readonly { name: string; bytes: number }[], limit: number): { name: string; bytes: number }[];
```

The CLI part lists `public/data/*.json`, prints `<name> <bytes>` for each violation, and exits 1 when there is any, 0 otherwise. The CLI part runs only when the module is the entry point (`process.argv[1] === fileURLToPath(import.meta.url)`), so tests can import the module. The same guard is used in every script.

## 8. Hooks

Both files are JSON and follow the Kiro hook file format. The `when` and `then` shape below is from memory and has to be confirmed in the Kiro hooks panel before this is committed.

`.kiro/hooks/vitest-on-save.kiro.hook`:

```json
{
  "enabled": true,
  "name": "Run unit tests on save",
  "description": "Runs the Vitest suite when a TypeScript file under src/ is saved.",
  "version": "1",
  "when": { "type": "fileEdited", "patterns": ["src/**/*.ts"] },
  "then": { "type": "runCommand", "command": "npx vitest run" }
}
```

`.kiro/hooks/check-sizes-on-save.kiro.hook`:

```json
{
  "enabled": true,
  "name": "Check page JSON sizes on save",
  "description": "Fails when a file in public/data is 2048 bytes or larger.",
  "version": "1",
  "when": { "type": "fileEdited", "patterns": ["public/data/*.json"] },
  "then": { "type": "runCommand", "command": "node --experimental-strip-types scripts/build-data/check-sizes.ts" }
}
```

Neither command writes files or uses the network. `README.md` gets one line per hook under "Built with Kiro".

## 9. Testing strategy

Vitest, no DOM tests, no network. Fixtures in `tests/pages/fixtures/`: `news.json`, `weather.json`, `rates.json`, `weights.json`, plus `*-stale.json` (stale flag true) and a case with `updated` seven hours old.

**New dev dependency:** `fast-check` (`npm i -D fast-check`). It is test-only, so the site bundle and the "no runtime dependency" rule in US-12 are unaffected. Property tests use `fc.assert(fc.property(...), { numRuns: 200 })` with a fixed seed in CI.

### 9.1 Example tests

| File | Covers |
|------|--------|
| `tests/nav/router.test.ts` (extend) | Requested 123 → header `P123`; 999 not unlocked → `P999` not found; 999 unlocked → page 999; 900 and 99 → `P900` / `P099` not found; `createRegistry` accepts 999 and rejects 1000. |
| `tests/nav/session.test.ts` | `toggleReveal` on/off; 999 unlocks only when turned on at 666; `onNavigate` turns reveal off and counts; `readFirstVisit` with a throwing storage and with `null`. |
| `tests/nav/city-pick.test.ts` | Only page 401 with one digit 1..N returns an index. |
| `tests/renderer/reveal.test.ts` | `paintColours` for concealed and normal cells, reveal on and off. Plus a `dom-renderer`-free check that the grid still stores fg = bg = Black. |
| `tests/data/validate.test.ts` | Each `parse*` accepts its fixture and rejects missing fields, wrong types, 10 cities, a 15-character city name, non-finite numbers. |
| `tests/data/load.test.ts` | Fake `fetch`: all ok, one 404, one network error, one malformed body, one timeout. |
| `tests/pages/p100.test.ts` | Docs example row by row; `no signal` for each null; Fastext; no 999 or 777 text. |
| `tests/pages/p101_109.test.ts` | Docs example; subpage counts for 0, 1, 4, 5 and 9 short headlines; `n/N` at columns 20–22; offline for a page with no feed; stale line row 19. |
| `tests/pages/p400.test.ts` | Docs example character for character; `formatTemp` for 7, -2 and 0; one test per condition for icon colour, forecast colour and the `conditionOf` table edges (2, 3, 45, 51, 67, 71, 77, 80, 85, 95, 99, 100); icon cells are mosaic. |
| `tests/pages/p401.test.ts` | Selected city marked and Yellow; 9 rows; offline when null. |
| `tests/pages/p500.test.ts` | Docs example row by row; up, down and equal; no `prev`; missing currency prints `---`; rate below printed precision is `flat`. |
| `tests/pages/p777.test.ts` | Dots at step 0–3; blocked shows the URL in lines of at most 40 characters; `stationLineHref` ends with `?from=page100`. |
| `tests/pages/p888.test.ts` | Size line Green at 2047 and Red at 2048; total `9.8 KB`; every row is 40 columns; concealed row 21; `no signal` for null. |
| `tests/pages/p999.test.ts` | Singular `1 PAGE`; time and count inserted; indentation of rows 13–14. |
| `tests/pages/not-found.test.ts` | Header for 0, 99, 123, 900, 999. |
| `tests/scripts/rss.test.ts` | RSS 2.0 and Atom samples, CDATA, entities, HTML in titles, empty titles, duplicates. |
| `tests/scripts/weather-map.test.ts` | Single-object and array responses; a missing value throws; rounding. |
| `tests/scripts/rates.test.ts` | `mapRates` failure on `result !== 'success'`; `prev` carry-over when `t` is unchanged; first build. |
| `tests/scripts/fit.test.ts`, `tests/scripts/check-sizes.test.ts` | Dropping order; 2047 passes and 2048 fails. |
| `tests/scripts/pipeline.test.ts` | `run()` with a fake `fetchFn` and a temp directory: fresh, stale (previous kept, `updated` unchanged), missing (no file). |

### 9.2 Property tests (fast-check)

| Property | Arbitrary |
|----------|-----------|
| `wrapHeadline(s)` returns 0 to 3 lines; every line has at most 40 code points; no line starts or ends with a space; every word on a line is a whole word of `sanitise(s)`, or a 37-character cut followed by `...`; when the output has no `...`, `lines.join(' ') === sanitise(s)`. | `fc.string({ unit: 'binary' })` and `fc.fullUnicodeString()`, so control characters, astral characters and long unbroken words are covered. |
| `sanitise(s)` contains only characters in `0x20`–`0x7E`, no double spaces, and is idempotent. | `fc.fullUnicodeString()` |
| `paginateNews(hs)` keeps every headline in order; each subpage has 1 to 4 headlines and at most 13 rows; the count equals `ceil(n/4)` when every headline wraps to at most 2 lines. | `fc.array(fc.string(), { maxLength: 40 })` |
| For any valid `NewsFile`, `renderNews(p, k, …)` never throws and no text row holds a character outside the printable range. This is the "any feed text fits 40 columns" check. | An arbitrary that builds valid `NewsFile`s, with headline strings from `fc.fullUnicodeString({ maxLength: 120 })`. |
| `parseNews`, `parseWeather`, `parseRates`, `parseWeights` never throw and return either `null` or a value that survives `JSON.parse(JSON.stringify(x))` and parses again to an equal value. | `fc.jsonValue()` and mutations of the fixtures |
| `formatTemp(n)` matches `/^[+-]\d{1,2}C$/` for integers -99..99 and parses back to `n`. | `fc.integer({ min: -99, max: 99 })` |
| `formatRateRow(spec, r)` produces a row whose decimal point is at column 27 for every value from 0.001 to 99 999, and `rowDirection` is `flat` when `prev` equals `r`. | `fc.double({ min: 0.001, max: 99_999, noNaN: true })` |
| `renderWeather` with any valid `WeatherFile` and any `cityIndex` (including out of range) never throws; row 9–13 length is at most 40. | valid `WeatherFile` arbitrary |
| `navigateTo` for every `n` in 0..999: header text is `P` + zero-padded `n` whenever the result is not-found; `state.currentPage` is 0 exactly for those; 999 resolves only when `unlocked` has it. | `fc.integer({ min: 0, max: 999 })` and `fc.boolean()` |
| `toggleReveal` / `onNavigate` sequences: `unlocked` never shrinks; `pagesViewed` only increases; reveal is off right after `onNavigate`. | `fc.array(fc.constantFrom('toggle', 'nav'))` with a page number per step |
| `cleanText(s)` contains no `<` or `>`, is idempotent, and `truncateAtWord(cleanText(s), 120)` is at most 120 characters and is a prefix of the cleaned text that ends on a word boundary. | `fc.fullUnicodeString()` plus an arbitrary that wraps text in tags and entities |
| `fitNews(f)` and `fitWeather(f)` return a file of at most 2000 bytes by `Buffer.byteLength`, keep a prefix of the input items, never drop the first city, and are idempotent. | Valid files with up to 30 headlines of up to 120 characters |
| `toSig4(x)` has relative error at most 5e-4 and is idempotent. | `fc.double({ min: 1e-6, max: 1e7, noNaN: true })` |
| `bitmapToSixels` returns values in 0..63 and converting a bitmap back to pixels gives the same bitmap. | 12 × 9 random bitmaps |

### 9.3 Checks outside Vitest

- `npx tsc --noEmit` covers `src`, `tests` and `scripts` (existing `tsconfig.json`).
- `npm run build:data` once locally to create the first `public/data/*.json`, then `node --experimental-strip-types scripts/build-data/check-sizes.ts` exits 0.
- By hand in `npm run dev`: 100 → 400 → 100 keeps the mosaic band; 666, `?`, 999 reaches the page; 888, `?` shows the 777 line; 777 opens a new tab after 3 s; 401, then press `3` and wait 2 s: page 400 opens with Bokhtar; reloading with the network blocked shows `NO SIGNAL` on 400 and `no signal` in the TODAY strip.

## 10. Order of work

1. Renderer bug fix and `reveal.ts` (the 100 → 400 → 100 path depends on it).
2. Router change and `not-found.ts` (closes task 8 of page-666), with the router tests.
3. `src/data/*`, `rows.ts`, `text.ts`, `offline.ts`, `icons.ts`, with their tests.
4. Page modules in this order: 888, 500, 400 and 401, 101–109, 100, 777, 999.
5. `registry.ts` and `main.ts` wiring, REVEAL button, `.tt-collapse`.
6. Pipeline scripts with fixtures, then the first local `npm run build:data`.
7. Hooks and README lines.
8. Update `docs/page-content.md` (conflicts 4 and 5) and `requirements.md` (conflicts 1, 2, 3) before step 4 starts.
