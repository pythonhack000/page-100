# Tasks: Content pages, data pipeline and hooks

Implements `requirements.md` (US-01 to US-14) with the module layout in `design.md`. Layout source of truth: `docs/page-content.md`.

## How to work through this list

- One task touches one file. A test task and its implementation task are separate; the test task comes first.
- `npx vitest run` must be green after every task. A test written before its code exists would be red, so every new test file loads its subject through `tests/helpers/when-present.ts` (task 2) and wraps its suite in `describe.runIf(subject !== null)`. The suite stays dormant until the implementation file exists, then runs by itself. Tests for a change to an existing module use the same pattern with a probe (for example "does `createRegistry` accept 999?").
- Tests declare a small local interface for the subject instead of `typeof import(...)`, so `tsc --noEmit` also stays green while the file is missing.
- Property tests (fast-check) live in the same test file as the example tests for that module and are named in its task.
- `src/main.ts`, `index.html`, `styles.css` and the hook files have no unit tests (steering: no DOM tests). Each of those tasks ends with `npx tsc --noEmit` and, where noted, a check in `npm run dev`.
- Tick a box only when `npx vitest run` and `npx tsc --noEmit` both pass.

## Decisions needed before the matching task

- **Feed labels (task 47).** `tech.md` lists BBC and Reuters as feed examples, but third-party names are not allowed in strings. Keep the neutral `sec`/`src` labels from `design.md` conflict 8, or approve publisher names.
- **Hook file format (tasks 93, 94).** Confirm the `.kiro.hook` JSON shape in the Kiro hooks panel first; `design.md` section 8 gives it from memory.
- **Deploy trigger (out of scope).** `design.md` conflict 9: commits pushed by `data-build.yml` will not trigger `deploy.yml`. Not in this list; needs its own decision.
- **`data-build.yml` fails until task 65.** It runs `npm run build:data` and `check-sizes.ts`, and neither exists yet. The schedule keeps firing meanwhile. Disable the workflow in the Actions tab until task 65 is done, or accept red runs.

---

## Priority 1

### 1A. Setup

- [x] **1.** `package.json`: add `fast-check` to `devDependencies`, then run `npm install`. Test-only; no runtime dependency. *(US-12, design 9)*
- [x] **2.** `tests/helpers/when-present.ts`: export `loadIfPresent(path)` using `import.meta.glob('/src/**/*.ts')` and `import.meta.glob('/scripts/**/*.ts')`; returns the module, or `null` when the file does not exist. Needs `vite/client` types in scope for the file. *(test convention)*
- [x] **3.** `src/data/types.ts`: `FileMeta`, `NewsFeed`, `NewsFile`, `WeatherDay`, `WeatherCity`, `WeatherFile`, `RatesFile`, `WeightsFile`, `SiteData`, `PageEnv` exactly as in design section 2. Types only; `tsc` is the check. *(US-02)*
- [x] **4.** `tests/pages/fixtures/weights.json`: the docs example (index 612, news 1480, weather 904, rates 731), `stale: false`, total matching the sum of news, weather and rates. *(US-08)*
- [x] **5.** `tests/pages/fixtures/news.json`: one feed, page 101, `sec` `WORLD`, the five docs headlines plus enough extra headlines for 2 subpages. Under 2048 bytes. *(US-04)*
- [x] **6.** `tests/pages/fixtures/weather.json`: nine cities in the order of design 7.1, Dushanbe first with the docs values (+7, wind 3, humidity 61, code 0, days 11/2, 9/1, 4/-2, 3/-4, 6/-1). *(US-05, US-06)*
- [x] **7.** `tests/pages/fixtures/rates.json`: values that give the docs example rows (USD 10.94, EUR 11.82, RUB 0.137, CNY 1.51, KZT 0.021, UZS 0.86 per 1000) plus a `prev` that makes the arrows up, down, flat, up, flat, down. *(US-07)*

