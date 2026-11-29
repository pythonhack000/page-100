/**
 * src/pages/p100.ts
 *
 * Index page — page 100.
 *
 * Layout (rows 1–22):
 *   Row 1    Double-height top half  — "PAGE 100" centred in Cyan on Black
 *   Row 2    Double-height bottom half (produced by applyDoubleHeight; spec consumed)
 *   Row 3    Mosaic banner: 40 fully-filled sixel cells, alternating Cyan / Yellow fg
 *   Row 5    TODAY strip: city, temperature, condition (or `no signal`)
 *   Row 6    TODAY strip: USD rate and direction (or `no signal`)
 *   Row 8    White header label: "CONTENTS"
 *   Row 10   Red    "101  News headlines"
 *   Row 11   Green  "400  Weather"
 *   Row 12   Yellow "500  Exchange rates"
 *   Row 13   Magenta"666  ???"
 *   Row 14   Cyan   "888  About"
 *   Row 17   Green  "About 1 KB a page. Works on 2G."
 *   Other rows blank
 *
 * Fastext bar (row 23):
 *   Red    → 101  "News  "
 *   Green  → 400  "Wthr  "
 *   Yellow → 500  "Rates "
 *   Cyan   → 888  "About "
 *
 * No trademarks, no third-party names.
 */

import type { PageEnv, RatesFile, WeatherFile } from '../data/types.ts';
import { composePage } from '../renderer/layout.ts';
import { conditionOf } from './p400.ts';
import type { Condition } from './p400.ts';
import { TJS_ROWS, formatRate, rowDirection, tjsPer } from './p500.ts';
import { assemble, composeRow, textRow as plainRow, titleRow } from './rows.ts';
import type { Segment } from './rows.ts';
import { formatTemp, sanitise } from './text.ts';
import type { RowSpec, TeletextPage, FastextDescriptor, TeletextColour } from '../renderer/types.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Builds a mosaic row: 40 cells alternating between two colours, all sixels = 63. */
function mosaicBannerRow(colourA: TeletextColour, colourB: TeletextColour): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < 40; i++) {
    const fg: TeletextColour = i % 2 === 0 ? colourA : colourB;
    cells.push({ kind: 'mosaic', sixels: 63, fg, bg: 'Black' });
  }
  return { cells };
}

// ---------------------------------------------------------------------------
// Fastext descriptor
// ---------------------------------------------------------------------------

const fastext: FastextDescriptor = {
  red:    { page: 101, label: 'News  ' },
  green:  { page: 400, label: 'Wthr  ' },
  yellow: { page: 500, label: 'Rates ' },
  cyan:   { page: 888, label: 'About ' },
};

// ---------------------------------------------------------------------------
// Index with the TODAY strip (US-03)
// ---------------------------------------------------------------------------

const STRIP_CITY_COL = 7;
const STRIP_TEMP_COL = 23;
const STRIP_WORD_COL = 28;
const NO_SIGNAL = 'no signal';

const CONDITION_WORDS: Readonly<Record<Condition, string>> = {
  sun: 'clear',
  cloud: 'cloudy',
  rain: 'rain',
  snow: 'snow',
};

/** Contents entries: [grid row, text, colour]. */
const INDEX_ENTRIES: readonly (readonly [number, string, TeletextColour])[] = [
  [8, 'CONTENTS', 'White'],
  [10, '101  News headlines', 'Red'],
  [11, '400  Weather', 'Green'],
  [12, '500  Exchange rates', 'Yellow'],
  [13, '666  ???', 'Magenta'],
  [14, '888  About', 'Cyan'],
  [17, 'About 1 KB a page. Works on 2G.', 'Green'],
];

/** Row 5: city, temperature and condition, or `no signal` in Red. */
function weatherStripRow(weather: WeatherFile | null, cityIndex: number): RowSpec {
  const city =
    weather === null
      ? undefined
      : weather.cities[
          Number.isInteger(cityIndex) && cityIndex >= 0 && cityIndex < weather.cities.length
            ? cityIndex
            : 0
        ];
  const name = city === undefined ? 'DUSHANBE' : sanitise(city[0]).toUpperCase().slice(0, 14);
  const segments: Segment[] = [
    { col: 0, text: 'TODAY', fg: 'Yellow' },
    { col: STRIP_CITY_COL, text: name, fg: 'Yellow' },
  ];
  if (city === undefined) {
    segments.push({ col: STRIP_TEMP_COL, text: NO_SIGNAL, fg: 'Red' });
  } else {
    segments.push(
      { col: STRIP_TEMP_COL, text: formatTemp(city[1]), fg: 'Yellow' },
      { col: STRIP_WORD_COL, text: CONDITION_WORDS[conditionOf(city[4])], fg: 'Yellow' },
    );
  }
  return composeRow(segments);
}

/** Row 6: the USD rate and its direction, or `no signal` in Red. */
function ratesStripRow(rates: RatesFile | null): RowSpec {
  const usd = TJS_ROWS.find((spec) => spec.code === 'USD');
  if (rates === null || usd === undefined) {
    return composeRow([{ col: STRIP_CITY_COL, text: NO_SIGNAL, fg: 'Red' }]);
  }
  const value = formatRate(tjsPer(rates.r, 'USD'), usd.decimals);
  const direction = rowDirection(usd, rates);
  return composeRow([
    { col: STRIP_CITY_COL, text: `1 USD = ${value} TJS  ${direction}`, fg: 'Yellow' },
  ]);
}

/**
 * Index page 100 with the TODAY strip. Null data shows `no signal` in the
 * strip; the rest of the page is unchanged. `env` is accepted for symmetry
 * with the other page renderers; the strip needs no clock.
 */
export function renderIndex(
  weather: WeatherFile | null,
  rates: RatesFile | null,
  cityIndex: number,
  _env: PageEnv,
): TeletextPage {
  const rows = new Map<number, RowSpec>([
    [1, titleRow('PAGE 100', 'Cyan')],
    [3, mosaicBannerRow('Cyan', 'Yellow')],
    [5, weatherStripRow(weather, cityIndex)],
    [6, ratesStripRow(rates)],
  ]);
  for (const [row, text, fg] of INDEX_ENTRIES) {
    rows.set(row, plainRow(text, fg));
  }
  return composePage(
    { pageNumber: 100, serviceName: 'PAGE 100' },
    assemble(rows),
    { ...fastext },
  );
}
