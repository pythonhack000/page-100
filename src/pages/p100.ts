/**
 * src/pages/p100.ts
 *
 * Index page — page 100.
 *
 * Layout (rows 1–22):
 *   Row 1    Double-height top half  — "PAGE 100" centred in Cyan on Black
 *   Row 2    Double-height bottom half (produced by applyDoubleHeight; spec consumed)
 *   Row 3    Mosaic banner: 40 fully-filled sixel cells, alternating Cyan / Yellow fg
 *   Row 4    Blank separator
 *   Row 5    White header label: "  CONTENTS"
 *   Row 6    Blank separator
 *   Row 7    Red    "  101  News headlines"
 *   Row 8    Green  "  400  Weather"
 *   Row 9    Yellow "  500  Exchange rates"
 *   Row 10   Magenta"  666  ???"
 *   Row 11   Cyan   "  888  About"
 *   Rows 12–22  Blank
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
import type { PageModule } from '../nav/router.ts';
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

/** Builds a full-width text RowSpec with every character set to the same fg/bg. */
function textRow(text: string, fg: TeletextColour, bg: TeletextColour): RowSpec {
  const cells: RowSpec['cells'] = [];
  for (let i = 0; i < 40; i++) {
    const char = text[i] ?? ' ';
    cells.push({ kind: 'text', char, fg, bg });
  }
  return { cells };
}

/** Builds a blank row (40 spaces, White on Black — the grid default). */
function blankRow(): RowSpec {
  return { cells: [] };
}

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
// Page content
// ---------------------------------------------------------------------------

/** Centre `text` in a 40-character field, padded with spaces. */
function centre(text: string): string {
  const total = 40;
  const pad = Math.max(0, Math.floor((total - text.length) / 2));
  return text.padStart(text.length + pad, ' ').padEnd(total, ' ');
}

const TITLE = centre('PAGE 100');

const contentRows: RowSpec[] = [
  // Row 1 (top half) + Row 2 (bottom half auto-generated)
  {
    cells: Array.from({ length: 40 }, (_, i) => ({
      kind: 'text' as const,
      char: TITLE[i] ?? ' ',
      fg: 'Cyan' as TeletextColour,
      bg: 'Black' as TeletextColour,
    })),
    doubleHeight: true,
  },

  // Row 3 — mosaic banner
  mosaicBannerRow('Cyan', 'Yellow'),

  // Row 4 — blank
  blankRow(),

  // Row 5 — section header label
  textRow('  CONTENTS', 'White', 'Black'),

  // Row 6 — blank
  blankRow(),

  // Row 7 — News
  textRow('  101  News headlines', 'Red', 'Black'),

  // Row 8 — Weather
  textRow('  400  Weather', 'Green', 'Black'),

  // Row 9 — Exchange rates
  textRow('  500  Exchange rates', 'Yellow', 'Black'),

  // Row 10 — Haunted page
  textRow('  666  ???', 'Magenta', 'Black'),

  // Row 11 — About
  textRow('  888  About', 'Cyan', 'Black'),

  // Rows 12–22 — blank (11 rows)
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
  blankRow(),
];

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
// PageModule
// ---------------------------------------------------------------------------

/** Loads the index page. The `_subpage` parameter is ignored (only one subpage). */
function load(_subpage: number): TeletextPage {
  return composePage(
    { pageNumber: 100, serviceName: 'PAGE 100' },
    contentRows,
    fastext,
  );
}

export const p100: PageModule = {
  pageNumber: 100,
  subpageCount: 1,
  load,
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