### 1B. Not-found header and page 999 routing (US-01)

- [x] **8.** `tests/nav/router.test.ts`: add cases, each guarded by a probe so the suite stays green: (a) requested 123 reaches a fake sentinel module as the second argument of `load`; (b) 999 with `unlocked` containing 999 resolves the registered 999 module; (c) 999 without unlock, 900, 99 and 1000 resolve the sentinel; (d) `createRegistry` accepts 999 and rejects 1000; (e) `currentPage(state, registry)` returns the same page as the last `navigateTo`; (f) property: for every n in 0..999 and both unlock values, `state.currentPage` is 0 exactly when the result is the sentinel. *(US-01)*
- [x] **9.** `src/nav/router.ts`: `load(subpage, requested?)`, `createRegistry` allows 0, 100–899 and 999, `HIDDEN_PAGES`, `NavigateOptions`, `navigateTo(..., options)` passes the requested number, `resolveModule` honours `unlocked`, new `currentPage`. Still no DOM and no timers. Existing router tests stay green. *(US-01)*
- [x] **10.** `tests/pages/not-found.test.ts`: `notFound.pageNumber === 0`; `load(1, n)` header reads `P123` for 123, `P099` for 99, `P900`, `P999`, and `P000` when `requested` is omitted; row 3 `PAGE NOT FOUND`; property: for any integer, header matches `/^P\d{3}$/`. *(US-01)*
- [x] **11.** `src/pages/not-found.ts`: `notFound` module moved out of `main.ts`, body rows unchanged, header number from `requested` clamped to 0–999. *(US-01)*
- [x] **12.** `src/main.ts`: delete `NOT_FOUND_MODULE`, import `notFound`, register it. Not-found pages stay out of history. *(US-01)*
- [x] **13.** `.kiro/specs/page-666/tasks.md`: tick task 8 (not-found header). Do this only after task 12 and a check in `npm run dev` (type 123, header reads `P123`).

### 1C. Shared page helpers

- [x] **14.** `tests/pages/rows.test.ts`: `textRow` clips to 40; `titleRow` sets `doubleHeight`; `composeRow` places segments by column and later segments overwrite earlier ones; `bandRow` is 40 mosaic cells with sixels 63; `mosaicRow` respects `startCol`; `concealedRow` is Black on Black with `attrs.concealed`; `assemble` yields 22 slots and skips the row after a double-height row. Property: no helper returns more than 40 cells. *(US-02)*
- [x] **15.** `src/pages/rows.ts`: the helpers in design 4.1. `p666.ts` is not touched. *(US-02)*
- [x] **16.** `tests/pages/text.test.ts` (part 1): `sanitise` keeps only 0x20–0x7E, maps typographic quotes and dashes, is idempotent (property over `fc.fullUnicodeString()`); `formatHm` with a time-zone offset; `pad3`; `isStale` true for `stale: true` and for `updated` 7 h old, false at 5 h; `staleLine` text `Feed down - data from HH:MM`, Red, at most 40 columns. *(US-13)*
- [x] **17.** `src/pages/text.ts`: `sanitise`, `formatHm`, `pad3`, `isStale`, `staleLine`. *(US-13)*
- [x] **18.** `tests/pages/offline.test.ts`: header `P<n>`; row 1 title in its colour, double-height; row 5 `NO SIGNAL` Red; row 7 `Try again later.` White; the given Fastext descriptor. Property: any page number 100–899 gives a header matching `/^P\d{3}$/`. *(US-02)*
- [x] **19.** `src/pages/offline.ts`: `renderOffline(spec)` per design 4.1. *(US-02)*

### 1D. Data loading with fallback (US-02)

