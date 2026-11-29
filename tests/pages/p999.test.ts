/**
 * tests/pages/p999.test.ts
 *
 * Not for broadcast, hidden page 999 (US-10), task 28 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * src/pages/p999.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';
import { readCell } from '../../src/renderer/grid.ts';
import type { Grid, TeletextColour, TeletextPage } from '../../src/renderer/types.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface NotForBroadcastExports {
  readonly renderNotForBroadcast: (firstVisit: string, pagesViewed: number) => TeletextPage;
}

const subject = await loadIfPresent<NotForBroadcastExports>('/src/pages/p999.ts');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Text of one grid row; mosaic cells count as a space. */
function rowText(grid: Grid, row: number): string {
  let s = '';
  for (let col = 0; col < 40; col++) {
    const cell = readCell(grid, row, col);
    s += cell.kind === 'text' ? cell.char : ' ';
  }
  return s;
}

/** Foreground colours of every non-space character in a grid row. */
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('p999', () => {
  // Non-null here: the suite only runs when the module was found.
  const render = (firstVisit: string, pagesViewed: number): TeletextPage => {
    if (subject === null) {
      throw new Error('p999 module is missing');
    }
    return subject.renderNotForBroadcast(firstVisit, pagesViewed);
  };

  describe('layout', () => {
    it('header reads P999', () => {
      expect(rowText(render('14:02', 23).grid, 0).slice(0, 4)).toBe('P999');
    });

    it('row 1 is the Red double-height title NOT FOR BROADCAST', () => {
      const page = render('14:02', 23);
      expect(rowText(page.grid, 1).trim()).toBe('NOT FOR BROADCAST');
      expect([...textColours(page.grid, 1)]).toEqual(['Red']);
      for (let col = 0; col < 17; col++) {
        expect(readCell(page.grid, 1, col).attrs.doubleHeight, `col ${col}`).toBe(true);
      }
    });

    it('row 5 reads YOU FIRST TUNED IN AT 14:02. in White', () => {
      const page = render('14:02', 23);
      expect(rowText(page.grid, 5)).toBe('YOU FIRST TUNED IN AT 14:02.'.padEnd(40));
      expect([...textColours(page.grid, 5)]).toEqual(['White']);
    });

    it('row 6 reads YOU HAVE TURNED 23 PAGES TONIGHT. in White', () => {
      const page = render('14:02', 23);
      expect(rowText(page.grid, 6)).toBe('YOU HAVE TURNED 23 PAGES TONIGHT.'.padEnd(40));
      expect([...textColours(page.grid, 6)]).toEqual(['White']);
    });

    it('rows 8 and 9 are Yellow', () => {
      const page = render('14:02', 23);
      expect(rowText(page.grid, 8)).toBe('WE KNEW YOU WOULD COME BACK.'.padEnd(40));
      expect(rowText(page.grid, 9)).toBe('EVERYONE COMES BACK TO PAGE 100.'.padEnd(40));
      expect([...textColours(page.grid, 8)]).toEqual(['Yellow']);
      expect([...textColours(page.grid, 9)]).toEqual(['Yellow']);
    });

    it('rows 13 and 14 are Cyan and indented four columns', () => {
      const page = render('14:02', 23);
      expect(rowText(page.grid, 13)).toBe('    THANK YOU FOR WATCHING'.padEnd(40));
      expect(rowText(page.grid, 14)).toBe('    TRANSMISSION ENDS'.padEnd(40));
      expect([...textColours(page.grid, 13)]).toEqual(['Cyan']);
      expect([...textColours(page.grid, 14)]).toEqual(['Cyan']);
    });

    it('rows 3, 4, 7, 10 to 12 and 15 to 22 are blank', () => {
      const page = render('14:02', 23);
      const blank = [3, 4, 7, 10, 11, 12, 15, 16, 17, 18, 19, 20, 21, 22];
      for (const row of blank) {
        expect(rowText(page.grid, row).trim(), `row ${row}`).toBe('');
      }
    });

    it('every row is 40 columns', () => {
      const page = render('14:02', 23);
      for (let row = 0; row < 24; row++) {
        expect(rowText(page.grid, row)).toHaveLength(40);
      }
    });
  });

  describe('first visit time', () => {
    it('prints the given HH:MM', () => {
      expect(rowText(render('09:41', 5).grid, 5).trim()).toBe('YOU FIRST TUNED IN AT 09:41.');
    });
  });

  describe('pages viewed', () => {
    it('prints 23 PAGES for 23', () => {
      expect(rowText(render('14:02', 23).grid, 6).trim()).toBe('YOU HAVE TURNED 23 PAGES TONIGHT.');
    });

    it('prints 1 PAGE when the count is 1', () => {
      expect(rowText(render('14:02', 1).grid, 6).trim()).toBe('YOU HAVE TURNED 1 PAGE TONIGHT.');
    });

    it('prints 2 PAGES for 2', () => {
      expect(rowText(render('14:02', 2).grid, 6).trim()).toBe('YOU HAVE TURNED 2 PAGES TONIGHT.');
    });

    it('prints a count below 1 as 1', () => {
      for (const n of [0, -1, -50]) {
        expect(rowText(render('14:02', n).grid, 6).trim(), `n ${n}`).toBe(
          'YOU HAVE TURNED 1 PAGE TONIGHT.',
        );
      }
    });
  });

  describe('Fastext', () => {
    it('has only red 100 Index', () => {
      const page = render('14:02', 23);
      const bar = rowText(page.grid, 23);
      expect(bar.slice(0, 10)).toBe(' 100Index ');
      expect(bar.slice(10).trim()).toBe('');
      expect(readCell(page.grid, 23, 0).fg).toBe('Red');
    });
  });

  describe('properties', () => {
    it('any count 1 to 9999 keeps every row at 40 columns or fewer', () => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 9999 }), (count) => {
          const page = render('14:02', count);
          for (let row = 0; row < 24; row++) {
            expect(rowText(page.grid, row).trimEnd().length, `row ${row}`).toBeLessThanOrEqual(40);
            expect(rowText(page.grid, row), `row ${row}`).toHaveLength(40);
          }
        }),
        { numRuns: 100 },
      );
    });
  });
});
