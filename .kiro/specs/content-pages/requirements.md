# Requirements: Content pages, data pipeline and hooks

Feature scope: the content pages 101–109, 400, 401, 500, 777, 888 and 999, the TODAY strip on page 100, the not-found header (task 8 of `.kiro/specs/page-666/tasks.md`), the data pipeline in `scripts/build-data/`, and the Kiro hooks in `.kiro/hooks/`. Content source: `docs/page-content.md`; layouts, rows, text and colours there are authoritative. All pages use a 40 × 24 grid, the 8 teletext colours and no third-party trademarks. The horror effects (`src/fx/`) and page 666 are out of scope, except the REVEAL key (US-11) and the not-found header (US-01).

Terms. A *page file* is a JSON file in `public/data/`. *Fresh* data is data written by a build run whose fetch succeeded. *Stale* data is the previous page file contents kept after a fetch failed. A page module is *pure* when it takes its data as an argument and does no I/O, no DOM access and no timers.

---

## 1. Router and not-found header

**US-01** — As a viewer, I need the not-found page to show the number I asked for, and I need hidden page 999 to be routable.

- WHEN an unregistered page `n` is requested, THE SYSTEM SHALL render the not-found page with header page number `n` (e.g. `P123`).
- WHEN `n` is outside 100–899 and is not 999, THE SYSTEM SHALL still show the three digits typed in the header.
- THE SYSTEM SHALL pass the requested number from `navigateTo` to the not-found module, so the module is composed with `pageNumber: requested`. The router SHALL remain free of DOM access and timers.
- THE SYSTEM SHALL NOT push not-found pages to history.
- THE SYSTEM SHALL treat page 999 as routable in addition to 100–899, and SHALL reject every other number above 899 as not found. `createRegistry` SHALL accept `pageNumber` 999.
- WHEN the requested page is 999 and REVEAL has not been used on page 666 in this session (US-11), THE SYSTEM SHALL render the not-found page with header `P999`.
- THE SYSTEM SHALL NOT include 999 in arrow-key history order, in any Fastext slot, or on page 100.
- Tests: `tests/nav/router.test.ts` covers requested numbers 123, 999 (not revealed), 999 (revealed), 900 and 99.

## 2. Data loading and offline fallback

**US-02** — As a viewer on a thin connection, I need each page to load its data once and to still work when the data is missing.

- WHEN the site starts, THE SYSTEM SHALL fetch `public/data/news.json`, `weather.json`, `rates.json` and `weights.json` once each, in `src/main.ts`, before the first render of a data page. It SHALL NOT refetch them while the page is open.
- THE SYSTEM SHALL fetch the four files in parallel and SHALL NOT block the first render of page 100 on any of them.
- THE SYSTEM SHALL pass each parsed result to the page modules as an argument (`null` when the fetch failed or the JSON is malformed). Page modules SHALL NOT call `fetch`, read `localStorage` or touch the DOM.
- WHEN a file is `null`, THE SYSTEM SHALL render that page's offline layout: the normal header, the page title row in its normal colour, the text `NO SIGNAL` in Red on row 5, the line `Try again later.` in White on row 7, and the normal Fastext links for that page.
- THE SYSTEM SHALL validate parsed JSON at the boundary (types and field presence). WHEN a file fails validation, THE SYSTEM SHALL treat it as `null`.
- THE SYSTEM SHALL render every page as plain text for screen readers, as for existing pages.
- Tests use fixture JSON in `tests/pages/fixtures/`, not network calls.

## 3. Index page 100 and the TODAY strip

**US-03** — As a viewer, I need the first screen to answer the morning questions (dollar rate and weather in Dushanbe) without a keypress.