- [x] **20.** `tests/data/validate.test.ts`: each `parse*` accepts its fixture; returns `null` for a missing field, a wrong type, a non-finite number, 10 cities, a 15-character city name, a page outside 101–109, a news headline over 120 characters; strips non-ASCII from headlines. Property: with `fc.jsonValue()` the parsers never throw and return `null` or a value that survives `JSON.parse(JSON.stringify(x))` and parses to an equal value. *(US-02)*
- [x] **21.** `src/data/validate.ts`: `parseNews`, `parseWeather`, `parseRates`, `parseWeights`; `unknown -> File | null`, never throw. *(US-02)*
- [x] **22.** `tests/data/load.test.ts`: fake `fetch`. All four files fine gives four values; one 404, one network error, one malformed body, one body that fails validation, one timeout each give `null` for that file only; exactly four requests, to `data/news.json`, `data/weather.json`, `data/rates.json`, `data/weights.json`; requests start in parallel (all four started before the first resolves). *(US-02)*
- [x] **23.** `src/data/load.ts`: `loadSiteData(fetchFn, timeoutMs = 8000)` per design 5.1. The only file that calls `fetch`. *(US-02)*

### 1E. Page 888 (US-08)

- [x] **24.** `tests/pages/p888.test.ts`: docs layout for the weights fixture (rows 1–19 text and colours); `sizeLine` Green at 2047 bytes, Red at 2048; dots end at column 22; total `Whole service today` with `<n.n> KB`; every row is 40 columns; row 21 is concealed (`attrs.concealed`, Black on Black) and reads `CALL THE STATION: 777`; `weights === null` gives `no signal` Red on rows 11–15 and the rest unchanged; Fastext red 100, green 101, yellow 666 `???`, cyan 500. Property: any byte count 0–99 999 keeps the row at 40 columns. *(US-08)*
- [x] **25.** `src/pages/p888.ts`: `renderAbout`, `sizeLine`, `totalLine` per design 4.6. *(US-08)*

### 1F. Page 777 (US-09)

- [x] **26.** `tests/pages/p777.test.ts`: title `CALL THE STATION` double-height; row 6 `DIALLING THE STATION` plus 0–3 dots for steps 0–3 and clamped outside that range; `STATION_LINE_URL` is `https://pythonhack000.github.io/answering-machine/`; `stationLineHref()` ends with `?from=page100`; `blocked: true` shows `Tab blocked. Open this address:` Red and the URL in lines of at most 40 characters that join back to the href; Fastext only red 100. *(US-09)*
- [x] **27.** `src/pages/p777.ts`: `STATION_LINE_URL`, `stationLineHref`, `DIAL_STEPS`, `renderCall`. *(US-09)*

### 1G. Page 999 (US-10)

- [x] **28.** `tests/pages/p999.test.ts`: docs layout; `YOU FIRST TUNED IN AT 14:02.`; `YOU HAVE TURNED 23 PAGES TONIGHT.`; `1 PAGE` when the count is 1; a count below 1 prints as 1; rows 13–14 Cyan indented four columns; Fastext only red 100. Property: any count 1–9999 keeps every row at 40 columns or fewer. *(US-10)*
- [x] **29.** `src/pages/p999.ts`: `renderNotForBroadcast(firstVisit, pagesViewed)`. *(US-10)*

### 1H. Session state and REVEAL (US-11; needed to reach 999)

