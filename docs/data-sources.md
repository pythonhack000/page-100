# Data sources: live check

Checked on 2026-11-30 (00:38 UTC+5) with the fetch MCP tool against the code in `scripts/build-data/` (`config.ts`, `fetch-weather.ts`, `fetch-rates.ts`, `fetch-news.ts`, `text.ts`) and `.kiro/specs/content-pages/design.md` section 7.

| Source | Live check |
|--------|------------|
| Open-Meteo forecast | **Not done.** The fetch tool refused the request (see section 1). |
| Rates (open.er-api.com) | Done. Parser matches. Two display-precision risks. |
| News feed (one feed in `config.ts`) | Done. Parser matches. Three low risks. |

## 1. Weather: Open-Meteo forecast

**URL** (built by `buildUrl(CITIES)` in `fetch-weather.ts`, nine cities from `config.ts`):

```
https://api.open-meteo.com/v1/forecast?latitude=38.56,40.28,37.84,37.91,37.49,41.3,43.24,55.76,41.01&longitude=68.77,69.62,68.78,69.78,71.55,69.24,76.89,37.62,28.98&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&wind_speed_unit=ms&timezone=auto
```

**Result: not verified against the live service.** The fetch tool stopped before sending the request, because `https://api.open-meteo.com/robots.txt` is `User-agent: *` / `Disallow: /`, which forbids autonomous fetching. I did not work around it with another tool. Everything below comes from reading the code, not from a live response.