- THE SYSTEM SHALL render page 100 exactly as laid out in `docs/page-content.md`, section "100 Index": title `PAGE 100` in row 1 (Cyan, double-height), Cyan/Yellow mosaic band in row 3, TODAY strip in rows 5–6 (Yellow), `CONTENTS` in row 8 (White), index entries in rows 10–14, `About 1 KB a page. Works on 2G.` in row 17 (Green). This moves the existing contents rows from 7–11 to 10–14.
- THE SYSTEM SHALL render row 5 as `TODAY  DUSHANBE` followed by the temperature and condition from `weather.json`, and row 6 as `1 USD = <rate> TJS  <up|down|flat>` from `rates.json`, formatted like the docs example (`+7C  clear`, `10.94`).
- WHEN `weather.json` is `null`, THE SYSTEM SHALL show `no signal` in Red in place of the temperature and condition on row 5, and keep the rest of the row.
- WHEN `rates.json` is `null`, THE SYSTEM SHALL show `no signal` in Red on row 6 in place of the rate.
- WHEN either file is `null`, THE SYSTEM SHALL still render the full index and its Fastext bar.
- THE SYSTEM SHALL use the Fastext links red → 101 "News", green → 400 "Wthr", yellow → 500 "Rates", cyan → 888 "About".
- THE SYSTEM SHALL keep page 100 at one subpage, and SHALL NOT list 999 or 777 on it.
- WHEN the weather city has been changed on page 401 (US-06), THE TODAY strip SHALL show that city's name and conditions, in upper case, and truncate nothing: names longer than 14 characters are not allowed in the city list.

## 4. News pages 101–109

**US-04** — As a viewer, I need today's headlines, readable on one screen each.

- THE SYSTEM SHALL render pages 101–109 using the layout in `docs/page-content.md`, section "101 News headlines": title `NEWS  <page>` with the subpage notation `n/N` at columns 20–22 of row 1 (Yellow, double-height), Red mosaic band in row 3, feed section name in row 5 (Cyan), headlines in White from row 6.
- THE SYSTEM SHALL show at most 4 headlines per subpage, separated by one blank row, and at most 13 rows per subpage (rows 6–18, counting the blank separator rows). THE SYSTEM SHALL keep headlines in order, SHALL NOT drop any, and SHALL start a new subpage when adding the next headline would exceed 4 headlines or 13 rows. The subpage count is the number of subpages this produces, at least 1. It equals `ceil(headlines / 4)` whenever the headlines are short enough that 4 of them fit in 13 rows.
- THE SYSTEM SHALL word-wrap each headline to at most 3 lines of 40 characters and SHALL NOT cut a word in the middle. WHEN a headline does not fit in 3 lines, THE SYSTEM SHALL end the third line at the last whole word that fits, followed by `...`. A single word longer than 40 characters SHALL be cut at 37 characters plus `...`.
- THE SYSTEM SHALL render row 20 as `Source: <feed name>   Updated HH:MM` (Green) and row 21 as `More news on <next page>   Index 100` (Cyan), where HH:MM is the time the data build wrote the file, in the viewer's local time zone.
- THE SYSTEM SHALL use the Fastext links red → 100 "Index", green → next news page "Next", yellow → 400 "Wthr", cyan → 500 "Rates".
- THE SYSTEM SHALL register only the news pages that have an entry in `news.json`; WHEN a page in 101–109 has no entry, THE SYSTEM SHALL render the offline layout (US-02) for it, so every number 101–109 reaches a page and none shows `PAGE NOT FOUND`.
- THE SYSTEM SHALL cycle subpages every 8 000 ms through the existing router cycling; no new timer.
- WHEN `news.json` is stale (US-13), THE SYSTEM SHALL show the stale line (US-13) in row 19.
- Tests: wrapping at 40 columns, no mid-word cut, truncation with `...`, subpage counts for 0, 1, 4, 5, 9 headlines.

## 5. Weather page 400

**US-05** — As a viewer, I need the current weather and a five-day outlook for my city.