- [x] **30.** `tests/nav/session.test.ts`: `toggleReveal` on then off; 999 enters `unlocked` only when reveal turns on while the current page is 666, and never leaves it; `onNavigate` turns reveal off and adds 1 to `pagesViewed`; `readFirstVisit` returns the stored value, writes on first visit, and returns `nowMs` for `null` storage or a storage that throws on read and on write. Property over random sequences of `toggle` / `nav` steps: `unlocked` never shrinks, `pagesViewed` never decreases, reveal is off right after `onNavigate`. *(US-10, US-11)*
- [x] **31.** `src/nav/session.ts`: `SessionState`, `initialSession`, `toggleReveal`, `onNavigate`, `readFirstVisit`; every storage call in `try`/`catch`. *(US-10, US-11)*
- [x] **32.** `tests/renderer/reveal.test.ts`: `paintColours` returns White on Black for a concealed cell when reveal is on, the stored colours when reveal is off, and the stored colours for any non-concealed cell; a concealed cell built by `p888` still stores fg = bg = Black. *(US-11)*
- [x] **33.** `src/renderer/reveal.ts`: `paintColours(cell, reveal)`. *(US-11)*
- [x] **34.** `src/renderer/dom-renderer.ts`: `renderPage(mounted, page, reveal = false)`; `applyCell` colours come from `paintColours`. Grid contents and `plainText` unchanged. *(US-11)*
- [x] **35.** `src/renderer/dom-renderer.ts`: fix the mosaic → text → mosaic bug from `docs/page-content.md`. When a cell turns into a text cell, set `sixSpans` to `null`; when it turns back into a mosaic cell, rebuild the six `.tt-six` children. Steering forbids DOM tests, so the check is by hand in `npm run dev`: 100 → 123 → 100 keeps the row 3 band. *(prerequisite for 100 → 400 → 100)*
- [x] **36.** `index.html`: add a REVEAL button to the on-screen remote with `data-key="reveal"` and `aria-label="Reveal hidden text"`. *(US-11)*
- [x] **37.** `src/styles.css`: one rule, `.tt-collapse` (screen collapses to a white dot), disabled under `@media (prefers-reduced-motion: reduce)`. This file belongs to the visual layer, so add nothing else. *(US-10)*

### 1I. Registry and `main.ts` wiring

- [x] **38.** `tests/pages/registry.test.ts`: with all-null data, `buildModules(ctx)` registers 101–109, 400, 401, 500, 777, 888 and 999 and not 100; each of 101–109, 400, 401 and 500 renders `NO SIGNAL` on row 5 with header `P<n>` and its Fastext links from the requirements; 888 with null weights shows `no signal`; modules read data through the getters on each `load` call (change the fake `ctx.data()` and the next `load` differs); none of 777, 999 appears in any Fastext slot. *(US-02, US-01)*
- [x] **39.** `src/pages/registry.ts`: `SiteContext`, `buildModules`. In this task 100 is not included and 101–109, 400, 401 and 500 are `renderOffline` modules; 777, 888 and 999 are real. *(US-02)*
- [x] **40.** `src/main.ts` (data): `let siteData` with all `null`; build `SiteContext`; `createRegistry([notFound, p100, p666, ...buildModules(ctx)])`; render page 100 at once; `loadSiteData(fetch)` once, then `onDataLoaded` reloads the current page (no history, no view count) only when it is a data page (100, 101–109, 400, 401, 500, 888), never 666. *(US-02)*
- [x] **41.** `src/main.ts` (session and REVEAL): hold `SessionState`; `navigateTo(..., { unlocked })`; call `onNavigate` per view; skip history for 999; `?` key and `[data-key="reveal"]` click dispatch `reveal` before the digit branch; `renderCurrent()` passes `session.reveal`; subpage advance keeps reveal. Do not work around the effects layer's first-key trap on 666. *(US-01, US-10, US-11)*
- [x] **42.** `src/main.ts` (page 777): on entry reset `dial`, run a 1 000 ms interval for steps 1–3 with `renderCurrent()`, at 3 000 ms call `window.open(stationLineHref(), '_blank', 'noopener,noreferrer')`; a `null` return sets `blocked`; leaving 777 clears the interval and the pending open. *(US-09)*
- [x] **43.** `src/main.ts` (page 999): read `readFirstVisit` once at startup from `window.localStorage` (inside `try`/`catch`); give page 999 `firstVisit` as `HH:MM` and `pagesViewed`; after 6 000 ms on 999 add `tt-collapse` to `mounted.screen` unless `matchMedia('(prefers-reduced-motion: reduce)').matches`; clear the timer and remove the class on any navigation. *(US-10)*
- [x] **44.** Check by hand in `npm run dev`, no file change: 666 → `?` → type 999 reaches the page; 999 without REVEAL shows `P999` not found; 888 → `?` shows the 777 line; typing 777 shows dots, then opens a tab at 3 s; block the network and reload: page 100 still renders; 400 shows `NO SIGNAL`; the 999 screen collapses after 6 s. Report any failure as a new task. *(US-01, US-02, US-08, US-09, US-10, US-11)*

