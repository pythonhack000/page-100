/**
 * tests/pages/p888.test.ts
 *
 * About page 888 and the page weight counter (US-08), task 24 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/p888.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type {
  Grid,
  RowSpec,
  TeletextColour,
  TeletextPage,
} from '../../src/renderer/types.ts';
import weightsRaw from './fixtures/weights.json?raw';

// ---------------------------------------------------------------------------
// Local interfaces for the subject
// ---------------------------------------------------------------------------

interface WeightsFile {
  readonly v: 1;
  readonly updated: string;
  readonly stale: boolean;
  readonly files: readonly (readonly [string, string, number])[];
  readonly total: number;
}

interface AboutExports {
  readonly renderAbout: (weights: WeightsFile | null) => TeletextPage;
  readonly sizeLine: (page: string, name: string, bytes: number) => RowSpec;
  readonly totalLine: (totalBytes: number) => RowSpec;
}

const subject = await loadIfPresent<AboutExports>('/src/pages/p888.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WEIGHTS = JSON.parse(weightsRaw) as WeightsFile; // fixture file, shape fixed by task 4

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

/** Text of a RowSpec, padded to 40 columns; mosaic cells count as a space. */
function specText(row: RowSpec): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = row.cells[col];
    s += cell !== undefined && cell.kind === 'text' && cell.char !== undefined ? cell.char : ' ';
  }
  return s;
}

/** Foreground colour of every non-space character in a grid row. */
function textColours(grid: Grid, row: number): Set<TeletextColour> {
  const colours = new Set<TeletextColour>();
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    if (cell.kind === 'text' && cell.char !== ' ') {
      colours.add(cell.fg);
    }
  }
  return colours;
}

/** Foreground colour of every non-space character in a RowSpec. */
function specColours(row: RowSpec): Set<TeletextColour> {
  const colours = new Set<TeletextColour>();
  for (const cell of row.cells) {
    if (cell.kind === 'text' && cell.char !== undefined && cell.char !== ' ' && cell.fg !== undefined) {
      colours.add(cell.fg);
    }
  }
  return colours;
}

/** Row text with trailing spaces removed. */
function trimmed(grid: Grid, row: number): string {
  return rowText(grid, row).trimEnd();
}

// Docs layout, section "888 About", for the weights fixture.
const EXPECTED_TEXT: ReadonlyMap<number, string> = new Map([
  [1, 'ABOUT  888'],
  [5, 'Teletext, back from the dead.'],
  [6, 'News, weather and rates in about 1 KB'],
  [7, 'a page. Made for 2G, for metered'],
  [8, 'data, for a phone on its last megabyte.'],
  [10, 'PAGE WEIGHT'],
  [11, '100  index ............   612 bytes'],
  [12, '101  news .............  1480 bytes'],
  [13, '400  weather ..........   904 bytes'],
  [14, '500  rates ............   731 bytes'],
  [15, 'Whole service today .....  3.0 KB'],
  [17, 'No server. No trackers. No ads.'],
  [18, 'Open source, MIT licence.'],
  [19, 'Built with Kiro.'],
]);