- THE SYSTEM SHALL render page 400 exactly as laid out in `docs/page-content.md`, section "400 Weather": title `WEATHER  <CITY>` (Yellow, double-height), Blue mosaic band in row 3, rows 5–7 with the mosaic icon (6 × 3 cells, starting at column 0) and `NOW   +7C  CLEAR` / `wind 3 m/s` / `humidity 61%`, rows 9–13 with TODAY, TOMORROW and three weekday abbreviations (`max`, `min`, condition), row 18 `Other city: page 401`, row 19 `Data: Open-Meteo        Updated HH:MM` (Green).
- THE SYSTEM SHALL format temperatures with a sign and a `C` suffix (`+7C`, `-2C`, `+0C`), right-aligned in the same columns as the docs example.
- THE SYSTEM SHALL give each city its own date (the date of that city's day 0 in its own time zone), and the day labels on rows 9–13 SHALL follow the chosen city's date: `TODAY` and `TOMORROW` for days 0 and 1, then weekday abbreviations counted from that city's date. WHEN a city has no date of its own (a file written before this change), THE SYSTEM SHALL use the file's `d` value.
- THE SYSTEM SHALL draw the icon from the condition: sun in Yellow, cloud in White, rain with Cyan drops, snow with White dots, in mosaic cells (no Unicode block characters).
- THE SYSTEM SHALL colour each forecast row by condition as in the docs: sun and cloud rows Green, rain Cyan, snow White. The condition word uses the same names as the icon: `sun`, `cloud`, `rain`, `snow`.
- THE SYSTEM SHALL map Open-Meteo weather codes to the four conditions in one table in the page module: 0–2 sun, 3 and 45–48 cloud, 51–67 and 80–82 rain, 71–77 and 85–86 snow, 95–99 rain, any other code cloud.
- THE SYSTEM SHALL use the Fastext links red → 100 "Index", green → 401 "City", yellow → 500 "Rates", cyan → 888 "About".
- THE SYSTEM SHALL default to Dushanbe.
- WHEN `weather.json` is stale (US-13), THE SYSTEM SHALL show the stale line in row 20.
- Tests: temperature formatting for positive, negative and zero values; one test per condition for icon colour and forecast row colour; layout for the docs example, character for character.

## 6. City picker page 401

**US-06** — As a viewer, I need to choose which city's weather I see.

- THE SYSTEM SHALL render page 401 as a list of 9 cities numbered 1–9, with Dushanbe as 1, a title `CITY  401` (Yellow, double-height), the prompt `Press 1-9 to choose` and the Fastext links red → 100 "Index", green → 400 "Wthr", yellow → 500 "Rates", cyan → 888 "About". (The docs name this page and its behaviour but give no row layout; the layout is fixed in `design.md` and added to `docs/page-content.md` before implementation.)
- WHEN the viewer presses a digit 1–9 while page 401 is shown, THE SYSTEM SHALL select that city, navigate to 400 and show that city's weather, without changing the keypad behaviour on any other page.
- WHEN a digit is pressed on page 401 and a keypad entry is already in progress, THE SYSTEM SHALL treat it as the first digit of a page number. A digit pressed with an empty buffer SHALL select the city only once the keypad timeout (2 000 ms) expires with a single digit in the buffer.
- THE SYSTEM SHALL keep the selected city for the session in memory only, SHALL NOT use `localStorage` for it, and SHALL fall back to Dushanbe on reload.
- THE SYSTEM SHALL list only cities present in `weather.json`; the city list is the one the data build writes (US-12), and its names are at most 14 characters.
- WHEN `weather.json` is `null`, THE SYSTEM SHALL render the offline layout (US-02) on 401.

## 7. Exchange rates page 500

**US-07** — As a viewer, I need today's somoni rates, and to see which way they moved.

- THE SYSTEM SHALL render page 500 exactly as laid out in `docs/page-content.md`, section "500 Exchange rates": title `RATES  500` (Yellow, double-height), Green mosaic band in row 3, row 5 `1 UNIT IN TAJIK SOMONI` (Cyan), six currency rows 7–12 (USD, EUR, RUB, CNY, KZT, UZS) in White, row 14 `1 US DOLLAR IN` (Cyan), rows 16–17 with six more pairs (EUR, GBP, JPY, TRY, INR, AED), row 19 `Data: open.er-api.com  Updated HH:MM` (Green), row 20 `Rates are indicative, not for trading` (Red).
- THE SYSTEM SHALL compute the TJS value of one unit of each currency as `rates.TJS / rates[code]` from the USD-based table in `rates.json`, and SHALL print it with the number of decimals given per row in the table in `design.md` section 4.5 (`TJS_ROWS`: USD 2, EUR 2, RUB 3, CNY 2, KZT 2, UZS 2), with the decimal point aligned across rows. KZT is shown per 100 tenge and UZS per 1000 sum.
- THE SYSTEM SHALL show the change since the previous build as `up` (Green), `down` (Red) or `flat` (White) after each of the six TJS rows, comparing the rounded values printed.
- THE SYSTEM SHALL use the Fastext links red → 100 "Index", green → 101 "News", yellow → 400 "Wthr", cyan → 888 "About".
- WHEN `rates.json` is stale (US-13), THE SYSTEM SHALL show the stale line in row 21.
- WHEN `rates.json` has no previous values (first build), THE SYSTEM SHALL show `flat` for every row.
- Tests: the docs example row by row; arrows for up, down and equal; missing previous value; missing currency in the table shows `---` in place of the rate.

## 8. About page 888 and the station call

**US-08** — As a viewer, I need to see what Page 100 is and how heavy it is, and to find the way to the station line.

- THE SYSTEM SHALL render page 888 exactly as laid out in `docs/page-content.md`, section "888 About": title `ABOUT  888` (Yellow, double-height), Cyan mosaic band in row 3, description in rows 5–8, `PAGE WEIGHT` in row 10, size lines in rows 11–14, `Whole service today` in row 15, the three closing lines in rows 17–19.
- THE SYSTEM SHALL read the sizes from `weights.json`: one line per listed entry as `<page>  <name> <dots> <bytes> bytes`, padded to 40 columns with dots filling the gap, and the total as `Whole service today ..... <n.n> KB` (sum of bytes / 1024, one decimal).
- THE SYSTEM SHALL colour each size line Green when its size is under 2048 bytes and Red when it is 2048 bytes or more.
- THE SYSTEM SHALL render row 21 `CALL THE STATION: 777` as concealed cells (Black on Black, `concealed: true`), which REVEAL shows (US-11).
- THE SYSTEM SHALL use the Fastext links red → 100 "Index", green → 101 "News", yellow → 666 "???", cyan → 500 "Rates".
- WHEN `weights.json` is `null`, THE SYSTEM SHALL render rows 11–15 as `no signal` in Red and the rest of the page unchanged.
- Tests: size lines Green at 2047 bytes and Red at 2048 bytes; total formatting; column width 40 for every row.

**US-09** — As a viewer, I need page 777 to open the station line.

- THE SYSTEM SHALL register page 777 as a one-screen card: title `CALL THE STATION` (double-height), the text `DIALLING THE STATION...`, and Fastext red → 100 "Index".
- WHEN page 777 is shown, THE SYSTEM SHALL run a 3 000 ms dialling animation (dots appearing on the `DIALLING` line, one step per second), then open `https://pythonhack000.github.io/answering-machine/` in a new tab with `rel="noopener noreferrer"` semantics (`window.open(url, '_blank', 'noopener,noreferrer')`).
- THE SYSTEM SHALL keep the URL in one exported constant, `STATION_LINE_URL`, in one source file (`src/pages/p777.ts`), and SHALL append `?from=page100` when opening it.
- WHEN the viewer leaves page 777 before 3 000 ms, THE SYSTEM SHALL cancel the pending open.
- WHEN the browser blocks the new tab, THE SYSTEM SHALL show the URL as plain text on the card.
- THE SYSTEM SHALL NOT list 777 on page 100 or in Fastext; it is reachable by typing 777 and from the revealed row on 888.
- The page module stays pure: it returns the card layout and the dialling frame for a given step. The timer and `window.open` live in `src/main.ts`.

## 9. Page 999

**US-10** — As a viewer who found the hidden page, I need a page that reflects my own visit.

- THE SYSTEM SHALL render page 999 exactly as laid out in `docs/page-content.md`, section "999 Not for broadcast": title `NOT FOR BROADCAST` (Red, double-height), row 5 `YOU FIRST TUNED IN AT HH:MM.`, row 6 `YOU HAVE TURNED <n> PAGES TONIGHT.`, rows 8–9 (Yellow), rows 13–14 (Cyan, indented 4 columns).
- THE SYSTEM SHALL take the first-visit time and the page count as arguments. `main.ts` SHALL read the first-visit time from `localStorage`, writing it on the first visit, and SHALL count pages viewed in this session in memory.
- THE SYSTEM SHALL wrap every `localStorage` call in `try`/`catch`. WHEN `localStorage` is unavailable, THE SYSTEM SHALL use the time the session started.
- WHEN the page count is 1, THE SYSTEM SHALL print `YOU HAVE TURNED 1 PAGE TONIGHT.`
- THE SYSTEM SHALL use the single Fastext link red → 100 "Index".
- WHEN page 999 has been shown for 6 000 ms, THE SYSTEM SHALL collapse the screen to a white dot (a CSS animation toggled by a class on the screen element set by `main.ts`), and SHALL restore the screen on the next navigation.
- WHEN the user has `prefers-reduced-motion: reduce`, THE SYSTEM SHALL skip the collapse animation and leave the page as rendered.
- THE SYSTEM SHALL NOT make 999 reachable except as in US-01 and US-11.

## 10. REVEAL

**US-11** — As a viewer, I need a REVEAL key like on an old remote, so concealed text can be read.

- WHEN the viewer presses `?` or the on-screen REVEAL button, THE SYSTEM SHALL toggle reveal mode: every cell with `concealed: true` is drawn with its real foreground colour (White on Black) instead of fg = bg.
- THE SYSTEM SHALL keep reveal mode when a subpage advances, and SHALL turn it off on navigation to another page.
- WHEN reveal mode is turned on while page 666 is shown, THE SYSTEM SHALL record that 999 is unlocked for the rest of the session (US-01).
- THE SYSTEM SHALL store the stored colour and the concealed flag in the grid unchanged; reveal changes only how `dom-renderer` paints the cell, so `tests/renderer` stays pure.
- THE SYSTEM SHALL add a REVEAL button to the on-screen remote in `index.html` with `data-key="reveal"`, and SHALL give it an accessible name.
- WHEN the effects layer is swallowing the first key press on 666 (see `.kiro/specs/page-666/design.md`), THE SYSTEM SHALL NOT work around it.
- Tests: reveal on/off on a grid with concealed cells; 999 unlock only after reveal on 666 (pure function of nav state).

## 11. Data pipeline

**US-12** — As the maintainer, I need a scheduled build that writes small page files from free public feeds.

- THE SYSTEM SHALL provide `scripts/build-data/fetch-news.ts`, `fetch-weather.ts`, `fetch-rates.ts`, `build-weights.ts` and `check-sizes.ts`, and a `build:data` script in `package.json` that runs the four fetchers in order and exits zero when every file was written or kept.
- THE SYSTEM SHALL run each script with `node --experimental-strip-types`, SHALL use only Node 22 built-ins (`fetch`, `fs`) and no new runtime dependency, and SHALL NOT bundle `scripts/` into the site.
- THE SYSTEM SHALL use only keyless sources: Open-Meteo for weather, open.er-api.com (`/v6/latest/USD`) for rates, public RSS feeds for news. No secret, key or token SHALL appear in source, workflow or logs.
- THE SYSTEM SHALL list the sources (URLs, city names with latitude and longitude, the currency codes) in one config file, `scripts/build-data/config.ts`, so a feed or a city is changed in one place.
- `fetch-weather.ts` SHALL query each of the 9 cities and write current temperature, wind speed, humidity, weather code and five daily max/min/code values per city in `weather.json`, in a compact array form, plus that city's own date (the first day of its own daily forecast, `YYYY-MM-DD`), so day labels follow each city's date.
- WHEN a value for a city other than the first is missing or not a finite number, `fetch-weather.ts` SHALL drop that city, keep the others in order, and log the dropped city and the reason. WHEN a value for the first city (the default city) is missing or not finite, THE SYSTEM SHALL fail the weather fetch, so the previous file is kept as stale (US-13).
- `fetch-rates.ts` SHALL keep the USD-based rates for the 12 codes shown on page 500, plus the previous values for the six TJS rows, and SHALL round each to 4 significant digits.
- `fetch-news.ts` SHALL parse RSS XML with a small parser written in the script (no dependency), keep only title and a feed name, strip HTML tags and entities, collapse whitespace, upper-case nothing, and cut each headline to 120 characters at a word boundary.
- THE SYSTEM SHALL write each file with a build timestamp (`updated`, ISO 8601, UTC) and no trailing whitespace.
- THE SYSTEM SHALL keep every file in `public/data/` under 2048 bytes. WHEN a fetcher's output would be 2048 bytes or more, THE SYSTEM SHALL drop items from the end (headlines, then cities beyond the default) until it fits, and SHALL log what was dropped.
- `build-weights.ts` SHALL write `weights.json` with the byte size of each page file and the service total, after the other files are written.
- `check-sizes.ts` SHALL exit with a non-zero status and name the file and its size when any file in `public/data/` is 2048 bytes or more, and SHALL exit zero otherwise.
- THE SYSTEM SHALL be tested with fixtures: parsing functions in `scripts/build-data/` are exported pure functions with tests in `tests/scripts/` (RSS parsing, entity stripping, truncation, size fitting, rate rounding, Open-Meteo response mapping). No test uses the network.
- THE SYSTEM SHALL keep the existing `.github/workflows/data-build.yml` as is: it runs `npm run build:data`, then `check-sizes.ts`, then commits `public/data`.

**US-13** — As a viewer, I need to know when the data is old.

- WHEN a fetcher's request fails (network error, non-2xx status, timeout after 10 000 ms, or unparseable body), THE SYSTEM SHALL keep the previous page file content, set `stale: true` and keep the previous `updated` value, and SHALL still exit zero so the other pages refresh.
- WHEN a fetcher succeeds, THE SYSTEM SHALL write `stale: false`.
- WHEN a fetcher fails and no previous file exists, THE SYSTEM SHALL write no file for that page, so the page renders its offline layout (US-02).
- WHEN a page file has `stale: true`, THE SYSTEM SHALL show one Red line `Feed down - data from HH:MM` (40 columns at most) on the row named in US-04, US-05 and US-07.
- WHEN a page file has `updated` more than 6 hours before the viewer's current time, THE SYSTEM SHALL also show the stale line, whatever the `stale` flag says.
- THE SYSTEM SHALL fail the whole workflow only when `check-sizes.ts` fails or when every fetcher failed.

## 12. Kiro hooks

**US-14** — As a developer, I need tests and size checks to run when I save.

- THE SYSTEM SHALL provide a hook file in `.kiro/hooks/` that runs `npx vitest run` WHEN a file matching `src/**/*.ts` is saved.
- THE SYSTEM SHALL provide a hook file in `.kiro/hooks/` that runs `node --experimental-strip-types scripts/build-data/check-sizes.ts` WHEN a file matching `public/data/*.json` is saved.
- THE SYSTEM SHALL NOT make either hook modify files or call the network.
- THE SYSTEM SHALL document both hooks in one line each in `README.md` under "Built with Kiro".

---

## Notes for review (not requirements)

- **Data file names.** `docs/page-content.md` names `p101.json`, `p400.json` and `p500.json`; the steering files and this scope name `news.json`, `weather.json` and `rates.json`. This spec uses the steering names. The docs need updating.
- **News size.** One `news.json` under 2 KB holds about 12–16 headlines at 120 characters, so in practice one or two of the pages 101–109 have data. US-04 renders the offline layout for the rest. A different split (one file per news page) would need a steering change.
- **Page 401.** `docs/page-content.md` has no row layout for it. Fix one before the design is written.
- **Page 500 base.** The docs show TJS first and USD second; `rates.json` is USD-based (steering). US-07 converts on the client.
- **Page 888 row 11.** The `100  index` size has no data file to measure. `design.md` has to say what `weights.json` reports for it.
- **Next link on 109.** The docs do not say where green "Next" goes on the last news page. Design decision pending; the registered-pages rule in US-04 applies.
- **Renderer bug.** The mosaic → text bug in `docs/page-content.md` ("Known renderer bug for Kiro") is not in this spec. Page 100 → 400 → 100 depends on it once 400 exists, so fix it before or alongside this work.