---

## Priority 2

### 2A. Spec housekeeping (before the page tasks)

- [x] **45.** `docs/page-content.md`: rename `p101.json`, `p400.json`, `p500.json` to `news.json`, `weather.json`, `rates.json`; add section "401 City picker" with the layout from design 4.3. *(design conflicts 4, 5)*
- [x] **46.** `.kiro/specs/content-pages/requirements.md`: US-04 subpage notation at columns 20–22; US-07 decimals come from the per-row table in design 4.5; US-04 pagination also limited by 13 rows. *(design conflicts 1, 2, 3)*

### 2B. Pipeline scripts (US-12, US-13)

- [x] **47.** `scripts/build-data/config.ts`: constants and lists from design 7.1 (cities with latitude and longitude, news feeds with neutral `sec`/`src` labels unless the decision above says otherwise, `RATES_URL`, `RATE_CODES`, `PREV_CODES`, limits). Erasable TypeScript only, `.ts` import extensions. *(US-12)*
- [x] **48.** `tests/scripts/check-sizes.test.ts`: `findOversize` passes 2047 and flags 2048 with name and size; empty list gives none. *(US-12)*
- [x] **49.** `scripts/build-data/check-sizes.ts`: `findOversize` plus the CLI, guarded by the entry-point check. Exits 1 and prints `<name> <bytes>` per violation, 0 otherwise. Verify `node --experimental-strip-types scripts/build-data/check-sizes.ts` runs on an empty `public/data/`. *(US-12)*
- [x] **50.** `tests/scripts/text.test.ts`: `cleanText` order (CDATA, tags, entities incl. numeric and hex, leftover `<` `>`), typographic characters to ASCII, case unchanged; `truncateAtWord` at 120, a single word over 120 is cut at 120. Properties: `cleanText` never contains `<` or `>` and is idempotent; `truncateAtWord(cleanText(s), 120)` is at most 120 characters and a prefix of the cleaned text. *(US-12)*
- [x] **51.** `scripts/build-data/text.ts`: `cleanText`, `truncateAtWord`. *(US-12)*
- [x] **52.** `tests/scripts/fit.test.ts`: `fitNews` drops the last headline of the last feed first, then empty feeds, returns the drop list, result at most 2000 bytes by `Buffer.byteLength`; `fitWeather` drops cities from the end and never city 0. Properties for both: result at most 2000 bytes, kept items are a prefix of the input, idempotent. *(US-12)*
- [x] **53.** `scripts/build-data/fit.ts`: `byteLength`, `fitNews`, `fitWeather`. *(US-12)*
- [x] **54.** `tests/scripts/io.test.ts`: `writeJson` writes minified JSON with no trailing newline and returns the byte count; `readJsonIfPresent` returns `null` for a missing and for an unparseable file; `fetchText` throws on a non-2xx status, on a network error and on timeout (fake `fetchFn`). Use a temp directory. *(US-12, US-13)*
- [x] **55.** `scripts/build-data/io.ts`: `fetchText`, `readJsonIfPresent`, `writeJson`, `RunResult`. *(US-12, US-13)*
- [x] **56.** `tests/scripts/rss.test.ts`: `parseRss` on RSS 2.0 and Atom samples, CDATA, entities, HTML in titles, empty and duplicate titles; `buildNewsFile` keeps 12 headlines per feed and 120 characters each; `run()` with a fake `fetchFn` and a temp directory: fresh writes `stale: false`; failure with a previous file keeps its content, sets `stale: true`, keeps `updated`; failure with no previous file writes nothing. *(US-12, US-13)*
- [x] **57.** `scripts/build-data/fetch-news.ts`: `parseRss`, `buildNewsFile`, `run`. *(US-12, US-13)*
- [x] **58.** `tests/scripts/weather-map.test.ts`: `mapOpenMeteo` on an array response (9 cities) and a single-object response; rounding to integers; a missing or non-finite value throws; `d` is the first city's `daily.time[0]`; `run()` fresh, stale and missing as in task 56. *(US-12, US-13)*
- [x] **59.** `scripts/build-data/fetch-weather.ts`: `mapOpenMeteo`, `buildWeatherFile`, `run`; one request for all nine cities. *(US-12, US-13)*
- [x] **60.** `tests/scripts/rates.test.ts`: `toSig4` (property: relative error at most 5e-4, idempotent); `mapRates` throws unless `result === 'success'` and `TJS` is present; `prev` is the old `r` subset when `t` changed, the old `prev` when `t` is unchanged, absent on a first build; `run()` fresh, stale and missing. *(US-12, US-13)*
- [x] **61.** `scripts/build-data/fetch-rates.ts`: `toSig4`, `mapRates`, `buildRatesFile`, `run`. *(US-12, US-13)*
- [x] **62.** `tests/scripts/weights.test.ts`: `buildWeightsFile` lists index = weather + rates, news, weather, rates; total = news + weather + rates; a missing file counts as 0; always `stale: false`. *(US-12)*
- [x] **63.** `scripts/build-data/build-weights.ts`: `buildWeightsFile`, `run`, reading sizes from disk after the other files. *(US-12)*
- [x] **64.** `tests/scripts/index.test.ts`: `exitCode(results)` is 1 only when none of the three fetchers returned `fresh`; a thrown fetcher counts as `missing`/`stale`; weights run after the three. *(US-12, US-13)*
- [x] **65.** `scripts/build-data/index.ts`: runs news, weather, rates, then weights; exports `exitCode`; sets `process.exitCode`. Then by hand: `npm run build:data` writes `public/data/*.json`, and `node --experimental-strip-types scripts/build-data/check-sizes.ts` exits 0. Commit the first data files. *(US-12)*

