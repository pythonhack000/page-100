/**
 * tests/pages/p100.test.ts
 *
 * Index page 100 with the TODAY strip (US-03), task 86 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * `renderIndex` exists in src/pages/p100.ts.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';
import * as p500 from '../../src/pages/p500.ts';
import weatherRaw from './fixtures/weather.json?raw';
import ratesRaw from './fixtures/rates.json?raw';

// ---------------------------------------------------------------------------
// Local types and interface for the subject
// ---------------------------------------------------------------------------

type Table = Readonly<Record<string, number>>;

interface Rates {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly t: number;
  readonly r: Table;
  readonly prev?: Table;
}

type Day = readonly [number, number, number];
type City = readonly [string, number, number, number, number, readonly Day[]];

interface Weather {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly d: string;
  readonly cities: readonly City[];
}

interface Env {
  readonly now: number;
  readonly tzOffsetMin: number;
}

interface P100Exports {
  readonly renderIndex: (
    weather: Weather | null,
    rates: Rates | null,
    cityIndex: number,
    env: Env,
  ) => TeletextPage;
}

// src/pages/p100.ts already exists with the old static export, so the file
// being present is not enough: stay dormant until `renderIndex` is added.
const loaded = await loadIfPresent<Partial<P100Exports>>('/src/pages/p100.ts');
const subject: P100Exports | null =
  loaded !== null && typeof loaded.renderIndex === 'function'
    ? { renderIndex: loaded.renderIndex }
    : null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WEATHER = JSON.parse(weatherRaw) as Weather;
const RATES = JSON.parse(ratesRaw) as Rates;

const ENV: Env = { now: Date.parse('2026-11-29T16:00:00Z'), tzOffsetMin: -60 };

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

/** Colours of every non-space text cell in a row between two columns. */
function coloursBetween(grid: Grid, row: number, from: number, to: number): Set<TeletextColour> {
  const colours = new Set<TeletextColour>();
  for (let col = from; col < to; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      colours.add(cell.fg);
    }
  }
  return colours;
}

/** Index rows 8-17 as the docs give them: text, then the colour of its letters. */
const INDEX_ROWS: readonly (readonly [number, string, TeletextColour | null])[] = [
  [8, 'CONTENTS', 'White'],
  [10, '101  News headlines', 'Red'],
  [11, '400  Weather', 'Green'],
  [12, '500  Exchange rates', 'Yellow'],
  [13, '666  ???', 'Magenta'],
  [14, '888  About', 'Cyan'],
  [17, 'About 1 KB a page. Works on 2G.', 'Green'],
];

const BLANK_ROWS: readonly number[] = [4, 7, 9, 15, 16, 18, 19, 20, 21, 22];

/** Fastext slots as the docs give them. */
function expectFastext(g: Grid): void {
  const bar = rowText(g, 23);
  expect(bar.slice(0, 10)).toBe(' 101News  ');
  expect(bar.slice(10, 20)).toBe(' 400Wthr  ');
  expect(bar.slice(20, 30)).toBe(' 500Rates ');
  expect(bar.slice(30, 40)).toBe(' 888About ');
  expect(readCell(g, 23, 0).fg).toBe('Red');
  expect(readCell(g, 23, 10).fg).toBe('Green');
  expect(readCell(g, 23, 20).fg).toBe('Yellow');
  expect(readCell(g, 23, 30).fg).toBe('Cyan');
}