const EXPECTED_COLOUR: ReadonlyMap<number, TeletextColour> = new Map([
  [1, 'Yellow'],
  [5, 'White'],
  [6, 'White'],
  [7, 'White'],
  [8, 'White'],
  [10, 'Cyan'],
  [11, 'Green'],
  [12, 'Green'],
  [13, 'Green'],
  [14, 'Green'],
  [15, 'White'],
  [17, 'White'],
  [18, 'White'],
  [19, 'Magenta'],
]);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p888', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): AboutExports => {
    if (subject === null) {
      throw new Error('p888 module is missing');
    }
    return subject;
  };
  const about = (weights: WeightsFile | null = WEIGHTS): TeletextPage =>
    mod().renderAbout(weights);

  describe('renderAbout with the weights fixture', () => {
    it('header reads P888', () => {
      expect(rowText(about().grid, 0).slice(0, 4)).toBe('P888');
    });

    it('rows 1-19 carry the docs text', () => {
      const page = about();
      for (const [row, text] of EXPECTED_TEXT) {
        expect(trimmed(page.grid, row), `row ${row}`).toBe(text);
      }
    });

    it('rows 1-19 carry the docs colours', () => {
      const page = about();
      for (const [row, colour] of EXPECTED_COLOUR) {
        expect([...textColours(page.grid, row)], `row ${row}`).toEqual([colour]);
      }
    });

    it('row 1 is double-height', () => {
      const page = about();
      for (let col = 0; col < 10; col++) {
        expect(readCell(page.grid, 1, col).attrs.doubleHeight).toBe(true);
      }
    });

    it('row 3 is a Cyan mosaic band of 40 full cells', () => {
      const page = about();
      for (let col = 0; col < 40; col++) {
        const cell = readCell(page.grid, 3, col);
        expect(cell.kind).toBe('mosaic');
        expect(cell.kind === 'mosaic' ? cell.sixels : -1).toBe(63);
        expect(cell.fg).toBe('Cyan');
      }
    });

    it('rows 4, 9, 16 and 20 are blank', () => {
      const page = about();
      for (const row of [4, 9, 16, 20]) {
        expect(trimmed(page.grid, row), `row ${row}`).toBe('');
      }
    });

    it('every row is 40 columns', () => {
      const page = about();
      for (let row = 0; row < 24; row++) {
        expect(rowText(page.grid, row)).toHaveLength(40);
      }
    });
  });

  describe('concealed row 21', () => {
    it('reads CALL THE STATION: 777', () => {
      expect(trimmed(about().grid, 21).trim()).toBe('CALL THE STATION: 777');
    });

    it('stores every character concealed, Black on Black', () => {
      const page = about();
      const text = rowText(page.grid, 21);
      const start = text.indexOf('C');
      const label = 'CALL THE STATION: 777';
      expect(text.slice(start, start + label.length)).toBe(label);
      for (let col = start; col < start + label.length; col++) {
        const cell = readCell(page.grid, 21, col);
        expect(cell.attrs.concealed, `col ${col}`).toBe(true);
        expect(cell.fg, `col ${col}`).toBe('Black');
        expect(cell.bg, `col ${col}`).toBe('Black');
      }
    });

    it('no other row is concealed', () => {
      const page = about();
      for (let row = 0; row < 24; row++) {
        if (row === 21) continue;
        for (let col = 0; col < 40; col++) {
          expect(readCell(page.grid, row, col).attrs.concealed, `row ${row} col ${col}`).toBe(false);
        }
      }
    });
  });

  describe('sizeLine', () => {
    it('is Green at 2047 bytes', () => {
      expect([...specColours(mod().sizeLine('101', 'news', 2047))]).toEqual(['Green']);
    });

    it('is Red at 2048 bytes', () => {
      expect([...specColours(mod().sizeLine('101', 'news', 2048))]).toEqual(['Red']);
    });

    it('is Red above 2048 bytes', () => {
      expect([...specColours(mod().sizeLine('101', 'news', 5000))]).toEqual(['Red']);
    });

    it('matches the docs rows', () => {
      expect(specText(mod().sizeLine('100', 'index', 612)).trimEnd()).toBe(
        '100  index ............   612 bytes',
      );
      expect(specText(mod().sizeLine('101', 'news', 1480)).trimEnd()).toBe(
        '101  news .............  1480 bytes',
      );
      expect(specText(mod().sizeLine('400', 'weather', 904)).trimEnd()).toBe(
        '400  weather ..........   904 bytes',
      );
    });

    it('dots end at column 22', () => {
      const cases: readonly (readonly [string, string, number])[] = [
        ['100', 'index', 612],
        ['101', 'news', 1480],
        ['400', 'weather', 904],
        ['500', 'rates', 0],
      ];
      for (const [page, name, bytes] of cases) {
        const text = specText(mod().sizeLine(page, name, bytes));
        expect(text[22], `${name} col 22`).toBe('.');
        expect(text[23], `${name} col 23`).not.toBe('.');
      }
    });
  });

  describe('totalLine', () => {
    it('prints bytes / 1024 with one decimal', () => {
      expect(specText(mod().totalLine(10035)).trimEnd()).toBe('Whole service today .....  9.8 KB');
      expect(specText(mod().totalLine(3115)).trimEnd()).toBe('Whole service today .....  3.0 KB');
    });

    it('starts with Whole service today and is White', () => {
      const row = mod().totalLine(3115);
      expect(specText(row).startsWith('Whole service today')).toBe(true);
      expect([...specColours(row)]).toEqual(['White']);
    });
  });

  describe('weights === null', () => {
    it('shows no signal in Red on rows 11-15', () => {
      const page = about(null);
      for (let row = 11; row <= 15; row++) {
        expect(trimmed(page.grid, row).trim(), `row ${row}`).toBe('no signal');
        expect([...textColours(page.grid, row)], `row ${row}`).toEqual(['Red']);
      }
    });

    it('leaves every other row unchanged', () => {
      const full = about();
      const empty = about(null);
      for (let row = 0; row < 24; row++) {
        if (row >= 11 && row <= 15) continue;
        // Row 0 holds the live clock in columns 32-39; two renders can straddle a second.
        const end = row === 0 ? 32 : 40;
        expect(rowText(empty.grid, row).slice(0, end), `row ${row}`).toBe(
          rowText(full.grid, row).slice(0, end),
        );
      }
    });

    it('keeps row 21 concealed', () => {
      expect(readCell(about(null).grid, 21, 0).attrs.concealed).toBe(true);
    });
  });

  describe('Fastext', () => {
    it('red 100, green 101, yellow 666 ???, cyan 500', () => {
      const page = about();
      const bar = rowText(page.grid, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10, 20)).toBe(' 101News  ');
      expect(bar.slice(20, 30)).toBe(' 666???   ');
      expect(bar.slice(30, 40)).toBe(' 500Rates ');
      expect(readCell(page.grid, 23, 0).fg).toBe('Red');
      expect(readCell(page.grid, 23, 10).fg).toBe('Green');
      expect(readCell(page.grid, 23, 20).fg).toBe('Yellow');
      expect(readCell(page.grid, 23, 30).fg).toBe('Cyan');
    });
  });

  describe('properties', () => {
    it('any byte count 0-99999 keeps the size line at 40 columns', () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 99_999 }), (bytes) => {
          const row = mod().sizeLine('400', 'weather', bytes);
          expect(row.cells).toHaveLength(40);
          expect(specText(row)).toHaveLength(40);
        }),
        { numRuns: 200 },
      );
    });
  });
});