### 2C. Text helpers for the page tasks

- [x] **66.** `tests/pages/text.test.ts` (part 2): `wrapWords`; `wrapHeadline` gives at most 3 lines of at most 40 characters, no mid-word cut, the third line ends at a whole word plus `...`, a word over 40 is cut at 37 plus `...`; `formatTemp` for 7, -2, 0 (`+7C`, `-2C`, `+0C`). Properties: `wrapHeadline` over `fc.string({ unit: 'binary' })` and `fc.fullUnicodeString()` keeps every line at 40 or fewer characters, no line starts or ends with a space, and when no `...` is present `lines.join(' ') === sanitise(s)`; `formatTemp` over integers -99..99 matches `/^[+-]\d{1,2}C$/` and parses back. *(US-04, US-05)*
- [x] **67.** `src/pages/text.ts`: add `wrapWords`, `wrapHeadline`, `formatTemp`. *(US-04, US-05)*

### 2D. News pages 101–109 (US-04)

- [x] **68.** `tests/pages/p101_109.test.ts`: docs layout with the news fixture; `n/N` at columns 20–22 of row 1; `paginateNews` subpage counts for 0, 1, 4, 5 and 9 short headlines (1, 1, 1, 2, 3); at most 4 headlines and 13 rows per subpage, order kept, none dropped (property over `fc.array(fc.string(), { maxLength: 40 })`); row 20 `Source: ... Updated HH:MM`; row 21 `More news on <next>   Index 100` or `Index 100` alone when `nextNewsPage` is `null`; `nextNewsPage` wraps 109 → 101 and skips pages without a feed; stale line on row 19; a page without a feed, or `news === null`, renders offline with header `P<n>`; subpage outside range renders subpage 1; Fastext red 100, green next, yellow 400, cyan 500. Property: `renderNews` on any valid `NewsFile` never throws and every character is printable ASCII. *(US-04, US-13)*
- [x] **69.** `src/pages/p101_109.ts`: `paginateNews`, `newsSubpageCount`, `nextNewsPage`, `renderNews`. *(US-04)*
- [x] **70.** `tests/pages/registry.test.ts`: add that 101 with the news fixture shows `NEWS  101` and a headline from the fixture, and that `subpageCount` follows the data. *(US-04)*
- [x] **71.** `src/pages/registry.ts`: replace the offline modules for 101–109 with `renderNews` modules; `subpageCount` is a getter over `newsSubpageCount`. *(US-04)*