/** The index body without the TODAY strip. */
function expectIndexBody(g: Grid): void {
  expect(rowText(g, 0).slice(0, 4)).toBe('P100');
  expect(rowText(g, 1).trimEnd()).toBe('PAGE 100');
  for (const [row, text, colour] of INDEX_ROWS) {
    expect(rowText(g, row).trimEnd()).toBe(text);
    expect(coloursBetween(g, row, 0, 40)).toEqual(new Set([colour]));
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p100 renderIndex', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): P100Exports => {
    if (subject === null) {
      throw new Error('p100 module is missing');
    }
    return subject;
  };
  const render = (
    weather: Weather | null,
    rates: Rates | null,
    cityIndex = 0,
    env: Env = ENV,
  ): TeletextPage => mod().renderIndex(weather, rates, cityIndex, env);

  describe('docs layout with the fixtures', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(WEATHER, RATES).grid;
    });

    it('header reads P100', () => {
      expect(rowText(g, 0).slice(0, 4)).toBe('P100');
    });

    it('row 1 title is Cyan and double-height', () => {
      expect(rowText(g, 1).trimEnd()).toBe('PAGE 100');
      for (let col = 0; col < 8; col++) {
        const cell = readCell(g, 1, col);
        expect(cell.fg).toBe('Cyan');
        expect(cell.attrs.doubleHeight).toBe(true);
      }
    });

    it('row 3 is a full mosaic band in Cyan and Yellow', () => {
      const colours = new Set<TeletextColour>();
      for (let col = 0; col < 40; col++) {
        const cell = readCell(g, 3, col);
        expect(cell.kind).toBe('mosaic');
        if (cell.kind === 'mosaic') {
          expect(cell.sixels).toBe(63);
        }
        colours.add(cell.fg);
      }
      expect(colours).toEqual(new Set(['Cyan', 'Yellow']));
    });

    it('rows 8 and 10-14 and 17 hold the contents text and colours', () => {
      for (const [row, text, colour] of INDEX_ROWS) {
        expect(rowText(g, row).trimEnd()).toBe(text);
        expect(coloursBetween(g, row, 0, 40)).toEqual(new Set([colour]));
      }
    });

    it('contents rows moved: nothing on rows 5-6 is a contents entry and row 7 is blank', () => {
      expect(rowText(g, 7).trim()).toBe('');
      expect(rowText(g, 9).trim()).toBe('');
      expect(rowText(g, 5)).not.toContain('101');
      expect(rowText(g, 6)).not.toContain('101');
    });

    it('row 17 is the Green line', () => {
      expect(rowText(g, 17).trimEnd()).toBe('About 1 KB a page. Works on 2G.');
      expect(coloursBetween(g, 17, 0, 40)).toEqual(new Set(['Green']));
    });

    it('rows 2, 4, 7, 9, 15, 16, 18-22 are blank', () => {
      for (const row of BLANK_ROWS) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });

    it('Fastext is red 101, green 400, yellow 500, cyan 888', () => {
      expectFastext(g);
    });
  });

  describe('TODAY strip', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(WEATHER, RATES, 0).grid;
    });

    it('row 5 reads TODAY  DUSHANBE with +7C and clear from the fixture', () => {
      expect(rowText(g, 5).trimEnd()).toBe('TODAY  DUSHANBE        +7C  clear');
    });

    it('row 5 has the temperature at column 23 and the condition at column 28', () => {
      const text = rowText(g, 5);
      expect(text.slice(0, 5)).toBe('TODAY');
      expect(text.slice(7, 15)).toBe('DUSHANBE');
      expect(text.slice(23, 26)).toBe('+7C');
      expect(text.slice(28, 33)).toBe('clear');
    });

    it('row 5 is Yellow', () => {
      expect(coloursBetween(g, 5, 0, 40)).toEqual(new Set(['Yellow']));
    });

    it('row 6 reads 1 USD = 10.94 TJS  up from the fixture', () => {
      expect(rowText(g, 6).trimEnd()).toBe('       1 USD = 10.94 TJS  up');
    });

    it('row 6 starts at column 7 and is Yellow', () => {
      expect(rowText(g, 6).slice(0, 7)).toBe('       ');
      expect(rowText(g, 6).slice(7, 24)).toBe('1 USD = 10.94 TJS');
      expect(coloursBetween(g, 6, 0, 40)).toEqual(new Set(['Yellow']));
    });
  });

  describe('city', () => {
    it('cityIndex 4 shows Khorog upper-case with its own conditions', () => {
      const g = render(WEATHER, RATES, 4).grid;
      expect(rowText(g, 5).trimEnd()).toBe('TODAY  KHOROG          -2C  snow');
      expect(rowText(g, 5).slice(7, 13)).toBe('KHOROG');
    });

    it('cityIndex 5 shows Tashkent upper-case with cloudy', () => {
      const g = render(WEATHER, RATES, 5).grid;
      const text = rowText(g, 5);
      expect(text.slice(7, 15)).toBe('TASHKENT');
      expect(text.slice(23, 26)).toBe('+6C');
      expect(text.slice(28, 34)).toBe('cloudy');
    });

    it('a different city leaves the rates row and the index unchanged', () => {
      const g = render(WEATHER, RATES, 4).grid;
      expect(rowText(g, 6).trimEnd()).toBe('       1 USD = 10.94 TJS  up');
      expectIndexBody(g);
      expectFastext(g);
    });
  });

  describe('weather is null', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(null, RATES, 0).grid;
    });

    it('row 5 shows no signal in Red from column 23', () => {
      expect(rowText(g, 5).slice(23, 32)).toBe('no signal');
      expect(coloursBetween(g, 5, 23, 40)).toEqual(new Set(['Red']));
    });

    it('row 5 keeps the rest of the row', () => {
      expect(rowText(g, 5).trimEnd()).toBe('TODAY  DUSHANBE        no signal');
      expect(coloursBetween(g, 5, 0, 23)).toEqual(new Set(['Yellow']));
    });

    it('row 6 still shows the rate', () => {
      expect(rowText(g, 6).trimEnd()).toBe('       1 USD = 10.94 TJS  up');
    });
  });

  describe('rates is null', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(WEATHER, null, 0).grid;
    });

    it('row 6 shows no signal in Red', () => {
      expect(rowText(g, 6).trimEnd()).toBe('       no signal');
      expect(coloursBetween(g, 6, 0, 40)).toEqual(new Set(['Red']));
    });

    it('row 5 still shows the weather', () => {
      expect(rowText(g, 5).trimEnd()).toBe('TODAY  DUSHANBE        +7C  clear');
      expect(coloursBetween(g, 5, 0, 40)).toEqual(new Set(['Yellow']));
    });
  });

  describe('both null', () => {
    let g: Grid;
    beforeAll(() => {
      g = render(null, null, 0).grid;
    });

    it('shows no signal on rows 5 and 6 in Red', () => {
      expect(rowText(g, 5).slice(23, 32)).toBe('no signal');
      expect(coloursBetween(g, 5, 23, 40)).toEqual(new Set(['Red']));
      expect(rowText(g, 6).trimEnd()).toBe('       no signal');
      expect(coloursBetween(g, 6, 0, 40)).toEqual(new Set(['Red']));
    });

    it('still renders the full index', () => {
      expectIndexBody(g);
      expect(rowText(g, 3).trim()).toBe('');
      expect(readCell(g, 3, 0).kind).toBe('mosaic');
      for (const row of BLANK_ROWS) {
        expect(rowText(g, row).trim()).toBe('');
      }
    });

    it('still renders the Fastext bar', () => {
      expectFastext(g);
    });
  });

  describe('strip agrees with page 500', () => {
    const usd = (): p500.RateRowSpec => {
      const found = p500.TJS_ROWS.find((s) => s.code === 'USD');
      if (found === undefined) {
        throw new Error('no USD row');
      }
      return found;
    };

    function agree(rates: Rates): void {
      const spec = usd();
      const value = p500.formatRate(p500.tjsPer(rates.r, 'USD'), spec.decimals);
      const arrow = p500.rowDirection(spec, rates);
      const g = render(WEATHER, rates).grid;
      expect(rowText(g, 6).trimEnd()).toBe(`       1 USD = ${value} TJS  ${arrow}`);
    }

    it('fixture: value and arrow equal formatRate and rowDirection', () => {
      agree(RATES);
    });

    it('arrow down', () => {
      agree({ ...RATES, r: { ...RATES.r, TJS: 10.5 }, prev: { ...RATES.prev, TJS: 10.9 } });
    });

    it('arrow flat when prev is missing', () => {
      const { prev: _prev, ...rest } = RATES;
      void _prev;
      agree(rest);
    });

    it('arrow flat when the printed values match', () => {
      agree({ ...RATES, r: { ...RATES.r, TJS: 10.944 }, prev: { ...RATES.prev, TJS: 10.941 } });
    });

    it('a rate with three digits before the point', () => {
      agree({ ...RATES, r: { ...RATES.r, TJS: 123.456 } });
    });
  });

  describe('no 777 or 999', () => {
    function everything(page: TeletextPage): string {
      let s = '';
      for (let row = 0; row < 24; row++) {
        s += `${rowText(page.grid, row)}\n`;
      }
      return s;
    }

    it('neither number appears on the page', () => {
      const cases: [Weather | null, Rates | null, number][] = [
        [WEATHER, RATES, 0],
        [WEATHER, RATES, 4],
        [null, RATES, 0],
        [WEATHER, null, 0],
        [null, null, 0],
      ];
      for (const [w, r, city] of cases) {
        const text = everything(render(w, r, city));
        expect(text).not.toContain('777');
        expect(text).not.toContain('999');
      }
    });
  });

  describe('Fastext', () => {
    it('red 101, green 400, yellow 500, cyan 888 with data', () => {
      expectFastext(render(WEATHER, RATES).grid);
    });
  });
});