To finish the check, run this by hand (a person following the API's terms, outside the autonomous tool) and compare with the list below:

```sh
curl -s '<URL above>' | head -c 1500
```

**Fields the parser reads** (`mapOpenMeteo`, `mapCity`):

| Path | Expected type | Used for |
|------|---------------|----------|
| top level | array of 9 objects in request order (a single object is also accepted) | one entry per city |
| `[i].current.temperature_2m` | finite number, deg C | `tempNow` |
| `[i].current.wind_speed_10m` | finite number, m/s because of `wind_speed_unit=ms` | `windMs` |
| `[i].current.relative_humidity_2m` | finite number, % | `humidity` |
| `[i].current.weather_code` | finite number, WMO code | `codeNow` |
| `[i].daily.temperature_2m_max[0..4]` | 5 finite numbers | day max |
| `[i].daily.temperature_2m_min[0..4]` | 5 finite numbers | day min |
| `[i].daily.weather_code[0..4]` | 5 finite numbers | day code |
| `[0].daily.time[0]` | string `YYYY-MM-DD` | `d` |

**What to confirm in the live response:**

- The response is a JSON array of 9 objects, in the same order as `CITIES`.
- `current.*` and `daily.*` are numbers, not strings or `null`.
- Each `daily` array has exactly 5 entries.
- `current_units.wind_speed_10m` is `m/s`.
- `daily.time[0]` looks like `2026-11-30` (no time part).

**Risks found from the code:**

1. **`d` can be a day behind for western cities.** `timezone=auto` makes each city's `daily.time` follow its own local date. `d` is read only from the first city (`entries[0]`, Dushanbe, UTC+5). Right now it is 00:38 on 30 Nov in Dushanbe, but 22:38 on 29 Nov in Moscow and Istanbul (UTC+3). For those two cities, `daily[0]` is 29 Nov while `d` is 30 Nov, so the `TODAY` / `TOMORROW` / weekday labels derived from `d` (design 3.2) are one day off for them every night between 00:00 and 02:00 Dushanbe time. Suggested test: a fixture where `entries[7].daily.time[0]` (Moscow) is the day before `entries[0].daily.time[0]`. Decide whether to store `d` per city or accept the error and document it.
2. **One `null` makes the whole file stale.** `whole()` throws on any non-finite value. Open-Meteo can return `null` inside a `daily` array. One `null` in one city fails the entire fetch and the previous file is kept as stale (US-13 behaviour, but all nine cities go stale for one bad value). Suggested test: `mapOpenMeteo` with `temperature_2m_min[4] = null` for the last city. Confirm that stale is the wanted outcome, or drop only that city.
3. **Rate-limit weighting.** A request with 9 coordinates is counted as several calls by Open-Meteo. At 48 runs a day this is far below the free limit, but a retry loop would multiply it. No test needed; keep `fetchText` without retries.

## 2. Rates: open.er-api.com

**URL** (`RATES_URL`): `https://open.er-api.com/v6/latest/USD`

**Fields we read** (`mapRates`):

| Path | Expected | Live value |
|------|----------|------------|
| `result` | string, must equal `"success"` | `"success"` |
| `time_last_update_unix` | finite number (seconds) | `1795910551` (2026-11-29 00:02:31 UTC) |
| `rates` | object of code to number | present, 160+ codes |
| `rates.TJS` | positive number, required | `9.255196` |
| `rates.<code>` for the 10 other codes in `RATE_CODES` | positive number, optional | all present (below) |

**Live excerpt:**

```json
{"result":"success","time_last_update_unix":1795910551,
 "time_last_update_utc":"Sun, 29 Nov 2026 00:02:31 +0000",
 "time_next_update_unix":1795998701,"base_code":"USD",
 "rates":{"USD":1,"AED":3.6725, ... "EUR":0.913638, ... "TJS":9.255196, ... "UZS":11987.812365, ...}}
```

All 11 requested codes were present and numeric: TJS 9.255196, EUR 0.913638, RUB 82.142513, CNY 6.674992, KZT 458.0581, UZS 11987.812365, GBP 0.76313, JPY 159.51762, TRY 50.793836, INR 92.944558, AED 3.6725.

**Check result: matches the parser.** Field names, types, units (units of each code per 1 USD) and the `result` string agree with `mapRates`. `time_last_update_unix` is a number, not a string. Update cadence: next update is about 24 h after the last, so `prev` rolls once a day, as design 3.3 assumes.

**Risks:**

1. **KZT row shows two significant digits.** TJS per KZT is 9.255 / 458.1 = 0.0202. The design prints KZT with 3 decimals (`0.020`), so the printed value changes only when the rate moves by about 5%, and `rowDirection` reports `flat` almost always. Suggested test: `formatRateRow` for KZT with `r.KZT = 458.1` and `prev.KZT = 450` (a 1.8% move), asserting the intended direction, then change `decimals` to 4 if `up`/`down` is wanted.
2. **Double rounding.** `toSig4` rounds to 4 significant digits when stored, then `formatRate` rounds again with `toFixed`. For TJS, `9.255196` becomes `9.255`, and the second rounding to 2 decimals starts from a value sitting exactly on a tie, so the last printed digit can differ from rounding the source once. UZS is stored as `11990` (from `11987.81`), a step of 10 sum. Suggested test: `toSig4(9.255196)` followed by `formatRate(…, 2)` compared with the expected printed string, written down as a fixture so a change in rounding is noticed.
3. **Failure shape is not live-tested.** `mapRates` throws when `result !== 'success'`. The service documents an error response with `result: "error"`, which I did not trigger. A test with `{"result":"error","error-type":"unsupported-code"}` covers it.
4. **Design example values are illustrative.** The fixture in design 3.3 has `TJS: 10.94`, `t: 1764374400`. Live is `9.255` and `1795910551`. Use the live excerpt above for `tests/pages/fixtures/rates.json` so `up`/`down` and column tests run on realistic magnitudes (UZS five digits, KZT three, EUR below one).
5. **Attribution.** The response carries `provider` and `terms_of_use` fields pointing at exchangerate-api.com. I did not read the terms. Check whether the free tier asks for a credit on page 888 or in `README.md`.

## 3. News: RSS feed

**URL** (`NEWS_FEEDS[0]`, page 101, `sec: 'WORLD'`, `src: 'World feed'`): `https://feeds.bbci.co.uk/news/world/rss.xml`

`config.ts` has one feed. Pages 102 to 109 have no entry and render the offline layout by design.

**Fields we read** (`parseRss`): the first `<title>` inside each `<item>` or `<entry>`. Nothing else in the item is used.

**Live excerpt** (RSS 2.0, 25 items, about 18 KB, read in full):

```xml
<rss ... version="2.0"><channel>
  <title><![CDATA[BBC News]]></title>
  <image> ... <title>BBC News</title> ... </image>
  <item>
    <title><![CDATA[Israeli leadership rivals discuss differences but no more talks planned, reports say]]></title>
    <description><![CDATA[...]]></description>
    <link>https://www.bbc.co.uk/news/articles/c862pnqlx73wo?at_medium=RSS&amp;at_campaign=rss</link>
```

**Check result: matches the parser.**

- Root is `<rss>` with `<item>` elements, matching `ITEM_PATTERN`.
- All 25 `<item><title>` values are wrapped in `<![CDATA[...]]>`, which `cleanText` unwraps first.
- The channel `<title>` and the `<image><title>` sit outside any `<item>`, so they are not picked up.
- Titles are plain ASCII with straight apostrophes (`Taiwan's`, `'They just kept killing': ...`). I saw no `&amp;`, numeric entity, curly quote or tag inside any title. The only entities are `&amp;` in `<link>`, which we do not read.
- The longest titles are under 100 characters, below `MAX_HEADLINE_CHARS` (120).
- No duplicate titles. The feed has 25 items and `MAX_HEADLINES_PER_FEED` is 12, so items 13 to 25 are dropped by `.slice(0, 12)`.

**Risks:**

1. **Order is editorial, not by date.** `pubDate` values are not sorted (for example Sun 14:47, Sat 23:14, Sun 02:17). The parser keeps feed order, which is right for "top stories", but the `Updated HH:MM` line on page 101 comes from our file's `updated`, not from the items, so it says when we fetched, not how old the stories are. Suggested test: none needed; keep a note in the page copy tests so the label is not changed to imply story time.
2. **Video items appear in the list.** Titles like `Watch: Flight aborts landing at LAX due to earthquake` and `Why Spain's election is so important` come from `/news/videos/` links. They are valid headlines, so nothing breaks, but a reader sees a headline with no text behind it. Suggested test: a fixture with a `Watch:` title confirming it is kept (or filtered, if that is the decision).
3. **Items whose title is not CDATA are untested live.** All live titles used CDATA, so the entity path (`&amp;`, `&#8217;`, `&quot;`) and the curly-quote map in `text.ts` were not exercised by this feed today. The unit tests in `tests/scripts/rss.test.ts` must keep covering them, because the publisher can change its export. Suggested test: a title `Tom &amp; Jerry&#8217;s &quot;win&quot;` returns `Tom & Jerry's "win"`.
4. **Third-party text and terms.** The feed's `<copyright>` element points to reuse terms for RSS metadata. I did not read them. `product.md` bars third-party marks in our strings; the headlines themselves name companies (for example `Google`, `OpenAI`, `Apple`) because they are quoted news text. Decide whether the quoted headlines are acceptable under that rule and whether the terms need a credit line. `config.ts` labels (`World feed`) are already neutral.
5. **Regex parsing.** `ITEM_PATTERN` and `TITLE_PATTERN` are regexes, not an XML parser. A `<title>` inside `<media:group>` in an item would be read first if it came before the item's own title. Today the item title is first. Suggested test: an item with `<media:title>` before `<title>` still returns the `<title>` text (the current `TITLE_PATTERN` does not match `media:title`, since it requires `<title` followed by `>` or whitespace, so this should pass as written).