### 2E. Weather 400 and city picker 401 (US-05, US-06)

- [x] **72.** `tests/pages/icons.test.ts`: `bitmapToSixels` returns 3 rows of 6 values in 0..63 for a 12 × 9 bitmap; bit order matches `teletext.md` (top-left bit 0 … bottom-right bit 5); property: converting back to pixels gives the same bitmap. *(US-05)*
- [x] **73.** `src/pages/icons.ts`: the four 12 × 9 bitmaps from design 4.3 and `bitmapToSixels`. *(US-05)*
- [x] **74.** `tests/pages/p400.test.ts`: `conditionOf` at the table edges (0, 2, 3, 45, 48, 51, 67, 71, 77, 80, 82, 85, 86, 95, 99, 100); docs layout character for character for Dushanbe; one test per condition for icon colours (sun Yellow, cloud White, rain Cyan drops, snow White dots) and forecast row colour (sun and cloud Green, rain Cyan, snow White); icon cells are mosaic cells at columns 0–5; temperatures right-aligned; day labels from `d`; `cityIndex` out of range uses city 0; stale line on row 20; `null` renders offline `WEATHER`; Fastext red 100, green 401, yellow 500, cyan 888. Property: any valid `WeatherFile` and any `cityIndex` never throws and rows 9–13 stay within 40 columns. *(US-05)*
- [x] **75.** `src/pages/p400.ts`: `Condition`, `conditionOf`, `renderWeather`. *(US-05)*
- [x] **76.** `tests/pages/p401.test.ts`: docs layout from task 45; selected city marked `*` and Yellow, others White; only cities present in the file are listed; `CITY_COUNT === 9`; `null` renders offline `CITY  401`; Fastext red 100, green 400, yellow 500, cyan 888. *(US-06)*
- [x] **77.** `src/pages/p401.ts`: `CITY_COUNT`, `renderCityPicker`. *(US-06)*
- [x] **78.** `tests/nav/city-pick.test.ts`: only page 401 with a buffer of exactly one digit 1..`cityCount` returns `digit - 1`; empty buffer, two digits, digit 0, digit above `cityCount`, other pages all return `null`. Property over page 0..999 and buffers `''..'999'`. *(US-06)*
- [x] **79.** `src/nav/city-pick.ts`: `cityFromTimeout`. *(US-06)*
- [x] **80.** `tests/pages/registry.test.ts`: add 400 with fixture data shows `NOW` and the temperature of `ctx.city()`; 401 lists cities; changing `ctx.city()` changes 400. *(US-05, US-06)*
- [x] **81.** `src/pages/registry.ts`: swap 400 and 401 to the real modules. *(US-05, US-06)*

### 2F. Rates page 500 (US-07)

- [x] **82.** `tests/pages/p500.test.ts`: docs layout row by row with the rates fixture; `tjsPer` for `USD`, a normal code and a missing code (`null`); `formatRate` with `---`; direction `up`, `down`, `flat`, flat when the printed values match though raw values differ, flat when `prev` or `prev[code]` is missing; direction word colours Green, Red, White; decimal point at column 27 for every value (property over `fc.double({ min: 0.001, max: 99_999, noNaN: true })`); second table `EUR 0.92 GBP 0.79 JPY 151.2` and `TRY 34.1 INR 84.3 AED 3.67`, missing code prints `---`; stale line row 21; `null` renders offline `RATES  500`; Fastext red 100, green 101, yellow 400, cyan 888. *(US-07)*
- [x] **83.** `src/pages/p500.ts`: `TJS_ROWS`, `USD_PAIRS`, `tjsPer`, `formatRate`, `rowDirection`, `formatRateRow`, `renderRates`. *(US-07)*
- [x] **84.** `tests/pages/registry.test.ts`: add 500 with fixture data shows the USD row `10.94`. *(US-07)*
- [ ] **85.** `src/pages/registry.ts`: swap 500 to `renderRates`. *(US-07)*

### 2G. Index page 100 and the TODAY strip (US-03)

- [ ] **86.** `tests/pages/p100.test.ts`: docs layout (rows 1–17 text and colours, contents rows moved to 10–14, row 17 Green line); row 5 `TODAY  DUSHANBE` with `+7C` and `clear` from the fixture, row 6 `1 USD = 10.94 TJS  up`; a different `cityIndex` shows that city upper-case; `weather === null` shows `no signal` Red on row 5 and keeps the rest of the row; `rates === null` shows `no signal` Red on row 6; both null still renders the full index and Fastext; strip and page 500 agree (row 6 value and arrow equal `formatRate` and `rowDirection`); neither `777` nor `999` appears anywhere on the page; Fastext red 101, green 400, yellow 500, cyan 888. *(US-03)*
- [ ] **87.** `src/pages/p100.ts`: add `renderIndex(weather, rates, cityIndex, env)`; keep the old `p100` export until task 90. *(US-03)*
- [ ] **88.** `tests/pages/registry.test.ts`: add that `buildModules` now registers 100 and that its row 5 changes when `ctx.data().weather` changes. *(US-03)*
- [ ] **89.** `src/pages/registry.ts`: add the 100 module over `renderIndex`. *(US-03)*
- [ ] **90.** `src/main.ts`: drop the `p100` import and register only `[notFound, p666, ...buildModules(ctx)]`; on the keypad timeout, call `cityFromTimeout` before `timeoutExpired`, set `cityIndex` and navigate to 400 for a non-null result; keep `cityIndex` in memory only; pass `PageEnv` (`Date.now()`, `-new Date().getTimezoneOffset()`) from `ctx.env()`. *(US-03, US-06)*
- [ ] **91.** `src/pages/p100.ts`: delete the old static `p100` export and its helpers now unused. *(US-03)*
- [ ] **92.** Check by hand in `npm run dev`, no file change: first screen shows TODAY strip values; 100 → 400 → 100 keeps the band; 401 then `3` and wait 2 s opens 400 with Bokhtar; 401 then `4 0 0` still navigates to 400; block the network and reload: strip shows `no signal`, 101 and 400 show `NO SIGNAL`; wait for a subpage change on a news page with more than 4 headlines. Report any failure as a new task. *(US-03 to US-07)*

---

## Priority 3

- [ ] **93.** `.kiro/hooks/vitest-on-save.kiro.hook`: runs `npx vitest run` when `src/**/*.ts` is saved. Writes no files, uses no network. Needs the format decision above. *(US-14)*
- [ ] **94.** `.kiro/hooks/check-sizes-on-save.kiro.hook`: runs `node --experimental-strip-types scripts/build-data/check-sizes.ts` when `public/data/*.json` is saved. Writes no files, uses no network. *(US-14)*
- [ ] **95.** `README.md`: one line per hook under "Built with Kiro". *(US-14)*
